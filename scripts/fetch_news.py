#!/usr/bin/env python3
"""
BNBC MMA v120: 뉴스/유튜브 10슬라이드 히어로 배너 수집 & 한국어 격투기 헤드라인 의역 파이프라인
- 무료 번역 엔드포인트(MyMemory / Google Translate gtx) 안전 폴백 포함
- 네트워크 실패 또는 한도 초과 시 UFC/MMA 전문 용어 사전 기반 로컬 의역으로 자동 폴백
- 파이터명 한글 표기 보정 및 박력 있는 한국어 격투기 헤드라인 후처리
"""
from __future__ import annotations

import json
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Dict, List, Tuple

RSS_FEEDS: List[Tuple[str, str, str]] = [
    ("MMA Fighting", "https://www.mmafighting.com/rss/current", "global"),
    ("MMA Junkie", "https://mmajunkie.usatoday.com/feed", "global"),
    ("Sherdog", "https://www.sherdog.com/rss/news.xml", "global"),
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
]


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


def _translate_google_gtx(text: str, timeout: float = 4.0) -> str:
    q = urllib.parse.quote(text)
    url = f"https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ko&dt=t&q={q}"
    req = urllib.request.Request(url, headers={"User-Agent": "BNBC-MMA-Hub/1.20"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        if isinstance(data, list) and data and isinstance(data[0], list):
            parts = [seg[0] for seg in data[0] if isinstance(seg, list) and seg and seg[0]]
            return "".join(parts).strip()
    return ""


def _translate_mymemory(text: str, timeout: float = 4.0) -> str:
    q = urllib.parse.quote(text)
    url = f"https://api.mymemory.translated.net/get?q={q}&langpair=en|ko"
    req = urllib.request.Request(url, headers={"User-Agent": "BNBC-MMA-Hub/1.20"})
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

    # 네트워크 불가 시 로컬 용어 사전 의역 폴백
    local = apply_mma_postprocess(orig)
    return {"ko": local if local != orig else f"[해외 격투기] {orig}", "orig": orig}


def parse_rss_items(xml_bytes: bytes, source: str, category: str = "global", limit: int = 10) -> List[Dict[str, str]]:
    items: List[Dict[str, str]] = []
    root = ET.fromstring(xml_bytes)
    for node in root.findall(".//item")[:limit]:
        raw_title = (node.findtext("title") or "").strip()
        link = (node.findtext("link") or "").strip()
        pub = (node.findtext("pubDate") or "").strip()
        tr = translate_mma_headline(raw_title, allow_network=True)
        items.append({
            "source": source,
            "category": category,
            "title": tr["ko"],
            "orig_title": tr["orig"],
            "url": link,
            "published_at": pub,
        })
    return items


def build_news_payload(limit_total: int = 10) -> Dict[str, object]:
    all_items: List[Dict[str, str]] = []
    for source, url, cat in RSS_FEEDS:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "BNBC-MMA-Hub/1.81"})
            with urllib.request.urlopen(req, timeout=6.0) as resp:
                status = getattr(resp, "status", resp.getcode())
                body = resp.read()
                parsed = parse_rss_items(body, source, cat, limit=6)
                print(
                    f"[fetch_news] {source}: HTTP {status}, parsed {len(parsed)} items",
                    file=sys.stderr,
                )
                all_items.extend(parsed)
        except Exception as exc:
            print(
                f"[fetch_news] {source}: FAILED ({type(exc).__name__}: {exc})",
                file=sys.stderr,
            )
            continue
    return {
        "version": "v181",
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "items": all_items[:limit_total],
    }


if __name__ == "__main__":
    payload = build_news_payload(10)
    if not payload["items"]:
        print("[fetch_news] ERROR: 0 news items collected across all RSS feeds.", file=sys.stderr)
        sys.exit(1)
    print(json.dumps(payload, ensure_ascii=False, indent=2))
