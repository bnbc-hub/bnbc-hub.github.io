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
    root.BNBC_MMA_BRIDGE = root.BNBCMmaBridge;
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
  const BRIDGE_VERSION_V133 = "v187";
  const LAST_GOOD_HUB_KEY_V133 = "bnbc_mma_hub_last_good_v133";
  const MANUAL_CODES_KEY_V133 = "bnbc_mma_manual_codes_v133";
  const ROSTER_CODE_PREFIX_V133 = "BNBC1:";
  let lastSaveStatusV129 = { ok: null, msg: "", at: 0, pending: false, attempts: 0 };
  let pendingSaveV150 = false;
  let pendingSavePayloadV150 = null;
  let pendingSaveAttemptsV150 = 0;
  let nextRetryAtMsV150 = 0;
  let pendingSaveInflightV150 = false;
  let resyncInflightV150 = null;

  function classifySyncErrorV150(errOrRes) {
    if (!errOrRes) return "알 수 없는 오류";
    if (typeof navigator !== "undefined" && navigator.onLine === false) return "네트워크 오류";
    if (isMissingDbError(errOrRes)) return "SQL 미적용 (bnbc_mma_hub_sync_v150.sql 실행 필요)";
    const raw = String(errOrRes.error || errOrRes.detail || errOrRes.message || errOrRes || "");
    const low = raw.toLowerCase();
    if (low.indexOf("invalid_pin") !== -1 || low.indexOf("pin_mismatch") !== -1 || (low.indexOf("pin") !== -1 && (low.indexOf("auth") !== -1 || low.indexOf("불일치") !== -1 || low.indexOf("오류") !== -1)) || low.indexOf("auth_required") !== -1 || low.indexOf("unauthorized") !== -1) {
      return "PIN 불일치(재로그인 필요)";
    }
    if (errOrRes.code === "57014" || low.indexOf("timeout") !== -1 || low.indexOf("timed out") !== -1 || low.indexOf("abort") !== -1) {
      return "서버 응답 지연";
    }
    if (low.indexOf("failed to fetch") !== -1 || low.indexOf("network") !== -1 || low.indexOf("err_internet") !== -1 || low.indexOf("offline") !== -1) {
      return "네트워크 오류";
    }
    return raw.slice(0, 80) || "알 수 없는 오류";
  }

  function schedulePendingSaveRetryV150(payload, reasonMsg, isRetryable) {
    pendingSaveV150 = Boolean(isRetryable);
    pendingSavePayloadV150 = isRetryable ? payload : null;
    if (isRetryable) {
      pendingSaveAttemptsV150 = Math.min(8, pendingSaveAttemptsV150 + 1);
      const delayMs = Math.min(120000, 5000 * Math.pow(2, Math.max(0, pendingSaveAttemptsV150 - 1)));
      nextRetryAtMsV150 = Date.now() + delayMs;
    } else {
      pendingSaveAttemptsV150 = 0;
      nextRetryAtMsV150 = 0;
    }
    lastSaveStatusV129 = { ok: false, msg: reasonMsg, at: Date.now(), pending: pendingSaveV150, attempts: pendingSaveAttemptsV150 };
  }

  function markSaveOkV150() {
    pendingSaveV150 = false;
    pendingSavePayloadV150 = null;
    pendingSaveAttemptsV150 = 0;
    nextRetryAtMsV150 = 0;
    lastSaveStatusV129 = { ok: true, msg: "", at: Date.now(), pending: false, attempts: 0 };
  }

  function isAuthFailureV150(errOrRes) {
    const raw = String((errOrRes && (errOrRes.error || errOrRes.detail || errOrRes.message)) || errOrRes || "").toLowerCase();
    return raw.indexOf("invalid_pin") !== -1 || raw.indexOf("auth_required") !== -1 || raw.indexOf("unauthorized") !== -1;
  }

  function flushPendingSaveV150() {
    if (!pendingSaveV150 || !pendingSavePayloadV150 || pendingSaveInflightV150) return Promise.resolve({ ok: false, skipped: true });
    if (typeof navigator !== "undefined" && navigator.onLine === false) return Promise.resolve({ ok: false, skipped: true, reason: "OFFLINE" });
    if (Date.now() < nextRetryAtMsV150) return Promise.resolve({ ok: false, skipped: true, reason: "BACKOFF" });
    pendingSaveInflightV150 = true;
    const payload = pendingSavePayloadV150;
    return callRpc("save_bnbc_mma_account", payload).then(function (res) {
      if (res && res.ok === false) {
        const msg = classifySyncErrorV150(res);
        schedulePendingSaveRetryV150(payload, msg, !isAuthFailureV150(res));
        updateSyncStatusFromCacheV122(syncStatusV122.ok, syncStatusV122.errorMsg);
        if (mountedHandle && typeof mountedHandle.render === "function") { try { mountedHandle.render(); } catch (eR) {} }
        return { ok: false, error: msg };
      }
      markSaveOkV150();
      const user = getCurrentUser();
      if (user && user.userId && payload.p_account_json) {
        if (!cachedHubAccounts) cachedHubAccounts = {};
        cachedHubAccounts[user.userId] = payload.p_account_json;
        saveLastGoodHubV133(cachedHubAccounts);
      }
      updateSyncStatusFromCacheV122(syncStatusV122.ok, syncStatusV122.errorMsg);
      if (mountedHandle && typeof mountedHandle.render === "function") { try { mountedHandle.render(); } catch (eR) {} }
      return { ok: true };
    }).catch(function (err) {
      const msg = classifySyncErrorV150(err);
      schedulePendingSaveRetryV150(payload, msg, true);
      updateSyncStatusFromCacheV122(syncStatusV122.ok, syncStatusV122.errorMsg);
      if (mountedHandle && typeof mountedHandle.render === "function") { try { mountedHandle.render(); } catch (eR) {} }
      return { ok: false, error: msg };
    }).finally(function () {
      pendingSaveInflightV150 = false;
    });
  }
  let manualImportedAccountsV133 = loadManualImportedAccountsV133();
  let lastSyncErrorV133 = "";

  function loadLastGoodHubV133() {
    try {
      if (typeof localStorage === "undefined") return null;
      const raw = localStorage.getItem(LAST_GOOD_HUB_KEY_V133);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === "object") ? parsed : null;
    } catch (e) { return null; }
  }
  function saveLastGoodHubV133(hubMap) {
    try {
      if (typeof localStorage === "undefined" || !hubMap || typeof hubMap !== "object") return;
      localStorage.setItem(LAST_GOOD_HUB_KEY_V133, JSON.stringify(hubMap));
    } catch (e) {}
  }
  function loadManualImportedAccountsV133() {
    try {
      if (typeof localStorage === "undefined") return {};
      const raw = localStorage.getItem(MANUAL_CODES_KEY_V133);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === "object") ? parsed : {};
    } catch (e) { return {}; }
  }
  function saveManualImportedAccountsV133() {
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(MANUAL_CODES_KEY_V133, JSON.stringify(manualImportedAccountsV133 || {}));
    } catch (e) {}
  }
  function isPendingEmptyV133(acc) {
    return !acc || (!!acc.isPendingJoin && countActiveFightersV125(acc) === 0);
  }
  function parseTsV133(val) {
    if (!val) return 0;
    const t = Date.parse(String(val));
    return isNaN(t) ? 0 : t;
  }
  function normKeyV150(val) {
    const s = String(val || "").replace(/[\s_]+/g, " ").trim().toLowerCase();
    return (typeof s.normalize === "function") ? s.normalize("NFC") : s;
  }
  function findAccountKeyInMapV133(map, uid, nickname) {
    if (!map || typeof map !== "object") return null;
    const uidLow = normKeyV150(uid);
    const nickLow = normKeyV150(nickname);
    if (uid && map[uid]) return uid;
    if (nickname && map[nickname]) return nickname;
    return Object.keys(map).find(function (k) {
      const row = map[k];
      const kLow = normKeyV150(k);
      const rNick = row ? normKeyV150(row.nickname) : "";
      const rUid = row ? normKeyV150(row.memberId || row.userId) : "";
      return (uidLow && (kLow === uidLow || rUid === uidLow)) || (nickLow && (kLow === nickLow || rNick === nickLow));
    }) || null;
  }
  function stripSecretsV133(obj) {
    if (!obj || typeof obj !== "object") return obj;
    const out = Object.assign({}, obj);
    delete out.pin; delete out.password; delete out.pinHash; delete out.pin_hash;
    delete out.authToken; delete out.token; delete out.secret;
    return out;
  }
  function fnv1aHexV133(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }
  function utf8ToBase64UrlV133(str) {
    let b64 = "";
    if (typeof Buffer !== "undefined") {
      b64 = Buffer.from(str, "utf8").toString("base64");
    } else {
      const bytes = new TextEncoder().encode(str);
      let bin = "";
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      b64 = btoa(bin);
    }
    return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }
  function base64UrlToUtf8V133(b64u) {
    let b64 = String(b64u || "").replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    if (typeof Buffer !== "undefined") {
      return Buffer.from(b64, "base64").toString("utf8");
    }
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function exportRosterCodeV133(accountObj) {
    const user = getCurrentUser();
    const src = accountObj || (cachedHubAccounts && cachedHubAccounts[user.userId]) || null;
    if (!src) return { ok: false, error: "내보낼 로스터 데이터가 없습니다." };
    const clean = stripSecretsV133(src);
    const rosterObj = (clean.roster && !Array.isArray(clean.roster))
      ? { LIGHT: Array.isArray(clean.roster.LIGHT) ? clean.roster.LIGHT : [], HEAVY: Array.isArray(clean.roster.HEAVY) ? clean.roster.HEAVY : [] }
      : { LIGHT: [], HEAVY: [] };
    const payload = {
      v: 1,
      memberId: String(clean.memberId || clean.userId || user.userId || user.nickname || "").trim(),
      nickname: String(clean.nickname || user.nickname || clean.userId || "").trim(),
      gymName: String(clean.gymName || user.displayName || ((clean.nickname || "관장") + " 짐")).trim(),
      roster: rosterObj,
      eloByWeight: {
        LIGHT: Number((clean.eloByWeight && clean.eloByWeight.LIGHT) || 1000),
        HEAVY: Number((clean.eloByWeight && clean.eloByWeight.HEAVY) || 1000)
      },
      hallOfFame: Array.isArray(clean.hallOfFame) ? clean.hallOfFame : [],
      exportedAt: new Date().toISOString()
    };
    if (!payload.memberId) return { ok: false, error: "memberId가 비어 있습니다." };
    const jsonStr = JSON.stringify(payload);
    const encoded = utf8ToBase64UrlV133(jsonStr);
    const cksum = fnv1aHexV133(encoded);
    return { ok: true, code: ROSTER_CODE_PREFIX_V133 + encoded + "." + cksum, fighterCount: countActiveFightersV125(payload), payload: payload };
  }
  function importRosterCodesV133(rawText) {
    const text = String(rawText || "").trim();
    if (!text) return { ok: false, imported: 0, skipped: 0, errors: ["입력된 코드가 없습니다."] };
    const tokens = text.split(/\s+/).filter(Boolean);
    let imported = 0, skipped = 0;
    const errors = [];
    tokens.forEach(function (tok) {
      if (tok.indexOf(ROSTER_CODE_PREFIX_V133) !== 0) {
        skipped++; errors.push("접두어 불일치(BNBC1: 필요)"); return;
      }
      const body = tok.slice(ROSTER_CODE_PREFIX_V133.length);
      const dotIdx = body.lastIndexOf(".");
      if (dotIdx <= 0) {
        skipped++; errors.push("체크섬 누락"); return;
      }
      const encoded = body.slice(0, dotIdx);
      const cksum = body.slice(dotIdx + 1).toLowerCase();
      if (fnv1aHexV133(encoded) !== cksum) {
        skipped++; errors.push("체크섬 불일치(코드 손상·위변조)"); return;
      }
      let parsed = null;
      try { parsed = JSON.parse(base64UrlToUtf8V133(encoded)); } catch (e) { parsed = null; }
      if (!parsed || typeof parsed !== "object" || !parsed.memberId || !parsed.roster) {
        skipped++; errors.push("JSON 구조 오류"); return;
      }
      const clean = stripSecretsV133(parsed);
      clean.userId = clean.memberId;
      clean.isPendingJoin = false;
      clean.isManualCodeImportV133 = true;
      clean.updatedAt = clean.exportedAt || new Date().toISOString();
      const existKey = findAccountKeyInMapV133(manualImportedAccountsV133, clean.memberId, clean.nickname);
      if (existKey) {
        const prevTs = parseTsV133(manualImportedAccountsV133[existKey].exportedAt || manualImportedAccountsV133[existKey].updatedAt);
        const nextTs = parseTsV133(clean.exportedAt || clean.updatedAt);
        if (nextTs > 0 && prevTs > 0 && nextTs < prevTs) {
          skipped++; return;
        }
        manualImportedAccountsV133[existKey] = clean;
      } else {
        manualImportedAccountsV133[clean.memberId] = clean;
      }
      imported++;
    });
    if (imported > 0) {
      saveManualImportedAccountsV133();
      updateSyncStatusFromCacheV122(syncStatusV122.ok, syncStatusV122.errorMsg);
      if (mountedHandle && typeof mountedHandle.render === "function") {
        try { mountedHandle.render(); } catch (eR) {}
      }
    }
    return { ok: imported > 0, imported: imported, skipped: skipped, errors: errors };
  }
  function getMergedHubAccountsV133() {
    const out = {};
    const base = cachedHubAccounts || loadLastGoodHubV133() || {};
    Object.keys(base).forEach(function (k) {
      const row = base[k];
      if (!row || isGuestGymName(row.gymName || k)) return;
      if (row.isAiRookie || row.isNpc || /^rival_|^ai_|^npc_|^guest_/i.test(k)) return;
      out[k] = row;
    });
    Object.keys(manualImportedAccountsV133 || {}).forEach(function (k) {
      const mRow = manualImportedAccountsV133[k];
      if (!mRow) return;
      const existKey = findAccountKeyInMapV133(out, mRow.memberId || k, mRow.nickname);
      if (!existKey) {
        out[k] = mRow;
        return;
      }
      const sRow = out[existKey];
      const sCnt = countActiveFightersV125(sRow);
      const mCnt = countActiveFightersV125(mRow);
      if (isPendingEmptyV133(sRow) || (sCnt === 0 && mCnt > 0)) {
        out[existKey] = mRow;
      } else if (mCnt > 0 && parseTsV133(mRow.exportedAt || mRow.updatedAt) > parseTsV133(sRow.updatedAt || sRow.exportedAt)) {
        out[existKey] = mRow;
      }
    });
    return out;
  }
  function isTransientSaveErrorV133(err) {
    if (!err) return false;
    const msg = String(err.message || err || "").toLowerCase();
    return err.code === "57014" || msg.indexOf("timeout") !== -1 || msg.indexOf("failed to fetch") !== -1 || msg.indexOf("network") !== -1;
  }
  function callSaveWithRetryV133(payload) {
    return callRpc("save_bnbc_mma_account", payload).catch(function (err) {
      if (!isTransientSaveErrorV133(err)) throw err;
      return new Promise(function (resolve) { setTimeout(resolve, 1500); }).then(function () {
        return callRpc("save_bnbc_mma_account", payload);
      });
    });
  }
  function buildDiagnosticsReportV133() {
    const user = getCurrentUser();
    const merged = getMergedHubAccountsV133();
    let uCnt = 0, fCnt = 0;
    Object.keys(merged).forEach(function (k) {
      uCnt += 1;
      fCnt += countActiveFightersV125(merged[k]);
    });
    return JSON.stringify({
      version: (typeof root !== "undefined" && root.BNBC_VERSION) || BRIDGE_VERSION_V133,
      timestamp: new Date().toISOString(),
      nickname: user.isAuthenticated ? user.nickname : "게스트",
      pin: user.isAuthenticated ? "****" : "",
      lastSyncStatus: {
        ok: syncStatusV122.ok,
        lastSyncAt: syncStatusV122.lastSyncAt,
        errorMsg: syncStatusV122.errorMsg || ""
      },
      lastSaveStatus: {
        ok: lastSaveStatusV129.ok,
        msg: lastSaveStatusV129.msg || "",
        at: lastSaveStatusV129.at || 0
      },
      hubAccountCount: uCnt,
      hubFighterCount: fCnt,
      manualCodeCount: Object.keys(manualImportedAccountsV133 || {}).length,
      lastError: lastSaveStatusV129.msg || lastSyncErrorV133 || syncStatusV122.errorMsg || ""
    }, null, 2);
  }
  const entryRegisteredV125 = Object.create(null);
  let syncInflightPromiseV127 = null;
  let _lastSeedGuardPromptV172 = "";
  function getActiveFighterIdSetV172(acc) {
    const ids = new Set();
    if (!acc || !acc.roster) return ids;
    const addArr = function (arr) {
      if (!Array.isArray(arr)) return;
      arr.forEach(function (f) {
        if (f && f.id && !f.isRetired && !f.isReleased) ids.add(String(f.id));
      });
    };
    if (Array.isArray(acc.roster)) addArr(acc.roster);
    else {
      addArr(acc.roster.LIGHT);
      addArr(acc.roster.HEAVY);
    }
    return ids;
  }

  // ===== v173: 10인 실시간 공유 BB LIVE 카드·결과 RPC (SQL 미실행 시 조용히 폴백) =====
  let _cachedLiveCardV173 = null;
  function getBbLiveCardV173(weekKey) {
    if (!weekKey) return Promise.resolve(null);
    return callRpc("get_bnbc_mma_live_card", { p_week_key: String(weekKey) })
      .then(function (res) {
        if (res && res.ok && res.found) {
          _cachedLiveCardV173 = res;
          return res;
        }
        return null;
      })
      .catch(function () { return null; });
  }
  function upsertBbLiveCardV173(weekKey, cardJson) {
    if (!weekKey || !cardJson) return Promise.resolve(null);
    return callRpc("upsert_bnbc_mma_live_card", { p_week_key: String(weekKey), p_card_json: cardJson })
      .then(function (res) {
        if (res && res.ok) {
          _cachedLiveCardV173 = res;
          return res;
        }
        return null;
      })
      .catch(function () { return null; });
  }
  function saveBbLiveResultV173(weekKey, boutId, resultJson) {
    if (!weekKey || !boutId || !resultJson) return Promise.resolve(null);
    return callRpc("save_bnbc_mma_live_result", { p_week_key: String(weekKey), p_bout_id: String(boutId), p_result_json: resultJson })
      .catch(function () { return null; });
  }

  // ===== v174: 실시간 PvP BB 스파링 초대·수락 방 RPC (SQL 미실행 시 조용히 폴백) =====
  let _cachedSparringRoomsV174 = [];
  function createSparringInviteV174(payload) {
    if (!payload) return Promise.resolve({ ok: false, fallback: true });
    const user = getCurrentUser();
    const roomId = String(payload.roomId || ("SPAR_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7).toUpperCase()));
    const hostNick = String(payload.challengerNick || payload.hostNick || (user && user.nickname) || payload.hostId || "");
    const hostPin = String(payload.challengerPin || payload.hostPin || (user && user.pin) || "");
    const oppNick = String(payload.opponentNick || payload.guestNick || payload.guestId || "");
    return callRpc("create_bnbc_sparring_invite", {
      p_room_id: roomId,
      p_week_key: String(payload.weekKey || ""),
      p_challenger_id: String(payload.challengerId || payload.hostId || ""),
      p_challenger_nick: hostNick,
      p_challenger_pin: hostPin,
      p_opponent_id: String(payload.opponentId || payload.guestId || ""),
      p_opponent_nick: oppNick,
      p_weight_class: String(payload.weightClass || "LIGHT"),
      p_challenger_fighter: payload.challengerFighter || (payload.payloadJson && payload.payloadJson.challengerFighter) || {},
      p_opponent_fighter: payload.opponentFighter || (payload.payloadJson && payload.payloadJson.opponentFighter) || {},
      p_match_seed: String(payload.matchSeed || "")
    }).then(function (res) {
      if (res && res.ok) return Object.assign({}, res, { roomId: roomId });
      return { ok: false, fallback: false, error: (res && (res.error || res.message)) || "RPC_REJECTED", raw: res };
    }).catch(function (err) {
      return {
        ok: false,
        fallback: false,
        status: err && err.status,
        code: err && err.code,
        error: (err && err.message) || "NETWORK_ERROR"
      };
    });
  }
  function listSparringRoomsV174(memberId) {
    const user = getCurrentUser();
    const nick = String(memberId || (user && user.nickname) || "");
    if (!nick) return Promise.resolve([]);
    return callRpc("list_bnbc_sparring_rooms", { p_nickname: nick })
      .then(function (res) {
        if (res && res.ok && Array.isArray(res.rooms)) {
          _cachedSparringRoomsV174 = res.rooms;
          return res.rooms;
        }
        return [];
      }).catch(function () { return []; });
  }
  function respondSparringInviteV174(roomId, guestId, guestPin, acceptOrAction, startedAtMs) {
    if (!roomId || !guestId) return Promise.resolve({ ok: false, error: "MISSING_ROOM_OR_USER" });
    const user = getCurrentUser();
    const nick = String(guestId || (user && user.nickname) || "");
    const pin = String(guestPin || (user && user.pin) || "");
    const pAction = (typeof acceptOrAction === "string" && (acceptOrAction === "accept" || acceptOrAction === "decline" || acceptOrAction === "cancel"))
      ? acceptOrAction
      : (acceptOrAction ? "accept" : "decline");
    return callRpc("respond_bnbc_sparring_invite", {
      p_room_id: String(roomId),
      p_nickname: nick,
      p_pin: pin,
      p_action: pAction
    }).then(function (res) {
      if (res && res.ok) return res;
      return { ok: false, error: (res && (res.error || res.message)) || "RPC_REJECTED", raw: res };
    }).catch(function (err) {
      return { ok: false, status: err && err.status, code: err && err.code, error: (err && err.message) || "NETWORK_ERROR" };
    });
  }
  function finishSparringRoomV174(roomId, memberId, memberPin, resultJson) {
    if (!roomId || !resultJson) return Promise.resolve({ ok: false, fallback: true });
    return callRpc("finish_bnbc_sparring_room", {
      p_room_id: String(roomId),
      p_result_json: resultJson
    }).then(function (res) {
      return (res && res.ok) ? res : { ok: false, fallback: true, raw: res };
    }).catch(function () { return { ok: false, fallback: true }; });
  }

  function checkRosterSeedMismatchV172(localAcc, serverAcc) {
    if (!serverAcc || isPendingEmptyV133(serverAcc)) {
      return { blocked: false, reason: "NO_SERVER_ROSTER", overlap: 0, localCount: 0, serverCount: 0, localSig: "", serverSig: "" };
    }
    const localIds = getActiveFighterIdSetV172(localAcc);
    const serverIds = getActiveFighterIdSetV172(serverAcc);
    if (serverIds.size === 0 || localIds.size === 0) {
      return { blocked: false, reason: "EMPTY_SIDE", overlap: 0, localCount: localIds.size, serverCount: serverIds.size, localSig: "", serverSig: "" };
    }
    let overlap = 0;
    localIds.forEach(function (id) { if (serverIds.has(id)) overlap += 1; });
    const localSig = Array.from(localIds).sort().join(",");
    const serverSig = Array.from(serverIds).sort().join(",");
    return {
      blocked: overlap === 0,
      reason: overlap === 0 ? "ZERO_OVERLAP" : "OK",
      overlap: overlap,
      localCount: localIds.size,
      serverCount: serverIds.size,
      localSig: localSig,
      serverSig: serverSig
    };
  }

  function countActiveFightersV125(acc) {
    if (!acc || !acc.roster) return 0;
    const isAlive = function (f) { return f && !f.isRetired && !f.isAiSparring; };
    if (Array.isArray(acc.roster)) return acc.roster.filter(isAlive).length;
    const l = Array.isArray(acc.roster.LIGHT) ? acc.roster.LIGHT.filter(isAlive).length : 0;
    const h = Array.isArray(acc.roster.HEAVY) ? acc.roster.HEAVY.filter(isAlive).length : 0;
    return l + h;
  }
  function updateSyncStatusFromCacheV122(ok, errMsg) {
    if (errMsg) lastSyncErrorV133 = String(errMsg);
    const merged = getMergedHubAccountsV133();
    let uCnt = 0, fCnt = 0;
    Object.entries(merged).forEach(function ([uid, acc]) {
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
      manualCodeCount: Object.keys(manualImportedAccountsV133 || {}).length,
      usingFallbackCache: !ok && uCnt > 0,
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

  // v165: 주간 격투 퀴즈 미션 서버 DB 검증 캐시 (절대 로컬 추측 금지)
  let cachedWeeklyQuizProgressV161 = {
    ok: false,
    state: "idle",
    weekKey: "",
    plays: 0,
    questionsAnswered: 0,
    part1Ready: false,
    part2Ready: false,
    checkedAt: 0,
    source: "",
    error: ""
  };
  let quizProgressInflightV161 = null;

  function normalizeNickKeyV161(nick) {
    let s = String(nick || "");
    if (typeof s.normalize === "function") {
      try { s = s.normalize("NFC"); } catch (e) {}
    }
    return s.replace(/[\u200B-\u200D\uFEFF]/g, "").toLowerCase().replace(/[\s_]+/g, "").trim();
  }

  function fetchWeeklyQuizProgressV161(force) {
    const user = getCurrentUser();
    const { currentWeekKey } = getKstWeekKeys();
    const nick = String((user && (user.nickname || user.displayName)) || "").trim();
    if (!user || !user.isAuthenticated || !nick || isGuestGymName(nick)) {
      cachedWeeklyQuizProgressV161 = {
        ok: false,
        state: "error",
        weekKey: currentWeekKey,
        plays: 0,
        questionsAnswered: 0,
        part1Ready: false,
        part2Ready: false,
        checkedAt: Date.now(),
        source: "auth",
        error: "PIN 로그인 필요"
      };
      return Promise.resolve(Object.assign({}, cachedWeeklyQuizProgressV161));
    }

    if (
      !force &&
      cachedWeeklyQuizProgressV161.state === "ok" &&
      cachedWeeklyQuizProgressV161.weekKey === currentWeekKey &&
      (Date.now() - cachedWeeklyQuizProgressV161.checkedAt) < 30000
    ) {
      return Promise.resolve(Object.assign({}, cachedWeeklyQuizProgressV161));
    }

    if (quizProgressInflightV161) return quizProgressInflightV161;

    cachedWeeklyQuizProgressV161 = Object.assign({}, cachedWeeklyQuizProgressV161, {
      state: "loading",
      weekKey: currentWeekKey,
      error: ""
    });

    const userNorm = normalizeNickKeyV161(nick);
    const applyOk = function (plays, answered, source) {
      const p = Math.max(0, Number(plays || 0));
      const a = Math.max(0, Number(answered || 0));
      cachedWeeklyQuizProgressV161 = {
        ok: true,
        state: "ok",
        weekKey: currentWeekKey,
        plays: p,
        questionsAnswered: a,
        part1Ready: a >= 3,
        part2Ready: a >= 10,
        checkedAt: Date.now(),
        source: source || "bnbc_quiz_scores",
        error: ""
      };
      if (mountedHandle && typeof mountedHandle.render === "function") {
        try { mountedHandle.render(); } catch (eR) {}
      }
      return Object.assign({}, cachedWeeklyQuizProgressV161);
    };

    const applyErr = function (err) {
      cachedWeeklyQuizProgressV161 = {
        ok: false,
        state: "error",
        weekKey: currentWeekKey,
        plays: 0,
        questionsAnswered: 0,
        part1Ready: false,
        part2Ready: false,
        checkedAt: Date.now(),
        source: "error",
        error: (err && err.message) ? String(err.message) : "DB 재연동 필요"
      };
      if (mountedHandle && typeof mountedHandle.render === "function") {
        try { mountedHandle.render(); } catch (eR) {}
      }
      return Object.assign({}, cachedWeeklyQuizProgressV161);
    };

    quizProgressInflightV161 = callRpc("get_bnbc_mma_weekly_quiz_progress", {
      p_nickname: nick,
      p_pin: user.pin || null
    })
      .then(function (res) {
        if (res && res.ok === true) {
          return applyOk(res.plays, res.questions_answered, res.source || "get_bnbc_mma_weekly_quiz_progress");
        }
        return applyErr(new Error((res && (res.message || res.error)) || "DB 응답 오류"));
      })
      .catch(function (err) {
        // v165 RPC가 아직 Supabase에 미배포(404)된 경우 기존 주간 랭킹 RPC로 실제 DB 검증
        if (isMissingDbError(err)) {
          return callRpc("get_bnbc_quiz_ranking_weekly", { p_level: null, p_limit: 50 })
            .then(function (rows) {
              if (!Array.isArray(rows)) return applyErr(new Error("주간 랭킹 응답 형식 오류"));
              let totalPlays = 0;
              rows.forEach(function (r) {
                const rn = normalizeNickKeyV161(r && (r.nickname || r.nick));
                if (rn && rn === userNorm) {
                  totalPlays += Math.max(0, Number(r.plays || 0));
                }
              });
              // get_bnbc_quiz_ranking_weekly는 완료된 라운드(plays, 회당 20문항)를 반환
              return applyOk(totalPlays, totalPlays * 20, "get_bnbc_quiz_ranking_weekly");
            })
            .catch(applyErr);
        }
        return applyErr(err);
      })
      .finally(function () {
        quizProgressInflightV161 = null;
      });

    return quizProgressInflightV161;
  }

  root.__bnbcRefreshQuizMissionV161 = function (force) {
    return fetchWeeklyQuizProgressV161(Boolean(force));
  };

  // v165: 직전 주 LV.1~LV.5 퀴즈 1등 유지 보상 서버 DB 검증 캐시 (최소 기준 점수 상수화)
  const QUIZ_LEVEL_CHAMP_MIN_SCORES_V167 = {
    1: 18000,
    2: 23000,
    3: 26000,
    4: 38000,
    5: 55000
  };
  const QUIZ_LEVEL_CHAMP_MIN_SCORE_V162 = 18000;
  let cachedQuizLevelRewardsV162 = {
    ok: false,
    state: "idle",
    prevWeekKey: "",
    minScore: QUIZ_LEVEL_CHAMP_MIN_SCORE_V162,
    levels: [],
    checkedAt: 0,
    source: "",
    error: ""
  };
  let quizLevelRewardsInflightV162 = null;

  function fetchQuizLevelRewardsV162(force) {
    const user = getCurrentUser();
    const { lastClosedWeekKey } = getKstWeekKeys();
    const nick = String((user && (user.nickname || user.displayName)) || "").trim();
    if (!user || !user.isAuthenticated || !nick || isGuestGymName(nick)) {
      cachedQuizLevelRewardsV162 = {
        ok: false,
        state: "error",
        prevWeekKey: lastClosedWeekKey,
        minScore: QUIZ_LEVEL_CHAMP_MIN_SCORE_V162,
        levels: [],
        checkedAt: Date.now(),
        source: "auth",
        error: "PIN 로그인 필요"
      };
      return Promise.resolve(Object.assign({}, cachedQuizLevelRewardsV162));
    }

    if (
      !force &&
      cachedQuizLevelRewardsV162.state === "ok" &&
      cachedQuizLevelRewardsV162.prevWeekKey === lastClosedWeekKey &&
      (Date.now() - cachedQuizLevelRewardsV162.checkedAt) < 30000
    ) {
      return Promise.resolve(Object.assign({}, cachedQuizLevelRewardsV162));
    }

    if (quizLevelRewardsInflightV162) return quizLevelRewardsInflightV162;

    cachedQuizLevelRewardsV162 = Object.assign({}, cachedQuizLevelRewardsV162, {
      state: "loading",
      prevWeekKey: lastClosedWeekKey,
      error: ""
    });

    const userNorm = normalizeNickKeyV161(nick);
    const cashMap = { 1: 20, 2: 30, 3: 100, 4: 200, 5: 300 };

    const applyOk = function (prevKey, minSc, levels, source) {
      cachedQuizLevelRewardsV162 = {
        ok: true,
        state: "ok",
        prevWeekKey: prevKey || lastClosedWeekKey,
        minScore: Number(minSc != null ? minSc : QUIZ_LEVEL_CHAMP_MIN_SCORE_V162),
        levels: Array.isArray(levels) ? levels : [],
        checkedAt: Date.now(),
        source: source || "bnbc_quiz_scores",
        error: ""
      };
      if (mountedHandle && typeof mountedHandle.render === "function") {
        try { mountedHandle.render(); } catch (eR) {}
      }
      return Object.assign({}, cachedQuizLevelRewardsV162);
    };

    const applyErr = function (err) {
      cachedQuizLevelRewardsV162 = {
        ok: false,
        state: "error",
        prevWeekKey: lastClosedWeekKey,
        minScore: QUIZ_LEVEL_CHAMP_MIN_SCORE_V162,
        levels: [],
        checkedAt: Date.now(),
        source: "error",
        error: (err && err.message) ? String(err.message) : "DB 재연동 필요"
      };
      if (mountedHandle && typeof mountedHandle.render === "function") {
        try { mountedHandle.render(); } catch (eR) {}
      }
      return Object.assign({}, cachedQuizLevelRewardsV162);
    };

    quizLevelRewardsInflightV162 = callRpc("get_bnbc_mma_weekly_quiz_level_rewards", {
      p_nickname: nick,
      p_min_score: null
    })
      .then(function (res) {
        if (res && res.ok === true && Array.isArray(res.levels)) {
          return applyOk(res.prev_week_key, res.min_score, res.levels, res.source || "get_bnbc_mma_weekly_quiz_level_rewards");
        }
        return applyErr(new Error((res && (res.message || res.error)) || "DB 응답 오류"));
      })
      .catch(function (err) {
        if (isMissingDbError(err)) {
          return callRpc("get_bnbc_quiz_ranking_last_week", { p_level: null, p_limit: 200 })
            .then(function (rows) {
              if (!Array.isArray(rows)) return applyErr(new Error("직전 주 랭킹 응답 형식 오류"));
              const levels = [1, 2, 3, 4, 5].map(function (lv) {
                const lvRows = rows.filter(function (r) { return Number(r && r.level) === lv; });
                let topScore = 0;
                lvRows.forEach(function (r) {
                  const sc = Number(r.best_score || r.score || 0);
                  if (sc > topScore) topScore = sc;
                });
                const topRows = topScore > 0 ? lvRows.filter(function (r) { return Number(r.best_score || r.score || 0) === topScore; }) : [];
                let userBest = 0;
                lvRows.forEach(function (r) {
                  if (normalizeNickKeyV161(r.nickname || r.nick) === userNorm) {
                    const sc = Number(r.best_score || r.score || 0);
                    if (sc > userBest) userBest = sc;
                  }
                });
                const isFirst = userBest > 0 && userBest === topScore;
                return {
                  level: lv,
                  min_score: QUIZ_LEVEL_CHAMP_MIN_SCORES_V167[lv] || 18000,
                  top_score: topScore,
                  top_nickname: topRows.length ? topRows.map(function (r) { return String(r.nickname || r.nick || "익명"); }).join(", ") : null,
                  is_tied: topRows.length > 1,
                  user_best_score: userBest,
                  user_is_first: isFirst,
                  user_qualified: isFirst && userBest >= (QUIZ_LEVEL_CHAMP_MIN_SCORES_V167[lv] || 18000),
                  reward_tickets: 1,
                  reward_cash_man: cashMap[lv]
                };
              });
              return applyOk(lastClosedWeekKey, QUIZ_LEVEL_CHAMP_MIN_SCORE_V162, levels, "get_bnbc_quiz_ranking_last_week");
            })
            .catch(applyErr);
        }
        return applyErr(err);
      })
      .finally(function () {
        quizLevelRewardsInflightV162 = null;
      });

    return quizLevelRewardsInflightV162;
  }

  root.__bnbcRefreshQuizLevelRewardsV162 = function (force) {
    return fetchQuizLevelRewardsV162(Boolean(force));
  };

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
          .catch(function (e) { if (root.BNBC_CORE) root.BNBC_CORE.recordError('mma-bridge', e); });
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
      .catch(function (e) { if (root.BNBC_CORE) root.BNBC_CORE.recordError('mma-bridge', e); });

    const pQuizMission = fetchWeeklyQuizProgressV161(true);
    const pQuizLv = fetchQuizLevelRewardsV162(true);
    return Promise.all([pQuiz, pPred, pQuizMission, pQuizLv]);
  }

  /**
   * 다른 PIN 소유자 풀에서 체급군 호환 랜덤 매칭 (부족 시 AI 스파링 폴백)
   */
  function pickRandomOpponent(myWeightClass, myUserId, gachaEngine, movesDb, seed) {
    const wc = myWeightClass === "HEAVY" ? "HEAVY" : "LIGHT";
    const candidates = [];

    const oppPoolMapV133 = getMergedHubAccountsV133();
    if (oppPoolMapV133 && typeof oppPoolMapV133 === "object") {
      Object.entries(oppPoolMapV133).forEach(function ([uid, acc]) {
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

  // ===== v154: Cloud-First 완전 무손실 본인 계정 조회 헬퍼 =====
  // ===== v155: 웹 버전 = 모바일 버전 강제 (모바일 구 로컬 캐시 1회 폐기 & 웹/서버 정본 우선) =====
  let mobileSessionMutatedV155 = false;
  function isMobileClientV155() {
    try {
      if (root && root.__BNBC_FORCE_MOBILE_TEST === true) return true;
      if (root && root.__BNBC_FORCE_MOBILE_TEST === false) return false;
      const ua = (typeof navigator !== "undefined" && navigator && navigator.userAgent) ? String(navigator.userAgent) : "";
      if (/Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|Opera Mini|IEMobile/i.test(ua)) return true;
      const coarse = (root && typeof root.matchMedia === "function" && root.matchMedia("(pointer: coarse)").matches);
      const narrow = (root && typeof root.innerWidth === "number" && root.innerWidth <= 900);
      return Boolean(coarse && narrow);
    } catch (e) {
      return false;
    }
  }
  function getMobileWebWinsFlagKeyV155(user) {
    const raw = (user && (user.nickname || user.userId)) ? String(user.nickname || user.userId) : "";
    const norm = raw.trim().toLowerCase().replace(/[\s_]+/g, "");
    return "bnbc_mma_v155_web_wins_" + (norm || "guest");
  }
  function hasMobileWebWinsDoneV155(user) {
    try {
      if (typeof localStorage === "undefined") return false;
      return localStorage.getItem(getMobileWebWinsFlagKeyV155(user)) === "1";
    } catch (e) { return false; }
  }
  function setMobileWebWinsDoneV155(user) {
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(getMobileWebWinsFlagKeyV155(user), "1");
    } catch (e) {}
  }
  function purgeMobileMmaLocalCachesV155(user) {
    try {
      if (typeof localStorage === "undefined" || !user) return 0;
      const uidLow = String(user.userId || "").trim().toLowerCase();
      const nickLow = String(user.nickname || "").trim().toLowerCase().replace(/[\s_]+/g, "");
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;
        const kl = k.toLowerCase();
        const isMmaKey = kl.indexOf("bnbc_mma_v95_cache_") === 0 ||
          kl.indexOf("bnbc_mma_v104_store_") === 0 ||
          kl.indexOf("bnbc_mma_v100_bblive_reg_") === 0 ||
          kl.indexOf("bnbc_mma_v98_history_") === 0 ||
          kl.indexOf("bnbc_mma_v98_active_") === 0 ||
          kl.indexOf("bnbc_mma_v98_pulls_") === 0 ||
          kl === "bnbc_mma_hub_last_good_v133";
        if (!isMmaKey) continue;
        if (kl === "bnbc_mma_hub_last_good_v133" || (uidLow && kl.indexOf(uidLow) !== -1) || (nickLow && kl.replace(/[\s_]+/g, "").indexOf(nickLow) !== -1)) {
          toRemove.push(k);
        }
      }
      toRemove.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
      return toRemove.length;
    } catch (e) { return 0; }
  }

  function isDefaultStarterAccountV154(acc) {
    return Boolean(acc && acc.isDefaultStarter === true);
  }
  function parseAccUpdatedMsV154(acc, fallbackIso) {
    const raw = (acc && (acc.updatedAt || acc.updated_at)) || fallbackIso || "";
    const ms = raw ? Date.parse(raw) : 0;
    return Number.isFinite(ms) ? ms : 0;
  }
  function persistServerAccountToCacheV154(user, serverAcc, updatedAtIso) {
    try {
      if (typeof localStorage === "undefined" || !user || !user.userId || !serverAcc) return;
      const key = LOCAL_CACHE_PREFIX + user.userId;
      let storeObj = null;
      try {
        const raw = localStorage.getItem(key);
        storeObj = raw ? JSON.parse(raw) : null;
      } catch (e) { storeObj = null; }
      if (!storeObj || typeof storeObj !== "object") {
        storeObj = { currentUserId: user.userId, accounts: {} };
      }
      if (!storeObj.accounts || typeof storeObj.accounts !== "object") storeObj.accounts = {};
      const clean = stripSecretsV133(serverAcc);
      clean.userId = user.userId;
      clean.nickname = user.nickname;
      clean.isDefaultStarter = false;
      if (updatedAtIso) clean.updatedAt = updatedAtIso;
      storeObj.currentUserId = user.userId;
      storeObj.accounts[user.userId] = clean;
      localStorage.setItem(key, JSON.stringify(storeObj));
    } catch (e) {}
  }
  function fetchMyFullAccountFromCloudV154(user) {
    if (!user || !user.isAuthenticated || !user.pin || !user.nickname) {
      return Promise.resolve({ ok: false, error: "NOT_AUTHENTICATED" });
    }
    return callRpc("get_bnbc_mma_my_account", {
      p_nickname: user.nickname,
      p_pin: user.pin
    }).then(function (res) {
      if (res && res.ok === false) {
        return {
          ok: false,
          invalidPin: isPinAuthError(res.error || res.message || ""),
          error: String(res.error || res.message || "RPC_ERROR")
        };
      }
      if (res && res.ok === true && res.found === false) {
        return { ok: true, found: false, source: "my_account" };
      }
      if (res && res.ok === true && res.found === true && res.account_json && typeof res.account_json === "object") {
        return {
          ok: true,
          found: true,
          source: "my_account",
          account: res.account_json,
          updatedAt: res.updated_at || (res.account_json.updatedAt || "")
        };
      }
      return { ok: false, error: "INVALID_RESPONSE" };
    }).catch(function (err) {
      // v154 SQL 미적용(404) 시 get_bnbc_mma_hub 로 Cloud-First 폴백 조회
      if (isMissingDbError(err)) {
        return callRpc("get_bnbc_mma_hub", { p_nickname: user.nickname }).then(function (hub) {
          const accs = (hub && hub.accounts && typeof hub.accounts === "object") ? hub.accounts : {};
          const k = findAccountKeyInMapV133(accs, user.userId, user.nickname);
          const row = k ? accs[k] : null;
          if (!row || isPendingEmptyV133(row)) {
            return { ok: true, found: false, source: "hub_fallback" };
          }
          return {
            ok: true,
            found: true,
            source: "hub_fallback",
            account: row,
            updatedAt: row.updatedAt || row.updated_at || ""
          };
        }).catch(function (e2) {
          return { ok: false, error: (e2 && e2.message) || "NETWORK_ERROR" };
        });
      }
      return { ok: false, error: (err && err.message) || "NETWORK_ERROR" };
    });
  }

  function createAdapter() {
    return {
      getCurrentUser: getCurrentUser,
      requireAuth: requireAuth,
      isGuestGymName: isGuestGymName,
      clearGuestLocalStorage: clearGuestLocalStorage,
      getHubAccounts: function () { return getMergedHubAccountsV133(); },
      getSyncStatus: function () { return syncStatusV122; },
      exportRosterCode: exportRosterCodeV133,
      importRosterCodes: importRosterCodesV133,
      getDiagnosticsReport: buildDiagnosticsReportV133,
    getBbLiveCardV173: getBbLiveCardV173,
    upsertBbLiveCardV173: upsertBbLiveCardV173,
    saveBbLiveResultV173: saveBbLiveResultV173,
    getCachedBbLiveCardV173: function () { return _cachedLiveCardV173; },
    createSparringInviteV174: createSparringInviteV174,
    listSparringRoomsV174: listSparringRoomsV174,
    respondSparringInviteV174: respondSparringInviteV174,
    finishSparringRoomV174: finishSparringRoomV174,
    getCachedSparringRoomsV174: function () { return _cachedSparringRoomsV174.slice(); },
    checkRosterSeedMismatchV172: checkRosterSeedMismatchV172,
    auditAccountAnomalies: auditAccountAnomaliesV138,
    scanAllAccountsAnomalies: scanAllAccountsAnomaliesV138,
    recordAuditEvent: recordAuditEventV138,
    getAuditEvents: function () { return _v138AuditEvents.slice(); },
      pickRandomOpponent: pickRandomOpponent,

      markMobileSessionMutated: function () { mobileSessionMutatedV155 = true; },
      isMobileClient: isMobileClientV155,
      loadState: function (userId) {
        const user = getCurrentUser();
        const reqUid = String(userId || user.userId || "guest_preview").trim();
        if (!user.isAuthenticated) return null;
        if (reqUid.toLowerCase() !== String(user.userId || "").trim().toLowerCase()) return null;
        try {
          // v133: 대소문자·닉네임 차이로 기존 로컬 계정을 놓쳐 createDefaultStore로 리셋되는 버그 근본 수정
          const candidateKeys = [
            LOCAL_CACHE_PREFIX + user.userId,
            LOCAL_CACHE_PREFIX + String(user.userId || "").toLowerCase(),
            LOCAL_CACHE_PREFIX + String(user.nickname || "").trim(),
            LOCAL_CACHE_PREFIX + String(user.nickname || "").trim().toLowerCase()
          ];
          let raw = null;
          for (let i = 0; i < candidateKeys.length; i++) {
            if (!candidateKeys[i]) continue;
            const v = localStorage.getItem(candidateKeys[i]);
            if (v) { raw = v; break; }
          }
          if (!raw) return null;
          const parsed = JSON.parse(raw);
          if (!parsed || !parsed.accounts || !parsed.league) return null;
          const matchedAccKey = findAccountKeyInMapV133(parsed.accounts, user.userId, user.nickname);
          if (!matchedAccKey) return null;
          const myAcc = parsed.accounts[matchedAccKey];
          if (!myAcc) return null;
          // 표준 currentUserId 키로 정규화 (데이터 보존)
          if (matchedAccKey !== user.userId) {
            parsed.accounts[user.userId] = myAcc;
          }
          parsed.currentUserId = user.userId;
          myAcc.userId = user.userId;
          myAcc.nickname = user.nickname;
          if (isGuestGymName(myAcc.gymName)) {
            myAcc.gymName = user.displayName;
          }
          // v133: 이미 유효한 잔고가 있는 경우 epoch 누락만으로 cash=3000 강제 리셋하지 않음
          if (myAcc.cashResetEpoch !== CASH_RESET_EPOCH_V123 && typeof myAcc.cash !== "number") {
            myAcc.cash = CASH_RESET_AMOUNT_V123;
            myAcc.cashResetEpoch = CASH_RESET_EPOCH_V123;
          }
          try { localStorage.setItem(LOCAL_CACHE_PREFIX + user.userId, JSON.stringify(parsed)); } catch (e2) {}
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
        if (normKeyV150(storeObj.currentUserId) !== normKeyV150(user.userId)) {
          return;
        }
        try {
          localStorage.setItem(LOCAL_CACHE_PREFIX + user.userId, JSON.stringify(storeObj));
        } catch (e) {}

        // 로그인(PIN 인증) 완료된 정규 멤버만 Supabase 클라우드 영구 저장
        if (user.isAuthenticated && user.pin) {
          const myAccount = storeObj.accounts && storeObj.accounts[user.userId];
          if (myAccount) {
            // v133: 서버(비-pending 실계정)에 현역 선수가 있는데 로컬이 0명이면 절대 빈 로스터로 덮어쓰지 않음
            const cachedMeKey = findAccountKeyInMapV133(cachedHubAccounts, user.userId, user.nickname);
            const cachedMe = cachedMeKey ? cachedHubAccounts[cachedMeKey] : null;
            const localActiveCntV133 = countActiveFightersV125(myAccount);
            const serverActiveCntV133 = countActiveFightersV125(cachedMe);
            if (cachedMe && !isPendingEmptyV133(cachedMe) && serverActiveCntV133 > 0 && localActiveCntV133 === 0) {
              const msgGuard = "빈 로스터 보호됨: 서버 선수(" + serverActiveCntV133 + "명) 덮어쓰기를 차단했습니다.";
              lastSaveStatusV129 = { ok: false, msg: msgGuard, at: Date.now() };
              updateSyncStatusFromCacheV122(syncStatusV122.ok, syncStatusV122.errorMsg);
              console.warn("[BNBCMmaBridge]", msgGuard);
              return;
            }
            // v172: 다른 기기 구 로스터/다른 시드가 서버 정본을 무단 덮어쓰는 사고 차단 (교집합 0명)
            const seedGuardV172 = checkRosterSeedMismatchV172(myAccount, cachedMe);
            if (seedGuardV172.blocked) {
              const msgSeed = "로스터 시드 불일치 보호됨: 로컬(" + seedGuardV172.localCount + "명) vs 서버(" + seedGuardV172.serverCount + "명) 일치 0명";
              lastSaveStatusV129 = { ok: false, msg: msgSeed, at: Date.now() };
              updateSyncStatusFromCacheV122(syncStatusV122.ok, syncStatusV122.errorMsg);
              console.warn("[BNBCMmaBridge]", msgSeed);
              const promptKey = user.userId + "|" + seedGuardV172.serverSig + "|" + seedGuardV172.localSig;
              if (_lastSeedGuardPromptV172 !== promptKey && typeof confirm === "function") {
                _lastSeedGuardPromptV172 = promptKey;
                const wantRestore = confirm("서버 로스터와 구성이 완전히 다릅니다. 먼저 서버 복원(재연동)을 진행할까요?");
                if (wantRestore && typeof root.__bnbcMmaSyncAuthNow === "function") {
                  try { root.__bnbcMmaSyncAuthNow(true); } catch (eRestore) {}
                }
              }
              return;
            }
            if (cachedMe && !isPendingEmptyV133(cachedMe) && cachedMe.cashResetEpoch && cachedMe.cashResetEpoch !== myAccount.cashResetEpoch && typeof myAccount.cash !== "number") {
              myAccount.cash = Number(cachedMe.cash);
              myAccount.cashResetEpoch = cachedMe.cashResetEpoch;
              try { localStorage.setItem(LOCAL_CACHE_PREFIX + user.userId, JSON.stringify(storeObj)); } catch (e2) {}
            } else if (myAccount.cashResetEpoch !== CASH_RESET_EPOCH_V123 && typeof myAccount.cash !== "number") {
              myAccount.cash = CASH_RESET_AMOUNT_V123;
              myAccount.cashResetEpoch = CASH_RESET_EPOCH_V123;
              try { localStorage.setItem(LOCAL_CACHE_PREFIX + user.userId, JSON.stringify(storeObj)); } catch (e2) {}
            }
            // v126: 저장 직전 소유자 닉네임·체육관명·userId 정합성 보장
            myAccount.userId = user.userId;
            myAccount.nickname = user.nickname;
            myAccount.updatedAt = new Date().toISOString();
            if (!myAccount.gymName || isGuestGymName(myAccount.gymName)) {
              myAccount.gymName = user.displayName;
            }
            const savePayloadV150 = {
              p_nickname: user.nickname,
              p_pin: user.pin,
              p_account_json: stripSecretsV133(myAccount),
              p_week_key: storeObj.weekKey || ""
            };
            callSaveWithRetryV133(savePayloadV150).then(function (res) {
              if (res && res.ok === false) {
                const msg = classifySyncErrorV150(res);
                schedulePendingSaveRetryV150(savePayloadV150, msg, !isAuthFailureV150(res));
                updateSyncStatusFromCacheV122(syncStatusV122.ok, syncStatusV122.errorMsg);
                console.warn("[BNBCMmaBridge]", msg);
                if (mountedHandle && typeof mountedHandle.render === "function") {
                  try { mountedHandle.render(); } catch (eR) {}
                }
              } else {
                markSaveOkV150();
                if (!cachedHubAccounts) cachedHubAccounts = {};
                cachedHubAccounts[user.userId] = savePayloadV150.p_account_json;
                saveLastGoodHubV133(cachedHubAccounts);
                updateSyncStatusFromCacheV122(syncStatusV122.ok, syncStatusV122.errorMsg);
              }
            }).catch(function (err) {
              const msg = classifySyncErrorV150(err);
              schedulePendingSaveRetryV150(savePayloadV150, msg, !isMissingDbError(err));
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

      getWeeklyQuizProgress: function () {
        return Object.assign({}, cachedWeeklyQuizProgressV161);
      },

      refreshWeeklyQuizProgress: function (force) {
        return fetchWeeklyQuizProgressV161(Boolean(force));
      },

      getQuizLevelRewards: function () {
        return Object.assign({}, cachedQuizLevelRewardsV162);
      },

      refreshQuizLevelRewards: function (force) {
        return fetchQuizLevelRewardsV162(Boolean(force));
      },

      hasPendingSave: function () {
        return pendingSaveV150;
      },

      retryPendingSave: function () {
        nextRetryAtMsV150 = 0;
        return flushPendingSaveV150();
      },

      forceBidirectionalResync: function (storeObj) {
        if (resyncInflightV150) return resyncInflightV150;
        const user = getCurrentUser();
        let savedOk = null;
        let saveError = "";
        let syncedOk = false;
        let syncError = "";

        const stepSave = new Promise(function (resolve) {
          if (!user.isAuthenticated || !user.pin || isGuestGymName(user.displayName || user.nickname)) {
            savedOk = false;
            saveError = "PIN 로그인 필요";
            resolve();
            return;
          }
          const myAccount = storeObj && storeObj.accounts && (
            storeObj.accounts[user.userId]
            || storeObj.accounts[findAccountKeyInMapV133(storeObj.accounts, user.userId, user.nickname)]
          );
          if (!myAccount) {
            savedOk = false;
            saveError = "로컬 계정 정보 없음";
            resolve();
            return;
          }
          // v154 Cloud-First: 로컬이 스타터/빈 상태면 업로드 전에 무조건 서버 정본부터 내려받기!
          fetchMyFullAccountFromCloudV154(user).then(function (fullRes) {
            if (fullRes && fullRes.invalidPin) {
              savedOk = false;
              saveError = "PIN 불일치(재로그인 필요)";
              if (root.BNBC_AUTH && typeof root.BNBC_AUTH.markInvalid === "function") {
                root.BNBC_AUTH.markInvalid("PIN이 올바르지 않습니다. 다시 확인해 주세요.", true);
              }
              resolve();
              return;
            }
            if (!fullRes || !fullRes.ok) {
              savedOk = false;
              saveError = "서버 조회 실패 · 덮어쓰기 차단";
              resolve();
              return;
            }
            if (fullRes.found && fullRes.account) {
              const sAcc = fullRes.account;
              const sCnt = countActiveFightersV125(sAcc);
              const lCnt = countActiveFightersV125(myAccount);
              const sMs = parseAccUpdatedMsV154(sAcc, fullRes.updatedAt);
              const lMs = parseAccUpdatedMsV154(myAccount, "");
              const isMobResync = isMobileClientV155();
              const needMobPurge = isMobResync && !hasMobileWebWinsDoneV155(user);
              const mobReadOnlySync = isMobResync && !mobileSessionMutatedV155;
              if (needMobPurge || mobReadOnlySync || isDefaultStarterAccountV154(myAccount) || lCnt === 0 || (sCnt > 0 && sMs >= lMs)) {
                if (needMobPurge) {
                  purgeMobileMmaLocalCachesV155(user);
                  setMobileWebWinsDoneV155(user);
                }
                persistServerAccountToCacheV154(user, sAcc, fullRes.updatedAt);
                if (!cachedHubAccounts) cachedHubAccounts = {};
                cachedHubAccounts[user.userId] = sAcc;
                saveLastGoodHubV133(cachedHubAccounts);
                if (mountedHandle && typeof mountedHandle.applyCloudAccount === "function") {
                  mountedHandle.applyCloudAccount(sAcc, fullRes.updatedAt, needMobPurge ? "웹(서버) 정본 데이터로 모바일을 동기화했습니다." : "");
                }
                savedOk = true;
                markSaveOkV150();
                resolve();
                return;
              }
            }
            const cachedMeKey = findAccountKeyInMapV133(cachedHubAccounts, user.userId, user.nickname);
            const cachedMe = cachedMeKey ? cachedHubAccounts[cachedMeKey] : null;
            const localActiveCnt = countActiveFightersV125(myAccount);
            const serverActiveCnt = countActiveFightersV125(cachedMe);
            if (cachedMe && !isPendingEmptyV133(cachedMe) && serverActiveCnt > 0 && localActiveCnt === 0) {
              savedOk = false;
              saveError = "빈 로스터 보호됨(" + serverActiveCnt + "명)";
              resolve();
              return;
            }
            myAccount.isDefaultStarter = false;
          myAccount.userId = user.userId;
          myAccount.nickname = user.nickname;
          myAccount.updatedAt = new Date().toISOString();
          if (!myAccount.gymName || isGuestGymName(myAccount.gymName)) myAccount.gymName = user.displayName;
          const payload = {
            p_nickname: user.nickname,
            p_pin: user.pin,
            p_account_json: stripSecretsV133(myAccount),
            p_week_key: (storeObj && storeObj.weekKey) || ""
          };
          callRpc("save_bnbc_mma_account", payload).then(function (res) {
            if (res && res.ok === false) {
              savedOk = false;
              saveError = classifySyncErrorV150(res);
              schedulePendingSaveRetryV150(payload, saveError, !isAuthFailureV150(res));
            } else {
              savedOk = true;
              markSaveOkV150();
              if (!cachedHubAccounts) cachedHubAccounts = {};
              cachedHubAccounts[user.userId] = payload.p_account_json;
              saveLastGoodHubV133(cachedHubAccounts);
            }
            resolve();
          }).catch(function (err) {
            savedOk = false;
            saveError = classifySyncErrorV150(err);
            schedulePendingSaveRetryV150(payload, saveError, !isMissingDbError(err));
            resolve();
          });
          });
        });

        resyncInflightV150 = stepSave.then(function () {
          // Force bypass in-flight dedup & cooldown
          syncInflightPromiseV127 = null;
          return callRpc("get_bnbc_mma_hub", { p_nickname: user.isAuthenticated ? user.nickname : null })
            .then(function (hub) {
              if (hub && hub.accounts && typeof hub.accounts === "object") {
                const merged = Object.assign({}, cachedHubAccounts || loadLastGoodHubV133() || {});
                Object.keys(hub.accounts).forEach(function (k) {
                  const row = hub.accounts[k];
                  if (!row || isGuestGymName(row.gymName || k)) return;
                  if (row.isAiRookie || row.isNpc || /^rival_|^ai_|^npc_|^guest_/i.test(k)) return;
                  const existKey = findAccountKeyInMapV133(merged, row.memberId || k, row.nickname);
                  const prev = existKey ? merged[existKey] : null;
                  const prevCnt = countActiveFightersV125(prev);
                  const rowCnt = countActiveFightersV125(row);
                  if (prev && prevCnt > 0 && (isPendingEmptyV133(row) || rowCnt === 0)) return;
                  if (existKey && existKey !== k && !prev) delete merged[existKey];
                  merged[existKey || k] = row;
                });
                cachedHubAccounts = merged;
                saveLastGoodHubV133(merged);
                updateSyncStatusFromCacheV122(true, "");
                syncedOk = true;
              } else {
                updateSyncStatusFromCacheV122(true, "");
                syncedOk = true;
              }
            })
            .catch(function (err) {
              syncedOk = false;
              syncError = classifySyncErrorV150(err);
              updateSyncStatusFromCacheV122(false, syncError);
            });
        }).then(function () {
          if (mountedHandle && typeof mountedHandle.render === "function") {
            try { mountedHandle.render(); } catch (eR) {}
          }
          const ok = (savedOk === true || !user.isAuthenticated) && syncedOk === true;
          const parts = [];
          if (savedOk === false && saveError) parts.push("저장 실패: " + saveError);
          if (syncedOk === false && syncError) parts.push("조회 실패: " + syncError);
          const message = ok
            ? (user.isAuthenticated ? "저장+동기화 완료" : "동기화 완료 (비로그인 조회)")
            : (parts.join(" / ") || "연동 실패");
          return { ok, savedOk, syncedOk, saveError, syncError, message, hubCount: cachedHubAccounts ? Object.keys(cachedHubAccounts).length : 0 };
        }).finally(function () {
          resyncInflightV150 = null;
        });
        return resyncInflightV150;
      },

      syncFromCloud: function () {
        // v127: 동시 중복 허브 요청 방지 (in-flight 병합)
        if (syncInflightPromiseV127) return syncInflightPromiseV127;
        const user = getCurrentUser();
        syncInflightPromiseV127 = refreshBnbcRewardFeeds().then(function () {
          return callRpc("get_bnbc_mma_hub", { p_nickname: user.isAuthenticated ? user.nickname : null })
            .then(function (hub) {
              if (hub && hub.accounts && typeof hub.accounts === "object") {
                // v133: 비파괴 병합 — isPendingJoin: true / 0명 빈 서버 행이 기존 실계정 로스터를 절대 덮어쓰지 않음
                const merged = Object.assign({}, cachedHubAccounts || loadLastGoodHubV133() || {});
                Object.keys(hub.accounts).forEach(function (k) {
                  const row = hub.accounts[k];
                  if (!row || isGuestGymName(row.gymName || k)) return;
                  if (row.isAiRookie || row.isNpc || /^rival_|^ai_|^npc_|^guest_/i.test(k)) return;
                  const existKey = findAccountKeyInMapV133(merged, row.memberId || k, row.nickname);
                  const prev = existKey ? merged[existKey] : null;
                  const prevCnt = countActiveFightersV125(prev);
                  const rowCnt = countActiveFightersV125(row);
                  if (prev && prevCnt > 0 && (isPendingEmptyV133(row) || rowCnt === 0)) {
                    // 기존 실계정 보호: 빈/pending 서버 행 무시
                    return;
                  }
                  if (existKey && existKey !== k && !prev) delete merged[existKey];
                  merged[existKey || k] = row;
                });
                cachedHubAccounts = merged;
                saveLastGoodHubV133(merged);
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
              const msg = isMissingDbError(err) ? "SQL 미적용 (bnbc_mma_multiplayer_sync_v133.sql 실행 필요)" : ((err && err.message) || "네트워크 오류");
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
        if (mountedHandle && typeof mountedHandle.setCloudSyncStatus === "function") {
          try { mountedHandle.setCloudSyncStatus(true, ""); } catch (eS) {}
        }
        return fetchMyFullAccountFromCloudV154(user).then(function (fullRes) {
          if (fullRes && fullRes.invalidPin) {
            if (mountedHandle && typeof mountedHandle.setCloudSyncStatus === "function") {
              try { mountedHandle.setCloudSyncStatus(false, "PIN 불일치 — 다시 로그인해 주세요."); } catch (eS) {}
            }
            if (root.BNBC_AUTH && typeof root.BNBC_AUTH.markInvalid === "function") {
              root.BNBC_AUTH.markInvalid("PIN이 올바르지 않습니다. 다시 확인해 주세요.", true);
            }
            return { ok: false, error: "INVALID_PIN" };
          }
          if (!fullRes || !fullRes.ok) {
            const emsg = "서버 연결을 확인한 뒤 '재연동'을 눌러 주세요.";
            updateSyncStatusFromCacheV122(false, emsg);
            if (mountedHandle && typeof mountedHandle.setCloudSyncStatus === "function") {
              try { mountedHandle.setCloudSyncStatus(false, emsg); } catch (eS) {}
            }
            return { ok: false, error: (fullRes && fullRes.error) || "NETWORK_ERROR" };
          }

          // 로컬 후보 조회
          const localRaw = (function () {
            try {
              const keys = [
                LOCAL_CACHE_PREFIX + uid,
                LOCAL_CACHE_PREFIX + String(uid || "").toLowerCase(),
                LOCAL_CACHE_PREFIX + String(user.nickname || "").trim(),
                LOCAL_CACHE_PREFIX + String(user.nickname || "").trim().toLowerCase()
              ];
              for (let i = 0; i < keys.length; i++) {
                const raw = localStorage.getItem(keys[i]);
                if (!raw) continue;
                const parsed = JSON.parse(raw);
                if (!parsed || !parsed.accounts) continue;
                const mk = findAccountKeyInMapV133(parsed.accounts, uid, user.nickname);
                if (mk && parsed.accounts[mk]) return parsed.accounts[mk];
              }
              return null;
            } catch (e) { return null; }
          })();
          const localAcc = optionalAccountSnapshot || localRaw || null;
          const localCnt = countActiveFightersV125(localAcc);
          const localIsStarter = isDefaultStarterAccountV154(localAcc);

          // CASE A: 서버에 정본 계정이 있음 -> Cloud-First 무조건 우선 적용 (모바일 랜덤 스타터 폐기!)
          if (fullRes.found && fullRes.account) {
            const sAcc = fullRes.account;
            const sCnt = countActiveFightersV125(sAcc);
            const sMs = parseAccUpdatedMsV154(sAcc, fullRes.updatedAt);
            const lMs = parseAccUpdatedMsV154(localAcc, "");
            const isMob = isMobileClientV155();
            const firstMobileWebWins = isMob && !hasMobileWebWinsDoneV155(user);
            const mobileServerWins = isMob && !mobileSessionMutatedV155;
            const shouldUseServer = firstMobileWebWins || mobileServerWins || !localAcc || localIsStarter || localCnt === 0 || (sCnt > 0 && sMs >= lMs);

            if (shouldUseServer) {
              if (firstMobileWebWins) {
                purgeMobileMmaLocalCachesV155(user);
                setMobileWebWinsDoneV155(user);
              }
              persistServerAccountToCacheV154(user, sAcc, fullRes.updatedAt);
              if (!cachedHubAccounts) cachedHubAccounts = {};
              cachedHubAccounts[uid] = sAcc;
              saveLastGoodHubV133(cachedHubAccounts);
              entryRegisteredV125[uid] = true;
              updateSyncStatusFromCacheV122(true, "");
              const syncToast = firstMobileWebWins ? "웹(서버) 정본 데이터로 모바일을 동기화했습니다." : "";
              if (mountedHandle && typeof mountedHandle.applyCloudAccount === "function") {
                try { mountedHandle.applyCloudAccount(sAcc, fullRes.updatedAt, syncToast); } catch (eA) {}
              }
              return { ok: true, pulledFromCloud: true, mobileWebWinsApplied: firstMobileWebWins, source: fullRes.source, userId: uid };
            }

            // 로컬이 실제 플레이 변경분(non-starter)이고 서버보다 확실히 최신일 때만 업로드
            const pushAcc = stripSecretsV133(localAcc);
            pushAcc.userId = uid;
            pushAcc.nickname = user.nickname;
            pushAcc.isDefaultStarter = false;
            return callSaveWithRetryV133({
              p_nickname: user.nickname,
              p_pin: user.pin,
              p_account_json: pushAcc,
              p_week_key: ""
            }).then(function (res) {
              if (res && res.ok === false) {
                const errRaw = String(res.error || res.detail || res.message || "AUTH_REQUIRED");
                updateSyncStatusFromCacheV122(false, "저장 거부: " + errRaw);
                if (isPinAuthError(errRaw) && root.BNBC_AUTH && typeof root.BNBC_AUTH.markInvalid === "function") {
                  root.BNBC_AUTH.markInvalid("PIN이 올바르지 않습니다. 다시 확인해 주세요.", true);
                }
                return { ok: false, error: errRaw };
              }
              entryRegisteredV125[uid] = true;
              if (!cachedHubAccounts) cachedHubAccounts = {};
              cachedHubAccounts[uid] = pushAcc;
              saveLastGoodHubV133(cachedHubAccounts);
              updateSyncStatusFromCacheV122(true, "");
              if (mountedHandle && typeof mountedHandle.setCloudSyncStatus === "function") {
                try { mountedHandle.setCloudSyncStatus(false, ""); } catch (eS) {}
              }
              return { ok: true, pushedLocal: true, userId: uid };
            });
          }

          // CASE B: 서버에 진짜 없음(found: false, 최초 신규 유저) -> 현재 스타터 1회 업로드하여 전 기기 동일화
          if (!localAcc) {
            if (mountedHandle && typeof mountedHandle.setCloudSyncStatus === "function") {
              try { mountedHandle.setCloudSyncStatus(false, ""); } catch (eS) {}
            }
            return { ok: true, found: false, waitingForStarter: true, userId: uid };
          }
          const newAcc = stripSecretsV133(localAcc);
          newAcc.userId = uid;
          newAcc.nickname = user.nickname;
          newAcc.isDefaultStarter = false;
          newAcc.updatedAt = new Date().toISOString();
          if (!newAcc.gymName || isGuestGymName(newAcc.gymName)) {
            newAcc.gymName = user.displayName || (user.nickname + " 짐");
          }
          return callSaveWithRetryV133({
            p_nickname: user.nickname,
            p_pin: user.pin,
            p_account_json: newAcc,
            p_week_key: ""
          }).then(function (res) {
            if (res && res.ok === false) {
              const errRaw = String(res.error || res.detail || res.message || "AUTH_REQUIRED");
              updateSyncStatusFromCacheV122(false, "자동 등록 거부: " + errRaw);
              if (isPinAuthError(errRaw) && root.BNBC_AUTH && typeof root.BNBC_AUTH.markInvalid === "function") {
                root.BNBC_AUTH.markInvalid("PIN이 올바르지 않습니다. 다시 확인해 주세요.", true);
              }
              if (mountedHandle && typeof mountedHandle.setCloudSyncStatus === "function") {
                try { mountedHandle.setCloudSyncStatus(false, "자동 등록 거부: " + errRaw); } catch (eS) {}
              }
              return { ok: false, error: errRaw };
            }
            entryRegisteredV125[uid] = true;
            if (isMobileClientV155()) setMobileWebWinsDoneV155(user);
            persistServerAccountToCacheV154(user, newAcc, newAcc.updatedAt);
            if (!cachedHubAccounts) cachedHubAccounts = {};
            cachedHubAccounts[uid] = newAcc;
            saveLastGoodHubV133(cachedHubAccounts);
            updateSyncStatusFromCacheV122(true, "");
            if (mountedHandle && typeof mountedHandle.applyCloudAccount === "function") {
              try { mountedHandle.applyCloudAccount(newAcc, newAcc.updatedAt); } catch (eA) {}
            }
            return { ok: true, registered: true, userId: uid };
          });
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
    function pinKeyTagV152(p) { const s = String(p || ""); let h = 0; for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0; return s ? String(s.length) + "_" + (h >>> 0).toString(36) : "0"; }
    lastAuthKey = user.userId + ":" + (user.isAuthenticated ? "1" : "0") + ":" + pinKeyTagV152(user.pin);

    mountedHandle = root.MMAGymUI.mount(targetSel, adapter);
    if (user.isAuthenticated && user.pin && typeof adapter.ensurePinRegisteredOnEntry === "function") {
      adapter.ensurePinRegisteredOnEntry().then(function () { adapter.syncFromCloud(); });
    } else {
      adapter.syncFromCloud();
    }

    function syncAuthNow(force) {
      const cur = getCurrentUser();
      const key = cur.userId + ":" + (cur.isAuthenticated ? "1" : "0") + ":" + pinKeyTagV152(cur.pin);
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
    if (root.__bnbcMmaOnlineListenerV150) {
      try { root.removeEventListener("online", root.__bnbcMmaOnlineListenerV150); } catch (e) {}
    }
    root.__bnbcMmaOnlineListenerV150 = function () {
      if (pendingSaveV150) { nextRetryAtMsV150 = 0; flushPendingSaveV150(); }
      try { adapter.syncFromCloud(); } catch (e) {}
    };
    try { root.addEventListener("bnbc:auth-changed", root.__bnbcMmaAuthListener); } catch (e) {}
    try { root.addEventListener("storage", root.__bnbcMmaStorageListener); } catch (e) {}
    try { root.addEventListener("online", root.__bnbcMmaOnlineListenerV150); } catch (e) {}

    if (syncTimer) clearInterval(syncTimer);
    let lastBgCloudSyncAt = Date.now();
    syncTimer = setInterval(function () {
      if (document.hidden) return;
      syncAuthNow();
      if (pendingSaveV150) flushPendingSaveV150();
      const now = Date.now();
      if (now - lastBgCloudSyncAt >= 60000) {
        lastBgCloudSyncAt = now;
        try { adapter.syncFromCloud(); } catch (e) {}
      }
    }, 10000);

    return mountedHandle;
  }


  // ===== v138: 전 PIN 유저 어뷰징·이상 징후 자동 감지 (절대 자동 삭제/초기화/차단 금지, 로그 전용) =====
  var _v138AuditEvents = [];
  var _v138ValidGrades = { STREET: 1, LOCAL: 1, UNDERCARD: 1, MAINCARD: 1, TITLE: 1, BLACK: 1, LEGEND: 1 };
  var _v138CoreStats = ["STR", "POW", "SPD", "WR", "BJJ", "CRD", "CHN", "MNT"];

  function recordAuditEventV138(evt) {
    if (!evt) return;
    _v138AuditEvents.unshift({
      memberId: String(evt.memberId || "-"),
      nickname: String(evt.nickname || evt.memberId || "-"),
      severity: evt.severity || "INFO",
      ruleCode: String(evt.ruleCode || "ANOMALY"),
      detail: String(evt.detail || ""),
      createdAt: evt.createdAt || new Date().toISOString()
    });
    if (_v138AuditEvents.length > 200) _v138AuditEvents.length = 200;
  }

  function _collectRosterV138(acc) {
    var out = [];
    if (!acc || !acc.roster) return out;
    ["LIGHT", "HEAVY"].forEach(function (wc) {
      var arr = Array.isArray(acc.roster[wc]) ? acc.roster[wc] : [];
      arr.forEach(function (f) { if (f && typeof f === "object") out.push(f); });
    });
    return out;
  }

  function auditAccountAnomaliesV138(prevAcc, nextAcc, opts) {
    opts = opts || {};
    var findings = [];
    if (!nextAcc || typeof nextAcc !== "object") return findings;
    var memberId = String(nextAcc.memberId || nextAcc.userId || nextAcc.nickname || (prevAcc && prevAcc.memberId) || "UNKNOWN");
    var nickname = String(nextAcc.nickname || memberId);
    var nowIso = new Date().toISOString();
    function push(severity, ruleCode, detail) {
      findings.push({ memberId: memberId, nickname: nickname, severity: severity, ruleCode: ruleCode, detail: detail, createdAt: nowIso });
    }

    var cashNext = Number(nextAcc.cash);
    var ticketsNext = Number(nextAcc.tickets);
    if (nextAcc.cash !== undefined && !Number.isFinite(cashNext)) {
      push("HIGH", "CASH_NAN", "현금 값이 비정상(NaN/Infinity)입니다.");
    }
    if (nextAcc.tickets !== undefined && (!Number.isFinite(ticketsNext) || ticketsNext < 0)) {
      push("WARN", "TICKETS_INVALID", "티켓 수가 음수 또는 비정상 값입니다 (" + nextAcc.tickets + ").");
    }

    // Check pity range
    ["pityBlack", "pityMaincard", "pityCount"].forEach(function (pk) {
      if (nextAcc[pk] !== undefined && nextAcc[pk] !== null) {
        var pv = Number(nextAcc[pk]);
        if (!Number.isFinite(pv) || pv < 0 || pv > 200) {
          push("WARN", "PITY_OUT_OF_RANGE", pk + " 값이 0~200 범위를 벗어났습니다 (" + nextAcc[pk] + ").");
        }
      }
    });

    // HOF checks: duplicate IDs & legendBlackClaimedCount consistency
    var hof = Array.isArray(nextAcc.hallOfFame) ? nextAcc.hallOfFame : [];
    var hofSeen = {};
    var blackHofCount = 0;
    hof.forEach(function (hf) {
      if (!hf || typeof hf !== "object") return;
      var hid = String(hf.id || "");
      if (hid) {
        if (hofSeen[hid]) push("WARN", "HOF_DUPLICATE_ID", "명예의 전당 내 중복 파이터 ID 감지 (" + hid + ").");
        hofSeen[hid] = true;
      }
      var g = String(hf.effectiveGrade || hf.grade || "").toUpperCase();
      if (g === "BLACK") blackHofCount += 1;
    });
    var claimedSpent = Math.max(0, Number(nextAcc.legendBlackClaimedCount || 0));
    var maxAllowedSpent = Math.floor(blackHofCount / 5) * 5;
    if (claimedSpent > maxAllowedSpent) {
      push("HIGH", "LEGEND_CLAIM_MISMATCH", "블랙 헌액(" + blackHofCount + "명) 대비 레전드 교환 사용량(" + claimedSpent + "명) 불일치.");
    }

    // Roster stat/age/tier checks
    var nextFighters = _collectRosterV138(nextAcc);
    var nextLegendCount = 0;
    nextFighters.forEach(function (f) {
      var fname = String(f.name || f.id || "무명");
      var gCode = String(f.effectiveGrade || f.grade || "").toUpperCase();
      if (gCode && !_v138ValidGrades[gCode]) {
        push("HIGH", "TIER_TAMPER", fname + ": 알 수 없는 티어 값(" + gCode + ").");
      }
      if (gCode === "LEGEND") nextLegendCount += 1;
      var age = Number(f.age);
      if (Number.isFinite(age) && (age < 18 || age > 45)) {
        push("WARN", "AGE_OUT_OF_RANGE", fname + ": 현역 나이 범위(18~45세) 이탈 (" + age + "세).");
      }
      var stats = f.stats || f;
      var fPaV146 = Number(f.pa);
      var statMaxAllowedV146 = 100;
      if (Number.isFinite(fPaV146) && fPaV146 > 100) statMaxAllowedV146 = Math.min(120, fPaV146);
      else if (gCode === "LEGEND") statMaxAllowedV146 = 120;
      else if (gCode === "BLACK") statMaxAllowedV146 = 105;
      _v138CoreStats.forEach(function (sk) {
        if (stats && stats[sk] !== undefined) {
          var sv = Number(stats[sk]);
          if (!Number.isFinite(sv) || sv < 0 || sv > statMaxAllowedV146) {
            push("HIGH", "STAT_TAMPER", fname + ": 핵심 능력치 " + sk + " 범위(0~" + statMaxAllowedV146 + ") 이탈 (" + stats[sk] + ").");
          }
        }
      });
    });

    // Delta checks vs prevAcc
    if (prevAcc && typeof prevAcc === "object") {
      var cashPrev = Number(prevAcc.cash);
      var ticketsPrev = Number(prevAcc.tickets);
      var epochChanged = nextAcc.cashResetEpoch && prevAcc.cashResetEpoch !== nextAcc.cashResetEpoch;
      if (!epochChanged && Number.isFinite(cashPrev) && Number.isFinite(cashNext) && (cashNext - cashPrev) >= 1500) {
        push("WARN", "CASH_SPIKE", "단일 저장 현금 급증 (+" + (cashNext - cashPrev) + "만, " + cashPrev + "→" + cashNext + ").");
      }
      if (Number.isFinite(ticketsPrev) && Number.isFinite(ticketsNext) && (ticketsNext - ticketsPrev) >= 12) {
        push("WARN", "TICKETS_SPIKE", "단일 저장 티켓 급증 (+" + (ticketsNext - ticketsPrev) + "장, " + ticketsPrev + "→" + ticketsNext + ").");
      }

      // Same weekKey weeklyPullUsed decreased
      var prevWk = String(prevAcc.weekKey || "");
      var nextWk = String(nextAcc.weekKey || "");
      if (prevWk && nextWk && prevWk === nextWk) {
        var pu = Number(prevAcc.weeklyPullUsed || 0);
        var nu = Number(nextAcc.weeklyPullUsed || 0);
        if (nu < pu) {
          push("HIGH", "WEEKLY_QUOTA_ROLLBACK", "동일 주차(" + nextWk + ") 내 무료 뽑기 사용 횟수 감소 (" + pu + "→" + nu + ").");
        }
      }

      // Sudden >= 2 LEGEND fighters without sufficient BLACK HOF count
      var prevFighters = _collectRosterV138(prevAcc);
      var prevLegendCount = prevFighters.filter(function (f) { return String(f.effectiveGrade || f.grade || "").toUpperCase() === "LEGEND"; }).length;
      if ((nextLegendCount - prevLegendCount) >= 2 && Math.floor(blackHofCount / 5) < (nextLegendCount - prevLegendCount)) {
        push("HIGH", "LEGEND_SUDDEN_JUMP", "블랙 5명 HOF 조건 없이 레전드 +" + (nextLegendCount - prevLegendCount) + "명 급증.");
      }

      // ELO & W/L delta per fighter
      var prevMap = {};
      prevFighters.forEach(function (f) { if (f.id) prevMap[f.id] = f; });
      nextFighters.forEach(function (f) {
        var pf = f.id ? prevMap[f.id] : null;
        if (!pf) return;
        var fname = String(f.name || f.id);
        var eloDiff = Number(f.elo || 1000) - Number(pf.elo || 1000);
        if (Math.abs(eloDiff) >= 120) {
          push("WARN", "ELO_SPIKE", fname + ": 단일 저장 ELO 급변 (" + (eloDiff > 0 ? "+" : "") + eloDiff + ").");
        }
        var pw = Number(pf.wins || 0), nw = Number(f.wins || 0);
        var pl = Number(pf.losses || 0), nl = Number(f.losses || 0);
        if (nw < pw || nl < pl) {
          push("HIGH", "RECORD_DECREASE", fname + ": 전적 감소 감지 (" + pw + "승 " + pl + "패 → " + nw + "승 " + nl + "패).");
        } else if (((nw + nl) - (pw + pl)) >= 10) {
          push("WARN", "RECORD_SPIKE", fname + ": 단일 저장 경기 수 급증 (+" + ((nw + nl) - (pw + pl)) + "전).");
        }
      });
    } else if (nextLegendCount >= 2 && Math.floor(blackHofCount / 5) < 1) {
      push("INFO", "LEGEND_CHECK", "블랙 5명 HOF 기록 없이 레전드 " + nextLegendCount + "명 보유(가챠 획득 여부 확인 권장).");
    }

    if (opts.record) {
      findings.forEach(recordAuditEventV138);
    }
    return findings;
  }

  function scanAllAccountsAnomaliesV138(accountsMap) {
    var all = _v138AuditEvents.slice();
    if (accountsMap && typeof accountsMap === "object") {
      Object.keys(accountsMap).forEach(function (k) {
        var acc = accountsMap[k];
        if (!acc || acc.isPendingJoin) return;
        var found = auditAccountAnomaliesV138(null, acc, { record: false });
        found.forEach(function (x) { all.push(x); });
      });
    }
    return all;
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
    exportRosterCode: exportRosterCodeV133,
    importRosterCodes: importRosterCodesV133,
    getDiagnosticsReport: buildDiagnosticsReportV133,
    getBbLiveCardV173: getBbLiveCardV173,
    upsertBbLiveCardV173: upsertBbLiveCardV173,
    saveBbLiveResultV173: saveBbLiveResultV173,
    getCachedBbLiveCardV173: function () { return _cachedLiveCardV173; },
    createSparringInviteV174: createSparringInviteV174,
    listSparringRoomsV174: listSparringRoomsV174,
    respondSparringInviteV174: respondSparringInviteV174,
    finishSparringRoomV174: finishSparringRoomV174,
    getCachedSparringRoomsV174: function () { return _cachedSparringRoomsV174.slice(); },
    checkRosterSeedMismatchV172: checkRosterSeedMismatchV172,
    auditAccountAnomalies: auditAccountAnomaliesV138,
    scanAllAccountsAnomalies: scanAllAccountsAnomaliesV138,
    recordAuditEvent: recordAuditEventV138,
    getAuditEvents: function () { return _v138AuditEvents.slice(); },
    getWeeklyQuizProgress: function () {
      return Object.assign({}, cachedWeeklyQuizProgressV161);
    },
    refreshWeeklyQuizProgress: function (force) {
      return fetchWeeklyQuizProgressV161(Boolean(force));
    },
    getQuizLevelRewards: function () {
      return Object.assign({}, cachedQuizLevelRewardsV162);
    },
    refreshQuizLevelRewards: function (force) {
      return fetchQuizLevelRewardsV162(Boolean(force));
    },
    syncAuthNow: function (force) {
      if (typeof root.__bnbcMmaSyncAuthNow === "function") {
        root.__bnbcMmaSyncAuthNow(!!force);
      }
    }
  };
});
