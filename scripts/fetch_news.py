#!/usr/bin/env python3
"""Fetch latest MMA news & YouTube video feeds into data/news.json.

- 100% Python standard library (no pip install required).
- Free, server-less, API-key-less public RSS/Atom ingestion.
- Individual feed error isolation and timeouts so one bad feed never breaks the run.
- Preserves previous data/news.json if all feeds fail.
"""

from __future__ import annotations

import email.utils
import html
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

# KST (UTC+9)
KST = timezone(timedelta(hours=9))

OUTPUT_PATH = Path("data/news.json")
MAX_ITEMS = 80
REQUEST_TIMEOUT = 15
MAX_SUMMARY_LEN = 220

USER_AGENT = (
    "Mozilla/5.0 (compatible; BNBC-NewsBot/1.0; +https://bnbc-hub.github.io/)"
)

# Verified public RSS / Atom / YouTube channel RSS feeds.
# Note: Do NOT add guessed YouTube channel IDs. Verify channel_id (starts with UC...) first.
FEEDS: list[dict[str, Any]] = [
    # --- 해외 MMA 뉴스 (RSS 2.0 / Atom) ---
    {
        "name": "MMA Fighting",
        "url": "https://www.mmafighting.com/rss/current.xml",
        "tags": ["뉴스", "해외"],
        "kind": "news",
    },
    {
        "name": "MMA Mania",
        "url": "https://www.mmamania.com/rss/current.xml",
        "tags": ["뉴스", "해외"],
        "kind": "news",
    },
    {
        "name": "MMA Junkie",
        "url": "https://mmajunkie.usatoday.com/feed",
        "tags": ["뉴스", "해외"],
        "kind": "news",
    },
    {
        "name": "ESPN MMA",
        "url": "https://www.espn.com/espn/rss/mma/news",
        "tags": ["뉴스", "해외"],
        "kind": "news",
    },
    {
        "name": "Sherdog",
        "url": "https://www.sherdog.com/rss/news.xml",
        "tags": ["뉴스", "해외"],
        "kind": "news",
    },
    {
        "name": "Bloody Elbow",
        "url": "https://bloodyelbow.com/feed/",
        "tags": ["뉴스", "해외"],
        "kind": "news",
    },
    {
        "name": "Cageside Press",
        "url": "https://cagesidepress.com/feed/",
        "tags": ["뉴스", "해외"],
        "kind": "news",
    },
    {
        "name": "LowKickMMA",
        "url": "https://lowkickmma.com/feed/",
        "tags": ["뉴스", "해외"],
        "kind": "news",
    },
    {
        "name": "BJPENN.COM",
        "url": "https://www.bjpenn.com/feed/",
        "tags": ["뉴스", "해외"],
        "kind": "news",
    },
    # --- 국내 격투기 뉴스 (RSS 2.0) ---
    {
        "name": "RANK5 컴뱃스포츠",
        "url": "https://www.rank5.kr/rss/S1N10.xml",
        "tags": ["뉴스", "국내"],
        "kind": "news",
    },
    {
        "name": "RANK5 전체기사",
        "url": "https://www.rank5.kr/rss/allArticle.xml",
        "tags": ["뉴스", "국내"],
        "kind": "news",
    },
    # --- 국내/해외 유튜브 영상 (YouTube Atom RSS) ---
    {
        "name": "격시탈 MMA뉴스",
        "url": "https://www.youtube.com/feeds/videos.xml?channel_id=UCqOBMLiSXIxDK7dAzpgB_tQ",
        "tags": ["영상", "국내"],
        "kind": "video",
    },
    {
        "name": "냥냥펀치 아카데미",
        "url": "https://www.youtube.com/feeds/videos.xml?channel_id=UCPHG8GLeLrhxSCCF1MdKZbA",
        "tags": ["영상", "국내"],
        "kind": "video",
    },
    {
        "name": "육PD의 격투기 연구소 (RANK5)",
        "url": "https://www.youtube.com/feeds/videos.xml?channel_id=UCG7-5h7piQGq7yX17ozG_OA",
        "tags": ["영상", "국내"],
        "kind": "video",
    },
    {
        "name": "THE MMA LAB",
        "url": "https://www.youtube.com/feeds/videos.xml?channel_id=UCleNE6l9-aMnoE5h6qI0KMA",
        "tags": ["영상", "해외"],
        "kind": "video",
    },
]

# 추적용 쿼리 파라미터 제거
TRACKING_PARAMS = {
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "fbclid",
    "gclid",
    "ref",
    "mc_cid",
    "mc_eid",
}

TAG_RE = re.compile(r"<[^>]+>")
WS_RE = re.compile(r"\s+")
IMG_SRC_RE = re.compile(r"""<img[^>]+src=["']([^"']+)["']""", re.IGNORECASE)


def local_name(tag: str) -> str:
    """Strip XML namespace from tag name."""
    if "}" in tag:
        return tag.split("}", 1)[1]
    return tag


def strip_html(raw: str, max_len: int = MAX_SUMMARY_LEN) -> str:
    """Remove HTML tags, unescape entities, collapse whitespace."""
    if not raw:
        return ""
    text = html.unescape(raw)
    text = TAG_RE.sub(" ", text)
    text = html.unescape(text)
    text = WS_RE.sub(" ", text).strip()
    if max_len and len(text) > max_len:
        text = text[: max_len - 1].rstrip() + "…"
    return text


def canonicalize_url(url: str) -> str:
    """Normalize URL for deduplication."""
    if not url:
        return ""
    url = url.strip()
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme not in ("http", "https"):
        return ""
    query_pairs = [
        (k, v)
        for k, v in urllib.parse.parse_qsl(parsed.query, keep_blank_values=False)
        if k.lower() not in TRACKING_PARAMS
    ]
    query = urllib.parse.urlencode(sorted(query_pairs))
    path = parsed.path.rstrip("/") or "/"
    return urllib.parse.urlunsplit(
        (parsed.scheme.lower(), parsed.netloc.lower(), path, query, "")
    )


def parse_datetime(raw: str) -> datetime | None:
    """Parse RFC 2822 or ISO 8601 date strings into timezone-aware UTC datetime."""
    if not raw:
        return None
    s = raw.strip()
    # Try RFC 2822 (RSS pubDate)
    try:
        dt = email.utils.parsedate_to_datetime(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except (TypeError, ValueError):
        pass
    # Try ISO 8601 (Atom published/updated)
    try:
        iso = s[:-1] + "+00:00" if s.endswith("Z") else s
        dt = datetime.fromisoformat(iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        pass
    # Fallback common numeric format
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d"):
        try:
            dt = datetime.strptime(s, fmt).replace(tzinfo=KST)
            return dt.astimezone(timezone.utc)
        except ValueError:
            continue
    return None


def extract_image_from_element(el: ET.Element, raw_html: str = "") -> str:
    """Best-effort thumbnail extraction from RSS/Atom/YouTube entry."""
    video_id = ""
    for child in el.iter():
        name = local_name(child.tag)
        if name == "videoId" and (child.text or "").strip():
            video_id = child.text.strip()
        elif name == "thumbnail" and child.attrib.get("url"):
            return child.attrib["url"].strip()
        elif name == "content" and child.attrib.get("url"):
            medium = child.attrib.get("medium", "")
            mime = child.attrib.get("type", "")
            if medium == "image" or mime.startswith("image/"):
                return child.attrib["url"].strip()
        elif name == "enclosure" and child.attrib.get("url"):
            mime = child.attrib.get("type", "")
            if mime.startswith("image/"):
                return child.attrib["url"].strip()

    if raw_html:
        m = IMG_SRC_RE.search(html.unescape(raw_html))
        if m:
            candidate = m.group(1).strip()
            if candidate.startswith(("http://", "https://")):
                return candidate

    if video_id:
        return f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
    return ""


def parse_feed_xml(xml_bytes: bytes, feed_cfg: dict[str, Any]) -> list[dict[str, Any]]:
    """Parse RSS 2.0 or Atom XML bytes into normalized article dicts."""
    root = ET.fromstring(xml_bytes)
    root_name = local_name(root.tag).lower()
    items: list[dict[str, Any]] = []

    if root_name == "rss" or root_name == "rdf":
        entries = [el for el in root.iter() if local_name(el.tag).lower() == "item"]
    else:
        # Atom feed
        entries = [el for el in root.iter() if local_name(el.tag).lower() == "entry"]

    for el in entries:
        title = ""
        link = ""
        raw_summary = ""
        raw_date = ""
        video_id = ""

        for child in el:
            name = local_name(child.tag).lower()
            text = (child.text or "").strip()

            if name == "title" and not title:
                title = strip_html(text, max_len=0)
            elif name == "link" and not link:
                href = (child.attrib.get("href") or "").strip()
                rel = (child.attrib.get("rel") or "alternate").lower()
                if href and rel in ("alternate", ""):
                    link = href
                elif text and text.startswith(("http://", "https://")):
                    link = text
            elif name in ("description", "summary", "encoded") and not raw_summary:
                raw_summary = text
            elif name == "content" and not raw_summary and text:
                raw_summary = text
            elif name == "group":
                # YouTube media:group
                for sub in child:
                    if local_name(sub.tag).lower() == "description" and sub.text:
                        raw_summary = sub.text.strip()
                        break
            elif name in ("pubdate", "published", "updated", "date") and not raw_date:
                raw_date = text
            elif name == "videoid" and text:
                video_id = text

        if not link and video_id:
            link = f"https://www.youtube.com/watch?v={video_id}"

        norm_url = canonicalize_url(link)
        if not title or not norm_url:
            continue

        dt_utc = parse_datetime(raw_date)
        published_at = dt_utc.isoformat().replace("+00:00", "Z") if dt_utc else ""
        published_kst = dt_utc.astimezone(KST).strftime("%Y-%m-%d %H:%M") if dt_utc else ""

        items.append(
            {
                "title": title,
                "url": norm_url,
                "source": feed_cfg["name"],
                "tags": list(feed_cfg["tags"]),
                "kind": feed_cfg.get("kind", "news"),
                "summary": strip_html(raw_summary),
                "image": extract_image_from_element(el, raw_summary),
                "published_at": published_at,
                "published_kst": published_kst,
                "_sort_ts": dt_utc.timestamp() if dt_utc else 0.0,
            }
        )

    return items


def fetch_feed(feed_cfg: dict[str, Any]) -> list[dict[str, Any]]:
    """Download and parse a single feed with timeout and error handling."""
    req = urllib.request.Request(
        feed_cfg["url"],
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        },
    )
    with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT) as resp:
        xml_bytes = resp.read()
    return parse_feed_xml(xml_bytes, feed_cfg)


def build_payload(
    all_items: list[dict[str, Any]],
    succeeded: list[str],
    failed: list[dict[str, str]],
    max_items: int = MAX_ITEMS,
) -> dict[str, Any]:
    """Deduplicate, sort newest-first, and wrap metadata."""
    seen: set[str] = set()
    unique: list[dict[str, Any]] = []

    # Sort newest-first before dedup so latest version wins
    all_items.sort(key=lambda x: x.get("_sort_ts", 0.0), reverse=True)
    for item in all_items:
        url = item["url"]
        if url in seen:
            continue
        seen.add(url)
        cleaned = {k: v for k, v in item.items() if not k.startswith("_")}
        unique.append(cleaned)
        if len(unique) >= max_items:
            break

    now_utc = datetime.now(timezone.utc)
    return {
        "updated_at": now_utc.isoformat().replace("+00:00", "Z"),
        "updated_kst": now_utc.astimezone(KST).strftime("%Y-%m-%d %H:%M KST"),
        "total": len(unique),
        "sources_ok": succeeded,
        "sources_failed": failed,
        "items": unique,
    }


def main() -> int:
    all_items: list[dict[str, Any]] = []
    succeeded: list[str] = []
    failed: list[dict[str, str]] = []

    for feed_cfg in FEEDS:
        name = feed_cfg["name"]
        try:
            items = fetch_feed(feed_cfg)
            print(f"[OK]   {name}: {len(items)} items")
            all_items.extend(items)
            succeeded.append(name)
        except (urllib.error.URLError, TimeoutError, ET.ParseError, OSError, ValueError) as exc:
            msg = f"{type(exc).__name__}: {exc}"
            print(f"[FAIL] {name}: {msg}", file=sys.stderr)
            failed.append({"name": name, "error": msg})
        except Exception as exc:  # noqa: BLE001 — keep pipeline alive on unexpected errors
            msg = f"{type(exc).__name__}: {exc}"
            print(f"[FAIL] {name}: {msg}", file=sys.stderr)
            failed.append({"name": name, "error": msg})

    if not all_items:
        print(
            "[WARN] No items collected from any feed; preserving existing data/news.json.",
            file=sys.stderr,
        )
        return 0 if OUTPUT_PATH.exists() else 1

    payload = build_payload(all_items, succeeded, failed)
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(
        f"[DONE] Saved {payload['total']} items to {OUTPUT_PATH} "
        f"(ok={len(succeeded)}, failed={len(failed)})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
