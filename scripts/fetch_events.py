#!/usr/bin/env python3
"""Fetch UFC fight cards, official results, and optional moneyline odds.

Data sources:
1) Schedule, matchups, official results: ESPN MMA UFC Scoreboard (public API)
2) Odds Tier 1 (optional): The Odds API (requires ODDS_API_KEY env var)
3) Odds Tier 2 (free fallback, best-effort): fightodds.io public page
4) Odds Tier 3: preserve valid odds already stored in existing data/events.json

Uses Python standard library only. Never guesses odds or winners.
"""

from __future__ import annotations

import datetime as dt
import html
import json
import os
import re
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

SCHEMA_VERSION = "1.1"
ESPN_SCOREBOARD_URL = "https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard"
THE_ODDS_API_URL = "https://api.the-odds-api.com/v4/sports/mma_mixed_martial_arts/odds/"
FIGHTODDS_URL = "https://fightodds.io/"

REQUEST_TIMEOUT_SECONDS = 15
ODDS_FALLBACK_TIMEOUT_SECONDS = 10
PAST_DAYS = 30
FUTURE_DAYS = 60
OUTPUT_PATH = Path("data/events.json")

KST = dt.timezone(dt.timedelta(hours=9))
UFC_NUMBERED_RE = re.compile(r"\bUFC\s+\d+\b", re.IGNORECASE)
USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)


def _redact_secret(text: str, secret: str | None) -> str:
    """Prevent accidental API key leakage in logs."""
    if secret and secret in text:
        return text.replace(secret, "***REDACTED***")
    return text


def fetch_text(url: str, timeout: int = REQUEST_TIMEOUT_SECONDS, accept: str = "*/*") -> str:
    """Fetch UTF-8 text from a public HTTPS endpoint with a strict timeout."""
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": accept,
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        charset = resp.headers.get_content_charset() or "utf-8"
        return resp.read().decode(charset, errors="replace")


def fetch_json(url: str, timeout: int = REQUEST_TIMEOUT_SECONDS) -> Any:
    """Fetch JSON from a public HTTPS endpoint."""
    raw = fetch_text(url, timeout=timeout, accept="application/json")
    return json.loads(raw)


def build_query_urls(now_utc: dt.datetime) -> list[str]:
    """Build chunked ESPN scoreboard URLs spanning -30 to +60 days plus default."""
    windows = [
        (-PAST_DAYS, 0),
        (1, 30),
        (31, FUTURE_DAYS),
    ]
    urls: list[str] = []
    for start_offset, end_offset in windows:
        start_str = (now_utc + dt.timedelta(days=start_offset)).strftime("%Y%m%d")
        end_str = (now_utc + dt.timedelta(days=end_offset)).strftime("%Y%m%d")
        urls.append(f"{ESPN_SCOREBOARD_URL}?dates={start_str}-{end_str}")
    urls.append(ESPN_SCOREBOARD_URL)
    return urls


def parse_iso_datetime(value: str | None) -> dt.datetime | None:
    """Parse ISO-8601 timestamp into timezone-aware UTC datetime."""
    if not value or not isinstance(value, str):
        return None
    normalized = value.strip()
    if normalized.endswith("Z"):
        normalized = normalized[:-1] + "+00:00"
    try:
        parsed = dt.datetime.fromisoformat(normalized)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt.timezone.utc)
    return parsed.astimezone(dt.timezone.utc)


def format_utc(value: dt.datetime | None) -> str | None:
    if value is None:
        return None
    return value.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def format_kst(value: dt.datetime | None) -> str | None:
    if value is None:
        return None
    return value.astimezone(KST).isoformat(timespec="seconds")


def normalize_fighter_name(name: str | None) -> str:
    """Normalize fighter name for reliable cross-source matching."""
    if not name or not isinstance(name, str):
        return ""
    decomposed = unicodedata.normalize("NFKD", name)
    ascii_only = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    cleaned = re.sub(r"[^a-z0-9\s]", " ", ascii_only.lower())
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    # Drop common suffixes to improve matching consistency
    cleaned = re.sub(r"\b(jr|sr|ii|iii|iv)\b$", "", cleaned).strip()
    return cleaned


def pair_key(fighter_a: str | None, fighter_b: str | None) -> tuple[str, str] | None:
    """Canonical order-independent pair key for fighter matching."""
    na = normalize_fighter_name(fighter_a)
    nb = normalize_fighter_name(fighter_b)
    if not na or not nb:
        return None
    return (na, nb) if na <= nb else (nb, na)


def format_american_odds(value: Any) -> str | None:
    """Normalize American odds value into '+130' / '-150' string or None."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        num = int(round(value))
        if num == 0:
            return None
        return f"+{num}" if num > 0 else str(num)
    if isinstance(value, str):
        s = value.strip().replace("\u2212", "-")
        if not s:
            return None
        if re.fullmatch(r"[+-]?\d{3,5}", s):
            num = int(s)
            if num == 0:
                return None
            return f"+{num}" if num > 0 else str(num)
    return None


def normalize_status(status_obj: dict[str, Any] | None) -> str:
    """Normalize ESPN status state into upcoming | live | completed."""
    status_type = (status_obj or {}).get("type") or {}
    state = str(status_type.get("state") or "").lower().strip()
    completed = status_type.get("completed")
    name = str(status_type.get("name") or "").lower()

    if state == "post" or completed is True or "final" in name:
        return "completed"
    if state == "in" or "progress" in name or "live" in name:
        return "live"
    return "upcoming"


def is_cancelled_status(status_obj: dict[str, Any] | None, extra_texts: list[str]) -> bool:
    """Detect cancelled / postponed / scratched bouts."""
    status_type = (status_obj or {}).get("type") or {}
    combined = " ".join(
        [
            str(status_type.get("name") or ""),
            str(status_type.get("description") or ""),
            str(status_type.get("detail") or ""),
            str(status_type.get("shortDetail") or ""),
            *extra_texts,
        ]
    ).lower()
    cancel_keywords = (
        "canceled",
        "cancelled",
        "postponed",
        "scratched",
        "bout off",
        "fight off",
        "status_canceled",
        "status_postponed",
    )
    return any(k in combined for k in cancel_keywords)


def normalize_method(raw_texts: list[str], fight_status: str) -> str | None:
    """Normalize bout finish method to DEC | KO/TKO | SUB | DRAW | NC | OFF | None."""
    if fight_status == "cancelled":
        return "OFF"

    text = " | ".join(t for t in raw_texts if t).lower()
    if not text:
        return None

    if re.search(r"\b(no contest|nc)\b", text):
        return "NC"
    if re.search(r"\b(draw|majority draw|split draw|unanimous draw|technical draw)\b", text):
        return "DRAW"
    if re.search(r"\b(cancell?ed|postponed|scratched|bout off|fight off)\b", text):
        return "OFF"
    if re.search(
        r"\b(tko|ko|knockout|technical knockout|doctor stoppage|tko/ko|ko/tko)\b",
        text,
    ):
        return "KO/TKO"
    if re.search(
        r"\b(sub|submission|technical submission|armbar|rear naked choke|guillotine|"
        r"kimura|triangle|anaconda|d'arce|heel hook|kneebar|americana)\b",
        text,
    ):
        return "SUB"
    if re.search(
        r"\b(dec|decision|unanimous|split decision|majority decision|technical decision|"
        r"ud|sd|md|u-dec|s-dec|m-dec)\b",
        text,
    ):
        return "DEC"
    return None


def extract_venue(event_obj: dict[str, Any]) -> str | None:
    """Extract venue name and location if present."""
    venues: list[dict[str, Any]] = []
    top_venue = event_obj.get("venue")
    if isinstance(top_venue, dict):
        venues.append(top_venue)

    for comp in event_obj.get("competitions") or []:
        if isinstance(comp, dict) and isinstance(comp.get("venue"), dict):
            venues.append(comp["venue"])
            break

    if not venues:
        return None

    v = venues[0]
    name = str(v.get("fullName") or v.get("name") or "").strip()
    address = v.get("address") or {}
    city = str(address.get("city") or "").strip()
    state = str(address.get("state") or "").strip()
    country = str(address.get("country") or "").strip()

    parts = [p for p in [name, city, state, country] if p]
    return ", ".join(parts) if parts else None


def extract_weight_class(comp: dict[str, Any]) -> str | None:
    """Extract weight class label without guessing."""
    comp_type = comp.get("type") or {}
    for candidate in (comp_type.get("text"), comp_type.get("abbreviation")):
        if isinstance(candidate, str) and candidate.strip():
            return candidate.strip()

    for note in comp.get("notes") or []:
        if isinstance(note, dict):
            headline = str(note.get("headline") or "").strip()
            if headline:
                return headline
    return None


def extract_is_main_card(comp: dict[str, Any]) -> bool | None:
    """Infer main/prelim card only when ESPN explicitly provides card metadata."""
    card_segment = comp.get("cardSegment") or {}
    if isinstance(card_segment, dict):
        seg_name = str(card_segment.get("description") or card_segment.get("name") or "").lower()
        if "main" in seg_name:
            return True
        if "prelim" in seg_name or "early" in seg_name:
            return False

    segment = comp.get("segment")
    if isinstance(segment, str) and segment.strip():
        seg_lower = segment.lower()
        if "main" in seg_lower:
            return True
        if "prelim" in seg_lower or "early" in seg_lower:
            return False

    return None


def collect_result_texts(comp: dict[str, Any]) -> list[str]:
    """Gather all official status/detail/note strings that may describe a finish."""
    texts: list[str] = []
    status_obj = comp.get("status") or {}
    status_type = status_obj.get("type") or {}

    for key in ("description", "detail", "shortDetail", "name"):
        val = status_type.get(key)
        if isinstance(val, str) and val.strip():
            texts.append(val.strip())

    for detail in comp.get("details") or []:
        if isinstance(detail, dict):
            detail_type = detail.get("type") or {}
            for candidate in (
                detail_type.get("text"),
                detail_type.get("description"),
                detail.get("text"),
            ):
                if isinstance(candidate, str) and candidate.strip():
                    texts.append(candidate.strip())

    for note in comp.get("notes") or []:
        if isinstance(note, dict):
            headline = note.get("headline")
            if isinstance(headline, str) and headline.strip():
                texts.append(headline.strip())

    return texts


def parse_fight(comp: dict[str, Any]) -> dict[str, Any] | None:
    """Parse a single ESPN competition object into a normalized fight dict."""
    try:
        comp_id = str(comp.get("id") or "").strip() or None
        competitors = comp.get("competitors") or []

        fighter_a: str | None = None
        fighter_b: str | None = None
        winner: str | None = None
        winners: list[str] = []

        for idx, competitor in enumerate(competitors[:2]):
            if not isinstance(competitor, dict):
                continue
            athlete = competitor.get("athlete") or {}
            display_name = str(
                athlete.get("displayName")
                or athlete.get("fullName")
                or athlete.get("shortName")
                or ""
            ).strip()
            name = display_name or None
            if idx == 0:
                fighter_a = name
            else:
                fighter_b = name
            if competitor.get("winner") is True and name:
                winners.append(name)

        status_obj = comp.get("status") or {}
        result_texts = collect_result_texts(comp)

        if is_cancelled_status(status_obj, result_texts):
            fight_status = "cancelled"
        else:
            fight_status = normalize_status(status_obj)

        method = normalize_method(result_texts, fight_status)

        if fight_status == "completed" and method not in ("DRAW", "NC", "OFF"):
            if len(winners) == 1:
                winner = winners[0]
        else:
            winner = None

        return {
            "id": comp_id,
            "fighter_a": fighter_a,
            "fighter_b": fighter_b,
            "weight_class": extract_weight_class(comp),
            "is_main_card": extract_is_main_card(comp),
            "status": fight_status,
            "winner": winner,
            "method": method,
            "odds_a": None,
            "odds_b": None,
            "odds_source": None,
        }
    except Exception as exc:  # noqa: BLE001
        print(f"[WARN] Failed to parse fight: {exc}", file=sys.stderr)
        return None


def parse_event(event_obj: dict[str, Any]) -> dict[str, Any] | None:
    """Parse a single ESPN event object into a normalized event dict."""
    try:
        event_id = str(event_obj.get("id") or "").strip()
        name = str(event_obj.get("name") or event_obj.get("shortName") or "").strip()
        if not event_id or not name:
            return None

        date_dt = parse_iso_datetime(event_obj.get("date"))
        reveal_dt = date_dt - dt.timedelta(hours=12) if date_dt else None

        status = normalize_status(event_obj.get("status"))
        is_ppv = bool(UFC_NUMBERED_RE.search(name))

        fights: list[dict[str, Any]] = []
        for comp in event_obj.get("competitions") or []:
            if isinstance(comp, dict):
                parsed_fight = parse_fight(comp)
                if parsed_fight is not None:
                    fights.append(parsed_fight)

        return {
            "id": event_id,
            "name": name,
            "date_utc": format_utc(date_dt),
            "date_kst": format_kst(date_dt),
            "venue": extract_venue(event_obj),
            "is_ppv": is_ppv,
            "status": status,
            "reveal_at_kst": format_kst(reveal_dt),
            "fights": fights,
        }
    except Exception as exc:  # noqa: BLE001
        print(f"[WARN] Failed to parse event: {exc}", file=sys.stderr)
        return None


def parse_scoreboard_payload(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Parse events from a single ESPN scoreboard JSON response."""
    if not isinstance(payload, dict):
        return []
    parsed_events: list[dict[str, Any]] = []
    for event_obj in payload.get("events") or []:
        if isinstance(event_obj, dict):
            parsed = parse_event(event_obj)
            if parsed is not None:
                parsed_events.append(parsed)
    return parsed_events


def merge_and_sort_events(
    event_lists: list[list[dict[str, Any]]],
    now_utc: dt.datetime,
) -> list[dict[str, Any]]:
    """Deduplicate events by ID, filter to -30..+60 days, and sort chronologically."""
    min_dt = now_utc - dt.timedelta(days=PAST_DAYS + 1)
    max_dt = now_utc + dt.timedelta(days=FUTURE_DAYS + 1)
    by_id: dict[str, dict[str, Any]] = {}

    for events in event_lists:
        for ev in events:
            ev_id = ev["id"]
            existing = by_id.get(ev_id)
            if existing is None or len(ev.get("fights", [])) >= len(existing.get("fights", [])):
                by_id[ev_id] = ev

    filtered: list[dict[str, Any]] = []
    for ev in by_id.values():
        ev_dt = parse_iso_datetime(ev.get("date_utc"))
        if ev_dt is None or (min_dt <= ev_dt <= max_dt):
            filtered.append(ev)

    filtered.sort(key=lambda e: e.get("date_utc") or "9999-12-31T23:59:59Z")
    return filtered


# ---------------------------------------------------------------------------
# Odds collection (Tier 1: The Odds API, Tier 2: fightodds.io, Tier 3: keep)
# ---------------------------------------------------------------------------

def parse_the_odds_api_payload(payload: Any) -> dict[tuple[str, str], dict[str, str]]:
    """Index The Odds API MMA h2h moneyline prices by canonical fighter pair."""
    odds_map: dict[tuple[str, str], dict[str, str]] = {}
    if not isinstance(payload, list):
        return odds_map

    for item in payload:
        if not isinstance(item, dict):
            continue
        home = item.get("home_team")
        away = item.get("away_team")
        key = pair_key(home, away)
        if not key:
            continue

        # Collect first valid h2h market across bookmakers
        prices_by_name: dict[str, str] = {}
        for bookmaker in item.get("bookmakers") or []:
            if not isinstance(bookmaker, dict):
                continue
            for market in bookmaker.get("markets") or []:
                if not isinstance(market, dict) or market.get("key") != "h2h":
                    continue
                candidate: dict[str, str] = {}
                for outcome in market.get("outcomes") or []:
                    if not isinstance(outcome, dict):
                        continue
                    norm_name = normalize_fighter_name(outcome.get("name"))
                    formatted = format_american_odds(outcome.get("price"))
                    if norm_name and formatted:
                        candidate[norm_name] = formatted
                if key[0] in candidate and key[1] in candidate:
                    prices_by_name = candidate
                    break
            if prices_by_name:
                break

        if prices_by_name:
            odds_map[key] = {
                key[0]: prices_by_name[key[0]],
                key[1]: prices_by_name[key[1]],
            }
    return odds_map


def fetch_the_odds_api_map(api_key: str) -> dict[tuple[str, str], dict[str, str]]:
    """Fetch moneyline odds from The Odds API when ODDS_API_KEY is provided."""
    query = urllib.parse.urlencode(
        {
            "regions": "us",
            "markets": "h2h",
            "oddsFormat": "american",
            "apiKey": api_key,
        }
    )
    url = f"{THE_ODDS_API_URL}?{query}"
    try:
        payload = fetch_json(url, timeout=REQUEST_TIMEOUT_SECONDS)
        return parse_the_odds_api_payload(payload)
    except Exception as exc:  # noqa: BLE001
        msg = _redact_secret(str(exc), api_key)
        print(f"[WARN] The Odds API request failed: {msg}", file=sys.stderr)
        return {}


def parse_fightodds_html(page_html: str) -> dict[tuple[str, str], dict[str, str]]:
    """Best-effort parser for fightodds.io public HTML/embedded JSON."""
    odds_map: dict[tuple[str, str], dict[str, str]] = {}
    if not page_html or not isinstance(page_html, str):
        return odds_map

    unescaped = html.unescape(page_html)

    # Strategy A: Look for structured JSON objects containing fighter1/fighter2 odds
    json_pair_re = re.compile(
        r'"fighter1"\s*:\s*\{[^}]*?"name"\s*:\s*"([^"]+)"[^}]*?\}.*?'
        r'"fighter2"\s*:\s*\{[^}]*?"name"\s*:\s*"([^"]+)"[^}]*?\}.*?'
        r'"odds1"\s*:\s*("?[+-]?\d{3,5}"?)\s*,\s*"odds2"\s*:\s*("?[+-]?\d{3,5}"?)',
        re.DOTALL | re.IGNORECASE,
    )
    for m in json_pair_re.finditer(unescaped):
        name_1, name_2, raw_o1, raw_o2 = m.groups()
        o1 = format_american_odds(raw_o1.strip('"'))
        o2 = format_american_odds(raw_o2.strip('"'))
        key = pair_key(name_1, name_2)
        if key and o1 and o2:
            n1 = normalize_fighter_name(name_1)
            n2 = normalize_fighter_name(name_2)
            odds_map[key] = {n1: o1, n2: o2}

    # Strategy B: Best-effort matchup text pattern in stripped HTML
    if not odds_map:
        text = re.sub(r"<[^>]+>", " ", unescaped)
        text = re.sub(r"\s+", " ", text)
        text_pair_re = re.compile(
            r"([A-Z][a-zA-Z'.-]+(?:\s+[A-Z][a-zA-Z'.-]+){1,2})\s*"
            r"([+-]\d{3,4})\s*(?:vs\.?|v\.)\s*"
            r"([A-Z][a-zA-Z'.-]+(?:\s+[A-Z][a-zA-Z'.-]+){1,2})\s*"
            r"([+-]\d{3,4})"
        )
        for m in text_pair_re.finditer(text):
            name_1, raw_o1, name_2, raw_o2 = m.groups()
            o1 = format_american_odds(raw_o1)
            o2 = format_american_odds(raw_o2)
            key = pair_key(name_1, name_2)
            if key and o1 and o2:
                n1 = normalize_fighter_name(name_1)
                n2 = normalize_fighter_name(name_2)
                odds_map[key] = {n1: o1, n2: o2}

    return odds_map


def fetch_fightodds_map() -> dict[tuple[str, str], dict[str, str]]:
    """Best-effort fetch from fightodds.io with 10s timeout; silently skips on block/error."""
    try:
        page_html = fetch_text(
            FIGHTODDS_URL,
            timeout=ODDS_FALLBACK_TIMEOUT_SECONDS,
            accept="text/html,application/xhtml+xml",
        )
        return parse_fightodds_html(page_html)
    except Exception:  # noqa: BLE001
        # Quietly skip on bot protection (403/429), timeout, or layout changes.
        return {}


def load_existing_odds_index(output_path: Path) -> tuple[dict[str, dict[str, Any]], dict[tuple[str, str], dict[str, Any]]]:
    """Load previously saved valid odds from existing data/events.json."""
    by_id: dict[str, dict[str, Any]] = {}
    by_pair: dict[tuple[str, str], dict[str, Any]] = {}
    if not output_path.exists():
        return by_id, by_pair

    try:
        data = json.loads(output_path.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return by_id, by_pair

    for ev in data.get("events") or []:
        if not isinstance(ev, dict):
            continue
        for fight in ev.get("fights") or []:
            if not isinstance(fight, dict):
                continue
            odds_a = format_american_odds(fight.get("odds_a"))
            odds_b = format_american_odds(fight.get("odds_b"))
            if not (odds_a and odds_b):
                continue
            record = {
                "odds_a": odds_a,
                "odds_b": odds_b,
                "odds_source": fight.get("odds_source"),
            }
            fight_id = fight.get("id")
            if fight_id:
                by_id[str(fight_id)] = record
            key = pair_key(fight.get("fighter_a"), fight.get("fighter_b"))
            if key:
                by_pair[key] = record
    return by_id, by_pair


def apply_odds(
    events: list[dict[str, Any]],
    odds_api_map: dict[tuple[str, str], dict[str, str]],
    fightodds_map: dict[tuple[str, str], dict[str, str]],
    existing_by_id: dict[str, dict[str, Any]],
    existing_by_pair: dict[tuple[str, str], dict[str, Any]],
) -> None:
    """Populate odds_a, odds_b, odds_source using Tier 1 -> Tier 2 -> Tier 3 precedence."""
    for ev in events:
        for fight in ev.get("fights") or []:
            fa = fight.get("fighter_a")
            fb = fight.get("fighter_b")
            na = normalize_fighter_name(fa)
            nb = normalize_fighter_name(fb)
            key = pair_key(fa, fb)

            # Tier 1: The Odds API
            if key and key in odds_api_map:
                entry = odds_api_map[key]
                oa, ob = entry.get(na), entry.get(nb)
                if oa and ob:
                    fight["odds_a"] = oa
                    fight["odds_b"] = ob
                    fight["odds_source"] = "TheOddsAPI"
                    continue

            # Tier 2: fightodds.io best-effort fallback
            if key and key in fightodds_map:
                entry = fightodds_map[key]
                oa, ob = entry.get(na), entry.get(nb)
                if oa and ob:
                    fight["odds_a"] = oa
                    fight["odds_b"] = ob
                    fight["odds_source"] = "fightodds.io"
                    continue

            # Tier 3: preserve existing valid odds from prior data/events.json
            prev = None
            fight_id = fight.get("id")
            if fight_id and str(fight_id) in existing_by_id:
                prev = existing_by_id[str(fight_id)]
            elif key and key in existing_by_pair:
                prev = existing_by_pair[key]

            if prev:
                fight["odds_a"] = prev["odds_a"]
                fight["odds_b"] = prev["odds_b"]
                fight["odds_source"] = prev.get("odds_source")


def write_output(payload: dict[str, Any], output_path: Path = OUTPUT_PATH) -> None:
    """Write normalized JSON atomically to avoid partial files."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = output_path.with_suffix(".json.tmp")
    tmp_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    tmp_path.replace(output_path)


def main() -> int:
    now_utc = dt.datetime.now(dt.timezone.utc)
    urls = build_query_urls(now_utc)

    successful_requests = 0
    collected_batches: list[list[dict[str, Any]]] = []

    for url in urls:
        try:
            raw_payload = fetch_json(url, timeout=REQUEST_TIMEOUT_SECONDS)
            successful_requests += 1
            collected_batches.append(parse_scoreboard_payload(raw_payload))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ValueError) as exc:
            print(f"[WARN] Request failed for {url}: {exc}", file=sys.stderr)
        except Exception as exc:  # noqa: BLE001
            print(f"[WARN] Unexpected error for {url}: {exc}", file=sys.stderr)

    if successful_requests == 0:
        if OUTPUT_PATH.exists():
            print(
                f"[WARN] All ESPN requests failed; preserving existing {OUTPUT_PATH}.",
                file=sys.stderr,
            )
            return 0
        print("[ERROR] All ESPN requests failed and no existing data/events.json found.", file=sys.stderr)
        return 1

    events = merge_and_sort_events(collected_batches, now_utc)
    if not events and OUTPUT_PATH.exists():
        print(
            f"[WARN] No events returned; preserving existing {OUTPUT_PATH}.",
            file=sys.stderr,
        )
        return 0

    # Safe 2-tier odds enrichment + preservation of prior valid odds
    odds_api_key = os.environ.get("ODDS_API_KEY", "").strip()
    odds_api_map = fetch_the_odds_api_map(odds_api_key) if odds_api_key else {}

    has_missing_odds = any(
        (pair_key(f.get("fighter_a"), f.get("fighter_b")) not in odds_api_map)
        for ev in events
        for f in ev.get("fights") or []
    )
    fightodds_map = fetch_fightodds_map() if has_missing_odds else {}

    existing_by_id, existing_by_pair = load_existing_odds_index(OUTPUT_PATH)
    apply_odds(events, odds_api_map, fightodds_map, existing_by_id, existing_by_pair)

    output_payload = {
        "schema_version": SCHEMA_VERSION,
        "updated_at_utc": format_utc(now_utc),
        "updated_at_kst": format_kst(now_utc),
        "source": "ESPN MMA UFC Scoreboard (public API)",
        "window": {
            "past_days": PAST_DAYS,
            "future_days": FUTURE_DAYS,
        },
        "events": events,
    }
    write_output(output_payload, OUTPUT_PATH)
    print(f"[OK] Saved {len(events)} UFC events to {OUTPUT_PATH}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
