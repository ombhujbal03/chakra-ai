"""
CHAKRA-AI Global Live Media & Social Feed Aggregator
====================================================
Aggregates keyless, multi-hazard updates across all 5 monitored hazards:
  - Cyclone
  - Landslide
  - Volcano
  - Earthquake
  - Avalanche

Sources (all keyless, fetched concurrently with per-source timeouts):
  1. Official Alerts (`official`): NDMA SACHET India CAP/RSS/JSON, GDACS Multi-Hazard RSS,
     USGS M4.5+ Earthquake Atom, Smithsonian GVP Weekly Volcanic Activity RSS.
  2. News Channels (`news`): Google News RSS multi-hazard search + NDTV, The Hindu,
     India Today, and Times of India RSS feeds filtered by hazard keywords.
  3. YouTube News (`youtube`): Free YouTube Atom XML feeds for major global & Indian
     news channels filtered by hazard keywords, including video thumbnails.
  4. Social Media (`social`): Public Bluesky search API (when accessible) and Mastodon
     public hashtag timelines (#avalanche, #landslide, #cyclone, #earthquake, #volcano).
"""

from __future__ import annotations

import asyncio
import hashlib
import html
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Dict, List, Optional, Tuple

import httpx
from fastapi import APIRouter, Query

router = APIRouter(prefix="/api/v1/media", tags=["Live Media & Social Feed"])

MEDIA_CACHE_TTL_SECONDS = 720.0  # 12-minute TTL cache

_media_cache: Dict[str, Any] = {
    "items": [],
    "last_synced_utc": "",
    "counts_by_source": {},
    "counts_by_hazard": {},
    "source_health": {},
    "expires_at": 0.0,
}
_media_cache_lock = asyncio.Lock()

VALID_HAZARDS = ("cyclone", "landslide", "volcano", "earthquake", "avalanche")
VALID_SOURCES = ("official", "news", "youtube", "social")

GOOGLE_NEWS_MULTI_HAZARD_RSS = (
    "https://news.google.com/rss/search?"
    "q=(avalanche+OR+landslide+OR+cyclone+OR+earthquake+OR+volcano)+when:7d"
    "&hl=en-IN&gl=IN&ceid=IN:en"
)

NEWS_RSS_FEEDS: List[Tuple[str, str]] = [
    ("NDTV India", "https://feeds.feedburner.com/ndtvnews-india-news"),
    ("The Hindu", "https://www.thehindu.com/news/national/feeder/default.rss"),
    ("India Today", "https://www.indiatoday.in/rss/home"),
    ("Times of India", "https://timesofindia.indiatimes.com/rssfeeds/-2128936835.cms"),
]

YOUTUBE_CHANNELS: List[Tuple[str, str]] = [
    ("BBC News", "UC16niRr50-MSBwiO3YDb3RA"),
    ("WION", "UC_gUM8rL-Lrg6O3adPW9K1g"),
    ("NDTV", "UCZFMm1mMw0F81Z37aaEzTUA"),
    ("India Today", "UCYPvAwZP8pZhSMW8qs7cVCw"),
    ("Al Jazeera English", "UCNye-wNBqNL5ZzHSJj3l8Bg"),
    ("DD News", "UCKwucPzHZ7zCUIf7If-Wo1g"),
    ("DW News", "UCknLrEdhRCp1aegoMqRaCZg"),
    ("Sky News", "UCoMdktPbSTixAyNGwb-UYkQ"),
    ("CNA", "UCo8bcnLyZH8tBIH9V1mLgqQ"),
    ("CNN", "UCupvZG-5ko_eiXAupbDfxWw"),
]

SACHET_CAP_FEED_URL = "https://sachet.ndma.gov.in/CapFeed"
SACHET_PUBLIC_ALERTS_URL = "https://sachet.ndma.gov.in/cap_public_website/FetchAllAlertDetails"
GDACS_RSS_URL = "https://www.gdacs.org/xml/rss.xml"
USGS_ATOM_URL = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.atom"
GVP_WEEKLY_RSS_URL = "https://volcano.si.edu/news/WeeklyVolcanoRSS.xml"

BLUESKY_SEARCH_URL = (
    "https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts"
    "?q=avalanche+OR+landslide+OR+cyclone+OR+earthquake+OR+volcano&limit=20"
)
MASTODON_TAG_BASE = "https://mastodon.social/api/v1/timelines/tag"

_SPORTS_NOISE_RE = re.compile(
    r"\b(?:nhl|nba|nfl|mlb|hockey|colorado avalanche|avalanche vs|vs avalanche|"
    r"carolina hurricanes|ice hockey|fantasy hockey|box office|netflix|trailer|"
    r"album|concert|bitcoin|crypto|memecoin|wwe|cricket|ipl)\b",
    re.IGNORECASE,
)

_HAZARD_PATTERNS: List[Tuple[str, re.Pattern[str]]] = [
    ("avalanche", re.compile(r"\b(?:avalanche|avalanches|snowslide|snow slab)\b", re.IGNORECASE)),
    ("landslide", re.compile(r"\b(?:landslide|landslides|landslip|mudslide|debris flow|slope failure)\b", re.IGNORECASE)),
    ("cyclone", re.compile(r"\b(?:cyclone|cyclonic|typhoon|hurricane|tropical storm|storm surge|deep depression)\b", re.IGNORECASE)),
    ("volcano", re.compile(r"\b(?:volcano|volcanic|eruption|erupting|ash plume|pyroclastic|caldera|magma|lava flow)\b", re.IGNORECASE)),
    ("earthquake", re.compile(r"\b(?:earthquake|earthquakes|quake|seismic|tremor|aftershock|magnitude\s+\d|m\s?\d\.\d)\b", re.IGNORECASE)),
]

_WORD_NUMBERS: Dict[str, int] = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
    "eleven": 11, "twelve": 12, "fifteen": 15, "twenty": 20,
}

_STOPWORDS = {
    "the", "a", "an", "in", "on", "at", "of", "to", "for", "as", "by", "after",
    "and", "or", "is", "are", "was", "were", "with", "from", "over", "under",
    "near", "hit", "hits", "leaves", "triggered", "swept", "report", "reports",
    "update", "updates", "breaking", "news", "watch", "live", "video", "alert",
}

_REGION_KEYWORDS: List[Tuple[str, Tuple[str, ...]]] = [
    ("India & South Asia", (
        "india", "kashmir", "j&k", "ladakh", "kupwara", "gurez", "sonamarg", "gulmarg",
        "himachal", "uttarakhand", "chamoli", "kedarnath", "sikkim", "wayanad", "kerala",
        "maharashtra", "tamil nadu", "puducherry", "pondicherry", "odisha", "bengal",
        "assam", "arunachal", "imd", "ndma", "sachet", "nepal", "pakistan", "karakoram",
        "bangladesh", "sri lanka", "bhutan", "himalaya", "arabian sea", "bay of bengal",
        "machil", "dras", "bandipora", "chamba", "srinagar",
    )),
    ("Asia-Pacific", (
        "japan", "tokyo", "hokkaido", "niseko", "hakuba", "noto", "indonesia", "java",
        "sumatra", "bali", "marapi", "lewatobi", "krakatau", "semeru", "philippines",
        "manila", "taal", "kanlaon", "mayon", "taiwan", "china", "sichuan", "tibet",
        "new zealand", "australia", "fiji", "vanuatu", "tonga", "papua", "kamchatka",
        "kuril", "pacific", "malaysia", "myanmar", "thailand", "vietnam",
    )),
    ("Americas", (
        "usa", "united states", "california", "alaska", "hawaii", "kilauea", "kīlauea",
        "mauna loa", "washington", "oregon", "colorado", "utah", "wyoming", "jackson hole",
        "mammoth", "canada", "whistler", "banff", "british columbia", "mexico", "chile",
        "andes", "peru", "colombia", "ecuador", "argentina", "caribbean", "atlantic",
        "florida", "puerto rico", "guatemala", "fuego", "popocatepetl",
    )),
    ("Europe & Mediterranean", (
        "italy", "etna", "vesuvius", "stromboli", "iceland", "reykjanes", "grindavik",
        "switzerland", "zermatt", "france", "chamonix", "austria", "tirol", "tyrol",
        "alps", "greece", "santorini", "turkey", "spain", "canary", "la palma",
        "norway", "scotland", "uk", "portugal", "azores",
    )),
    ("Middle East & Africa", (
        "iran", "afghanistan", "ethiopia", "afar", "erta ale", "congo", "nyiragongo",
        "reunion", "réunion", "madagascar", "mozambique", "morocco", "algeria",
        "egypt", "yemen", "oman", "saudi",
    )),
]


def _strip_html(raw: str) -> str:
    if not raw:
        return ""
    txt = html.unescape(raw)
    txt = re.sub(r"<(?:br|/p|/div|/li|/tr)[^>]*>", " ", txt, flags=re.IGNORECASE)
    txt = re.sub(r"<[^>]+>", "", txt)
    txt = re.sub(r"\s+", " ", txt).strip()
    return txt


def _truncate(text: str, max_len: int = 220) -> str:
    clean = _strip_html(text)
    if len(clean) <= max_len:
        return clean
    return clean[: max_len - 1].rstrip() + "…"


def _detect_hazard_type(text: str) -> Optional[str]:
    if not text or _SPORTS_NOISE_RE.search(text):
        return None
    for hazard, pattern in _HAZARD_PATTERNS:
        if pattern.search(text):
            return hazard
    return None


def _infer_region(text: str) -> str:
    low = text.lower()
    for region, keywords in _REGION_KEYWORDS:
        if any(kw in low for kw in keywords):
            return region
    return "Global"


def _parse_datetime_utc(raw: str, fallback: datetime) -> datetime:
    if not raw:
        return fallback
    s = raw.strip()
    try:
        # Handle ISO timestamps (2026-12-29T12:30:00Z / +00:00)
        if "T" in s and (s.endswith("Z") or "+" in s[10:] or "-" in s[10:]):
            iso = s[:-1] + "+00:00" if s.endswith("Z") else s
            dt = datetime.fromisoformat(iso)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)
    except Exception:
        pass
    try:
        dt = parsedate_to_datetime(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        pass
    # Handle SACHET style e.g. "Tue Dec 29 22:00:00 IST 2026"
    try:
        clean_ist = re.sub(r"\s+IST\s+", " ", s)
        dt = datetime.strptime(clean_ist, "%a %b %d %H:%M:%S %Y")
        # Convert IST (UTC+05:30) to UTC roughly by subtracting 330 min
        ts = dt.timestamp() - (5.5 * 3600)
        return datetime.fromtimestamp(ts, tz=timezone.utc)
    except Exception:
        return fallback


def _keyword_set(title: str) -> set[str]:
    tokens = re.findall(r"[a-z0-9]+", title.lower())
    out: set[str] = set()
    for tok in tokens:
        if tok in _STOPWORDS:
            continue
        if tok in _WORD_NUMBERS:
            out.add(str(_WORD_NUMBERS[tok]))
        elif len(tok) > 1 or tok.isdigit():
            out.add(tok)
    return out


def _make_item_id(source_type: str, source_name: str, url: str, title: str) -> str:
    seed = f"{source_type}|{source_name}|{url}|{title}".encode("utf-8", errors="ignore")
    return "media-" + hashlib.md5(seed).hexdigest()[:14]


def _build_item(
    *,
    hazard_type: str,
    source_type: str,
    source_name: str,
    title: str,
    summary: str,
    url: str,
    published_dt: datetime,
    region: Optional[str] = None,
    thumbnail_url: Optional[str] = None,
) -> Dict[str, Any]:
    clean_title = _strip_html(title)
    clean_summary = _truncate(summary or clean_title, 220)
    resolved_region = region or _infer_region(f"{clean_title} {clean_summary} {source_name}")
    return {
        "id": _make_item_id(source_type, source_name, url, clean_title),
        "hazard_type": hazard_type,
        "source_type": source_type,
        "source_name": source_name,
        "title": clean_title,
        "summary": clean_summary,
        "url": url,
        "thumbnail_url": thumbnail_url,
        "published_at": published_dt.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "published_display": published_dt.strftime("%Y-%m-%d %H:%M UTC"),
        "region": resolved_region,
        "_dt": published_dt,
        "_tokens": _keyword_set(clean_title),
    }


def _are_near_duplicates(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    if a["hazard_type"] != b["hazard_type"]:
        return False
    day_diff = abs((a["_dt"].date() - b["_dt"].date()).days)
    if day_diff > 1:
        return False
    ta = a["_tokens"]
    tb = b["_tokens"]
    if not ta or not tb:
        return False
    shared = len(ta & tb)
    overlap = shared / min(len(ta), len(tb))
    return shared >= 2 and overlap > 0.50


def _source_priority(item: Dict[str, Any]) -> Tuple[int, int, float]:
    # Prefer official -> youtube -> news -> social when deduplicating same story,
    # while breaking ties by longer title and fresher publish time.
    prio = {"official": 4, "youtube": 3, "news": 2, "social": 1}.get(item["source_type"], 0)
    return (prio, len(item["title"]), item["_dt"].timestamp())


def _deduplicate_items(candidates: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen_urls: set[str] = set()
    seen_titles: set[str] = set()
    exact_filtered: List[Dict[str, Any]] = []

    # Sort newest first before exact pass
    sorted_candidates = sorted(candidates, key=lambda x: x["_dt"].timestamp(), reverse=True)
    for item in sorted_candidates:
        norm_url = item["url"].split("?")[0].strip().lower() if item["url"] else ""
        norm_title = re.sub(r"[^a-z0-9]+", " ", item["title"].lower()).strip()
        if not norm_title:
            continue
        if norm_url and norm_url in seen_urls:
            continue
        if norm_title in seen_titles:
            continue
        if norm_url:
            seen_urls.add(norm_url)
        seen_titles.add(norm_title)
        exact_filtered.append(item)

    clusters: List[Dict[str, Any]] = []
    for cand in exact_filtered:
        matched_idx = None
        for idx, existing in enumerate(clusters):
            if _are_near_duplicates(cand, existing):
                matched_idx = idx
                break
        if matched_idx is None:
            clusters.append(cand)
        else:
            if _source_priority(cand) > _source_priority(clusters[matched_idx]):
                clusters[matched_idx] = cand

    clusters.sort(key=lambda x: x["_dt"].timestamp(), reverse=True)
    cleaned: List[Dict[str, Any]] = []
    for item in clusters:
        out = {k: v for k, v in item.items() if not k.startswith("_")}
        cleaned.append(out)
    return cleaned


def _detect_sachet_hazard(disaster_type: str, warning_message: str) -> Optional[str]:
    combo = f"{disaster_type} {warning_message}".lower()
    if any(k in combo for k in ("avalanche", "snowfall", "snow slide", "cold wave")):
        if "avalanche" in combo or "snowfall" in combo or "snow" in combo:
            return "avalanche"
    if any(k in combo for k in ("landslide", "mudslide", "landslip")):
        return "landslide"
    if any(k in combo for k in ("cyclone", "cyclonic", "squall", "storm surge", "gale", "high wind", "coastal")):
        return "cyclone"
    if any(k in combo for k in ("earthquake", "tremor", "seismic")):
        return "earthquake"
    if any(k in combo for k in ("volcano", "volcanic", "eruption")):
        return "volcano"
    return None


async def _fetch_official_sources(client: httpx.AsyncClient, now_utc: datetime) -> Tuple[List[Dict[str, Any]], bool]:
    items: List[Dict[str, Any]] = []
    any_ok = False

    async def fetch_sachet_cap() -> None:
        nonlocal any_ok
        # Try SACHET CapFeed XML first
        try:
            resp = await client.get(SACHET_CAP_FEED_URL, timeout=6.0)
            if resp.status_code == 200 and resp.content and resp.text.lstrip().startswith("<"):
                if "<rss" in resp.text[:400].lower() or "<feed" in resp.text[:400].lower():
                    root = ET.fromstring(resp.content)
                    for el in root.findall(".//item")[:25]:
                        t = el.findtext("title") or ""
                        d = el.findtext("description") or ""
                        link = el.findtext("link") or "https://sachet.ndma.gov.in/"
                        pub = _parse_datetime_utc(el.findtext("pubDate") or "", now_utc)
                        haz = _detect_sachet_hazard(t, d)
                        if haz:
                            items.append(_build_item(
                                hazard_type=haz,
                                source_type="official",
                                source_name="NDMA SACHET (CAP)",
                                title=t,
                                summary=d,
                                url=link,
                                published_dt=pub,
                                region="India & South Asia",
                            ))
                    any_ok = True
        except Exception:
            pass

        # Keyless SACHET live alert JSON endpoint
        try:
            resp = await client.get(SACHET_PUBLIC_ALERTS_URL, timeout=7.0)
            if resp.status_code == 200:
                payload = resp.json()
                if isinstance(payload, list):
                    any_ok = True
                    for alert in payload[:40]:
                        dtype = str(alert.get("disaster_type") or "")
                        msg = str(alert.get("warning_message") or "")
                        area = str(alert.get("area_description") or "")
                        sev = str(alert.get("severity") or "WATCH")
                        src = str(alert.get("alert_source") or "NDMA SACHET")
                        haz = _detect_sachet_hazard(dtype, f"{msg} {area}")
                        if not haz:
                            continue
                        pub = _parse_datetime_utc(str(alert.get("effective_start_time") or ""), now_utc)
                        title = f"[{sev}] {dtype}: {area[:95]}" if area else f"[{sev}] {dtype}"
                        items.append(_build_item(
                            hazard_type=haz,
                            source_type="official",
                            source_name=f"SACHET · {src}",
                            title=title,
                            summary=msg,
                            url="https://sachet.ndma.gov.in/",
                            published_dt=pub,
                            region="India & South Asia",
                        ))
        except Exception:
            pass

    async def fetch_gdacs() -> None:
        nonlocal any_ok
        try:
            resp = await client.get(GDACS_RSS_URL, timeout=8.0)
            if resp.status_code == 200 and resp.content:
                root = ET.fromstring(resp.content)
                any_ok = True
                for el in root.findall("./channel/item")[:45]:
                    t = (el.findtext("title") or "").strip()
                    d = (el.findtext("description") or "").strip()
                    link = (el.findtext("link") or "https://www.gdacs.org/").strip()
                    pub = _parse_datetime_utc((el.findtext("pubDate") or "").strip(), now_utc)
                    haz = _detect_hazard_type(f"{t} {d}")
                    if not haz:
                        continue
                    items.append(_build_item(
                        hazard_type=haz,
                        source_type="official",
                        source_name="GDACS (UN / EC)",
                        title=t,
                        summary=d,
                        url=link,
                        published_dt=pub,
                    ))
        except Exception:
            pass

    async def fetch_usgs() -> None:
        nonlocal any_ok
        try:
            resp = await client.get(USGS_ATOM_URL, timeout=7.0)
            if resp.status_code == 200 and resp.content:
                root = ET.fromstring(resp.content)
                any_ok = True
                ns = {"atom": "http://www.w3.org/2005/Atom"}
                for entry in root.findall("atom:entry", ns)[:18]:
                    t = (entry.findtext("atom:title", default="", namespaces=ns) or "").strip()
                    if not t:
                        continue
                    link_el = entry.find("atom:link", ns)
                    url = link_el.attrib.get("href", "https://earthquake.usgs.gov/") if link_el is not None else "https://earthquake.usgs.gov/"
                    summ = (entry.findtext("atom:summary", default="", namespaces=ns) or "").strip()
                    upd = (entry.findtext("atom:updated", default="", namespaces=ns) or "").strip()
                    pub = _parse_datetime_utc(upd, now_utc)
                    items.append(_build_item(
                        hazard_type="earthquake",
                        source_type="official",
                        source_name="USGS Earthquake Hazards",
                        title=t,
                        summary=summ or f"Official USGS seismic bulletin: {t}",
                        url=url,
                        published_dt=pub,
                    ))
        except Exception:
            pass

    async def fetch_gvp() -> None:
        nonlocal any_ok
        try:
            resp = await client.get(GVP_WEEKLY_RSS_URL, timeout=7.0)
            if resp.status_code == 200 and resp.content:
                root = ET.fromstring(resp.content)
                any_ok = True
                for el in root.findall("./channel/item")[:15]:
                    t = (el.findtext("title") or "").strip()
                    d = (el.findtext("description") or "").strip()
                    link = (el.findtext("link") or "https://volcano.si.edu/").strip()
                    pub = _parse_datetime_utc((el.findtext("pubDate") or "").strip(), now_utc)
                    if not t:
                        continue
                    items.append(_build_item(
                        hazard_type="volcano",
                        source_type="official",
                        source_name="Smithsonian GVP",
                        title=t,
                        summary=d,
                        url=link,
                        published_dt=pub,
                    ))
        except Exception:
            pass

    await asyncio.gather(fetch_sachet_cap(), fetch_gdacs(), fetch_usgs(), fetch_gvp())
    return items, any_ok


async def _fetch_news_sources(client: httpx.AsyncClient, now_utc: datetime) -> Tuple[List[Dict[str, Any]], bool]:
    items: List[Dict[str, Any]] = []
    any_ok = False

    async def fetch_google_news() -> None:
        nonlocal any_ok
        try:
            resp = await client.get(GOOGLE_NEWS_MULTI_HAZARD_RSS, timeout=8.0)
            if resp.status_code == 200 and resp.content:
                root = ET.fromstring(resp.content)
                any_ok = True
                for el in root.findall("./channel/item")[:80]:
                    raw_t = (el.findtext("title") or "").strip()
                    link = (el.findtext("link") or "").strip()
                    pub_raw = (el.findtext("pubDate") or "").strip()
                    src_el = el.find("source")
                    src_name = (src_el.text or "").strip() if src_el is not None and src_el.text else "Google News"
                    if not raw_t or not link:
                        continue
                    clean_t = raw_t
                    suffix = f" - {src_name}"
                    if clean_t.endswith(suffix):
                        clean_t = clean_t[: -len(suffix)].strip()
                    elif " - " in clean_t:
                        clean_t = clean_t.rsplit(" - ", 1)[0].strip()
                    haz = _detect_hazard_type(clean_t)
                    if not haz:
                        continue
                    pub = _parse_datetime_utc(pub_raw, now_utc)
                    items.append(_build_item(
                        hazard_type=haz,
                        source_type="news",
                        source_name=src_name,
                        title=clean_t,
                        summary=f"{src_name} hazard report covering {haz} developments.",
                        url=link,
                        published_dt=pub,
                    ))
        except Exception:
            pass

    async def fetch_outlet_rss(outlet: str, feed_url: str) -> None:
        nonlocal any_ok
        try:
            resp = await client.get(feed_url, timeout=7.0)
            if resp.status_code == 200 and resp.content:
                root = ET.fromstring(resp.content)
                any_ok = True
                for el in root.findall("./channel/item")[:40]:
                    t = (el.findtext("title") or "").strip()
                    d = (el.findtext("description") or "").strip()
                    link = (el.findtext("link") or "").strip()
                    pub_raw = (el.findtext("pubDate") or "").strip()
                    if not t or not link:
                        continue
                    haz = _detect_hazard_type(f"{t} {d}")
                    if not haz:
                        continue
                    pub = _parse_datetime_utc(pub_raw, now_utc)
                    items.append(_build_item(
                        hazard_type=haz,
                        source_type="news",
                        source_name=outlet,
                        title=t,
                        summary=d,
                        url=link,
                        published_dt=pub,
                    ))
        except Exception:
            pass

    await asyncio.gather(
        fetch_google_news(),
        *(fetch_outlet_rss(outlet, url) for outlet, url in NEWS_RSS_FEEDS),
    )
    return items, any_ok


async def _fetch_youtube_sources(client: httpx.AsyncClient, now_utc: datetime) -> Tuple[List[Dict[str, Any]], bool]:
    items: List[Dict[str, Any]] = []
    any_ok = False
    ns = {
        "atom": "http://www.w3.org/2005/Atom",
        "media": "http://search.yahoo.com/mrss/",
        "yt": "http://www.youtube.com/xml/schemas/2015",
    }

    async def fetch_channel(channel_name: str, channel_id: str) -> None:
        nonlocal any_ok
        feed_url = f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}"
        try:
            resp = await client.get(feed_url, timeout=7.0)
            if resp.status_code == 200 and resp.content:
                root = ET.fromstring(resp.content)
                any_ok = True
                for entry in root.findall("atom:entry", ns)[:15]:
                    t = (entry.findtext("atom:title", default="", namespaces=ns) or "").strip()
                    link_el = entry.find("atom:link", ns)
                    url = link_el.attrib.get("href", "") if link_el is not None else ""
                    pub_raw = (entry.findtext("atom:published", default="", namespaces=ns) or "").strip()
                    media_grp = entry.find("media:group", ns)
                    desc = ""
                    thumb = None
                    if media_grp is not None:
                        desc = (media_grp.findtext("media:description", default="", namespaces=ns) or "").strip()
                        thumb_el = media_grp.find("media:thumbnail", ns)
                        if thumb_el is not None:
                            thumb = thumb_el.attrib.get("url")
                    if not t or not url:
                        continue
                    haz = _detect_hazard_type(f"{t} {desc[:280]}")
                    if not haz:
                        continue
                    pub = _parse_datetime_utc(pub_raw, now_utc)
                    items.append(_build_item(
                        hazard_type=haz,
                        source_type="youtube",
                        source_name=f"{channel_name} (YouTube)",
                        title=t,
                        summary=desc or f"Video report from {channel_name}",
                        url=url,
                        published_dt=pub,
                        thumbnail_url=thumb,
                    ))
        except Exception:
            pass

    await asyncio.gather(*(fetch_channel(name, cid) for name, cid in YOUTUBE_CHANNELS))
    return items, any_ok


async def _fetch_social_sources(client: httpx.AsyncClient, now_utc: datetime) -> Tuple[List[Dict[str, Any]], bool]:
    items: List[Dict[str, Any]] = []
    any_ok = False

    async def fetch_bluesky() -> None:
        nonlocal any_ok
        try:
            resp = await client.get(BLUESKY_SEARCH_URL, timeout=6.0)
            if resp.status_code == 200:
                data = resp.json()
                posts = data.get("posts") if isinstance(data, dict) else None
                if isinstance(posts, list):
                    any_ok = True
                    for post in posts[:20]:
                        record = post.get("record") or {}
                        text = str(record.get("text") or "").strip()
                        haz = _detect_hazard_type(text)
                        if not haz:
                            continue
                        author = post.get("author") or {}
                        handle = str(author.get("handle") or "bsky.social")
                        display = str(author.get("displayName") or handle)
                        uri = str(post.get("uri") or "")
                        rkey = uri.rsplit("/", 1)[-1] if "/" in uri else ""
                        url = f"https://bsky.app/profile/{handle}/post/{rkey}" if rkey else f"https://bsky.app/profile/{handle}"
                        pub = _parse_datetime_utc(str(record.get("createdAt") or ""), now_utc)
                        headline = _truncate(text, 105)
                        items.append(_build_item(
                            hazard_type=haz,
                            source_type="social",
                            source_name=f"Bluesky · {display}",
                            title=headline,
                            summary=text,
                            url=url,
                            published_dt=pub,
                        ))
        except Exception:
            pass

    async def fetch_mastodon_tag(tag: str) -> None:
        nonlocal any_ok
        try:
            resp = await client.get(f"{MASTODON_TAG_BASE}/{tag}?limit=10", timeout=6.0)
            if resp.status_code == 200:
                statuses = resp.json()
                if isinstance(statuses, list):
                    any_ok = True
                    for st in statuses:
                        raw_content = str(st.get("content") or "")
                        text = _strip_html(raw_content)
                        if len(text) < 20:
                            continue
                        if _SPORTS_NOISE_RE.search(text):
                            continue
                        # Filter out spam/bot noise or non-Latin garbled fragments where needed
                        haz = _detect_hazard_type(f"#{tag} {text}") or tag
                        acct = st.get("account") or {}
                        acct_name = str(acct.get("display_name") or acct.get("username") or "Mastodon User").strip()
                        acct_handle = str(acct.get("acct") or "").strip()
                        url = str(st.get("url") or st.get("uri") or "https://mastodon.social/")
                        pub = _parse_datetime_utc(str(st.get("created_at") or ""), now_utc)
                        thumb = None
                        media_atts = st.get("media_attachments") or []
                        if media_atts and isinstance(media_atts, list):
                            first = media_atts[0]
                            if isinstance(first, dict) and first.get("type") == "image":
                                thumb = first.get("preview_url") or first.get("url")
                        title = _truncate(text, 110)
                        items.append(_build_item(
                            hazard_type=haz,
                            source_type="social",
                            source_name=f"Mastodon · {acct_name or acct_handle}",
                            title=title,
                            summary=text,
                            url=url,
                            published_dt=pub,
                            thumbnail_url=thumb,
                        ))
        except Exception:
            pass

    await asyncio.gather(
        fetch_bluesky(),
        *(fetch_mastodon_tag(tag) for tag in VALID_HAZARDS),
    )
    return items, any_ok


async def collect_media_feed(force_refresh: bool = False) -> Dict[str, Any]:
    now_mono = time.monotonic()
    if (
        not force_refresh
        and _media_cache["items"]
        and now_mono < float(_media_cache["expires_at"])
    ):
        return {
            "items": list(_media_cache["items"]),
            "last_synced_utc": _media_cache["last_synced_utc"],
            "counts_by_source": dict(_media_cache["counts_by_source"]),
            "counts_by_hazard": dict(_media_cache["counts_by_hazard"]),
            "source_health": dict(_media_cache["source_health"]),
        }

    async with _media_cache_lock:
        now_mono = time.monotonic()
        if (
            not force_refresh
            and _media_cache["items"]
            and now_mono < float(_media_cache["expires_at"])
        ):
            return {
                "items": list(_media_cache["items"]),
                "last_synced_utc": _media_cache["last_synced_utc"],
                "counts_by_source": dict(_media_cache["counts_by_source"]),
                "counts_by_hazard": dict(_media_cache["counts_by_hazard"]),
                "source_health": dict(_media_cache["source_health"]),
            }

        now_utc = datetime.now(timezone.utc)
        now_utc_str = now_utc.strftime("%Y-%m-%d %H:%M UTC")
        headers = {"User-Agent": "Mozilla/5.0 (compatible; CHAKRA-AI/3.0)"}

        try:
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=True, headers=headers) as client:
                (
                    (official_items, official_ok),
                    (news_items, news_ok),
                    (yt_items, yt_ok),
                    (social_items, social_ok),
                ) = await asyncio.gather(
                    _fetch_official_sources(client, now_utc),
                    _fetch_news_sources(client, now_utc),
                    _fetch_youtube_sources(client, now_utc),
                    _fetch_social_sources(client, now_utc),
                )

            combined = official_items + news_items + yt_items + social_items
            deduped = _deduplicate_items(combined)

            if deduped:
                counts_by_source = {s: 0 for s in VALID_SOURCES}
                counts_by_hazard = {h: 0 for h in VALID_HAZARDS}
                for item in deduped:
                    st = item["source_type"]
                    ht = item["hazard_type"]
                    if st in counts_by_source:
                        counts_by_source[st] += 1
                    if ht in counts_by_hazard:
                        counts_by_hazard[ht] += 1

                source_health = {
                    "official": official_ok,
                    "news": news_ok,
                    "youtube": yt_ok,
                    "social": social_ok,
                }
                _media_cache["items"] = deduped
                _media_cache["last_synced_utc"] = now_utc_str
                _media_cache["counts_by_source"] = counts_by_source
                _media_cache["counts_by_hazard"] = counts_by_hazard
                _media_cache["source_health"] = source_health
                _media_cache["expires_at"] = time.monotonic() + MEDIA_CACHE_TTL_SECONDS
        except Exception:
            pass

        if not _media_cache["items"]:
            _media_cache["last_synced_utc"] = _media_cache["last_synced_utc"] or now_utc_str
            _media_cache["counts_by_source"] = {s: 0 for s in VALID_SOURCES}
            _media_cache["counts_by_hazard"] = {h: 0 for h in VALID_HAZARDS}
            _media_cache["source_health"] = {s: False for s in VALID_SOURCES}

        return {
            "items": list(_media_cache["items"]),
            "last_synced_utc": _media_cache["last_synced_utc"],
            "counts_by_source": dict(_media_cache["counts_by_source"]),
            "counts_by_hazard": dict(_media_cache["counts_by_hazard"]),
            "source_health": dict(_media_cache["source_health"]),
        }


@router.get("/feed")
async def get_media_feed(
    hazard: Optional[str] = Query(None, description="cyclone | landslide | volcano | earthquake | avalanche"),
    source_type: Optional[str] = Query(None, description="official | news | youtube | social"),
    region: Optional[str] = Query(None, description="Region filter substring"),
    limit: int = Query(150, ge=1, le=300),
    force_refresh: bool = Query(False),
):
    data = await collect_media_feed(force_refresh=force_refresh)
    filtered = data["items"]

    if hazard and hazard.strip().lower() not in ("", "all", "all hazards"):
        target_h = hazard.strip().lower()
        filtered = [item for item in filtered if item["hazard_type"] == target_h]

    if source_type and source_type.strip().lower() not in ("", "all", "all sources"):
        target_s = source_type.strip().lower()
        filtered = [item for item in filtered if item["source_type"] == target_s]

    if region and region.strip().lower() not in ("", "all", "all regions"):
        target_r = region.strip().lower()
        filtered = [item for item in filtered if target_r in item["region"].lower()]

    sliced = filtered[:limit]
    return {
        "status": "ok",
        "items": sliced,
        "last_synced_utc": data["last_synced_utc"],
        "counts_by_source": data["counts_by_source"],
        "counts_by_hazard": data["counts_by_hazard"],
        "source_health": data["source_health"],
        "total_count": len(filtered),
    }
