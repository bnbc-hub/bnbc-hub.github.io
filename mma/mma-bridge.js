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
  const CASH_RESET_EPOCH_V123 = "20261229_3000";
  const CASH_RESET_AMOUNT_V123 = 3000;

  let cachedPredictionResult = null;
  let cachedWeeklyQuizResult = null;
  let cachedHubAccounts = null;
  let syncStatusV122 = { ok: false, lastSyncAt: 0, realUserCount: 0, fighterCount: 0, errorMsg: "대기 중", saveOk: null, saveErrorMsg: "" };
  let lastSaveStatusV129 = { ok: null, msg: "", at: 0 };
  const entryRegisteredV125 = Object.create(null);
  let syncInflightPromiseV127 = null;
  function countActiveFightersV125(acc) {
    if (!acc || !acc.roster) return 0;
    const isAlive = function (f) { return f && !f.isRetired && !f.isAiSparring; };
    if (Array.isArray(acc.roster)) return acc.roster.filter(isAlive).length;
    const l = Array.isArray(acc.roster.LIGHT) ? acc.roster.LIGHT.filter(isAlive).length : 0;
    const h = Array.isArray(acc.roster.HEAVY) ? acc.roster.HEAVY.filter(isAlive).length : 0;
    return l + h;
  }
  function updateSyncStatusFromCacheV122(ok, errMsg) {
    let uCnt = 0, fCnt = 0;
    Object.entries(cachedHubAccounts || {}).forEach(function ([uid, acc]) {
      if (!acc || /^rival_|^ai_|^npc_|^guest_/i.test(uid)) return;
      if (isGuestGymName(acc.gymName || uid)) return;
      uCnt += 1;
      fCnt += countActiveFightersV125(acc);
    });
    syncStatusV122 = {
      ok: Boolean(ok),
      lastSyncAt: ok ? Date.now() : syncStatusV122.lastSyncAt,
      realUserCount: uCnt,
      fighterCount: fCnt,
      errorMsg: errMsg || "",
      saveOk: lastSaveStatusV129.ok,
      saveErrorMsg: lastSaveStatusV129.msg
    };
  }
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
   * 게스트 전용 문구 판별 (v93/v94 레거시 문구 포함)
   */
  function isGuestGymName(name) {
    const s = String(name || "").trim();
    if (!s) return true;
    return /게스트\s*체험|상단\s*PIN\s*로그인\s*필요|조회·미리보기|비로그인\s*미리보기/i.test(s);
  }

  /**
   * 실제 PIN 로그인 시 게스트 체험용 localStorage 키를 완전히 제거하여
   * 게스트 데이터(자금/선수/뽑기/스파링/로그)가 실제 오너 DB에 절대 섞이지 않게 격리
   */
  function clearGuestLocalStorage() {
    try {
      if (typeof localStorage === "undefined") return 0;
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (
          k === "bnbc_mma_v95_store" ||
          /guest_preview/i.test(k) ||
          /^bnbc_mma_v9[0-9]_(store|cache)_guest$/i.test(k) ||
          /^bnbc_bb_sparring_v103_guest/i.test(k)
        ) {
          toRemove.push(k);
        }
      }
      toRemove.forEach(function (k) {
        try { localStorage.removeItem(k); } catch (e) {}
      });
      return toRemove.length;
    } catch (e) {
      return 0;
    }
  }

  /**
   * 현재 BNBC 상단 인증 바(PIN 인증)와 동일한 단일 진실 공급원(Single Source of Truth) 반환
   * - 1순위: window.BNBC_AUTH.getSession() (상단 헤더 updateTopAuthUI와 동일 함수)
   * - 2순위: window.BNBC_SUPABASE_LIVE.getAuthenticatedMember() (단독 로드 호환)
   */
  function getCurrentUser() {
    let auth = null;
    if (root.BNBC_AUTH && typeof root.BNBC_AUTH.getSession === "function") {
      try { auth = root.BNBC_AUTH.getSession(); } catch (e) { auth = null; }
    } else {
      const live = getLive();
      if (live && typeof live.getAuthenticatedMember === "function") {
        try { auth = live.getAuthenticatedMember(); } catch (e) { auth = null; }
      }
    }

    if (auth && (auth.id || auth.userId) && auth.pin) {
      const uid = String(auth.id || auth.userId).trim();
      const nick = String(auth.nickname || auth.name || uid).trim();
      const displayLabel = String(auth.name || nick).trim();
      return {
        userId: uid,
        displayName: displayLabel + " 짐",
        nickname: nick,
        pin: String(auth.pin).trim(),
        expiresAt: Number(auth.expiresAt || 0),
        remainingMs: Number(auth.remainingMs || 0),
        isAuthenticated: true
      };
    }

    return {
      userId: "guest_preview",
      displayName: "게스트 체험 (조회·미리보기)",
      nickname: "게스트",
      pin: "",
      expiresAt: 0,
      remainingMs: 0,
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
        if (String(uid || "").trim().toLowerCase() === String(myUserId || "").trim().toLowerCase() || !acc || !acc.roster) return;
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

    const rng = (seed !== undefined && gachaEngine && typeof gachaEngine.createRng === "function")
      ? gachaEngine.createRng(seed)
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
      isGuestGymName: isGuestGymName,
      clearGuestLocalStorage: clearGuestLocalStorage,
      getHubAccounts: function () { return cachedHubAccounts; },
      getSyncStatus: function () { return syncStatusV122; },
      pickRandomOpponent: pickRandomOpponent,

      loadState: function (userId) {
        const user = getCurrentUser();
        const reqUid = String(userId || user.userId || "guest_preview").trim();
        // 비로그인(게스트) 상태에서는 어떤 실제 오너 캐시도 절대 읽지 않음
        if (!user.isAuthenticated) {
          return null;
        }
        // 실제 로그인 시 요청 UID가 현재 인증 UID와 다르면 거부
        if (reqUid !== user.userId) {
          return null;
        }
        try {
          // v111: 영구 데이터 보존 — 버전이 올라가도 사용자별 저장 키(bnbc_mma_v95_cache_*)와 Supabase DB는 유지. 레거시 게스트 오염 캐시만 정리
          const raw = localStorage.getItem(LOCAL_CACHE_PREFIX + user.userId);
          if (!raw) return null;
          const parsed = JSON.parse(raw);
          if (!parsed || !parsed.accounts || !parsed.league) return null;
          if (String(parsed.currentUserId || "").trim().toLowerCase() !== user.userId.toLowerCase()) {
            return null;
          }
          const myAcc = parsed.accounts[parsed.currentUserId];
          if (!myAcc) return null;
          // 과거 버전에서 잘못 저장된 게스트 체육관명이 남아 있으면 즉시 실제 오너 짐 명칭으로 교정
          if (isGuestGymName(myAcc.gymName)) {
            myAcc.gymName = user.displayName;
          }
          // v123: 1회성 체육관 잔고 3,000만 원 안전 복구 (로스터·티켓·천장·전적·스탯·외형·HOF 100% 보존)
          if (myAcc.cashResetEpoch !== CASH_RESET_EPOCH_V123) {
            myAcc.cash = CASH_RESET_AMOUNT_V123;
            myAcc.cashResetEpoch = CASH_RESET_EPOCH_V123;
            try { localStorage.setItem(LOCAL_CACHE_PREFIX + user.userId, JSON.stringify(parsed)); } catch (e2) {}
          }
          return parsed;
        } catch (e) {
          return null;
        }
      },

      saveState: function (storeObj) {
        if (!storeObj) return;
        const user = getCurrentUser();
        // 비로그인(게스트) 상태에서는 캐시를 영구 저장하지 않음 (오너 데이터 오염/승계 방지)
        if (!user.isAuthenticated || !user.pin) {
          return;
        }
        if (String(storeObj.currentUserId || "").trim().toLowerCase() !== user.userId.toLowerCase()) {
          return;
        }
        try {
          localStorage.setItem(LOCAL_CACHE_PREFIX + user.userId, JSON.stringify(storeObj));
        } catch (e) {}

        // 로그인(PIN 인증) 완료된 정규 멤버만 Supabase 클라우드 영구 저장
        if (user.isAuthenticated && user.pin) {
          const myAccount = storeObj.accounts && storeObj.accounts[user.userId];
          if (myAccount) {
            // v123: DB Pull 전 구버전 로컬 잔고(예: 1,920만)가 DB 복구값(3,000만)을 덮어쓰는 것 원천 차단
            const cachedMe = cachedHubAccounts && cachedHubAccounts[user.userId];
            if (cachedMe && cachedMe.cashResetEpoch && cachedMe.cashResetEpoch !== myAccount.cashResetEpoch) {
              myAccount.cash = Number(cachedMe.cash);
              myAccount.cashResetEpoch = cachedMe.cashResetEpoch;
              try { localStorage.setItem(LOCAL_CACHE_PREFIX + user.userId, JSON.stringify(storeObj)); } catch (e2) {}
            } else if (myAccount.cashResetEpoch !== CASH_RESET_EPOCH_V123) {
              myAccount.cash = CASH_RESET_AMOUNT_V123;
              myAccount.cashResetEpoch = CASH_RESET_EPOCH_V123;
              try { localStorage.setItem(LOCAL_CACHE_PREFIX + user.userId, JSON.stringify(storeObj)); } catch (e2) {}
            }
            // v126: 저장 직전 소유자 닉네임·체육관명·userId 정합성 보장 (타 유저 Pado 짐 오표기 차단)
            myAccount.userId = user.userId;
            myAccount.nickname = user.nickname;
            if (!myAccount.gymName || isGuestGymName(myAccount.gymName)) {
              myAccount.gymName = user.displayName;
            }
            callRpc("save_bnbc_mma_account", {
              p_nickname: user.nickname,
              p_pin: user.pin,
              p_account_json: myAccount,
              p_week_key: storeObj.weekKey || ""
            }).then(function (res) {
              if (res && res.ok === false) {
                const msg = "저장 거부: " + (res.error || res.detail || res.message || "AUTH_REQUIRED");
                lastSaveStatusV129 = { ok: false, msg: msg, at: Date.now() };
                updateSyncStatusFromCacheV122(syncStatusV122.ok, syncStatusV122.errorMsg);
                console.warn("[BNBCMmaBridge]", msg);
                if (mountedHandle && typeof mountedHandle.render === "function") {
                  try { mountedHandle.render(); } catch (eR) {}
                }
              } else {
                lastSaveStatusV129 = { ok: true, msg: "", at: Date.now() };
                updateSyncStatusFromCacheV122(syncStatusV122.ok, syncStatusV122.errorMsg);
              }
            }).catch(function (err) {
              const msg = isMissingDbError(err) ? "SQL 미적용 (bnbc_mma_multiplayer_sync_v129.sql 실행 필요)" : ("클라우드 저장 오류: " + ((err && err.message) || String(err)));
              lastSaveStatusV129 = { ok: false, msg: msg, at: Date.now() };
              updateSyncStatusFromCacheV122(syncStatusV122.ok, syncStatusV122.errorMsg);
              if (!isMissingDbError(err)) console.warn("[BNBCMmaBridge]", msg);
              if (mountedHandle && typeof mountedHandle.render === "function") {
                try { mountedHandle.render(); } catch (eR) {}
              }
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
        // v127: 동시 중복 허브 요청 방지 (in-flight 병합)
        if (syncInflightPromiseV127) return syncInflightPromiseV127;
        const user = getCurrentUser();
        syncInflightPromiseV127 = refreshBnbcRewardFeeds().then(function () {
          return callRpc("get_bnbc_mma_hub", { p_nickname: user.isAuthenticated ? user.nickname : null })
            .then(function (hub) {
              if (hub && hub.accounts && typeof hub.accounts === "object") {
                // 비파괴 병합: 기존 다른 멤버 영구 레코드 보존, 게스트/AI NPC 제외
                const merged = Object.assign({}, cachedHubAccounts || {});
                Object.keys(hub.accounts).forEach(function (k) {
                  const row = hub.accounts[k];
                  if (!row || isGuestGymName(row.gymName || k)) return;
                  if (row.isAiRookie || row.isNpc || /^rival_|^ai_|^npc_|^guest_/i.test(k)) return;
                  merged[k] = row;
                });
                cachedHubAccounts = merged;
                // v122: 현재 로그인 PIN 유저의 로컬 캐시에도 최신 cashResetEpoch 복구값(예: 3,000만) 안전 반영
                if (user.isAuthenticated && merged[user.userId] && merged[user.userId].cashResetEpoch) {
                  try {
                    const lk = LOCAL_CACHE_PREFIX + user.userId;
                    const rawLocal = localStorage.getItem(lk);
                    if (rawLocal) {
                      const parsed = JSON.parse(rawLocal);
                      const localAcc = parsed && parsed.accounts && parsed.accounts[user.userId];
                      if (localAcc && localAcc.cashResetEpoch !== merged[user.userId].cashResetEpoch) {
                        localAcc.cash = Number(merged[user.userId].cash);
                        localAcc.cashResetEpoch = merged[user.userId].cashResetEpoch;
                        localStorage.setItem(lk, JSON.stringify(parsed));
                      }
                    }
                  } catch (e) {}
                }
                updateSyncStatusFromCacheV122(true, "");
              } else {
                updateSyncStatusFromCacheV122(true, "");
              }
              // v126: 허브 수신 즉시 열려 있는 MMA UI를 재렌더링해 타 PIN 유저가 바로 합산되도록 보장
              if (mountedHandle && typeof mountedHandle.render === "function") {
                try { mountedHandle.render(); } catch (eR) {}
              }
              return hub;
            })
            .catch(function (err) {
              const msg = isMissingDbError(err) ? "SQL 미적용 (bnbc_mma_multiplayer_sync_v122_fixed.sql 실행 필요)" : ((err && err.message) || "네트워크 오류");
              updateSyncStatusFromCacheV122(false, msg);
              if (!isMissingDbError(err)) console.warn("[BNBCMmaBridge] 허브 로드 오류:", err);
              return null;
            });
        }).finally(function () {
          syncInflightPromiseV127 = null;
        });
        return syncInflightPromiseV127;
      },

      // v125: PIN 인증 완료 후 MMA MANAGER 1회 진입 즉시 Supabase 자동 등록/동기화 (Pull -> Epoch 확인 -> 1회 Push -> 병합)
      ensurePinRegisteredOnEntry: function (optionalAccountSnapshot) {
        const user = getCurrentUser();
        if (!user.isAuthenticated || !user.pin || !user.nickname || isGuestGymName(user.displayName || user.nickname)) {
          return Promise.resolve({ ok: false, skipped: true, reason: "NOT_AUTHENTICATED_OR_GUEST" });
        }
        const uid = user.userId;
        if (entryRegisteredV125[uid] && !optionalAccountSnapshot) {
          return Promise.resolve({ ok: true, skipped: true, throttled: true, userId: uid });
        }
        return callRpc("get_bnbc_mma_hub", { p_nickname: user.nickname })
          .catch(function (err) {
            const msg = isMissingDbError(err) ? "SQL 미적용 (sql/bnbc_mma_multiplayer_sync_v122_fixed.sql 실행 필요)" : ((err && err.message) || "네트워크 오류");
            updateSyncStatusFromCacheV122(false, msg);
            return null;
          })
          .then(function (hub) {
            const existingAccounts = (hub && hub.accounts && typeof hub.accounts === "object") ? hub.accounts : {};
            const merged = Object.assign({}, cachedHubAccounts || {});
            Object.keys(existingAccounts).forEach(function (k) {
              const row = existingAccounts[k];
              if (!row || isGuestGymName(row.gymName || k)) return;
              if (row.isAiRookie || row.isNpc || /^rival_|^ai_|^npc_|^guest_/i.test(k)) return;
              merged[k] = row;
            });
            cachedHubAccounts = merged;

            // v127: 대소문자·공백·member_id/nickname 차이에도 기존 DB 계정을 놓치지 않고 매칭
            const uidLow = String(uid || "").trim().toLowerCase();
            const nickLow = String(user.nickname || "").trim().toLowerCase();
            let serverAcc = existingAccounts[uid] || existingAccounts[user.nickname] || null;
            if (!serverAcc) {
              const foundKey = Object.keys(existingAccounts).find(function (k) {
                const row = existingAccounts[k];
                const kLow = String(k || "").trim().toLowerCase();
                const rNick = row ? String(row.nickname || "").trim().toLowerCase() : "";
                const rUid = row ? String(row.memberId || row.userId || "").trim().toLowerCase() : "";
                return kLow === uidLow || kLow === nickLow || rNick === nickLow || rUid === uidLow;
              });
              if (foundKey) serverAcc = existingAccounts[foundKey];
            }
            const localRaw = (function () {
              try {
                const raw = localStorage.getItem(LOCAL_CACHE_PREFIX + uid);
                if (!raw) return null;
                const parsed = JSON.parse(raw);
                return (parsed && parsed.accounts && parsed.accounts[uid]) ? parsed.accounts[uid] : null;
              } catch (e) { return null; }
            })();
            const localCandidate = optionalAccountSnapshot || localRaw || null;
            const myAcc = localCandidate || serverAcc || {
              userId: uid,
              gymName: user.displayName || user.nickname,
              nickname: user.nickname,
              roster: { LIGHT: [], HEAVY: [] },
              cash: CASH_RESET_AMOUNT_V123,
              cashResetEpoch: CASH_RESET_EPOCH_V123,
              tickets: 0,
              pity: 0,
              hallOfFame: [],
              registeredAt: new Date().toISOString()
            };
            // v126: 본인 인증 정보 기준으로 userId / nickname / gymName 강제 동기화
            myAcc.userId = uid;
            myAcc.nickname = user.nickname;
            if (!myAcc.gymName || isGuestGymName(myAcc.gymName)) {
              myAcc.gymName = user.displayName || (user.nickname + " 짐");
            }
            // DB Pull 기준 cashResetEpoch 안전 반영 (구버전 잔고 덮어쓰기 원천 차단)
            if (serverAcc && serverAcc.cashResetEpoch && serverAcc.cashResetEpoch !== myAcc.cashResetEpoch) {
              myAcc.cash = Number(serverAcc.cash);
              myAcc.cashResetEpoch = serverAcc.cashResetEpoch;
            } else if (myAcc.cashResetEpoch !== CASH_RESET_EPOCH_V123) {
              myAcc.cash = CASH_RESET_AMOUNT_V123;
              myAcc.cashResetEpoch = CASH_RESET_EPOCH_V123;
            }

            const localCnt = countActiveFightersV125(localCandidate);
            const serverCnt = countActiveFightersV125(serverAcc);
            const shouldPush = !serverAcc || (localCnt > 0 && (serverCnt === 0 || localCnt >= serverCnt));

            if (shouldPush) {
              return callRpc("save_bnbc_mma_account", {
                p_nickname: user.nickname,
                p_pin: user.pin,
                p_account_json: myAcc,
                p_week_key: ""
              }).then(function (res) {
                if (res && res.ok === false) {
                  const msg = "자동 등록 거부: " + (res.error || res.detail || res.message || "AUTH_REQUIRED");
                  lastSaveStatusV129 = { ok: false, msg: msg, at: Date.now() };
                  updateSyncStatusFromCacheV122(false, msg);
                  console.warn("[BNBCMmaBridge]", msg);
                  if (mountedHandle && typeof mountedHandle.render === "function") {
                    try { mountedHandle.render(); } catch (eR) {}
                  }
                  return { ok: false, error: msg };
                }
                lastSaveStatusV129 = { ok: true, msg: "", at: Date.now() };
                entryRegisteredV125[uid] = true;
                cachedHubAccounts[uid] = myAcc;
                updateSyncStatusFromCacheV122(true, "");
                if (mountedHandle && typeof mountedHandle.render === "function") {
                  try { mountedHandle.render(); } catch (eR) {}
                }
                return { ok: true, registered: !serverAcc, synced: true, mergedCount: Object.keys(cachedHubAccounts).length, userId: uid };
              }).catch(function (err) {
                const msg = isMissingDbError(err) ? "자동 등록 SQL 미적용 (sql/bnbc_mma_multiplayer_sync_v129.sql 실행 필요)" : ("자동 등록 실패: " + ((err && err.message) || String(err)));
                lastSaveStatusV129 = { ok: false, msg: msg, at: Date.now() };
                updateSyncStatusFromCacheV122(false, msg);
                console.warn("[BNBCMmaBridge] 자동 등록 실패:", msg);
                if (mountedHandle && typeof mountedHandle.render === "function") {
                  try { mountedHandle.render(); } catch (eR) {}
                }
                return { ok: false, error: msg, missingSql: isMissingDbError(err) };
              });
            }
            entryRegisteredV125[uid] = true;
            cachedHubAccounts[uid] = serverAcc;
            updateSyncStatusFromCacheV122(true, "");
            return { ok: true, registered: false, alreadyExists: true, mergedCount: Object.keys(cachedHubAccounts).length, userId: uid };
          });
      },

      // === v100: BB LIVE 사전 참가 신청 / 취소 / 상태 조회 / 자동 대체 RPC ===
      registerBbLive: function (payload) {
        const user = getCurrentUser();
        if (!user.isAuthenticated || !user.pin) {
          return Promise.resolve({ ok: false, offline: true, message: "PIN 로그인 후 서버에 동기화됩니다." });
        }
        return callRpc("upsert_bnbc_mma_bblive_registration", {
          p_nickname: user.nickname,
          p_pin: user.pin,
          p_season: Number(payload.season || 1),
          p_week_key: String(payload.weekKey || ""),
          p_weight_class: payload.weightClass === "HEAVY" ? "HEAVY" : "LIGHT",
          p_fighter_id: String(payload.fighterId || ""),
          p_fighter_name: String(payload.fighterName || "")
        }).catch(function (err) {
          if (isMissingDbError(err)) return { ok: false, offline: true, missingSql: true };
          console.warn("[BNBCMmaBridge] BB LIVE 신청 오류:", err);
          return { ok: false, error: err.message };
        });
      },

      cancelBbLive: function (payload) {
        const user = getCurrentUser();
        if (!user.isAuthenticated || !user.pin) {
          return Promise.resolve({ ok: false, offline: true });
        }
        return callRpc("cancel_bnbc_mma_bblive_registration", {
          p_nickname: user.nickname,
          p_pin: user.pin,
          p_season: Number(payload.season || 1),
          p_week_key: String(payload.weekKey || ""),
          p_weight_class: payload.weightClass === "HEAVY" ? "HEAVY" : "LIGHT"
        }).catch(function (err) {
          if (isMissingDbError(err)) return { ok: false, offline: true, missingSql: true };
          console.warn("[BNBCMmaBridge] BB LIVE 취소 오류:", err);
          return { ok: false, error: err.message };
        });
      },

      getBbLiveState: function (season, weekKey) {
        const user = getCurrentUser();
        return callRpc("get_bnbc_mma_bblive_state", {
          p_season: Number(season || 1),
          p_week_key: String(weekKey || ""),
          p_nickname: user.isAuthenticated ? user.nickname : null
        }).catch(function (err) {
          if (!isMissingDbError(err)) console.warn("[BNBCMmaBridge] BB LIVE 상태 조회 오류:", err);
          return null;
        });
      },

      autoReplaceBbLiveEntry: function (payload) {
        const user = getCurrentUser();
        if (!user.isAuthenticated || !user.pin) {
          return Promise.resolve({ ok: false, offline: true });
        }
        return callRpc("auto_replace_bnbc_mma_bblive_entry", {
          p_nickname: user.nickname,
          p_pin: user.pin,
          p_season: Number(payload.season || 1),
          p_week_key: String(payload.weekKey || ""),
          p_weight_class: payload.weightClass === "HEAVY" ? "HEAVY" : "LIGHT",
          p_from_fighter_id: String(payload.fromFighterId || ""),
          p_to_fighter_id: payload.toFighterId ? String(payload.toFighterId) : null,
          p_to_fighter_name: payload.toFighterName ? String(payload.toFighterName) : null,
          p_reason: String(payload.reason || "UNAVAILABLE")
        }).catch(function (err) {
          if (isMissingDbError(err)) return { ok: false, offline: true, missingSql: true };
          console.warn("[BNBCMmaBridge] BB LIVE 자동 대체 오류:", err);
          return { ok: false, error: err.message };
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
    if (user.isAuthenticated) {
      clearGuestLocalStorage();
    }
    lastAuthKey = user.userId + ":" + (user.isAuthenticated ? "1" : "0");

    mountedHandle = root.MMAGymUI.mount(targetSel, adapter);
    if (user.isAuthenticated && user.pin && typeof adapter.ensurePinRegisteredOnEntry === "function") {
      adapter.ensurePinRegisteredOnEntry().then(function () { adapter.syncFromCloud(); });
    } else {
      adapter.syncFromCloud();
    }

    function syncAuthNow(force) {
      const cur = getCurrentUser();
      const key = cur.userId + ":" + (cur.isAuthenticated ? "1" : "0");
      if (cur.isAuthenticated) {
        clearGuestLocalStorage();
      }
      if (force || key !== lastAuthKey) {
        lastAuthKey = key;
        mountedHandle = root.MMAGymUI.mount(targetSel, adapter);
        if (cur.isAuthenticated && cur.pin && typeof adapter.ensurePinRegisteredOnEntry === "function") {
          adapter.ensurePinRegisteredOnEntry().then(function () { adapter.syncFromCloud(); });
        } else {
          adapter.syncFromCloud();
        }
      }
    }
    root.__bnbcMmaSyncAuthNow = syncAuthNow;

    if (root.__bnbcMmaAuthListener) {
      try { root.removeEventListener("bnbc:auth-changed", root.__bnbcMmaAuthListener); } catch (e) {}
    }
    if (root.__bnbcMmaStorageListener) {
      try { root.removeEventListener("storage", root.__bnbcMmaStorageListener); } catch (e) {}
    }
    root.__bnbcMmaAuthListener = syncAuthNow;
    root.__bnbcMmaStorageListener = function (ev) {
      if (!ev || !ev.key || ev.key === "bnbc_v78_auth_session" || ev.key === "bnbc_v72_auth_session") {
        syncAuthNow();
      }
    };
    try { root.addEventListener("bnbc:auth-changed", root.__bnbcMmaAuthListener); } catch (e) {}
    try { root.addEventListener("storage", root.__bnbcMmaStorageListener); } catch (e) {}

    if (syncTimer) clearInterval(syncTimer);
    syncTimer = setInterval(function () {
      if (document.hidden) return;
      syncAuthNow();
    }, 2000);

    return mountedHandle;
  }

  return {
    getCurrentUser: getCurrentUser,
    requireAuth: requireAuth,
    isGuestGymName: isGuestGymName,
    clearGuestLocalStorage: clearGuestLocalStorage,
    getKstWeekKeys: getKstWeekKeys,
    refreshBnbcRewardFeeds: refreshBnbcRewardFeeds,
    pickRandomOpponent: pickRandomOpponent,
    createAdapter: createAdapter,
    bootInBnbc: bootInBnbc,
    ensurePinRegisteredOnEntry: function (optionalAccountSnapshot) {
      return createAdapter().ensurePinRegisteredOnEntry(optionalAccountSnapshot);
    },
    syncAuthNow: function (force) {
      if (typeof root.__bnbcMmaSyncAuthNow === "function") {
        root.__bnbcMmaSyncAuthNow(!!force);
      }
    }
  };
});
