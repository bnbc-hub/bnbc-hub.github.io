#!/usr/bin/env python3
"""Hybrid automated + manual fight results collector for bnbc-hub/bnbc-hub.github.io.

Uses only the Python standard library. No API keys, tokens, or personal emails.
- UFC events: Fully automated via ESPN MMA UFC Scoreboard public JSON API.
- Non-UFC events (RIZIN / ZFN / Black Combat): Configured in DEFAULT_NON_UFC_EVENTS
  with Sherdog / public HTML `sourceUrl` slots, 15s timeout, and error isolation.
  On bot blocks, HTTP errors, timeouts, or uncertain HTML, errors are logged to
  stderr (never swallowed) and existing verified/manual JSON data is preserved.
- Manual/Locked Guard: Any existing bout with `manualOverride: true` or
  `locked: true` is NEVER overwritten by automated scraping.
- Super Upset (`superUpset`): Marks at most 1 verified upset win per event with
  the largest odds gap >= 3.0 as `superUpset: true`.
"""

from __future__ import annotations

import argparse
import copy
import datetime as dt
import html as html_lib
import json
import os
import re
import sys
import tempfile
import urllib.error
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ESPN_UFC_SCOREBOARD_URL = (
    "https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard"
)
HTTP_TIMEOUT_SECONDS = 15
SUPER_UPSET_MIN_DIFF = 3.0
VALID_METHODS = ("DEC", "KO/TKO", "SUB", "DRAW", "NC", "OFF")

USER_AGENT = (
    "BNBC-Results-Bot/1.0 (+https://github.com/bnbc-hub/bnbc-hub.github.io)"
)

# Non-UFC hybrid registry: replace/add actual Sherdog or public result page URLs.
# Entries with empty `sourceUrl` are skipped cleanly while preserving manual JSON entries.
DEFAULT_NON_UFC_EVENTS: List[Dict[str, Any]] = [
    {
        "eventId": "super-rizin-6-20261231",
        "name": "Super RIZIN.6",
        "promotion": "RIZIN",
        "date": "2026-12-31",
        "sourceType": "sherdog_html",
        "sourceUrl": "https://www.sherdog.com/events/Rizin-FF-Super-Rizin-6",
    },
    {
        "eventId": "zfn-next-event",
        "name": "ZFN (Z-Fight Night)",
        "promotion": "ZFN",
        "date": "",
        "sourceType": "sherdog_html",
        "sourceUrl": "",  # TODO: Insert verified Sherdog/official event URL when announced
    },
    {
        "eventId": "black-combat-next-event",
        "name": "Black Combat",
        "promotion": "BLACK_COMBAT",
        "date": "",
        "sourceType": "sherdog_html",
        "sourceUrl": "",  # TODO: Insert verified Sherdog/official event URL when announced
    },
]

BOT_BLOCK_MARKERS = (
    "cf-browser-verification",
    "attention required! | cloudflare",
    "just a moment...",
    "access denied",
    "captcha",
    "are you a robot",
)


def utc_now_iso() -> str:
    return (
        dt.datetime.now(dt.timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z")
    )


def log_err(message: str) -> None:
    print(f"[fetch_trial_results] {message}", file=sys.stderr)


def is_protected_bout(bout: Optional[Dict[str, Any]]) -> bool:
    """Return True if a bout is locked or manually overridden and must be preserved."""
    if not isinstance(bout, dict):
        return False
    return bool(bout.get("manualOverride") is True or bout.get("locked") is True)


def fetch_url_text(url: str, timeout: int = HTTP_TIMEOUT_SECONDS) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.8",
        },
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        status = getattr(resp, "status", 200)
        if status != 200:
            raise urllib.error.HTTPError(
                url, status, f"Unexpected HTTP status {status}", resp.headers, None
            )
        charset = resp.headers.get_content_charset() or "utf-8"
        raw = resp.read()
        return raw.decode(charset, errors="replace")


def normalize_slug(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", text.strip().lower()).strip("-")
    return cleaned or "unknown"


def normalize_method(raw_method: Optional[str]) -> Optional[str]:
    """Normalize raw fight result text into DEC/KO/TKO/SUB/DRAW/NC/OFF."""
    if not raw_method:
        return None
    text = re.sub(r"\s+", " ", str(raw_method)).strip().upper()
    if not text:
        return None

    if any(k in text for k in ("NO CONTEST", "NO-CONTEST", "OVERTURNED")) or text == "NC":
        return "NC"
    if "DRAW" in text or "MAJORITY DRAW" in text or "SPLIT DRAW" in text:
        return "DRAW"
    if any(
        k in text
        for k in ("CANCELED", "CANCELLED", "POSTPONED", "SCRATCHED", "BOUT OFF", "WALKOVER")
    ) or text == "OFF":
        return "OFF"
    if any(
        k in text
        for k in (
            "SUB",
            "SUBMISSION",
            "CHOKE",
            "ARMBAR",
            "TRIANGLE",
            "KIMURA",
            "AMERICANA",
            "HEEL HOOK",
            "KNEEBAR",
            "NECK CRANK",
            "TAPOUT",
            "TAP",
        )
    ):
        return "SUB"
    if any(
        k in text
        for k in (
            "KO",
            "TKO",
            "KNOCKOUT",
            "DOCTOR STOPPAGE",
            "CORNER STOPPAGE",
            "RETIREMENT",
            "FORFEIT",
            "DQ",
            "DISQUALIFICATION",
        )
    ):
        return "KO/TKO"
    if any(
        k in text
        for k in (
            "DEC",
            "DECISION",
            "UNANIMOUS",
            "SPLIT",
            "MAJORITY",
            "POINTS",
            "UD",
            "SD",
            "MD",
        )
    ):
        return "DEC"
    return None


def american_to_decimal(odds_val: Any) -> Optional[float]:
    """Convert American moneyline (e.g. -150, +320) or decimal odds to decimal float."""
    if odds_val is None or isinstance(odds_val, bool):
        return None
    if isinstance(odds_val, str):
        s = odds_val.strip().upper().replace(",", "")
        if not s or s in ("EVEN", "N/A", "-", "NONE"):
            return 2.0 if s == "EVEN" else None
        try:
            num = float(s)
        except ValueError:
            return None
        if s.startswith("+") or num <= -100:
            if num == 0:
                return None
            return round(1.0 + (num / 100.0 if num > 0 else 100.0 / abs(num)), 4)
        return round(num, 4) if num > 1.0 else None

    try:
        num = float(odds_val)
    except (TypeError, ValueError):
        return None
    if num >= 100:
        return round(1.0 + (num / 100.0), 4)
    if num <= -100:
        return round(1.0 + (100.0 / abs(num)), 4)
    if 1.0 < num < 100:
        return round(num, 4)
    return None


def _extract_espn_odds(comp: Dict[str, Any], name_a: str, name_b: str) -> Dict[str, Optional[float]]:
    result: Dict[str, Optional[float]] = {"oddsA": None, "oddsB": None}
    odds_list = comp.get("odds")
    if not isinstance(odds_list, list) or not odds_list:
        return result
    entry = odds_list[0] if isinstance(odds_list[0], dict) else {}
    home_ml = entry.get("homeTeamOdds", {}).get("moneyLine") if isinstance(entry.get("homeTeamOdds"), dict) else None
    away_ml = entry.get("awayTeamOdds", {}).get("moneyLine") if isinstance(entry.get("awayTeamOdds"), dict) else None
    if home_ml is not None:
        result["oddsA"] = american_to_decimal(home_ml)
    if away_ml is not None:
        result["oddsB"] = american_to_decimal(away_ml)

    details = entry.get("details")
    if isinstance(details, str) and (result["oddsA"] is None or result["oddsB"] is None):
        m = re.search(r"([+-]\d{3,4})", details)
        if m:
            dec = american_to_decimal(m.group(1))
            dl = details.lower()
            if name_a.lower().split()[-1] in dl and result["oddsA"] is None:
                result["oddsA"] = dec
            elif name_b.lower().split()[-1] in dl and result["oddsB"] is None:
                result["oddsB"] = dec
    return result


def parse_espn_ufc_scoreboard(payload: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Parse ESPN UFC scoreboard JSON into normalized event dicts."""
    events_out: List[Dict[str, Any]] = []
    raw_events = payload.get("events", [])
    if not isinstance(raw_events, list):
        raise ValueError("ESPN scoreboard JSON missing list field 'events'.")

    for ev in raw_events:
        if not isinstance(ev, dict):
            continue
        ev_name = str(ev.get("name") or ev.get("shortName") or "UFC Event").strip()
        raw_date = str(ev.get("date") or "")
        ev_date = raw_date[:10] if len(raw_date) >= 10 else ""
        ev_slug = normalize_slug(ev_name)
        date_compact = ev_date.replace("-", "")
        event_id = f"{ev_slug}-{date_compact}" if date_compact else ev_slug

        bouts: List[Dict[str, Any]] = []
        competitions = ev.get("competitions", [])
        if not isinstance(competitions, list):
            competitions = []

        for idx, comp in enumerate(competitions, start=1):
            if not isinstance(comp, dict):
                continue
            competitors = comp.get("competitors", [])
            if not isinstance(competitors, list) or len(competitors) < 2:
                continue

            c_a, c_b = competitors[0], competitors[1]
            ath_a = c_a.get("athlete", {}) if isinstance(c_a.get("athlete"), dict) else {}
            ath_b = c_b.get("athlete", {}) if isinstance(c_b.get("athlete"), dict) else {}
            name_a = str(ath_a.get("displayName") or ath_a.get("shortName") or c_a.get("name") or "").strip()
            name_b = str(ath_b.get("displayName") or ath_b.get("shortName") or c_b.get("name") or "").strip()
            if not name_a or not name_b:
                continue

            status_obj = comp.get("status", {}) if isinstance(comp.get("status"), dict) else {}
            status_type = status_obj.get("type", {}) if isinstance(status_obj.get("type"), dict) else {}
            completed = bool(status_type.get("completed", False))
            status_state = str(status_type.get("state") or "").strip().lower()
            status_desc = str(status_type.get("description") or status_type.get("shortDetail") or "")
            status_name = str(status_type.get("name") or "")
            period = status_obj.get("period")
            display_clock = str(status_obj.get("displayClock") or "").strip()
            if completed or status_state == "post":
                bout_live_status = "final"
            elif status_state == "in":
                bout_live_status = "live"
            else:
                bout_live_status = "upcoming"

            method_raw_parts = [
                status_desc,
                status_name,
                str(comp.get("format", {}).get("abbreviation", "")) if isinstance(comp.get("format"), dict) else "",
            ]
            details_list = comp.get("details")
            if isinstance(details_list, list):
                for d in details_list:
                    if isinstance(d, dict):
                        txt = d.get("type", {}).get("text") if isinstance(d.get("type"), dict) else None
                        if txt:
                            method_raw_parts.append(str(txt))
                        if d.get("text"):
                            method_raw_parts.append(str(d.get("text")))

            method = normalize_method(" | ".join(p for p in method_raw_parts if p))

            win_a = bool(c_a.get("winner", False))
            win_b = bool(c_b.get("winner", False))
            winner: Optional[str] = None
            verified = False

            if completed:
                if method in ("DRAW", "NC", "OFF"):
                    winner = None
                    verified = True
                elif win_a and not win_b and method in VALID_METHODS:
                    winner = name_a
                    verified = True
                elif win_b and not win_a and method in VALID_METHODS:
                    winner = name_b
                    verified = True
                elif win_a and not win_b:
                    winner = name_a
                    method = "DEC" if "FINAL" in status_desc.upper() else None
                    verified = method is not None
                elif win_b and not win_a:
                    winner = name_b
                    method = "DEC" if "FINAL" in status_desc.upper() else None
                    verified = method is not None
            elif method == "OFF":
                verified = True

            odds = _extract_espn_odds(comp, name_a, name_b)
            if odds["oddsA"] is None and c_a.get("odds") is not None:
                odds["oddsA"] = american_to_decimal(c_a.get("odds"))
            if odds["oddsB"] is None and c_b.get("odds") is not None:
                odds["oddsB"] = american_to_decimal(c_b.get("odds"))

            bout_id = str(comp.get("id") or f"{event_id}-bout-{idx}")
            bouts.append(
                {
                    "boutId": bout_id,
                    "fighterA": name_a,
                    "fighterB": name_b,
                    "winner": winner,
                    "method": method if verified else None,
                    "oddsA": odds["oddsA"],
                    "oddsB": odds["oddsB"],
                    "superUpset": False,
                    "verified": verified,
                    "manualOverride": False,
                    "locked": False,
                    "status": bout_live_status,
                    "period": period if bout_live_status == "live" else None,
                    "displayClock": display_clock if bout_live_status == "live" else "",
                    "sourceType": "auto",
                    "source": ESPN_UFC_SCOREBOARD_URL,
                }
            )

        select_super_upset(bouts)
        current_bout_id = next((b["boutId"] for b in bouts if b.get("status") == "live"), None)
        events_out.append(
            {
                "eventId": event_id,
                "name": ev_name,
                "promotion": "UFC",
                "date": ev_date,
                "sourceUrl": ESPN_UFC_SCOREBOARD_URL,
                "status": "ok",
                "currentBoutId": current_bout_id,
                "updatedAt": utc_now_iso(),
                "bouts": bouts,
            }
        )
    return events_out


def detect_bot_block(page_html: str) -> Optional[str]:
    lower = page_html.lower()
    for marker in BOT_BLOCK_MARKERS:
        if marker in lower:
            return marker
    return None


class _SherdogTableParser(HTMLParser):
    """Minimal stdlib HTML parser for Sherdog-style fight card result tables."""

    def __init__(self) -> None:
        super().__init__()
        self.in_tr = False
        self.in_td = False
        self.current_row: List[str] = []
        self.current_cell: List[str] = []
        self.rows: List[List[str]] = []
        self.row_attrs: Dict[str, str] = {}
        self.rows_meta: List[Tuple[Dict[str, str], List[str]]] = []

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        if t == "tr":
            self.in_tr = True
            self.current_row = []
            self.row_attrs = {k.lower(): (v or "") for k, v in attrs}
        elif t in ("td", "th") and self.in_tr:
            self.in_td = True
            self.current_cell = []
        elif t == "br" and self.in_td:
            self.current_cell.append(" ")

    def handle_data(self, data: str) -> None:
        if self.in_td:
            self.current_cell.append(data)

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in ("td", "th") and self.in_td:
            text = re.sub(r"\s+", " ", html_lib.unescape("".join(self.current_cell))).strip()
            self.current_row.append(text)
            self.in_td = False
        elif t == "tr" and self.in_tr:
            if self.current_row or (
                "data-fighter-a" in self.row_attrs and "data-fighter-b" in self.row_attrs
            ):
                self.rows.append(self.current_row)
                self.rows_meta.append((self.row_attrs, self.current_row))
            self.in_tr = False


def parse_sherdog_event_html(
    page_html: str,
    event_meta: Dict[str, Any],
) -> List[Dict[str, Any]]:
    """Conservatively parse 100% verified fight results from Sherdog/public HTML."""
    marker = detect_bot_block(page_html)
    if marker:
        raise RuntimeError(f"Bot protection detected in HTML response (marker: {marker!r})")

    event_id = str(event_meta["eventId"])
    source_url = str(event_meta.get("sourceUrl", ""))
    bouts: List[Dict[str, Any]] = []

    parser = _SherdogTableParser()
    parser.feed(page_html)

    for idx, (attrs, cells) in enumerate(parser.rows_meta, start=1):
        if "data-fighter-a" in attrs and "data-fighter-b" in attrs:
            fighter_a = attrs["data-fighter-a"].strip()
            fighter_b = attrs["data-fighter-b"].strip()
            winner_raw = attrs.get("data-winner", "").strip()
            method_norm = normalize_method(attrs.get("data-method", ""))
            odds_a = american_to_decimal(attrs.get("data-odds-a"))
            odds_b = american_to_decimal(attrs.get("data-odds-b"))
            if not fighter_a or not fighter_b or method_norm is None:
                continue
            if method_norm in ("DRAW", "NC", "OFF"):
                winner: Optional[str] = None
            elif winner_raw in (fighter_a, fighter_b):
                winner = winner_raw
            else:
                continue
            bouts.append(
                {
                    "boutId": attrs.get("data-bout-id") or f"{event_id}-bout-{idx}",
                    "fighterA": fighter_a,
                    "fighterB": fighter_b,
                    "winner": winner,
                    "method": method_norm,
                    "oddsA": odds_a,
                    "oddsB": odds_b,
                    "superUpset": False,
                    "verified": True,
                    "manualOverride": False,
                    "locked": False,
                    "status": "final" if verified else "upcoming",
                    "sourceType": "auto",
                    "source": source_url,
                }
            )
            continue

        if len(cells) >= 5 and cells[2].lower() in ("vs", "vs."):
            fighter_a_cell = cells[1]
            fighter_b_cell = cells[3]
            method_cell = cells[4]
            method_norm = normalize_method(method_cell)
            if method_norm is None:
                continue

            lower_a = fighter_a_cell.lower()
            lower_b = fighter_b_cell.lower()
            clean_a = re.sub(r"\b(win|loss|draw|nc)\b", "", fighter_a_cell, flags=re.I).strip()
            clean_b = re.sub(r"\b(win|loss|draw|nc)\b", "", fighter_b_cell, flags=re.I).strip()
            if not clean_a or not clean_b:
                continue

            if method_norm in ("DRAW", "NC", "OFF"):
                winner = None
            elif re.search(r"\bwin\b", lower_a) and re.search(r"\bloss\b", lower_b):
                winner = clean_a
            elif re.search(r"\bwin\b", lower_b) and re.search(r"\bloss\b", lower_a):
                winner = clean_b
            else:
                continue

            bouts.append(
                {
                    "boutId": f"{event_id}-bout-{idx}",
                    "fighterA": clean_a,
                    "fighterB": clean_b,
                    "winner": winner,
                    "method": method_norm,
                    "oddsA": None,
                    "oddsB": None,
                    "superUpset": False,
                    "verified": True,
                    "manualOverride": False,
                    "locked": False,
                    "sourceType": "auto",
                    "source": source_url,
                }
            )

    select_super_upset(bouts)
    return bouts


def select_super_upset(
    bouts: List[Dict[str, Any]],
    min_diff: float = SUPER_UPSET_MIN_DIFF,
) -> Optional[str]:
    """Select at most 1 verified upset win per event with largest odds gap >= 3.0."""
    best_bout: Optional[Dict[str, Any]] = None
    best_key: Optional[Tuple[float, float, str]] = None

    for bout in bouts:
        bout["superUpset"] = False

    for bout in bouts:
        if not bout.get("verified"):
            continue
        method = bout.get("method")
        if method in ("DRAW", "NC", "OFF", None):
            continue
        winner = bout.get("winner")
        fighter_a = bout.get("fighterA")
        fighter_b = bout.get("fighterB")
        if winner not in (fighter_a, fighter_b):
            continue

        odds_a = american_to_decimal(bout.get("oddsA"))
        odds_b = american_to_decimal(bout.get("oddsB"))
        if odds_a is None or odds_b is None:
            continue

        if winner == fighter_a:
            winner_odds, loser_odds = odds_a, odds_b
        else:
            winner_odds, loser_odds = odds_b, odds_a

        gap = round(winner_odds - loser_odds, 4)
        if winner_odds <= loser_odds or gap < min_diff:
            continue

        bout_id = str(bout.get("boutId") or "")
        key = (gap, winner_odds, bout_id)
        if best_key is None or (
            key[0] > best_key[0]
            or (key[0] == best_key[0] and key[1] > best_key[1])
            or (key[0] == best_key[0] and key[1] == best_key[1] and key[2] < best_key[2])
        ):
            best_key = key
            best_bout = bout

    if best_bout is not None:
        best_bout["superUpset"] = True
        return str(best_bout.get("boutId") or "")
    return None


def load_existing_data(path: Path) -> Dict[str, Any]:
    if not path.exists():
        return {"schemaVersion": "1.1", "updatedAt": None, "events": {}}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError("Root JSON must be an object.")
        if not isinstance(data.get("events"), dict):
            data["events"] = {}
        return data
    except Exception as exc:
        log_err(f"WARNING: Failed to read existing JSON {path}: {exc}")
        return {"schemaVersion": "1.1", "updatedAt": None, "events": {}}


def atomic_write_json(path: Path, payload: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    fd, tmp_name = tempfile.mkstemp(
        prefix=".trial_results_", suffix=".tmp", dir=str(path.parent)
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as tmp_file:
            tmp_file.write(serialized)
        os.replace(tmp_name, path)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise


def merge_event_result(
    events_store: Dict[str, Any],
    incoming_event: Dict[str, Any],
) -> None:
    """Merge verified incoming bouts while preserving manualOverride/locked bouts."""
    event_id = str(incoming_event["eventId"])
    prev = events_store.get(event_id)
    if not isinstance(prev, dict):
        bouts = copy.deepcopy(incoming_event.get("bouts", []))
        select_super_upset(bouts)
        incoming_copy = copy.deepcopy(incoming_event)
        incoming_copy["bouts"] = bouts
        events_store[event_id] = incoming_copy
        return

    # If the entire event is locked, preserve it untouched.
    if prev.get("locked") is True or prev.get("manualOverride") is True:
        log_err(f"INFO: Event '{event_id}' is locked/manualOverride; skipping automated overwrite.")
        return

    prev_by_id = {
        str(b.get("boutId")): b
        for b in prev.get("bouts", [])
        if isinstance(b, dict) and b.get("boutId")
    }
    merged_bouts: List[Dict[str, Any]] = []
    seen_ids = set()

    for bout in incoming_event.get("bouts", []):
        bid = str(bout.get("boutId") or "")
        prev_bout = prev_by_id.get(bid)
        if prev_bout and is_protected_bout(prev_bout):
            # Strict safety guard: never overwrite manualOverride or locked bouts
            merged_bouts.append(copy.deepcopy(prev_bout))
        elif prev_bout:
            merged = copy.deepcopy(prev_bout)
            if bout.get("verified"):
                merged["winner"] = bout.get("winner")
                merged["method"] = bout.get("method")
                merged["verified"] = True
                merged["sourceType"] = "auto"
                merged["source"] = bout.get("source") or merged.get("source")
            if bout.get("oddsA") is not None:
                merged["oddsA"] = bout["oddsA"]
            if bout.get("oddsB") is not None:
                merged["oddsB"] = bout["oddsB"]
            merged_bouts.append(merged)
        else:
            merged_bouts.append(copy.deepcopy(bout))
        if bid:
            seen_ids.add(bid)

    for bid, prev_bout in prev_by_id.items():
        if bid not in seen_ids:
            merged_bouts.append(copy.deepcopy(prev_bout))

    select_super_upset(merged_bouts)
    updated = copy.deepcopy(prev)
    updated.update(
        {
            "name": incoming_event.get("name") or prev.get("name"),
            "promotion": incoming_event.get("promotion") or prev.get("promotion"),
            "date": incoming_event.get("date") or prev.get("date"),
            "sourceUrl": incoming_event.get("sourceUrl") or prev.get("sourceUrl"),
            "status": "ok",
            "updatedAt": utc_now_iso(),
            "bouts": merged_bouts,
        }
    )
    events_store[event_id] = updated


def run_collection(
    output_path: Path,
    existing_path: Optional[Path] = None,
    events_config: Optional[List[Dict[str, Any]]] = None,
    offline_espn_fixture: Optional[Path] = None,
    offline_html_fixture: Optional[Path] = None,
) -> Dict[str, Any]:
    base_path = existing_path or output_path
    store = load_existing_data(base_path)
    events_store: Dict[str, Any] = store.setdefault("events", {})
    errors: List[str] = []
    any_verified_update = False

    # 1) UFC scoreboard collection
    try:
        if offline_espn_fixture is not None:
            espn_text = offline_espn_fixture.read_text(encoding="utf-8")
        else:
            espn_text = fetch_url_text(ESPN_UFC_SCOREBOARD_URL, timeout=HTTP_TIMEOUT_SECONDS)
        espn_json = json.loads(espn_text)
        ufc_events = parse_espn_ufc_scoreboard(espn_json)
        for ev in ufc_events:
            merge_event_result(events_store, ev)
            any_verified_update = True
    except Exception as exc:
        msg = f"UFC ESPN fetch/parse failed (existing data preserved): {exc}"
        log_err(f"ERROR: {msg}")
        errors.append(msg)

    # 2) Non-UFC event collection (RIZIN / ZFN / Black Combat, isolated per event)
    non_ufc_events = events_config if events_config is not None else DEFAULT_NON_UFC_EVENTS
    for meta in non_ufc_events:
        event_id = str(meta.get("eventId", "unknown"))
        url = str(meta.get("sourceUrl", "")).strip()

        existing_event = events_store.get(event_id)
        if isinstance(existing_event, dict) and (
            existing_event.get("locked") is True or existing_event.get("manualOverride") is True
        ):
            log_err(f"INFO: Non-UFC event '{event_id}' is locked/manualOverride; preserved as-is.")
            continue

        if offline_html_fixture is None and not url:
            log_err(
                f"INFO: Non-UFC event '{event_id}' has no sourceUrl configured yet; manual entries preserved."
            )
            continue

        try:
            if offline_html_fixture is not None:
                page_html = offline_html_fixture.read_text(encoding="utf-8")
            else:
                page_html = fetch_url_text(url, timeout=HTTP_TIMEOUT_SECONDS)

            bouts = parse_sherdog_event_html(page_html, meta)
            if not bouts:
                log_err(
                    f"INFO: No 100% verified bouts found for {event_id}; existing JSON preserved."
                )
                continue

            merge_event_result(
                events_store,
                {
                    "eventId": event_id,
                    "name": meta.get("name", event_id),
                    "promotion": meta.get("promotion", "NON-UFC"),
                    "date": meta.get("date", ""),
                    "sourceUrl": url,
                    "status": "ok",
                    "updatedAt": utc_now_iso(),
                    "bouts": bouts,
                },
            )
            any_verified_update = True
        except Exception as exc:
            msg = f"Non-UFC event '{event_id}' fetch/parse failed (existing data preserved): {exc}"
            log_err(f"ERROR: {msg}")
            errors.append(msg)

    store["schemaVersion"] = "1.1"
    if any_verified_update or not output_path.exists():
        store["updatedAt"] = utc_now_iso()
    if errors:
        store["lastErrors"] = errors
    else:
        store.pop("lastErrors", None)

    atomic_write_json(output_path, store)
    return store


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Fetch verified UFC and non-UFC fight results into data/trial_results.json."
    )
    parser.add_argument(
        "--output",
        default="data/trial_results.json",
        help="Path to output JSON file (default: data/trial_results.json)",
    )
    parser.add_argument(
        "--existing",
        default=None,
        help="Optional path to existing JSON to merge/preserve (defaults to --output)",
    )
    parser.add_argument(
        "--events-config",
        default=None,
        help="Optional JSON file listing non-UFC events to scrape",
    )
    parser.add_argument(
        "--offline-espn-fixture",
        default=None,
        help="Optional local ESPN JSON fixture path (for testing)",
    )
    parser.add_argument(
        "--offline-html-fixture",
        default=None,
        help="Optional local non-UFC HTML fixture path (for testing)",
    )
    args = parser.parse_args(argv)

    events_cfg: Optional[List[Dict[str, Any]]] = None
    if args.events_config:
        cfg_path = Path(args.events_config)
        loaded = json.loads(cfg_path.read_text(encoding="utf-8"))
        if not isinstance(loaded, list):
            log_err("ERROR: --events-config must contain a JSON array.")
            return 2
        events_cfg = loaded

    run_collection(
        output_path=Path(args.output),
        existing_path=Path(args.existing) if args.existing else None,
        events_config=events_cfg,
        offline_espn_fixture=Path(args.offline_espn_fixture) if args.offline_espn_fixture else None,
        offline_html_fixture=Path(args.offline_html_fixture) if args.offline_html_fixture else None,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
