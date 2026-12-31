/*
 * BNBC Trial Results Auto-Hook Snippet (v2 Hybrid Auto + Manual)
 * Target: super-rizin-6-trial.js and future 2027 season event cards
 *         (UFC / RIZIN / ZFN / Black Combat)
 *
 * Behavior:
 * - Fetches `./data/trial_results.json?t=<timestamp>`.
 * - Verified auto results get badge `자동 수집` and populate winner/method/superUpset.
 * - Locked/manualOverride results get badge `수동 고정` and are preserved untouched.
 * - Any missing, unverified, or failed bout activates & highlights its manual override
 *   dropdown/controls with badge `자동 수집 대기 · 수동 입력 가능`.
 */
(function (global) {
  "use strict";

  function publishAutoResultsForLiveTracker(payload) {
    try {
      if (!payload || typeof payload !== 'object') return;
      global.BNBC_TRIAL_AUTO_RESULTS = payload;
      if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
        global.dispatchEvent(new global.CustomEvent('bnbc:trial-results-updated', { detail: payload }));
      }
    } catch (e) { if (global.console && global.console.warn) global.console.warn("[BNBC] auto-hook warning:", e); }
  }


  var DEFAULT_DATA_URL = "./data/trial_results.json";
  var DEFAULT_EVENT_ID = "super-rizin-6-20261231";
  var VALID_METHODS = {
    "DEC": true,
    "KO/TKO": true,
    "SUB": true,
    "DRAW": true,
    "NC": true,
    "OFF": true
  };

  function getActiveEventId() {
    if (typeof global.BNBC_EVENT_ID === "string" && global.BNBC_EVENT_ID.trim()) {
      return global.BNBC_EVENT_ID.trim();
    }
    var root = document.querySelector("[data-event-id]");
    if (root && root.getAttribute("data-event-id")) {
      return root.getAttribute("data-event-id").trim();
    }
    return DEFAULT_EVENT_ID;
  }

  function normName(value) {
    return String(value || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
  }

  function findBoutCard(bout) {
    if (bout && bout.boutId) {
      var byId = document.querySelector(
        '[data-bout-id="' + String(bout.boutId).replace(/"/g, "") + '"]'
      );
      if (byId) return byId;
    }
    var fa = normName(bout && bout.fighterA);
    var fb = normName(bout && bout.fighterB);
    if (!fa || !fb) return null;

    var cards = document.querySelectorAll("[data-fighter-a][data-fighter-b]");
    for (var i = 0; i < cards.length; i++) {
      var ca = normName(cards[i].getAttribute("data-fighter-a"));
      var cb = normName(cards[i].getAttribute("data-fighter-b"));
      if ((ca === fa && cb === fb) || (ca === fb && cb === fa)) {
        return cards[i];
      }
    }
    return null;
  }

  function setStatusBadge(card, label, state) {
    if (!card) return;
    card.setAttribute("data-result-state", state);
    var badge = card.querySelector("[data-result-source-badge], .result-source-badge");
    if (badge) {
      badge.textContent = label;
      badge.setAttribute("data-result-state", state);
      badge.removeAttribute("hidden");
    }
  }

  function setCardManualOverrideActive(card, enabled, reasonText) {
    if (!card) return;
    var controls = card.querySelectorAll(
      "[data-manual-override], select.manual-result-select, button.manual-result-btn, .manual-override-wrap"
    );
    for (var i = 0; i < controls.length; i++) {
      var el = controls[i];
      if (enabled) {
        el.removeAttribute("disabled");
        el.removeAttribute("hidden");
        el.classList.add("is-manual-highlight");
        el.setAttribute("data-manual-fallback", "active");
      } else {
        el.classList.remove("is-manual-highlight");
        el.setAttribute("data-manual-fallback", "standby");
      }
    }
    if (enabled) {
      setStatusBadge(card, reasonText || "자동 수집 대기 · 수동 입력 가능", "manual-pending");
    }
  }

  function setGlobalManualPanel(enabled, reason) {
    var panels = document.querySelectorAll(
      "[data-manual-panel], #manual-results-panel, .manual-results-panel"
    );
    for (var i = 0; i < panels.length; i++) {
      panels[i].setAttribute("data-manual-fallback", enabled ? "active" : "standby");
      if (enabled) {
        panels[i].removeAttribute("hidden");
        panels[i].style.display = "";
        panels[i].classList.add("is-manual-highlight");
      } else {
        panels[i].classList.remove("is-manual-highlight");
      }
    }
    if (enabled && reason && global.console && typeof global.console.warn === "function") {
      global.console.warn("[BNBC Auto-Hook] Manual fallback active:", reason);
    }
  }

  function highlightUnmatchedCards() {
    var cards = document.querySelectorAll("[data-bout-id], [data-fighter-a][data-fighter-b]");
    var pendingCount = 0;
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].getAttribute("data-official-verified") !== "true") {
        setCardManualOverrideActive(cards[i], true, "자동 수집 대기 · 수동 입력 가능");
        pendingCount += 1;
      }
    }
    return pendingCount;
  }

  function applyBoutResult(card, bout) {
    if (!card || !bout || bout.verified !== true) {
      if (card) {
        setCardManualOverrideActive(card, true, "자동 수집 대기 · 수동 입력 가능");
      }
      return false;
    }

    var method = String(bout.method || "").toUpperCase();
    if (!VALID_METHODS[method]) {
      setCardManualOverrideActive(card, true, "자동 수집 대기 · 수동 입력 가능");
      return false;
    }

    var isManualLocked = bout.manualOverride === true || bout.locked === true;
    card.setAttribute("data-official-verified", "true");
    card.setAttribute("data-official-method", method);
    if (bout.winner) {
      card.setAttribute("data-official-winner", String(bout.winner));
    }
    card.setAttribute("data-super-upset", bout.superUpset === true ? "true" : "false");
    card.setAttribute("data-manual-locked", isManualLocked ? "true" : "false");

    var resultSlot = card.querySelector("[data-official-result], .official-result");
    if (resultSlot) {
      if (method === "DRAW" || method === "NC" || method === "OFF") {
        resultSlot.textContent = method;
      } else if (bout.winner) {
        resultSlot.textContent = bout.winner + " (" + method + ")";
      } else {
        resultSlot.textContent = method;
      }
    }

    var upsetBadge = card.querySelector("[data-super-upset-badge], .super-upset-badge");
    if (upsetBadge) {
      if (bout.superUpset === true) {
        upsetBadge.removeAttribute("hidden");
        upsetBadge.textContent = "슈퍼업셋";
      } else {
        upsetBadge.setAttribute("hidden", "hidden");
      }
    }

    if (isManualLocked) {
      setStatusBadge(card, "수동 고정", "manual-locked");
      setCardManualOverrideActive(card, false, "");
    } else {
      setStatusBadge(card, "자동 수집", "auto-verified");
      setCardManualOverrideActive(card, false, "");
    }
    return true;
  }

  function applyOfficialResults(eventData) {
    if (!eventData || !Array.isArray(eventData.bouts) || eventData.bouts.length === 0) {
      highlightUnmatchedCards();
      return 0;
    }
    var appliedCount = 0;
    for (var i = 0; i < eventData.bouts.length; i++) {
      var bout = eventData.bouts[i];
      var card = findBoutCard(bout);
      if (applyBoutResult(card, bout)) {
        appliedCount += 1;
      }
    }
    highlightUnmatchedCards();
    return appliedCount;
  }

  function loadAndApplyResults(options) {
    var opts = options || {};
    var baseUrl = opts.url || DEFAULT_DATA_URL;
    var eventId = opts.eventId || getActiveEventId();
    var cacheBustedUrl = baseUrl + (baseUrl.indexOf("?") === -1 ? "?" : "&") + "t=" + Date.now();

    return fetch(cacheBustedUrl, { cache: "no-store" })
      .then(function (resp) {
        if (!resp.ok) {
          throw new Error("HTTP " + resp.status);
        }
        return resp.json();
      })
      .then(function (payload) {
        if (!payload || typeof payload !== "object" || !payload.events) {
          throw new Error("Invalid trial_results.json payload");
        }
        var eventData = payload.events[eventId];
        if (!eventData) {
          highlightUnmatchedCards();
          setGlobalManualPanel(true, "No official entry for event: " + eventId);
          return { ok: false, applied: 0, eventId: eventId, fallback: true };
        }

        var applied = applyOfficialResults(eventData);
        var pending = highlightUnmatchedCards();
        setGlobalManualPanel(applied === 0 || pending > 0, pending > 0 ? pending + " bout(s) pending manual input" : "");

        if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
          global.dispatchEvent(
            new global.CustomEvent("bnbc:officialResultsLoaded", {
              detail: {
                eventId: eventId,
                updatedAt: eventData.updatedAt || payload.updatedAt || null,
                applied: applied,
                pending: pending,
                event: eventData
              }
            })
          );
        }

        return { ok: true, applied: applied, pending: pending, eventId: eventId, fallback: pending > 0 };
      })
      .catch(function (err) {
        highlightUnmatchedCards();
        setGlobalManualPanel(true, err && err.message ? err.message : String(err));
        return { ok: false, applied: 0, eventId: eventId, fallback: true, error: String(err) };
      });
  }

  global.BNBCTrialResultsHook = {
    loadAndApplyResults: loadAndApplyResults,
    applyOfficialResults: applyOfficialResults,
    setCardManualOverrideActive: setCardManualOverrideActive,
    setGlobalManualPanel: setGlobalManualPanel
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      loadAndApplyResults();
    });
  } else {
    loadAndApplyResults();
  }
})(window);
