#!/usr/bin/env python3
"""
BNBC MMA v214: 뉴스/유튜브 10슬라이드 히어로 배너 수집 & 한국어 격투기 헤드라인 의역 파이프라인
- schema_version: 2 (source_stats / updated_at / feed_status / items)
- RSS (<item>) 및 Atom/YouTube (<entry>) 모두 파싱 지원
- pubDate / published / updated 타임스탬프 UTC 정규화 후 최신순 정렬 & URL+제목 중복 제거
- 피드별 독립 예외 격리(403/404/타임아웃 시 해당 피드만 건너뛰고 요약 테이블 출력)
- 무료 번역 엔드포인트(Google Translate gtx / MyMemory) 안전 폴백 + 로컬 격투기 용어 사전
- --output 지정 시 원자적 파일 저장 (전체 피드 실패 시 기존 정상 파일 보존 및 exit(1))
"""
from __future__ import annotations

import argparse
import email.utils
import json
import os
import re
import sys
import tempfile
import urllib.parse
import urllib.request
from urllib.parse import urljoin
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

SCHEMA_VERSION = 2
BUILD_VERSION = "v215"

RSS_FEEDS: List[Tuple[str, str, str]] = [
    ("MMA Fighting", "https://www.mmafighting.com/rss/current", "global"),
    ("MMA Junkie", "https://mmajunkie.usatoday.com/feed", "global"),
    ("Sherdog", "https://www.sherdog.com/rss/news.xml", "global"),
    ("LowKick MMA", "https://www.lowkickmma.com/feed/", "global"),
    ("Bloody Elbow", "https://bloodyelbow.com/feed/", "global"),
    # YouTube Atom 피드 예시 (채널 ID 유지 시 자동 병합, 404/타임아웃 시 격리)
    ("격시탈 MMA뉴스", "https://www.youtube.com/feeds/videos.xml?channel_id=UCqOBMLiSXIxDK7dAzpgB_tQ", "youtube"),
]

FIGHTER_GLOSSARY: List[Tuple[str, str]] = [
    ("Alex Pereira", "알렉스 페레이라"),
    ("Islam Makhachev", "이슬람 마카체프"),
    ("Ilia Topuria", "일리아 토푸리아"),
    ("Jon Jones", "존 존스"),
    ("Tom Aspinall", "톰 아스피날"),
    ("Merab Dvalishvili", "메라브 드발리시빌리"),
    ("Dricus Du Plessis", "드리쿠스 두 플레시스"),
    ("Belal Muhammad", "벨랄 무하마드"),
    ("Alexandre Pantoja", "알렉산드레 판토자"),
    ("Max Holloway", "맥스 할로웨이"),
    ("Charles Oliveira", "찰스 올리베이라"),
    ("Arman Tsarukyan", "아르만 사루키안"),
    ("Magomed Ankalaev", "마고메드 안칼라예프"),
    ("Sean O'Malley", "션 오말리"),
    ("Sean Strickland", "션 스트릭랜드"),
    ("Khamzat Chimaev", "함자트 치마예프"),
    ("Alexander Volkanovski", "알렉산더 볼카노프스키"),
    ("Dustin Poirier", "더스틴 포이리에"),
    ("Justin Gaethje", "저스틴 게이치"),
    ("Conor McGregor", "코너 맥그리거"),
    ("Israel Adesanya", "이스라엘 아데산야"),
    ("Leon Edwards", "리온 에드워즈"),
    ("Jiří Procházka", "이리 프로하즈카"),
    ("Jiri Prochazka", "이리 프로하즈카"),
    ("Korean Zombie", "코리안 좀비"),
    ("Chan Sung Jung", "정찬성"),
    ("Choi Doo-ho", "최두호"),
    ("Park Hyun-sung", "박현성"),
    ("Park Jun-yong", "박준용"),
    ("Dana White", "데이나 화이트"),
    ("Ariel Helwani", "아리엘 헬와니"),
]

MMA_PHRASE_MAP: List[Tuple[str, str]] = [
    ("title fight", "타이틀전"),
    ("title shot", "타이틀 도전권"),
    ("main event", "메인 이벤트"),
    ("co-main event", "코메인 이벤트"),
    ("press conference", "기자회견"),
    ("weigh-in results", "계체량 결과"),
    ("weigh-in", "계체량"),
    ("fight card", "대진표"),
    ("full card", "전체 대진"),
    ("face-off", "페이스오프"),
    ("calls out", "정면 도발"),
    ("booked for", "대진 확정"),
    ("targeted for", "매치업 추진"),
    ("set for", "개최 확정"),
    ("expected to face", "맞대결 유력"),
    ("to face", "맞대결"),
    ("wins by knockout", "KO 승리"),
    ("wins by TKO", "TKO 승리"),
    ("wins by submission", "서브미션 승리"),
    ("wins by decision", "판정 승리"),
    ("knockout", "KO"),
    ("submission", "서브미션"),
    ("unanimous decision", "만장일치 판정"),
    ("split decision", "스플릿 판정"),
    ("rematch", "재대결"),
    ("trilogy", "3차전"),
    ("retires", "전격 은퇴"),
    ("retirement", "은퇴"),
    ("returns", "복귀전"),
    ("comeback", "복귀"),
    ("injured", "부상 이탈"),
    ("out of", "출전 무산"),
    ("signs", "계약 체결"),
    ("announces", "공식 발표"),
    ("reveals", "전격 공개"),
    ("defeats", "격파"),
    ("beats", "꺾고 승리"),
    ("highlights", "하이라이트"),
    ("preview", "프리뷰"),
    ("predictions", "승부 예측"),
    ("rumor", "이적·대진 루머"),
    ("exclusive", "단독"),
    ("breaking", "속보"),
    ("official", "공식"),
    ("rankings", "랭킹"),
    ("schedule", "일정"),
    ("Def.", "승"),
    ("TKO", "TKO"),
    ("Sub", "서브미션"),
]


def parse_published_ts(raw_date: str) -> float:
    s = str(raw_date or "").strip()
    if not s:
        return 0.0
    try:
        dt = email.utils.parsedate_to_datetime(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp()
    except Exception:
        pass
    try:
        iso = s.replace("Z", "+00:00")
        dt = datetime.fromisoformat(iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp()
    except Exception:
        return 0.0


def format_utc_iso(raw_date: str) -> str:
    ts = parse_published_ts(raw_date)
    if ts > 0:
        return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat()
    return str(raw_date or "").strip()


def _format_kst_short(raw_date: str) -> str:
    ts = parse_published_ts(raw_date)
    if ts > 0:
        dt_kst = datetime.fromtimestamp(ts, tz=timezone(timedelta(hours=9)))
        return dt_kst.strftime("%Y-%m-%d %H:%M")
    return str(raw_date or "").strip()[:16]


def is_english_dominant(text: str) -> bool:
    s = str(text or "").strip()
    if not s:
        return False
    ko = len(re.findall(r"[가-힣]", s))
    en = len(re.findall(r"[A-Za-z]", s))
    return en >= 10 and en > ko * 1.8


def apply_mma_postprocess(text: str) -> str:
    t = str(text or "").strip()
    for en, ko in FIGHTER_GLOSSARY:
        t = re.sub(re.escape(en), ko, t, flags=re.IGNORECASE)
    for en, ko in MMA_PHRASE_MAP:
        t = re.sub(re.escape(en), ko, t, flags=re.IGNORECASE)
    t = re.sub(r"\s{2,}", " ", t).strip()
    t = re.sub(r"^(UFC|PFL|RIZIN|BELLATOR)\s+속보\s*[:\-]\s*", r"[\1 속보] ", t, flags=re.IGNORECASE)
    return t


def _translate_google_gtx(text: str, timeout: float = 6.0) -> str:
    q = urllib.parse.quote(text)
    url = f"https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ko&dt=t&q={q}"
    req = urllib.request.Request(url, headers={"User-Agent": "BNBC-MMA-Hub/2.14"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        if isinstance(data, list) and data and isinstance(data[0], list):
            parts = [seg[0] for seg in data[0] if isinstance(seg, list) and seg and seg[0]]
            return "".join(parts).strip()
    return ""


def _translate_mymemory(text: str, timeout: float = 4.0) -> str:
    q = urllib.parse.quote(text)
    url = f"https://api.mymemory.translated.net/get?q={q}&langpair=en|ko"
    req = urllib.request.Request(url, headers={"User-Agent": "BNBC-MMA-Hub/2.14"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        tr = (data.get("responseData") or {}).get("translatedText") or ""
        return tr.strip()


def translate_mma_headline(title: str, allow_network: bool = True) -> Dict[str, str]:
    orig = str(title or "").strip()
    if not orig:
        return {"ko": "BNBC 주요 격투기 소식", "orig": ""}
    if not is_english_dominant(orig):
        return {"ko": apply_mma_postprocess(orig), "orig": ""}

    translated = ""
    if allow_network:
        for fn in (_translate_google_gtx, _translate_mymemory):
            try:
                cand = fn(orig)
                if cand and cand != orig:
                    translated = cand
                    break
            except Exception:
                continue

    if translated:
        polished = apply_mma_postprocess(translated)
        return {"ko": polished, "orig": orig}

    local = apply_mma_postprocess(orig)
    return {"ko": local if local != orig else f"[해외 격투기] {orig}", "orig": orig}



def is_placeholder_or_homepage_item(title: str, url: str, source: str) -> bool:
    t = re.sub(r"^\[해외\s*격투기\]\s*", "", str(title or "").strip(), flags=re.IGNORECASE).strip()
    s = str(source or "").strip()
    if not t:
        return True
    if s and t.lower() == s.lower():
        return True
    u = str(url or "").strip()
    if u:
        parsed = urllib.parse.urlparse(u)
        if parsed.scheme in ("http", "https") and (parsed.path in ("", "/") and not parsed.query):
            return True
    return False


def translate_to_ko(title: str, allow_network: bool = True) -> Dict[str, str]:
    """Alias wrapper for translating English MMA headlines to natural Korean with orig_title preserved."""
    return translate_mma_headline(title, allow_network=allow_network)


def _strip_ns(tag: str) -> str:
    return tag.split("}", 1)[-1] if "}" in tag else tag


def _extract_yt_id(url: str) -> str:
    m = re.search(r"(?:youtu\.be/|youtube\.com/(?:watch\?v=|shorts/|embed/))([A-Za-z0-9_-]{11})", str(url or ""))
    return m.group(1) if m else ""


def _extract_thumb_from_node(node: ET.Element, link: str = "") -> str:
    yt_id = ""
    html_blobs: List[str] = []
    for ch in node.iter():
        ctag = _strip_ns(ch.tag).lower()
        if ctag in ("thumbnail", "content") and ch.attrib.get("url"):
            u = ch.attrib.get("url", "").strip()
            if u.startswith("//"):
                u = "https:" + u
            elif link and u and not u.startswith(("http://", "https://", "data:")):
                u = urljoin(link, u)
            if u.startswith(("http://", "https://")) and ("video" not in ch.attrib.get("type", "").lower()):
                return u
        elif ctag == "enclosure" and ch.attrib.get("url"):
            t = ch.attrib.get("type", "").lower()
            u = ch.attrib.get("url", "").strip()
            if u.startswith("//"):
                u = "https:" + u
            elif link and u and not u.startswith(("http://", "https://", "data:")):
                u = urljoin(link, u)
            if u.startswith(("http://", "https://")) and (not t or t.startswith("image/")):
                return u
        elif ctag == "videoid" and ch.text:
            yt_id = ch.text.strip()
        elif ctag in ("description", "encoded", "summary", "content") and ch.text:
            html_blobs.append(ch.text)
    if not yt_id:
        yt_id = _extract_yt_id(link)
    if yt_id:
        return f"https://i.ytimg.com/vi/{yt_id}/hqdefault.jpg"
    for blob in html_blobs:
        m = re.search(r'<img[^>]+src=["\']([^"\']+)["\']', blob, flags=re.IGNORECASE)
        if m:
            cand = m.group(1).strip()
            if cand.startswith("//"):
                cand = "https:" + cand
            elif link and not cand.startswith(("http://", "https://", "data:")):
                cand = urljoin(link, cand)
            if cand.startswith(("http://", "https://")):
                return cand
    return ""


def parse_rss_items(
    xml_bytes: bytes,
    source: str,
    category: str = "global",
    limit: int = 10,
    allow_network: bool = True,
) -> List[Dict[str, str]]:
    items: List[Dict[str, str]] = []
    root = ET.fromstring(xml_bytes)

    # RSS 2.0 <item>
    rss_nodes = root.findall(".//item")
    if rss_nodes:
        for node in rss_nodes[:limit]:
            raw_title = (node.findtext("title") or "").strip()
            link = (node.findtext("link") or "").strip()
            pub = (node.findtext("pubDate") or node.findtext("date") or "").strip()
            if not raw_title or is_placeholder_or_homepage_item(raw_title, link, source):
                continue
            thumb = _extract_thumb_from_node(node, link)
            tr = translate_mma_headline(raw_title, allow_network=allow_network)
            items.append({
                "source": source,
                "category": category,
                "title": tr["ko"],
                "orig_title": tr["orig"],
                "url": link,
                "thumb": thumb,
                "image": thumb,
                "thumbnail": thumb,
                "date": _format_kst_short(pub),
                "published_at": format_utc_iso(pub),
            })
        return items

    # Atom / YouTube <entry>
    for elem in root.iter():
        if _strip_ns(elem.tag) != "entry":
            continue
        raw_title = ""
        link = ""
        pub = ""
        for ch in elem:
            ctag = _strip_ns(ch.tag)
            if ctag == "title" and ch.text:
                raw_title = ch.text.strip()
            elif ctag == "link":
                href = ch.attrib.get("href") or ""
                if href:
                    link = href.strip()
                elif ch.text:
                    link = ch.text.strip()
            elif ctag in ("published", "updated") and ch.text and not pub:
                pub = ch.text.strip()
        if not raw_title or is_placeholder_or_homepage_item(raw_title, link, source):
            continue
        thumb = _extract_thumb_from_node(elem, link)
        tr = translate_mma_headline(raw_title, allow_network=allow_network)
        items.append({
            "source": source,
            "category": category,
            "title": tr["ko"],
            "orig_title": tr["orig"],
            "url": link,
            "thumb": thumb,
            "image": thumb,
            "thumbnail": thumb,
            "date": _format_kst_short(pub),
            "published_at": format_utc_iso(pub),
        })
        if len(items) >= limit:
            break
    return items


def sort_and_dedupe_items(items: List[Dict[str, str]], limit_total: int = 10) -> List[Dict[str, str]]:
    seen_urls = set()
    seen_titles = set()
    deduped: List[Dict[str, str]] = []
    for it in sorted(items, key=lambda x: parse_published_ts(x.get("published_at", "")), reverse=True):
        url_key = (it.get("url") or "").strip().lower()
        title_key = re.sub(r"\s+", " ", (it.get("title") or "").strip().lower())
        if (not url_key and not title_key) or is_placeholder_or_homepage_item(it.get('title', ''), it.get('url', ''), it.get('source', '')):
            continue
        if (url_key and url_key in seen_urls) or (title_key and title_key in seen_titles):
            continue
        if url_key:
            seen_urls.add(url_key)
        if title_key:
            seen_titles.add(title_key)
        deduped.append(it)
        if len(deduped) >= limit_total:
            break
    return deduped


def format_source_stats_table(source_stats: Dict[str, Dict[str, object]]) -> str:
    lines = [
        "[fetch_news] === Feed Summary ===",
        f"{'Source':<20} {'OK':<5} {'HTTP':<6} {'Count':<6} {'Latest':<20} Error",
        "-" * 82,
    ]
    for src, st in source_stats.items():
        ok_txt = "PASS" if st.get("ok") else "FAIL"
        http_txt = str(st.get("status", "-"))
        cnt_txt = str(st.get("count", 0))
        latest_txt = str(st.get("latest_published_at", "") or "-")[:19]
        err_txt = str(st.get("error", "") or "-")
        lines.append(f"{src:<20} {ok_txt:<5} {http_txt:<6} {cnt_txt:<6} {latest_txt:<20} {err_txt}")
    return "\n".join(lines)


def build_news_payload(
    limit_total: int = 10,
    feeds: Optional[List[Tuple[str, str, str]]] = None,
    allow_network: bool = True,
    timeout: float = 10.0,
) -> Dict[str, object]:
    active_feeds = feeds if feeds is not None else RSS_FEEDS
    all_items: List[Dict[str, str]] = []
    feed_status: Dict[str, str] = {}
    source_stats: Dict[str, Dict[str, object]] = {}

    for source, url, cat in active_feeds:
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "Mozilla/5.0 (compatible; BNBC-MMA-Hub/2.14; +https://bnbc-hub.github.io)"},
            )
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                status = int(getattr(resp, "status", resp.getcode()) or 200)
                body = resp.read()
                parsed = parse_rss_items(body, source, cat, limit=8, allow_network=allow_network)
                latest_pub = ""
                if parsed:
                    newest = max(parsed, key=lambda x: parse_published_ts(x.get("published_at", "")))
                    latest_pub = newest.get("published_at", "")
                feed_status[source] = f"ok:{status}:{len(parsed)}"
                source_stats[source] = {
                    "ok": True,
                    "status": status,
                    "count": len(parsed),
                    "latest_published_at": latest_pub,
                    "error": "",
                }
                all_items.extend(parsed)
        except Exception as exc:
            err_name = type(exc).__name__
            feed_status[source] = f"error:{err_name}"
            source_stats[source] = {
                "ok": False,
                "status": 0,
                "count": 0,
                "latest_published_at": "",
                "error": f"{err_name}: {exc}",
            }
            continue

    print(format_source_stats_table(source_stats), file=sys.stderr)

    top_items = sort_and_dedupe_items(all_items, limit_total=limit_total)
    return {
        "schema_version": SCHEMA_VERSION,
        "version": BUILD_VERSION,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "feed_status": feed_status,
        "source_stats": source_stats,
        "items": top_items,
    }


def atomic_write_json(path: Path, payload: Dict[str, object]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(prefix=".news_", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, indent=2)
        os.replace(tmp_path, path)
    except Exception:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass
        raise


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Fetch latest BNBC MMA news JSON (schema v2)")
    parser.add_argument("--output", type=str, default="", help="Optional output path (e.g. data/news.json)")
    parser.add_argument("--limit", type=int, default=10, help="Max total items")
    args = parser.parse_args(argv)

    payload = build_news_payload(limit_total=max(1, args.limit))
    items = payload.get("items") or []
    if not items:
        print("[fetch_news] ERROR: 0 news items collected across all feeds; preserving existing output file.", file=sys.stderr)
        return 1

    if args.output:
        atomic_write_json(Path(args.output), payload)
        print(f"[fetch_news] Wrote {len(items)} sorted items (schema v{SCHEMA_VERSION}) to {args.output}", file=sys.stderr)
    else:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
