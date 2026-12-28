/**
 * ============================================================================
 * BNBC -> MMA MANAGER v95 BRIDGE ADAPTER (mma/mma-bridge.js)
 * ============================================================================
 * - 기존 window.BNBC_SUPABASE_LIVE 인증(PIN)·Supabase RPC를 그대로 재사용합니다.
 * - 개인 이메일·실제 PIN·DB 비밀번호·service_role 키를 절대 포함하지 않습니다.
 * - 비로그인 시: 조회·미리보기만 안내하고, 뽑기/은퇴/등록 시 PIN 로그인을 요청합니다.
 * - 로그인 시: 소유자(nickname) 기준 영구 DB + localStorage 캐시 자동 동기화.
 * - 랜덤 매칭: 다른 PIN 소유자들의 등록 파이터 풀에서 체급군 호환 랜덤 매칭
 *   (풀 부족 시 글로벌 AI 파이터를 "AI 스파링" 라벨로 자동 생성).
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
  const LOCAL_CACHE_PREFIX = "bnbc_mma_v95_cache_";

  let cachedPredictionResult = null;
  let cachedWeeklyQuizResult = null;
  let cachedHubAccounts = null;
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
      displayName: "게스트 체험 (조회·미리보기)",
      nickname: "게스트",
      pin: "",
      isAuthenticated: false
    };
  }

  function requireAuth() {
    const user = getCurrentUser();
    if (!user.isAuthenticated) {
      return {
        ok: false,
        user,
        message: "상단 BNBC PIN 로그인 후 이용 가능합니다. (비로그인 상태는 조회·미리보기 전용)"
      };
    }
    return { ok: true, user, message: "" };
  }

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

  function refreshBnbcRewardFeeds() {
    const { currentWeekKey, lastClosedWeekKey } = getKstWeekKeys();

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
   * 다른 PIN 소유자 풀에서 체급군 호환 랜덤 매칭 (부족 시 AI 스파링 폴백)
   */
  function pickRandomOpponent(myWeightClass, myUserId, gachaEngine, movesDb, seed) {
    const wc = myWeightClass === "HEAVY" ? "HEAVY" : "LIGHT";
    const candidates = [];

    if (cachedHubAccounts && typeof cachedHubAccounts === "object") {
      Object.entries(cachedHubAccounts).forEach(function ([uid, acc]) {
        if (uid === myUserId || !acc || !acc.roster) return;
        const pool = (acc.roster[wc] || []).filter(function (f) {
          return f && !f.isRetired && (f.suspensionWeeks || 0) === 0;
        });
        pool.forEach(function (f) {
          candidates.push({
            userId: uid,
            gymName: acc.gymName || uid,
            fighter: f,
            isAiSparring: false
          });
        });
      });
    }

    const rng = (seed !== undefined && gachaEngine && gachaEngine.createRng)
      ? Math.random
      : Math.random;

    if (candidates.length > 0) {
      const idx = Math.floor(rng() * candidates.length);
      return candidates[idx];
    }

    // 풀 부족 시 글로벌 AI 스파링 파이터 자동 생성
    if (gachaEngine && typeof gachaEngine.generateFighter === "function") {
      const grades = ["LOCAL", "UNDERCARD", "MAINCARD", "TITLE"];
      const g = grades[Math.floor(rng() * grades.length)];
      const aiFighter = gachaEngine.generateFighter({
        weightClass: wc,
        gradeCode: g,
        movesDb: movesDb || [],
        isAiSparring: true
      });
      return {
        userId: "ai_sparring_npc",
        gymName: "AI 스파링",
        fighter: aiFighter,
        isAiSparring: true
      };
    }

    return null;
  }

  function createAdapter() {
    return {
      getCurrentUser: getCurrentUser,
      requireAuth: requireAuth,
      getHubAccounts: function () { return cachedHubAccounts; },
      pickRandomOpponent: pickRandomOpponent,

      loadState: function (userId) {
        try {
          const raw = localStorage.getItem(LOCAL_CACHE_PREFIX + (userId || "guest_preview"));
          if (raw) return JSON.parse(raw);
          // 이전 v93 캐시가 있으면 읽기 전용 호환 로드
          const legacy = localStorage.getItem("bnbc_mma_v93_cache_" + (userId || "guest_preview"));
          return legacy ? JSON.parse(legacy) : null;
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

        // 로그인(PIN 인증) 완료된 정규 멤버만 Supabase 클라우드 영구 저장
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
          return callRpc("get_bnbc_mma_hub", { p_nickname: user.isAuthenticated ? user.nickname : null })
            .then(function (hub) {
              if (hub && hub.accounts && typeof hub.accounts === "object") {
                cachedHubAccounts = hub.accounts;
              }
              return hub;
            })
            .catch(function (err) {
              if (!isMissingDbError(err)) console.warn("[BNBCMmaBridge] 허브 로드 오류:", err);
              return null;
            });
        });
      }
    };
  }

  function bootInBnbc(selector) {
    const targetSel = selector || "#tab-mma-gym";
    const el = document.querySelector(targetSel);
    if (!el || !root.MMAGymUI) return null;

    const adapter = createAdapter();
    const user = getCurrentUser();
    lastAuthKey = user.userId + ":" + (user.isAuthenticated ? "1" : "0");

    mountedHandle = root.MMAGymUI.mount(targetSel, adapter);
    adapter.syncFromCloud();

    if (syncTimer) clearInterval(syncTimer);
    syncTimer = setInterval(function () {
      if (document.hidden) return;
      const cur = getCurrentUser();
      const key = cur.userId + ":" + (cur.isAuthenticated ? "1" : "0");
      if (key !== lastAuthKey) {
        lastAuthKey = key;
        mountedHandle = root.MMAGymUI.mount(targetSel, adapter);
        adapter.syncFromCloud();
      }
    }, 4000);

    return mountedHandle;
  }

  return {
    getCurrentUser: getCurrentUser,
    requireAuth: requireAuth,
    getKstWeekKeys: getKstWeekKeys,
    refreshBnbcRewardFeeds: refreshBnbcRewardFeeds,
    pickRandomOpponent: pickRandomOpponent,
    createAdapter: createAdapter,
    bootInBnbc: bootInBnbc
  };
});
