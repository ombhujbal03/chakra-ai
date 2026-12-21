"""
Multi-Source Tropical Cyclone Consensus & Freshness Verification Engine
Queries GDACS, NOAA NHC, NASA EONET v3, and Open-Meteo in parallel,
deduplicates matching systems (~400 km or normalized name), enforces a 36h
freshness cutoff (classifying older systems as ARCHIVED_STALE), and scores
active systems as VERIFIED_LIVE / LIKELY_ACTIVE / UNCONFIRMED.
"""

import asyncio
import math
import re
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

FRESHNESS_CUTOFF_HOURS = 36.0
DEDUP_DISTANCE_KM = 400.0
_CONSENSUS_CACHE_TTL_SEC = 45.0
_consensus_cache: Dict[str, Any] = {"expires_at": 0.0, "payload": None}
_consensus_lock = asyncio.Lock()

TROPICAL_TITLE_RE = re.compile(
    r"cyclone|hurricane|typhoon|tropical storm|tropical depression|depression|\b\d{2}[ABWP]\b",
    re.IGNORECASE,
)
NAME_PREFIX_RE = re.compile(
    r"^(?:extremely severe|very severe|severe|super|intense|moderate)?\s*"
    r"(?:tropical cyclone|tropical storm|tropical depression|cyclonic storm|hurricane|typhoon|tc)\s+",
    re.IGNORECASE,
)
DESIGNATOR_SUFFIX_RE = re.compile(r"\s*(?:·|-)?\s*\b\d{2}[ABWPSC]\b.*$", re.IGNORECASE)


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    earth_r = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2.0) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(d_lng / 2.0) ** 2
    )
    return earth_r * 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def _normalize_storm_name(raw_name: str) -> str:
    cleaned = NAME_PREFIX_RE.sub("", str(raw_name or "").strip())
    cleaned = DESIGNATOR_SUFFIX_RE.sub("", cleaned).strip()
    return re.sub(r"[^a-z0-9]", "", cleaned.lower())


def _clean_display_name(raw_name: str) -> str:
    cleaned = NAME_PREFIX_RE.sub("", str(raw_name or "").strip()).strip()
    return cleaned or str(raw_name or "Unnamed System").strip()


def _parse_iso_utc(raw_str: Optional[str]) -> Optional[datetime]:
    if not raw_str:
        return None
    txt = str(raw_str).strip()
    if not txt:
        return None
    try:
        if txt.endswith("Z"):
            txt = txt[:-1] + "+00:00"
        dt = datetime.fromisoformat(txt)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        pass

    for fmt in (
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d %H:%M",
        "%Y-%m-%d",
        "%a, %d %b %Y %H:%M:%S %Z",
        "%a, %d %b %Y %H:%M:%S %z",
    ):
        try:
            dt = datetime.strptime(txt, fmt)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc)
        except Exception:
            continue
    return None


def _parse_nhc_coord(raw_val: Any) -> Optional[float]:
    if raw_val is None:
        return None
    if isinstance(raw_val, (int, float)):
        return float(raw_val)
    txt = str(raw_val).strip().upper()
    m = re.match(r"^(-?\d+(?:\.\d+)?)\s*([NSEW]?)$", txt)
    if not m:
        return None
    val = float(m.group(1))
    hemi = m.group(2)
    if hemi in ("S", "W") and val > 0:
        val = -val
    return val


def _extract_eonet_mag_kt(pt: Dict[str, Any]) -> int:
    mag = pt.get("magnitudeValue")
    if mag is None:
        return 0
    try:
        val = float(mag)
    except Exception:
        return 0
    unit = str(pt.get("magnitudeUnit") or "").lower()
    if "km" in unit or "kph" in unit:
        return round(val * 0.539957)
    if "mph" in unit:
        return round(val * 0.868976)
    if "m/s" in unit:
        return round(val * 1.94384)
    return round(val)


async def _fetch_gdacs(client: httpx.AsyncClient) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    t0 = time.perf_counter()
    url = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC"
    candidates: List[Dict[str, Any]] = []
    try:
        resp = await client.get(url, timeout=7.5)
        latency_ms = round((time.perf_counter() - t0) * 1000)
        if resp.status_code != 200:
            return [], {"online": False, "latency_ms": latency_ms, "candidate_count": 0, "error": f"HTTP {resp.status_code}"}
        payload = resp.json()
        features = payload.get("features") if isinstance(payload, dict) else []
        if not isinstance(features, list):
            features = []
        for feat in features:
            props = feat.get("properties") or {}
            geom = feat.get("geometry") or {}
            coords = geom.get("coordinates") or []
            if not isinstance(coords, list) or len(coords) < 2:
                continue
            try:
                lng = round(float(coords[0]), 2)
                lat = round(float(coords[1]), 2)
            except Exception:
                continue

            raw_name = str(props.get("name") or props.get("eventname") or f"GDACS TC {props.get('eventid', '')}").strip()
            clean_name = _clean_display_name(raw_name)
            norm_name = _normalize_storm_name(clean_name)

            sev_data = props.get("severitydata") or {}
            raw_sev = sev_data.get("severity")
            sev_unit = str(sev_data.get("severityunit") or "").lower()
            wind_kt = 0
            if raw_sev is not None:
                try:
                    sev_num = float(raw_sev)
                    wind_kt = round(sev_num * 0.539957) if "km" in sev_unit else round(sev_num)
                except Exception:
                    wind_kt = 0

            dt_iso = str(props.get("todate") or props.get("datemodified") or props.get("fromdate") or "")
            parsed_dt = _parse_iso_utc(dt_iso)
            event_id = str(props.get("eventid") or norm_name or f"gdacs_{lat}_{lng}")
            report_url = (props.get("url") or {}).get("report") if isinstance(props.get("url"), dict) else None

            candidates.append(
                {
                    "id": f"gdacs_{event_id}".lower(),
                    "name": clean_name,
                    "raw_title": raw_name,
                    "norm_name": norm_name,
                    "lat": lat,
                    "lng": lng,
                    "wind_kt": wind_kt,
                    "pressure_hpa": None,
                    "source": "GDACS",
                    "last_fix_dt": parsed_dt,
                    "last_fix_utc": parsed_dt.isoformat().replace("+00:00", "Z") if parsed_dt else dt_iso,
                    "source_url": report_url,
                    "alert_level": str(props.get("alertlevel") or "Orange"),
                    "population_text": sev_data.get("severitytext") or props.get("htmldescription"),
                    "track_points": [],
                }
            )
        return candidates, {"online": True, "latency_ms": latency_ms, "candidate_count": len(candidates)}
    except Exception as exc:
        latency_ms = round((time.perf_counter() - t0) * 1000)
        return [], {"online": False, "latency_ms": latency_ms, "candidate_count": 0, "error": str(exc)[:120]}


async def _fetch_noaa_nhc(client: httpx.AsyncClient) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    t0 = time.perf_counter()
    url = "https://www.nhc.noaa.gov/CurrentStorms.json"
    candidates: List[Dict[str, Any]] = []
    try:
        resp = await client.get(url, timeout=6.5)
        latency_ms = round((time.perf_counter() - t0) * 1000)
        if resp.status_code != 200:
            return [], {"online": False, "latency_ms": latency_ms, "candidate_count": 0, "error": f"HTTP {resp.status_code}"}
        payload = resp.json()
        storms = payload.get("activeStorms") if isinstance(payload, dict) else []
        if not isinstance(storms, list):
            storms = []
        for st in storms:
            lat = _parse_nhc_coord(st.get("latitudeNumeric") if st.get("latitudeNumeric") is not None else st.get("lat"))
            lng = _parse_nhc_coord(st.get("longitudeNumeric") if st.get("longitudeNumeric") is not None else st.get("lon"))
            if lat is None or lng is None:
                continue
            lat = round(lat, 2)
            lng = round(lng, 2)
            raw_name = str(st.get("name") or st.get("classification") or "NHC Storm").strip()
            clean_name = _clean_display_name(raw_name)
            norm_name = _normalize_storm_name(clean_name)

            try:
                wind_kt = round(float(st.get("intensity") or 0))
            except Exception:
                wind_kt = 0
            try:
                pressure_hpa = round(float(st.get("pressure"))) if st.get("pressure") else None
            except Exception:
                pressure_hpa = None

            dt_iso = str(st.get("lastUpdate") or "")
            parsed_dt = _parse_iso_utc(dt_iso)
            pub_adv = st.get("publicAdvisory") or {}
            src_url = pub_adv.get("url") if isinstance(pub_adv, dict) else None
            storm_id = str(st.get("id") or norm_name).lower()

            candidates.append(
                {
                    "id": f"nhc_{storm_id}",
                    "name": clean_name,
                    "raw_title": f"{st.get('classification', 'Tropical Cyclone')} {clean_name}".strip(),
                    "norm_name": norm_name,
                    "lat": lat,
                    "lng": lng,
                    "wind_kt": wind_kt,
                    "pressure_hpa": pressure_hpa,
                    "source": "NOAA_NHC",
                    "last_fix_dt": parsed_dt,
                    "last_fix_utc": parsed_dt.isoformat().replace("+00:00", "Z") if parsed_dt else dt_iso,
                    "source_url": src_url,
                    "alert_level": "Red" if wind_kt >= 64 else "Orange",
                    "population_text": None,
                    "track_points": [],
                }
            )
        return candidates, {"online": True, "latency_ms": latency_ms, "candidate_count": len(candidates)}
    except Exception as exc:
        latency_ms = round((time.perf_counter() - t0) * 1000)
        return [], {"online": False, "latency_ms": latency_ms, "candidate_count": 0, "error": str(exc)[:120]}


async def _fetch_nasa_eonet(client: httpx.AsyncClient) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    t0 = time.perf_counter()
    url = "https://eonet.gsfc.nasa.gov/api/v3/events?category=severeStorms&status=open"
    candidates: List[Dict[str, Any]] = []
    try:
        resp = await client.get(url, timeout=8.0)
        latency_ms = round((time.perf_counter() - t0) * 1000)
        if resp.status_code != 200:
            return [], {"online": False, "latency_ms": latency_ms, "candidate_count": 0, "error": f"HTTP {resp.status_code}"}
        payload = resp.json()
        events = payload.get("events") if isinstance(payload, dict) else []
        if not isinstance(events, list):
            events = []
        for ev in events:
            raw_title = str(ev.get("title") or "").strip()
            if not TROPICAL_TITLE_RE.search(raw_title):
                continue
            geom = ev.get("geometry") or []
            if not isinstance(geom, list) or not geom:
                continue
            latest = geom[-1]
            coords = latest.get("coordinates") or []
            if not isinstance(coords, list) or len(coords) < 2:
                continue
            try:
                lng = round(float(coords[0]), 2)
                lat = round(float(coords[1]), 2)
            except Exception:
                continue

            clean_name = _clean_display_name(raw_title)
            norm_name = _normalize_storm_name(clean_name)

            wind_kt = 0
            for pt in reversed(geom):
                w = _extract_eonet_mag_kt(pt)
                if w > 0:
                    wind_kt = w
                    break

            dt_iso = str(latest.get("date") or "")
            parsed_dt = _parse_iso_utc(dt_iso)

            track_points: List[Dict[str, Any]] = []
            for pt in geom[-14:]:
                pt_coords = pt.get("coordinates") or []
                if not isinstance(pt_coords, list) or len(pt_coords) < 2:
                    continue
                try:
                    pt_lng = round(float(pt_coords[0]), 2)
                    pt_lat = round(float(pt_coords[1]), 2)
                except Exception:
                    continue
                track_points.append(
                    {
                        "lat": pt_lat,
                        "lng": pt_lng,
                        "date": str(pt.get("date") or dt_iso),
                        "wind_kt": _extract_eonet_mag_kt(pt) or wind_kt,
                    }
                )

            sources = ev.get("sources") or []
            src_url = sources[0].get("url") if (isinstance(sources, list) and sources and isinstance(sources[0], dict)) else ev.get("link")
            ev_id = str(ev.get("id") or norm_name).lower()

            candidates.append(
                {
                    "id": ev_id,
                    "eonet_id": str(ev.get("id") or ""),
                    "name": clean_name,
                    "raw_title": raw_title,
                    "norm_name": norm_name,
                    "lat": lat,
                    "lng": lng,
                    "wind_kt": wind_kt,
                    "pressure_hpa": None,
                    "source": "NASA_EONET",
                    "last_fix_dt": parsed_dt,
                    "last_fix_utc": parsed_dt.isoformat().replace("+00:00", "Z") if parsed_dt else dt_iso,
                    "source_url": src_url,
                    "alert_level": "Red" if wind_kt >= 64 else "Orange",
                    "population_text": None,
                    "track_points": track_points,
                }
            )
        return candidates, {"online": True, "latency_ms": latency_ms, "candidate_count": len(candidates)}
    except Exception as exc:
        latency_ms = round((time.perf_counter() - t0) * 1000)
        return [], {"online": False, "latency_ms": latency_ms, "candidate_count": 0, "error": str(exc)[:120]}


async def _verify_open_meteo_storm(
    client: httpx.AsyncClient, lat: float, lng: float
) -> Dict[str, Any]:
    """Query Open-Meteo 5-point eyewall sampling (center + ±0.35° cardinal points) for independent physical wind/MSLP check."""
    d = 0.35
    pts = [
        (lat, lng),
        (max(-85.0, min(85.0, lat + d)), lng),
        (max(-85.0, min(85.0, lat - d)), lng),
        (lat, lng + d),
        (lat, lng - d),
    ]
    lats_str = ",".join(f"{p[0]:.2f}" for p in pts)
    lngs_str = ",".join(f"{p[1]:.2f}" for p in pts)
    url = (
        f"https://api.open-meteo.com/v1/forecast"
        f"?latitude={lats_str}&longitude={lngs_str}"
        f"&current=wind_speed_10m,wind_gusts_10m,pressure_msl,wind_direction_10m"
        f"&wind_speed_unit=kn&cell_selection=sea"
    )
    t0 = time.perf_counter()
    try:
        resp = await client.get(url, timeout=6.0)
        latency_ms = round((time.perf_counter() - t0) * 1000)
        if resp.status_code != 200:
            return {"online": False, "latency_ms": latency_ms, "verified": False}
        data = resp.json()
        items = data if isinstance(data, list) else [data]
        winds: List[float] = []
        gusts: List[float] = []
        pressures: List[float] = []
        best_dir = 0
        best_w = -1.0
        for item in items:
            cur = item.get("current") if isinstance(item, dict) else None
            if not isinstance(cur, dict):
                continue
            w = float(cur.get("wind_speed_10m") or 0.0)
            g = float(cur.get("wind_gusts_10m") or w)
            p = cur.get("pressure_msl")
            winds.append(w)
            gusts.append(g)
            if p is not None:
                pressures.append(float(p))
            if w >= best_w:
                best_w = w
                best_dir = round(float(cur.get("wind_direction_10m") or 0.0))

        if not winds:
            return {"online": True, "latency_ms": latency_ms, "verified": False}

        max_wind_kt = round(max(winds))
        max_gust_kt = round(max(gusts)) if gusts else max_wind_kt
        min_mslp = round(min(pressures), 1) if pressures else None
        physical_vote = max_wind_kt >= 34 or (min_mslp is not None and min_mslp <= 1002.0)

        return {
            "online": True,
            "latency_ms": latency_ms,
            "verified": physical_vote,
            "wind_kt": max_wind_kt,
            "gust_kt": max_gust_kt,
            "pressure_hpa": min_mslp,
            "wind_dir_deg": best_dir,
        }
    except Exception:
        latency_ms = round((time.perf_counter() - t0) * 1000)
        return {"online": False, "latency_ms": latency_ms, "verified": False}


def _deduplicate_candidates(raw_candidates: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    merged: List[Dict[str, Any]] = []
    for cand in raw_candidates:
        matched: Optional[Dict[str, Any]] = None
        for existing in merged:
            same_name = bool(cand["norm_name"] and existing["norm_name"] and cand["norm_name"] == existing["norm_name"])
            dist_km = _haversine_km(cand["lat"], cand["lng"], existing["lat"], existing["lng"])
            if same_name or dist_km <= DEDUP_DISTANCE_KM:
                matched = existing
                break

        if not matched:
            merged.append(
                {
                    **cand,
                    "sources_reporting": [cand["source"]],
                }
            )
            continue

        if cand["source"] not in matched["sources_reporting"]:
            matched["sources_reporting"].append(cand["source"])

        cand_dt = cand.get("last_fix_dt")
        ext_dt = matched.get("last_fix_dt")
        if cand_dt and (not ext_dt or cand_dt > ext_dt):
            matched["last_fix_dt"] = cand_dt
            matched["last_fix_utc"] = cand["last_fix_utc"]
            matched["lat"] = cand["lat"]
            matched["lng"] = cand["lng"]

        if cand["wind_kt"] > matched["wind_kt"]:
            matched["wind_kt"] = cand["wind_kt"]
        if cand.get("pressure_hpa") and (not matched.get("pressure_hpa") or cand["pressure_hpa"] < matched["pressure_hpa"]):
            matched["pressure_hpa"] = cand["pressure_hpa"]
        if cand.get("track_points") and len(cand["track_points"]) > len(matched.get("track_points") or []):
            matched["track_points"] = cand["track_points"]
        if not matched.get("eonet_id") and cand.get("eonet_id"):
            matched["eonet_id"] = cand["eonet_id"]
        if not matched.get("source_url") and cand.get("source_url"):
            matched["source_url"] = cand["source_url"]
        if not matched.get("population_text") and cand.get("population_text"):
            matched["population_text"] = cand["population_text"]
        if matched.get("alert_level") != "Red" and cand.get("alert_level") == "Red":
            matched["alert_level"] = "Red"
        # Prefer human-friendly storm title over raw IDs
        if cand["source"] in ("NOAA_NHC", "NASA_EONET") and len(cand["name"]) > 2:
            matched["name"] = cand["name"]
            matched["raw_title"] = cand["raw_title"]

    return merged


async def compute_live_cyclone_consensus() -> Dict[str, Any]:
    now_mono = time.monotonic()
    if _consensus_cache["payload"] is not None and now_mono < float(_consensus_cache["expires_at"]):
        return _consensus_cache["payload"]

    async with _consensus_lock:
        now_mono = time.monotonic()
        if _consensus_cache["payload"] is not None and now_mono < float(_consensus_cache["expires_at"]):
            return _consensus_cache["payload"]

        now_utc = datetime.now(timezone.utc)
        async with httpx.AsyncClient(follow_redirects=True) as client:
            (gdacs_cands, gdacs_health), (nhc_cands, nhc_health), (eonet_cands, eonet_health) = await asyncio.gather(
                _fetch_gdacs(client),
                _fetch_noaa_nhc(client),
                _fetch_nasa_eonet(client),
            )

            merged = _deduplicate_candidates(eonet_cands + nhc_cands + gdacs_cands)

            fresh_candidates: List[Dict[str, Any]] = []
            archived_stale_count = 0

            for item in merged:
                dt = item.get("last_fix_dt")
                if not dt:
                    archived_stale_count += 1
                    continue
                age_hours = max(0.0, (now_utc - dt).total_seconds() / 3600.0)
                if age_hours > FRESHNESS_CUTOFF_HOURS:
                    archived_stale_count += 1
                    continue
                item["age_hours"] = round(age_hours, 1)
                fresh_candidates.append(item)

            om_results = (
                await asyncio.gather(
                    *[_verify_open_meteo_storm(client, c["lat"], c["lng"]) for c in fresh_candidates]
                )
                if fresh_candidates
                else []
            )

        om_online_any = any(r.get("online") for r in om_results) if fresh_candidates else True
        om_latencies = [r["latency_ms"] for r in om_results if r.get("latency_ms") is not None]
        om_verified_count = sum(1 for r in om_results if r.get("verified"))

        active_storms: List[Dict[str, Any]] = []
        for item, om in zip(fresh_candidates, om_results):
            advisory_sources = list(item["sources_reporting"])
            om_verified = bool(om.get("verified"))
            votes = len(advisory_sources) + (1 if om_verified else 0)

            if votes >= 3:
                consensus_status = "VERIFIED_LIVE"
                consensus_confidence = round(min(0.98, 0.75 + 0.08 * (votes - 3) + (0.07 if om_verified else 0.0)), 2)
            elif votes == 2:
                consensus_status = "LIKELY_ACTIVE"
                consensus_confidence = 0.60
            else:
                consensus_status = "UNCONFIRMED"
                consensus_confidence = 0.30

            om_wind = om.get("wind_kt")
            reported_wind = int(item.get("wind_kt") or 0)
            effective_wind = max(reported_wind, int(om_wind or 0), 35 if reported_wind == 0 and "NASA_EONET" in advisory_sources else 0)
            effective_gust = max(round(effective_wind * 1.18), int(om.get("gust_kt") or 0))
            effective_pressure = item.get("pressure_hpa") or om.get("pressure_hpa")

            active_storms.append(
                {
                    "id": item["id"],
                    "eonet_id": item.get("eonet_id") or item["id"].upper(),
                    "name": item["name"],
                    "raw_title": item["raw_title"],
                    "lat": item["lat"],
                    "lng": item["lng"],
                    "wind_kt": effective_wind,
                    "gust_kt": effective_gust,
                    "pressure_hpa": effective_pressure,
                    "open_meteo_wind_kt": om_wind,
                    "open_meteo_mslp_hpa": om.get("pressure_hpa"),
                    "open_meteo_verified": om_verified,
                    "wind_dir_deg": om.get("wind_dir_deg", 0),
                    "sources_reporting": advisory_sources + (["Open-Meteo"] if om_verified else []),
                    "advisory_sources": advisory_sources,
                    "votes": votes,
                    "total_sources_checked": 4,
                    "consensus_status": consensus_status,
                    "consensus_confidence": consensus_confidence,
                    "age_hours": item["age_hours"],
                    "last_fix_utc": item["last_fix_utc"],
                    "source_url": item.get("source_url"),
                    "alert_level": "Yellow" if consensus_status == "UNCONFIRMED" else item.get("alert_level", "Orange"),
                    "population_text": item.get("population_text"),
                    "track_points": item.get("track_points") or [],
                }
            )

        active_storms.sort(key=lambda s: (-s["votes"], -s["wind_kt"], s["age_hours"]))

        result = {
            "status": "ok",
            "active_storms": active_storms,
            "archived_stale_count": archived_stale_count,
            "sources_health": {
                "gdacs": gdacs_health,
                "noaa_nhc": nhc_health,
                "nasa_eonet": eonet_health,
                "open_meteo": {
                    "online": om_online_any,
                    "latency_ms": round(sum(om_latencies) / len(om_latencies)) if om_latencies else 0,
                    "verified_count": om_verified_count,
                },
            },
            "checked_at_utc": now_utc.strftime("%Y-%m-%d %H:%M UTC"),
        }
        _consensus_cache["payload"] = result
        _consensus_cache["expires_at"] = time.monotonic() + _CONSENSUS_CACHE_TTL_SEC
        return result
