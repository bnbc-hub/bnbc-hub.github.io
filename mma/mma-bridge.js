/**
 * ============================================================================
 * BNBC v92 -> MMA GYM MANAGER BRIDGE ADAPTER (mma/mma-bridge.js)
 * ============================================================================
 * 기존 BNBC index.html(v92)의 window.BNBC_SUPABASE_LIVE 인증·Supabase RPC를
 * 그대로 재사용하여 #tab-mma-gym(MMAGymUI)과 연결합니다.
 * - 로그인 전: 게스트/로컬 샌드박스 미리보기 가능 (저장 분리)
 * - PIN 인증 완료 시: 9인 정규 멤버 ID로 Supabase 자동 동기화
 * - SQL 미실행 시: 기존 게시판(isMissingDbError)과 동일하게 로컬 폴백 유지
 * ============================================================================
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.BNBCMmaBridge = factory(root);
  }
})(typeof self !== "undefined" ? self : this, function (root) {
  "use strict";

  const FALLBACK_URL = "https://qvamlhpubjpzkqccnsor.supabase.co";
  const FALLBACK_KEY = "sb_publishable_V0XGipKZhQoHxv_Xh78afg_8y742U6l";
  const LOCAL_CACHE_PREFIX = "bnbc_mma_v93_cache_";

  let cachedPredictionResult = null;
  let cachedWeeklyQuizResult = null;
  let mountedHandle = null;
  let lastAuthKey = "";
  let syncTimer = null;

  function getLive() {
    return root.BNBC_SUPABASE_LIVE || null;
  }

  function getClient() {
    const live = getLive();
    const url = (live && live.url) ? live.url : FALLBACK_URL;
    const headers = (live && typeof live.getHeaders === "function")
      ? live.getHeaders()
      : {
          "Content-Type": "application/json",
          "apikey": FALLBACK_KEY,
          "Authorization": "Bearer " + FALLBACK_KEY
        };
    return { url, headers };
  }

  function callRpc(fnName, payload) {
    const { url, headers } = getClient();
    return fetch(url + "/rest/v1/rpc/" + fnName, {
      method: "POST",
      headers,
      body: JSON.stringify(payload || {})
    }).then(function (res) {
      return res.text().then(function (raw) {
        let data = null;
        try { data = raw ? JSON.parse(raw) : null; } catch (e) { data = null; }
        if (!res.ok) {
          const err = new Error((data && (data.message || data.error)) || ("HTTP " + res.status));
          err.status = res.status;
          err.code = data && data.code;
          throw err;
        }
        return data;
      });
    });
  }

  function isMissingDbError(err) {
    if (!err) return false;
    const msg = String(err.message || "");
    return err.status === 404 || err.code === "PGRST202" || err.code === "42883" || err.code === "42P01" ||
      msg.indexOf("Could not find the function") !== -1 || msg.indexOf("does not exist") !== -1;
  }

  /**
   * 현재 BNBC 상단 인증 바(PIN 인증) 기준 로그인 멤버 반환
   * 반환 형식: { userId, displayName, nickname, pin, isAuthenticated }
   */
  function getCurrentUser() {
    const live = getLive();
    const auth = (live && typeof live.getAuthenticatedMember === "function")
      ? live.getAuthenticatedMember()
      : null;

    if (auth && auth.id && auth.pin) {
      return {
        userId: auth.id,
        displayName: (auth.name || auth.nickname) + " 짐",
        nickname: auth.nickname || auth.name,
        pin: auth.pin,
        isAuthenticated: true
      };
    }

    return {
      userId: "guest_preview",
      displayName: "게스트 체험 짐 (상단 PIN 로그인 필요)",
      nickname: "게스트",
      pin: "",
      isAuthenticated: false
    };
  }

  /**
   * KST 기준 이번 주 & 직전 마감 주(월~일 KST) ISO 키 계산
   */
  function getKstWeekKeys() {
    const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000);
    const prevKst = new Date(kstNow.getTime() - 7 * 24 * 60 * 60 * 1000);
    const toWeekKey = function (d) {
      const tmp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
      const dayNum = tmp.getUTCDay() || 7;
      tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
      const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
      const weekNo = Math.ceil((((tmp - yearStart) / 86400000) + 1) / 7);
      return tmp.getUTCFullYear() + "-W" + String(weekNo).padStart(2, "0");
    };
    return { currentWeekKey: toWeekKey(kstNow), lastClosedWeekKey: toWeekKey(prevKst) };
  }

  function mapNicknameToMemberId(nick) {
    if (!nick) return "";
    const target = String(nick).replace(/\s+/g, "").toLowerCase();
    if (typeof root.MEMBERS !== "undefined" && Array.isArray(root.MEMBERS)) {
      for (let i = 0; i < root.MEMBERS.length; i++) {
        const m = root.MEMBERS[i];
        const mName = String(m.name || "").replace(/\s+/g, "").toLowerCase();
        const mId = String(m.id || "").toLowerCase();
        if (mName === target || mId === target) return m.id;
      }
    }
    return String(nick).trim();
  }

  /**
   * BNBC 주간 퀴즈 랭킹 & 최신 승부예측 확정 점수 조회 (비동기 사전 로드)
   * - 진행 중인 주(currentWeekKey): isWeekClosed = false (PENDING 배지용)
   * - 직전 종료 주(lastClosedWeekKey): isWeekClosed = true (최종 1위 +5장 확정 지급)
   */
  function refreshBnbcRewardFeeds() {
    const { currentWeekKey, lastClosedWeekKey } = getKstWeekKeys();

    // 1) 직전 마감 주 격투 퀴즈 랭킹 조회 (없으면 현재 주 랭킹으로 PENDING 표시)
    const pQuiz = callRpc("get_bnbc_quiz_ranking_last_week", { p_level: null, p_limit: 50 })
      .then(function (rows) {
        if (Array.isArray(rows) && rows.length > 0) {
          cachedWeeklyQuizResult = {
            weekKey: lastClosedWeekKey,
            isWeekClosed: true,
            standings: rows.map(function (r) {
              return { userId: mapNicknameToMemberId(r.nickname || r.nick), score: Number(r.score || r.best_score || 0) };
            })
          };
          return cachedWeeklyQuizResult;
        }
        return callRpc("get_bnbc_quiz_ranking_weekly", { p_level: null, p_limit: 50 }).then(function (curRows) {
          if (Array.isArray(curRows)) {
            cachedWeeklyQuizResult = {
              weekKey: currentWeekKey,
              isWeekClosed: false,
              standings: curRows.map(function (r) {
                return { userId: mapNicknameToMemberId(r.nickname || r.nick), score: Number(r.score || r.best_score || 0) };
              })
            };
          }
          return cachedWeeklyQuizResult;
        });
      })
      .catch(function () {
        // last_week RPC 미배포 시 기존 weekly RPC로 안전 폴백(마감 전 PENDING 상태)
        return callRpc("get_bnbc_quiz_ranking_weekly", { p_level: null, p_limit: 50 })
          .then(function (curRows) {
            if (Array.isArray(curRows)) {
              cachedWeeklyQuizResult = {
                weekKey: currentWeekKey,
                isWeekClosed: false,
                standings: curRows.map(function (r) {
                  return { userId: mapNicknameToMemberId(r.nickname || r.nick), score: Number(r.score || r.best_score || 0) };
                })
              };
            }
          })
          .catch(function () {});
      });

    // 2) 최신 마감 승부예측(픽) 점수표 조회 (1등 점수 +10 / 2등 점수 +5)
    const pPred = callRpc("get_bnbc_mma_latest_prediction_scores", {})
      .then(function (res) {
        if (res && res.event_id && Array.isArray(res.standings)) {
          cachedPredictionResult = {
            eventId: res.event_id,
            standings: res.standings.map(function (r) {
              return { userId: mapNicknameToMemberId(r.userId || r.nickname || r.member_id), score: Number(r.score || 0) };
            })
          };
        }
      })
      .catch(function () {});

    return Promise.all([pQuiz, pPred]);
  }

  /**
   * MMAGymUI 에 주입할 동기 + 비동기 브릿지 어댑터 생성
   */
  function createAdapter() {
    return {
      getCurrentUser: getCurrentUser,

      loadState: function (userId) {
        try {
          const raw = localStorage.getItem(LOCAL_CACHE_PREFIX + (userId || "guest_preview"));
          return raw ? JSON.parse(raw) : null;
        } catch (e) {
          return null;
        }
      },

      saveState: function (storeObj) {
        if (!storeObj) return;
        const user = getCurrentUser();
        try {
          localStorage.setItem(LOCAL_CACHE_PREFIX + user.userId, JSON.stringify(storeObj));
        } catch (e) {}

        // 로그인(PIN 인증) 완료된 정규 멤버만 Supabase 클라우드 자동 저장
        if (user.isAuthenticated && user.pin) {
          const myAccount = storeObj.accounts && storeObj.accounts[user.userId];
          if (myAccount) {
            callRpc("save_bnbc_mma_account", {
              p_nickname: user.nickname,
              p_pin: user.pin,
              p_account_json: myAccount,
              p_week_key: storeObj.weekKey || ""
            }).catch(function (err) {
              if (!isMissingDbError(err)) console.warn("[BNBCMmaBridge] 클라우드 저장 오류:", err);
            });
          }
        }
      },

      getPredictionResult: function () {
        return cachedPredictionResult;
      },

      getWeeklyQuizResult: function () {
        return cachedWeeklyQuizResult;
      },

      syncFromCloud: function () {
        const user = getCurrentUser();
        return refreshBnbcRewardFeeds().then(function () {
          if (!user.isAuthenticated) return null;
          return callRpc("get_bnbc_mma_hub", { p_nickname: user.nickname })
            .catch(function (err) {
              if (!isMissingDbError(err)) console.warn("[BNBCMmaBridge] 허브 로드 오류:", err);
              return null;
            });
        });
      }
    };
  }

  /**
   * BNBC index.html #panel-mma 내 #tab-mma-gym 마운트 + 상단 PIN 로그인 변화 감지
   */
  function bootInBnbc(selector) {
    const targetSel = selector || "#tab-mma-gym";
    const el = document.querySelector(targetSel);
    if (!el || !root.MMAGymUI) return null;

    const adapter = createAdapter();
    const user = getCurrentUser();
    lastAuthKey = user.userId + ":" + (user.isAuthenticated ? "1" : "0");

    mountedHandle = root.MMAGymUI.mount(targetSel, adapter);
    refreshBnbcRewardFeeds();

    // 상단 인증 바(#bnbc-top-auth-bar)에서 로그인/로그아웃 시 자동 재마운트 (기존 게시판과 동일 4초 주기)
    if (syncTimer) clearInterval(syncTimer);
    syncTimer = setInterval(function () {
      if (document.hidden) return;
      const cur = getCurrentUser();
      const key = cur.userId + ":" + (cur.isAuthenticated ? "1" : "0");
      if (key !== lastAuthKey) {
        lastAuthKey = key;
        mountedHandle = root.MMAGymUI.mount(targetSel, adapter);
        refreshBnbcRewardFeeds();
      }
    }, 4000);

    return mountedHandle;
  }

  return {
    getCurrentUser: getCurrentUser,
    getKstWeekKeys: getKstWeekKeys,
    refreshBnbcRewardFeeds: refreshBnbcRewardFeeds,
    createAdapter: createAdapter,
    bootInBnbc: bootInBnbc
  };
});
