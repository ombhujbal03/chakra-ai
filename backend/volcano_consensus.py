"""
Multi-Source Volcano Consensus & Freshness Verification Engine
Queries in parallel using httpx.AsyncClient:
  1. NASA EONET v3 Volcanoes (open & closed/archive)
  2. GDACS Volcano Alerts (VO)
  3. USGS Seismic Swarm Check (M>=2.5 within past 72h, 50 km radius)
  4. Open-Meteo Summit Wind, Bearing & Elevation (for live downwind ash-plume cone)
Retains all ongoing open NASA EONET eruptions (status="open" / no closed date)
regardless of start age; rotates only closed events (or non-open events older
than 90 days) into /api/volcano/archive, and scores active volcanoes:
  votes >= 2 -> VERIFIED_ACTIVE (Aviation Code Red / Orange)
  votes == 1 -> ADVISORY_WATCH (Aviation Code Yellow)
"""

import asyncio
import json
import logging
import math
import os
import re
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

logger = logging.getLogger("chakra.volcano")

VOLCANO_FRESHNESS_HOURS = 2160.0  # 90-day fallback window for events without explicit open status
UNREST_WINDOW_HOURS = 720.0  # 30 days
VOLCANO_DEDUP_KM = 40.0
SEISMIC_SWARM_RADIUS_KM = 50.0

_VOLCANO_CACHE_TTL_SEC = 45.0
_volcano_cache: Dict[str, Any] = {"expires_at": 0.0, "payload": None}
_volcano_lock = asyncio.Lock()

_CATALOG_TTL_SEC = 86400.0  # 24 hours
_gvp_memory_cache: Dict[str, Any] = {"expires_at": 0.0, "items": None, "fetched_utc": ""}
_catalog_lock = asyncio.Lock()
_latest_signals_cache: Dict[str, Any] = {"usgs_quakes": [], "eonet_closed": []}

_CATALOG_DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "chakra_volcano_catalog.db")
_GVP_FEATURE_URL = (
    "https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/"
    "Global_Holocene_Volcanoes/FeatureServer/0/query"
)

GLOBAL_VOLCANIC_HOTSPOTS: List[Dict[str, Any]] = [
    {
        "id": "hotspot-hawaii",
        "name": "Hawaii (Kilauea / Mauna Loa)",
        "lat": 19.421,
        "lng": -155.287,
        "elevation_m": 1222,
        "country": "United States (Hawaiʻi)",
        "region": "Central Pacific Ocean",
        "tectonic_type": "Intraplate Oceanic Mantle Plume",
        "status": "HOTSPOT · ACTIVE PLUME",
        "summary": "High-effusion Pacific mantle plume sustaining Kīlauea, Mauna Loa, and Kamaʻehuakanaloa seamount."
    },
    {
        "id": "hotspot-yellowstone",
        "name": "Yellowstone Caldera",
        "lat": 44.430,
        "lng": -110.670,
        "elevation_m": 2805,
        "country": "United States (Wyoming / Montana)",
        "region": "North America Continental Interior",
        "tectonic_type": "Continental Silicic Mantle Plume",
        "status": "HOTSPOT · MONITORED CALDERA",
        "summary": "Supervolcanic hydrothermal & caldera system monitored continuously for ground deformation and swarms."
    },
    {
        "id": "hotspot-iceland",
        "name": "Iceland (Reykjanes / Grímsvötn)",
        "lat": 63.900,
        "lng": -22.400,
        "elevation_m": 1725,
        "country": "Iceland",
        "region": "North Atlantic",
        "tectonic_type": "Plume–Mid-Ocean Ridge Interaction",
        "status": "HOTSPOT · RIFT ACTIVE",
        "summary": "Combined Mid-Atlantic Ridge spreading and Icelandic mantle plume driving fissure swarms and subglacial vents."
    },
    {
        "id": "hotspot-galapagos",
        "name": "Galápagos (Fernandina / Sierra Negra)",
        "lat": -0.370,
        "lng": -91.120,
        "elevation_m": 1476,
        "country": "Ecuador",
        "region": "Eastern Equatorial Pacific",
        "tectonic_type": "Oceanic Shield Hotspot",
        "status": "HOTSPOT · ELEVATED",
        "summary": "Fast-moving Nazca plate volcanic archipelago producing frequent basaltic shield caldera eruptions."
    },
    {
        "id": "hotspot-reunion",
        "name": "Réunion (Piton de la Fournaise)",
        "lat": -21.244,
        "lng": 55.708,
        "elevation_m": 2632,
        "country": "France (Réunion)",
        "region": "Southwest Indian Ocean",
        "tectonic_type": "Indian Ocean Mantle Plume",
        "status": "HOTSPOT · FREQUENT EFFUSION",
        "summary": "One of Earth's most frequently erupting oceanic shield volcanoes in the Mascarene Basin."
    },
    {
        "id": "hotspot-afar",
        "name": "Afar / Erta Ale",
        "lat": 13.600,
        "lng": 40.670,
        "elevation_m": 613,
        "country": "Ethiopia / Eritrea",
        "region": "Afar Triple Junction",
        "tectonic_type": "Incipient Oceanic Rift & Plume",
        "status": "HOTSPOT · LAVA LAKE SYSTEM",
        "summary": "Active continental breakup zone hosting long-lived basaltic lava lakes and rift dike intrusions."
    },
    {
        "id": "hotspot-canary",
        "name": "Canary Islands (Cumbre Vieja / Teide)",
        "lat": 28.570,
        "lng": -17.840,
        "elevation_m": 3715,
        "country": "Spain",
        "region": "Eastern North Atlantic",
        "tectonic_type": "Slow-Plate Oceanic Intraplate Plume",
        "status": "HOTSPOT · MONITORED",
        "summary": "Steep volcanic ocean islands capable of flank fissure eruptions and submarine ridge unrest."
    },
    {
        "id": "hotspot-azores",
        "name": "Azores (São Miguel / Pico)",
        "lat": 37.780,
        "lng": -25.490,
        "elevation_m": 2351,
        "country": "Portugal",
        "region": "North Atlantic Triple Junction",
        "tectonic_type": "Ridge-Hotspot Plateau",
        "status": "HOTSPOT · MONITORED",
        "summary": "Trachyte calderas and submarine rift cones spanning the Eurasian–North American–Nubian junction."
    },
    {
        "id": "hotspot-cape-verde",
        "name": "Cape Verde (Pico do Fogo)",
        "lat": 14.950,
        "lng": -24.350,
        "elevation_m": 2829,
        "country": "Cabo Verde",
        "region": "Central East Atlantic",
        "tectonic_type": "Stationary Oceanic Swell Hotspot",
        "status": "HOTSPOT · MONITORED",
        "summary": "Prominent stratovolcano nested inside Chã das Caldeiras with historical flank lava effusions."
    },
    {
        "id": "hotspot-samoa",
        "name": "Samoa (Savai'i / Vailulu'u)",
        "lat": -13.610,
        "lng": -172.520,
        "elevation_m": 1858,
        "country": "Samoa / American Samoa",
        "region": "South-Central Pacific",
        "tectonic_type": "Oceanic Linear Plume Chain",
        "status": "HOTSPOT · SUBMARINE / SHIELD",
        "summary": "Active oceanic hotspot chain with active submarine Vailulu'u seamount and historic Savai'i lava fields."
    },
    {
        "id": "hotspot-society",
        "name": "Society Islands (Teahitia / Mehetia)",
        "lat": -17.570,
        "lng": -148.850,
        "elevation_m": 435,
        "country": "French Polynesia",
        "region": "South Pacific Superswell",
        "tectonic_type": "Oceanic Submarine Plume",
        "status": "HOTSPOT · SUBMARINE SWARMS",
        "summary": "Youngest southeastern end of the Society Islands volcanic trail generating recurring submarine tremors."
    },
    {
        "id": "hotspot-ear",
        "name": "East African Rift (Nyiragongo / Lengai)",
        "lat": -1.520,
        "lng": 29.250,
        "elevation_m": 3470,
        "country": "DR Congo / Tanzania",
        "region": "East African Rift System",
        "tectonic_type": "Continental Rift Magmatism",
        "status": "HOTSPOT · HIGH HAZARD",
        "summary": "Ultra-fluid nephelinitic and carbonatitic magmatism posing severe hazards to Goma and Virunga basins."
    },
    {
        "id": "hotspot-barren-island",
        "name": "Barren Island (India)",
        "lat": 12.278,
        "lng": 93.858,
        "elevation_m": 354,
        "country": "India (Andaman & Nicobar)",
        "region": "Andaman Sea · North Indian Ocean",
        "tectonic_type": "Back-Arc Subduction Volcanic Center",
        "status": "HOTSPOT · INDIA SOLE ACTIVE ARC",
        "summary": "India's only confirmed active volcano along the Sunda-Andaman volcanic arc (~138 km NE of Port Blair)."
    },
]


def _haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    a = (
        math.sin(d_lat / 2.0) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(d_lng / 2.0) ** 2
    )
    return r * 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def _normalize_volcano_name(raw_name: str) -> str:
    txt = str(raw_name or "").lower()
    txt = re.sub(r"\b(volcano|mount|mt\.?|caldera|eruption|activity)\b", " ", txt)
    return re.sub(r"[^a-z0-9]", "", txt)


def _clean_volcano_title(raw_name: str) -> str:
    txt = str(raw_name or "Active Volcano").strip()
    txt = re.sub(r"\s+volcano\s*$", "", txt, flags=re.IGNORECASE).strip()
    return txt or "Active Volcano"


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
        return None


def _bearing_to_compass(deg: float) -> str:
    dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]
    idx = round(((deg % 360.0) / 22.5)) % 16
    return dirs[idx]


def _estimate_nearest_aviation_hub(lat: float, lng: float, name: str) -> Dict[str, Any]:
    hubs = [
        {"airport": "IXZ · Veer Savarkar Intl (Port Blair)", "sector": "Andaman Sea · India", "lat": 11.64, "lng": 92.73},
        {"airport": "YIA · Yogyakarta / JOG", "sector": "Central Java · Indonesia", "lat": -7.90, "lng": 110.05},
        {"airport": "ITO · Hilo Intl (Hawaii)", "sector": "Big Island · USA", "lat": 19.72, "lng": -155.05},
        {"airport": "CTA · Catania Fontanarossa", "sector": "Sicily · Italy", "lat": 37.47, "lng": 15.07},
        {"airport": "TBU · Fua'amotu Intl", "sector": "Tongatapu · Tonga", "lat": -21.24, "lng": -175.14},
        {"airport": "MEX · Benito Juarez / PBC", "sector": "Central Mexico", "lat": 19.43, "lng": -99.07},
        {"airport": "KOJ · Kagoshima Airport", "sector": "Kyushu · Japan", "lat": 31.80, "lng": 130.72},
        {"airport": "MNL · Ninoy Aquino Intl", "sector": "Luzon · Philippines", "lat": 14.51, "lng": 121.02},
        {"airport": "KEF · Keflavik Intl", "sector": "Reykjanes · Iceland", "lat": 63.98, "lng": -22.62},
        {"airport": "PKC · Petropavlovsk-Kamchatsky", "sector": "Kamchatka · Russia", "lat": 53.17, "lng": 158.45},
    ]
    best = min(hubs, key=lambda h: _haversine_km(lat, lng, h["lat"], h["lng"]))
    dist_km = round(_haversine_km(lat, lng, best["lat"], best["lng"]))
    if dist_km <= 450:
        return {"airport": best["airport"], "sector": best["sector"], "distance_km": dist_km}
    return {
        "airport": f"FIR Approach · {name[:24]}",
        "sector": f"{abs(lat):.1f}°{'N' if lat >= 0 else 'S'}, {abs(lng):.1f}°{'E' if lng >= 0 else 'W'}",
        "distance_km": 95,
    }


async def _fetch_eonet_volcanoes(
    client: httpx.AsyncClient, status_param: str, limit: int = 30
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    t0 = time.perf_counter()
    url = f"https://eonet.gsfc.nasa.gov/api/v3/categories/volcanoes?status={status_param}&limit={limit}"
    items: List[Dict[str, Any]] = []
    try:
        resp = await client.get(url, timeout=11.0)
        latency_ms = round((time.perf_counter() - t0) * 1000)
        if resp.status_code != 200:
            logger.warning("EONET volcanoes (%s) HTTP %s", status_param, resp.status_code)
            return [], {"online": False, "latency_ms": latency_ms, "count": 0, "error": f"HTTP {resp.status_code}"}
        payload = resp.json()
        events = payload.get("events") if isinstance(payload, dict) else []
        if not isinstance(events, list):
            events = []
        for ev in events:
            geom = ev.get("geometry") or []
            if not isinstance(geom, list) or not geom:
                continue
            latest = geom[-1]
            coords = latest.get("coordinates") or []
            if not isinstance(coords, list) or len(coords) < 2:
                continue
            try:
                lng = round(float(coords[0]), 3)
                lat = round(float(coords[1]), 3)
            except Exception:
                continue

            raw_title = str(ev.get("title") or "Volcano Event").strip()
            clean_name = _clean_volcano_title(raw_title)
            dt_iso = str(latest.get("date") or ev.get("closed") or "")
            parsed_dt = _parse_iso_utc(dt_iso)
            sources = ev.get("sources") or []
            src_url = (
                sources[0].get("url")
                if (isinstance(sources, list) and sources and isinstance(sources[0], dict))
                else ev.get("link")
            )
            is_closed = bool(ev.get("closed"))
            items.append(
                {
                    "id": str(ev.get("id") or f"eonet_vo_{lat}_{lng}").lower(),
                    "eonet_id": str(ev.get("id") or ""),
                    "name": clean_name,
                    "raw_title": raw_title,
                    "norm_name": _normalize_volcano_name(clean_name),
                    "lat": lat,
                    "lng": lng,
                    "source": "EONET",
                    "last_fix_dt": parsed_dt,
                    "last_fix_utc": parsed_dt.isoformat().replace("+00:00", "Z") if parsed_dt else dt_iso,
                    "source_url": src_url,
                    "closed": is_closed,
                    "is_open": status_param == "open" and not is_closed,
                }
            )
        return items, {"online": True, "latency_ms": latency_ms, "count": len(items)}
    except Exception as exc:
        latency_ms = round((time.perf_counter() - t0) * 1000)
        logger.warning("EONET volcanoes (%s) failed: %s", status_param, exc)
        return [], {"online": False, "latency_ms": latency_ms, "count": 0, "error": str(exc)[:120]}


async def _fetch_gdacs_volcanoes(
    client: httpx.AsyncClient,
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    t0 = time.perf_counter()
    url = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=VO"
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) CHAKRA-AI/3.0",
        "Accept": "application/json",
    }
    last_error = ""

    for attempt in range(2):
        try:
            resp = await client.get(url, headers=headers, timeout=6.0)
            latency_ms = round((time.perf_counter() - t0) * 1000)
            if resp.status_code != 200:
                last_error = f"HTTP {resp.status_code}"
                logger.warning("GDACS volcanoes attempt %d HTTP %s", attempt + 1, resp.status_code)
                continue

            payload = resp.json()
            features = payload.get("features") if isinstance(payload, dict) else []
            if not isinstance(features, list):
                features = []
            items: List[Dict[str, Any]] = []
            for feat in features:
                props = feat.get("properties") or {}
                coords = (feat.get("geometry") or {}).get("coordinates") or []
                if not isinstance(coords, list) or len(coords) < 2:
                    continue
                try:
                    lng = round(float(coords[0]), 3)
                    lat = round(float(coords[1]), 3)
                except Exception:
                    continue

                raw_name = str(props.get("name") or props.get("eventname") or "GDACS Volcano").strip()
                clean_name = _clean_volcano_title(raw_name)
                dt_iso = str(props.get("todate") or props.get("datemodified") or props.get("fromdate") or "")
                parsed_dt = _parse_iso_utc(dt_iso)
                report_url = (props.get("url") or {}).get("report") if isinstance(props.get("url"), dict) else None
                ev_id = str(props.get("eventid") or _normalize_volcano_name(clean_name))

                items.append(
                    {
                        "id": f"gdacs_vo_{ev_id}".lower(),
                        "name": clean_name,
                        "raw_title": raw_name,
                        "norm_name": _normalize_volcano_name(clean_name),
                        "lat": lat,
                        "lng": lng,
                        "source": "GDACS",
                        "alert_level": str(props.get("alertlevel") or "Orange"),
                        "last_fix_dt": parsed_dt,
                        "last_fix_utc": parsed_dt.isoformat().replace("+00:00", "Z") if parsed_dt else dt_iso,
                        "source_url": report_url,
                    }
                )
            return items, {"online": True, "latency_ms": latency_ms, "count": len(items)}
        except Exception as exc:
            last_error = (str(exc) or repr(exc))[:120]
            logger.warning("GDACS volcanoes attempt %d failed: %r", attempt + 1, exc)

    latency_ms = round((time.perf_counter() - t0) * 1000)
    return [], {"online": False, "latency_ms": latency_ms, "count": 0, "error": last_error or "timeout"}


async def _fetch_usgs_volcano_swarms(
    client: httpx.AsyncClient, now_utc: datetime
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    t0 = time.perf_counter()
    start_iso = (now_utc - timedelta(hours=72)).strftime("%Y-%m-%dT%H:%M:%SZ")
    url = f"https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minmagnitude=2.5&starttime={start_iso}"
    quakes: List[Dict[str, Any]] = []
    try:
        resp = await client.get(url, timeout=11.0)
        latency_ms = round((time.perf_counter() - t0) * 1000)
        if resp.status_code != 200:
            logger.warning("USGS seismic HTTP %s", resp.status_code)
            return [], {"online": False, "latency_ms": latency_ms, "count": 0, "error": f"HTTP {resp.status_code}"}
        payload = resp.json()
        features = payload.get("features") if isinstance(payload, dict) else []
        if not isinstance(features, list):
            features = []
        for feat in features:
            coords = (feat.get("geometry") or {}).get("coordinates") or []
            props = feat.get("properties") or {}
            if not isinstance(coords, list) or len(coords) < 2:
                continue
            try:
                lng = float(coords[0])
                lat = float(coords[1])
                mag = float(props.get("mag") or 0.0)
            except Exception:
                continue
            quakes.append({"lat": lat, "lng": lng, "mag": round(mag, 1)})
        return quakes, {"online": True, "latency_ms": latency_ms, "count": len(quakes)}
    except Exception as exc:
        latency_ms = round((time.perf_counter() - t0) * 1000)
        logger.warning("USGS seismic fetch failed: %r", exc)
        return [], {"online": False, "latency_ms": latency_ms, "count": 0, "error": (str(exc) or repr(exc))[:120]}


async def _fetch_open_meteo_summit_winds_batch(
    client: httpx.AsyncClient, points: List[Dict[str, Any]]
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    t0 = time.perf_counter()
    lats = ",".join(f"{p['lat']:.2f}" for p in points)
    lngs = ",".join(f"{p['lng']:.2f}" for p in points)
    wind_url = (
        f"https://api.open-meteo.com/v1/forecast"
        f"?latitude={lats}&longitude={lngs}"
        f"&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=kn"
    )
    elev_url = f"https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={lngs}"
    try:
        w_resp, e_resp = await asyncio.gather(
            client.get(wind_url, timeout=10.5),
            client.get(elev_url, timeout=10.0),
            return_exceptions=True,
        )
        latency_ms = round((time.perf_counter() - t0) * 1000)
        if isinstance(w_resp, Exception) or getattr(w_resp, "status_code", 0) != 200:
            err_msg = str(w_resp)[:120] if isinstance(w_resp, Exception) else f"HTTP {getattr(w_resp, 'status_code', 0)}"
            logger.warning("Open-Meteo summit winds failed: %s", err_msg)
            return [], {"online": False, "latency_ms": latency_ms, "checked_count": 0, "error": err_msg}
        w_data = w_resp.json()
        w_list = w_data if isinstance(w_data, list) else [w_data]
        elevs: List[float] = []
        if not isinstance(e_resp, Exception) and getattr(e_resp, "status_code", 0) == 200:
            ed = e_resp.json()
            if isinstance(ed, dict) and isinstance(ed.get("elevation"), list):
                elevs = [float(v or 0) for v in ed["elevation"]]

        out: List[Dict[str, Any]] = []
        for idx in range(len(points)):
            cur = (w_list[idx] or {}).get("current") if idx < len(w_list) and isinstance(w_list[idx], dict) else {}
            wind_kt = round(float((cur or {}).get("wind_speed_10m") or 12.0))
            gust_kt = round(float((cur or {}).get("wind_gusts_10m") or max(wind_kt, 16.0)))
            wind_from_deg = round(float((cur or {}).get("wind_direction_10m") or 250.0)) % 360
            drift_to_deg = (wind_from_deg + 180) % 360
            elev_m = round(elevs[idx]) if idx < len(elevs) else 1450
            out.append(
                {
                    "wind_kt": wind_kt,
                    "gust_kt": gust_kt,
                    "wind_from_deg": wind_from_deg,
                    "ash_drift_deg": drift_to_deg,
                    "ash_drift_compass": _bearing_to_compass(drift_to_deg),
                    "elevation_m": max(0, elev_m),
                }
            )
        return out, {"online": True, "latency_ms": latency_ms, "checked_count": len(out)}
    except Exception as exc:
        latency_ms = round((time.perf_counter() - t0) * 1000)
        return [], {"online": False, "latency_ms": latency_ms, "checked_count": 0, "error": str(exc)[:120]}


async def _fetch_open_meteo_summit_winds(
    client: httpx.AsyncClient, points: List[Dict[str, Any]]
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    t0 = time.perf_counter()
    if not points:
        ping_url = (
            "https://api.open-meteo.com/v1/forecast"
            "?latitude=12.28&longitude=93.86&current=wind_speed_10m"
        )
        try:
            p_resp = await client.get(ping_url, timeout=10.0)
            latency_ms = round((time.perf_counter() - t0) * 1000)
            if p_resp.status_code == 200:
                return [], {"online": True, "latency_ms": latency_ms, "checked_count": 0, "ping": "Barren Island"}
            logger.warning("Open-Meteo Barren Island ping HTTP %s", p_resp.status_code)
            return [], {"online": False, "latency_ms": latency_ms, "checked_count": 0, "error": f"HTTP {p_resp.status_code}"}
        except Exception as exc:
            latency_ms = round((time.perf_counter() - t0) * 1000)
            logger.warning("Open-Meteo Barren Island ping failed: %s", exc)
            return [], {"online": False, "latency_ms": latency_ms, "checked_count": 0, "error": str(exc)[:120]}

    chunk_size = 25
    chunks = [points[i : i + chunk_size] for i in range(0, len(points), chunk_size)]
    batch_results = await asyncio.gather(
        *[_fetch_open_meteo_summit_winds_batch(client, ch) for ch in chunks]
    )
    all_winds: List[Dict[str, Any]] = []
    any_online = False
    last_err = ""
    for ch, (winds, health) in zip(chunks, batch_results):
        if health.get("online") and len(winds) == len(ch):
            any_online = True
            all_winds.extend(winds)
        else:
            last_err = str(health.get("error") or last_err)
            all_winds.extend(
                {
                    "wind_kt": 14,
                    "gust_kt": 19,
                    "wind_from_deg": 250,
                    "ash_drift_deg": 70,
                    "ash_drift_compass": "ENE",
                    "elevation_m": 1650,
                }
                for _ in ch
            )

    latency_ms = round((time.perf_counter() - t0) * 1000)
    if any_online:
        return all_winds, {"online": True, "latency_ms": latency_ms, "checked_count": len(all_winds)}
    return all_winds, {"online": False, "latency_ms": latency_ms, "checked_count": 0, "error": last_err or "unavailable"}


def _deduplicate_volcanoes(raw_items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    merged: List[Dict[str, Any]] = []
    for cand in raw_items:
        matched: Optional[Dict[str, Any]] = None
        for ext in merged:
            same_name = bool(cand["norm_name"] and ext["norm_name"] and (cand["norm_name"] == ext["norm_name"] or cand["norm_name"] in ext["norm_name"] or ext["norm_name"] in cand["norm_name"]))
            dist_km = _haversine_km(cand["lat"], cand["lng"], ext["lat"], ext["lng"])
            if same_name or dist_km <= VOLCANO_DEDUP_KM:
                matched = ext
                break

        if not matched:
            merged.append(
                {
                    **cand,
                    "sources_reporting": [cand["source"]],
                    "has_fresh_gdacs": False,
                    "is_open": bool(cand.get("is_open")),
                }
            )
            continue

        if cand.get("is_open"):
            matched["is_open"] = True
            matched["closed"] = False
        if cand["source"] not in matched["sources_reporting"]:
            matched["sources_reporting"].append(cand["source"])
        c_dt = cand.get("last_fix_dt")
        e_dt = matched.get("last_fix_dt")
        if c_dt and (not e_dt or c_dt > e_dt):
            matched["last_fix_dt"] = c_dt
            matched["last_fix_utc"] = cand["last_fix_utc"]
            matched["lat"] = cand["lat"]
            matched["lng"] = cand["lng"]
        if cand.get("alert_level") == "Red" or not matched.get("alert_level"):
            matched["alert_level"] = cand.get("alert_level") or matched.get("alert_level")
        if not matched.get("eonet_id") and cand.get("eonet_id"):
            matched["eonet_id"] = cand["eonet_id"]
        if not matched.get("source_url") and cand.get("source_url"):
            matched["source_url"] = cand["source_url"]
        if cand["source"] == "EONET" and len(cand["name"]) > 2:
            matched["name"] = cand["name"]
            matched["raw_title"] = cand["raw_title"]
    return merged


async def compute_live_volcano_consensus(force_refresh: bool = False) -> Dict[str, Any]:
    now_mono = time.monotonic()
    if not force_refresh and _volcano_cache["payload"] is not None and now_mono < float(_volcano_cache["expires_at"]):
        return _volcano_cache["payload"]

    async with _volcano_lock:
        now_mono = time.monotonic()
        if not force_refresh and _volcano_cache["payload"] is not None and now_mono < float(_volcano_cache["expires_at"]):
            return _volcano_cache["payload"]

        now_utc = datetime.now(timezone.utc)
        async with httpx.AsyncClient(follow_redirects=True) as client:
            (
                (eonet_open, eonet_open_health),
                (eonet_closed, _),
                (gdacs_vo, gdacs_health),
                (usgs_quakes, usgs_health),
            ) = await asyncio.gather(
                _fetch_eonet_volcanoes(client, "open", 100),
                _fetch_eonet_volcanoes(client, "closed", 40),
                _fetch_gdacs_volcanoes(client),
                _fetch_usgs_volcano_swarms(client, now_utc),
            )

            _latest_signals_cache["usgs_quakes"] = usgs_quakes
            _latest_signals_cache["eonet_closed"] = eonet_closed

            merged = _deduplicate_volcanoes(eonet_open + gdacs_vo)

            fresh_candidates: List[Dict[str, Any]] = []
            archived_stale: List[Dict[str, Any]] = []

            for item in merged:
                dt = item.get("last_fix_dt")
                age_hours = max(0.0, (now_utc - dt).total_seconds() / 3600.0) if dt else 9999.0
                swarm_hits = [
                    q for q in usgs_quakes
                    if _haversine_km(item["lat"], item["lng"], q["lat"], q["lng"]) <= SEISMIC_SWARM_RADIUS_KM
                ]
                tremor_count = len(swarm_hits)
                max_mag = round(max((q["mag"] for q in swarm_hits), default=0.0), 1)
                has_seismic_swarm = tremor_count >= 2
                has_fresh_gdacs = "GDACS" in item["sources_reporting"] and age_hours <= VOLCANO_FRESHNESS_HOURS

                item["age_hours"] = round(age_hours, 1)
                item["age_days"] = round(age_hours / 24.0, 1)
                item["tremor_count_50km"] = tremor_count
                item["max_quake_mag"] = max_mag
                item["has_seismic_swarm"] = has_seismic_swarm

                # Keep all EONET status="open" ongoing eruptions regardless of start age;
                # only rotate explicitly closed events or non-open events older than 90 days.
                is_open_eruption = bool(item.get("is_open")) and not bool(item.get("closed"))
                if not is_open_eruption and (
                    bool(item.get("closed"))
                    or (age_hours > VOLCANO_FRESHNESS_HOURS and not has_seismic_swarm and not has_fresh_gdacs)
                ):
                    archived_stale.append(
                        {
                            "id": item["id"],
                            "name": item["name"],
                            "lat": item["lat"],
                            "lng": item["lng"],
                            "last_fix_utc": item["last_fix_utc"],
                            "status": "ARCHIVED_STALE",
                            "source_url": item.get("source_url"),
                            "sources": item["sources_reporting"],
                            "vei_estimate": 2,
                        }
                    )
                else:
                    fresh_candidates.append(item)

            wind_results, om_health = await _fetch_open_meteo_summit_winds(client, fresh_candidates[:60])

        active_volcanoes: List[Dict[str, Any]] = []
        for idx, item in enumerate(fresh_candidates):
            wind = wind_results[idx] if idx < len(wind_results) else {
                "wind_kt": 14,
                "gust_kt": 19,
                "wind_from_deg": 250,
                "ash_drift_deg": 70,
                "ash_drift_compass": "ENE",
                "elevation_m": 1650,
            }
            signals = list(item["sources_reporting"])
            if item["has_seismic_swarm"]:
                signals.append("USGS Seismic Swarm")

            votes = len(signals)
            gdacs_alert = str(item.get("alert_level") or "")
            if votes >= 2:
                consensus_status = "VERIFIED_ACTIVE"
                aviation_code = (
                    "Red"
                    if gdacs_alert.lower() == "red" or item["tremor_count_50km"] >= 5
                    else "Orange"
                )
            else:
                consensus_status = "ADVISORY_WATCH"
                aviation_code = "Yellow"

            vei_est = 3 if aviation_code == "Red" else 2 if aviation_code == "Orange" else 1
            hub = _estimate_nearest_aviation_hub(item["lat"], item["lng"], item["name"])

            active_volcanoes.append(
                {
                    "id": item["id"],
                    "eonet_id": item.get("eonet_id") or item["id"].upper(),
                    "name": item["name"],
                    "raw_title": item["raw_title"],
                    "lat": item["lat"],
                    "lng": item["lng"],
                    "elevation_m": wind["elevation_m"],
                    "vei_estimate": vei_est,
                    "aviation_code": aviation_code,
                    "consensus_status": consensus_status,
                    "votes": votes,
                    "total_sources_checked": 3,
                    "signals": signals,
                    "tremor_count_50km": item["tremor_count_50km"],
                    "max_quake_mag": item["max_quake_mag"],
                    "wind_kt": wind["wind_kt"],
                    "gust_kt": wind["gust_kt"],
                    "wind_from_deg": wind["wind_from_deg"],
                    "ash_drift_deg": wind["ash_drift_deg"],
                    "ash_drift_compass": wind["ash_drift_compass"],
                    "age_hours": item["age_hours"],
                    "age_days": item["age_days"],
                    "last_fix_utc": item["last_fix_utc"],
                    "source_url": item.get("source_url"),
                    "nearest_airport": hub["airport"],
                    "airport_sector": hub["sector"],
                    "airport_distance_km": hub["distance_km"],
                    "corridor_status": (
                        "Airspace / FIR Reroute"
                        if aviation_code == "Red"
                        else "Ashfall Aviation Advisory"
                        if aviation_code == "Orange"
                        else "Volcanic Watch · Normal Ops"
                    ),
                }
            )

        active_volcanoes.sort(
            key=lambda v: (-v["votes"], 0 if v["aviation_code"] == "Red" else 1 if v["aviation_code"] == "Orange" else 2, -v["tremor_count_50km"])
        )

        closed_archive = [
            {
                "id": c["id"],
                "name": c["name"],
                "lat": c["lat"],
                "lng": c["lng"],
                "last_fix_utc": c["last_fix_utc"],
                "status": "CLOSED_EONET",
                "source_url": c.get("source_url"),
                "sources": ["EONET"],
                "vei_estimate": 2,
            }
            for c in eonet_closed
        ]

        checked_iso = now_utc.isoformat().replace("+00:00", "Z")
        result = {
            "status": "ok",
            "active_volcanoes": active_volcanoes,
            "archived_volcanoes": archived_stale + closed_archive,
            "stale_archived_count": len(archived_stale),
            "sources_health": {
                "nasa_eonet": eonet_open_health,
                "gdacs": gdacs_health,
                "usgs_seismic": usgs_health,
                "open_meteo": om_health,
            },
            "checked_at_utc": now_utc.strftime("%Y-%m-%d %H:%M UTC"),
            "checked_at_iso": checked_iso,
        }
        _volcano_cache["payload"] = result
        _volcano_cache["expires_at"] = time.monotonic() + _VOLCANO_CACHE_TTL_SEC
        return result


def _load_gvp_from_sqlite(allow_stale: bool = False) -> Optional[Tuple[List[Dict[str, Any]], str]]:
    try:
        if not os.path.exists(_CATALOG_DB_PATH):
            return None
        conn = sqlite3.connect(_CATALOG_DB_PATH)
        try:
            row = conn.execute(
                "SELECT fetched_at_ts, fetched_utc, payload_json FROM volcano_gvp_cache WHERE id = 1"
            ).fetchone()
            if not row:
                return None
            fetched_at_ts, fetched_utc, payload_json = row
            if not allow_stale and (time.time() - float(fetched_at_ts)) > _CATALOG_TTL_SEC:
                return None
            items = json.loads(payload_json)
            if isinstance(items, list) and len(items) > 100:
                return items, str(fetched_utc)
        finally:
            conn.close()
    except Exception as exc:
        logger.warning("Failed reading GVP SQLite cache: %s", exc)
    return None


def _save_gvp_to_sqlite(items: List[Dict[str, Any]], fetched_utc: str) -> None:
    try:
        conn = sqlite3.connect(_CATALOG_DB_PATH)
        try:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS volcano_gvp_cache (
                    id INTEGER PRIMARY KEY,
                    fetched_at_ts REAL NOT NULL,
                    fetched_utc TEXT NOT NULL,
                    payload_json TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                INSERT OR REPLACE INTO volcano_gvp_cache (id, fetched_at_ts, fetched_utc, payload_json)
                VALUES (1, ?, ?, ?)
                """,
                (time.time(), fetched_utc, json.dumps(items)),
            )
            conn.commit()
        finally:
            conn.close()
    except Exception as exc:
        logger.warning("Failed writing GVP SQLite cache: %s", exc)


async def _get_gvp_holocene_catalog() -> Tuple[List[Dict[str, Any]], str]:
    now_mono = time.monotonic()
    if _gvp_memory_cache["items"] is not None and now_mono < float(_gvp_memory_cache["expires_at"]):
        return _gvp_memory_cache["items"], str(_gvp_memory_cache["fetched_utc"])

    async with _catalog_lock:
        now_mono = time.monotonic()
        if _gvp_memory_cache["items"] is not None and now_mono < float(_gvp_memory_cache["expires_at"]):
            return _gvp_memory_cache["items"], str(_gvp_memory_cache["fetched_utc"])

        disk_cached = _load_gvp_from_sqlite()
        if disk_cached is not None:
            items, fetched_utc = disk_cached
            _gvp_memory_cache["items"] = items
            _gvp_memory_cache["fetched_utc"] = fetched_utc
            _gvp_memory_cache["expires_at"] = time.monotonic() + _CATALOG_TTL_SEC
            return items, fetched_utc

        fetched_items: List[Dict[str, Any]] = []
        offset = 0
        page_size = 1000
        out_fields = (
            "Volcano_Number,Volcano_Name,Country,Volcanic_Region_Group,Volcanic_Region,"
            "Primary_Volcano_Type,Activity_Evidence,Last_Known_Eruption,Latitude,Longitude,"
            "Elevation__m_,Tectonic_Setting"
        )
        try:
            async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
                while True:
                    params = {
                        "where": "1=1",
                        "outFields": out_fields,
                        "outSR": "4326",
                        "resultOffset": str(offset),
                        "resultRecordCount": str(page_size),
                        "f": "json",
                    }
                    resp = await client.get(_GVP_FEATURE_URL, params=params, timeout=18.0)
                    if resp.status_code != 200:
                        logger.warning("ArcGIS GVP FeatureServer HTTP %s", resp.status_code)
                        break
                    data = resp.json()
                    features = data.get("features") if isinstance(data, dict) else []
                    if not isinstance(features, list) or not features:
                        break
                    for feat in features:
                        attrs = feat.get("attributes") or {}
                        geom = feat.get("geometry") or {}
                        lat_raw = attrs.get("Latitude") if attrs.get("Latitude") is not None else geom.get("y")
                        lng_raw = attrs.get("Longitude") if attrs.get("Longitude") is not None else geom.get("x")
                        try:
                            lat = round(float(lat_raw), 4)
                            lng = round(float(lng_raw), 4)
                        except Exception:
                            continue
                        name = str(attrs.get("Volcano_Name") or "Unnamed Volcano").strip()
                        vnum = str(attrs.get("Volcano_Number") or f"{lat}_{lng}").strip()
                        elev_raw = attrs.get("Elevation__m_")
                        try:
                            elev_m = int(round(float(elev_raw))) if elev_raw is not None else 0
                        except Exception:
                            elev_m = 0
                        fetched_items.append(
                            {
                                "id": f"gvp_{vnum}",
                                "volcano_number": vnum,
                                "name": name,
                                "norm_name": _normalize_volcano_name(name),
                                "country": str(attrs.get("Country") or "International / Oceanic").strip(),
                                "region": str(
                                    attrs.get("Volcanic_Region")
                                    or attrs.get("Volcanic_Region_Group")
                                    or "Global Volcanic Arc"
                                ).strip(),
                                "volcano_type": str(attrs.get("Primary_Volcano_Type") or "Stratovolcano").strip(),
                                "tectonic_setting": str(attrs.get("Tectonic_Setting") or "Subduction / Arc").strip(),
                                "last_eruption": str(attrs.get("Last_Known_Eruption") or "Holocene").strip(),
                                "lat": lat,
                                "lng": lng,
                                "elevation_m": elev_m,
                            }
                        )
                    if not data.get("exceededTransferLimit"):
                        break
                    offset += len(features)
        except Exception as exc:
            logger.warning("Failed fetching GVP Global Holocene Volcanoes: %s", exc)

        fetched_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        if fetched_items:
            _save_gvp_to_sqlite(fetched_items, fetched_utc)
            _gvp_memory_cache["items"] = fetched_items
            _gvp_memory_cache["fetched_utc"] = fetched_utc
            _gvp_memory_cache["expires_at"] = time.monotonic() + _CATALOG_TTL_SEC
            return fetched_items, fetched_utc

        # Never wipe catalog if ArcGIS fetch failed temporarily: fall back to last persisted SQLite rows
        stale_cached = _load_gvp_from_sqlite(allow_stale=True)
        if stale_cached is not None:
            s_items, s_utc = stale_cached
            _gvp_memory_cache["items"] = s_items
            _gvp_memory_cache["fetched_utc"] = s_utc
            _gvp_memory_cache["expires_at"] = time.monotonic() + 300.0
            return s_items, s_utc
        return fetched_items, fetched_utc


async def _safe_live_volcano_consensus_for_catalog(force_refresh: bool = False) -> Dict[str, Any]:
    """Fetch live consensus with bounded timeout so a slow upstream never drops the GVP catalog."""
    try:
        return await asyncio.wait_for(compute_live_volcano_consensus(force_refresh=force_refresh), timeout=20.0)
    except Exception as exc:
        logger.warning("Live volcano consensus degraded inside catalog build: %r", exc)
        cached = _volcano_cache.get("payload")
        if isinstance(cached, dict):
            return cached
        now_utc = datetime.now(timezone.utc)
        return {
            "status": "degraded",
            "active_volcanoes": [],
            "archived_volcanoes": [],
            "stale_archived_count": 0,
            "sources_health": {
                "nasa_eonet": {"online": False, "count": 0},
                "gdacs": {"online": False, "count": 0, "error": "timeout"},
                "usgs_seismic": {"online": False, "count": 0},
                "open_meteo": {"online": False, "checked_count": 0},
            },
            "checked_at_utc": now_utc.strftime("%Y-%m-%d %H:%M UTC"),
            "checked_at_iso": now_utc.isoformat().replace("+00:00", "Z"),
        }


async def compute_volcano_catalog(force_refresh: bool = False) -> Dict[str, Any]:
    consensus, (gvp_base, gvp_cached_utc) = await asyncio.gather(
        _safe_live_volcano_consensus_for_catalog(force_refresh=force_refresh),
        _get_gvp_holocene_catalog(),
    )

    now_utc = datetime.now(timezone.utc)
    active_live = consensus.get("active_volcanoes") or []
    archived_items = consensus.get("archived_volcanoes") or []
    usgs_quakes = _latest_signals_cache.get("usgs_quakes") or []

    recent_unrest_events: List[Dict[str, Any]] = []
    for arch in archived_items:
        dt = _parse_iso_utc(arch.get("last_fix_utc"))
        if dt is None:
            continue
        age_hr = max(0.0, (now_utc - dt).total_seconds() / 3600.0)
        if age_hr <= UNREST_WINDOW_HOURS:
            recent_unrest_events.append(
                {
                    "name": str(arch.get("name") or ""),
                    "norm_name": _normalize_volcano_name(str(arch.get("name") or "")),
                    "lat": float(arch.get("lat") or 0.0),
                    "lng": float(arch.get("lng") or 0.0),
                    "last_fix_utc": str(arch.get("last_fix_utc") or ""),
                    "age_days": round(age_hr / 24.0, 1),
                    "source_url": arch.get("source_url"),
                }
            )

    catalog_list: List[Dict[str, Any]] = []
    matched_act_by_gvp_idx: Dict[int, Dict[str, Any]] = {}
    matched_active_ids = set()

    # 1-to-1 best-match linking: each active EONET/GDACS event promotes at most ONE GVP volcano
    # (normalized name match first, or closest volcano within <= 25 km).
    for act in active_live:
        act_norm = _normalize_volcano_name(act.get("name") or "")
        act_lat = float(act.get("lat") or 0.0)
        act_lng = float(act.get("lng") or 0.0)

        best_idx: Optional[int] = None
        best_score: Tuple[int, float] = (99, 1e9)  # (match_rank: 0=exact_norm, 1=substr_norm, 2=<=25km; distance_km)

        for g_idx, base in enumerate(gvp_base):
            if g_idx in matched_act_by_gvp_idx:
                continue
            lat = base["lat"]
            lng = base["lng"]
            norm = base["norm_name"]
            if abs(lat - act_lat) > 1.5 or abs(lng - act_lng) > 1.5:
                if not (norm and act_norm and (norm == act_norm or norm in act_norm or act_norm in norm)):
                    continue
            dist_km = _haversine_km(lat, lng, act_lat, act_lng)
            if norm and act_norm and norm == act_norm and dist_km <= 80.0:
                cand_score = (0, dist_km)
            elif norm and act_norm and (norm in act_norm or act_norm in norm) and dist_km <= 60.0:
                cand_score = (1, dist_km)
            elif dist_km <= 25.0:
                cand_score = (2, dist_km)
            else:
                continue

            if cand_score < best_score:
                best_score = cand_score
                best_idx = g_idx

        if best_idx is not None:
            matched_act_by_gvp_idx[best_idx] = act
            matched_active_ids.add(act["id"])

    for g_idx, base in enumerate(gvp_base):
        lat = base["lat"]
        lng = base["lng"]
        norm = base["norm_name"]

        matched_active: Optional[Dict[str, Any]] = matched_act_by_gvp_idx.get(g_idx)

        nearby_quakes = [
            q for q in usgs_quakes
            if abs(lat - q["lat"]) <= 0.55 and abs(lng - q["lng"]) <= 0.75
            and _haversine_km(lat, lng, q["lat"], q["lng"]) <= SEISMIC_SWARM_RADIUS_KM
        ]
        tremor_count = len(nearby_quakes)
        max_mag = round(max((q["mag"] for q in nearby_quakes), default=0.0), 1) if nearby_quakes else None

        matched_unrest: Optional[Dict[str, Any]] = None
        if not matched_active:
            for uev in recent_unrest_events:
                if (norm and uev["norm_name"] and (norm == uev["norm_name"] or norm in uev["norm_name"] or uev["norm_name"] in norm) and _haversine_km(lat, lng, uev["lat"], uev["lng"]) <= 60.0) or (
                    abs(lat - uev["lat"]) <= 0.35 and abs(lng - uev["lng"]) <= 0.35
                    and _haversine_km(lat, lng, uev["lat"], uev["lng"]) <= 25.0
                ):
                    matched_unrest = uev
                    break

        if matched_active:
            status = "ACTIVE"
            last_event = matched_active.get("last_fix_utc") or base["last_eruption"]
            aviation_code = matched_active.get("aviation_code") or "Yellow"
        elif matched_unrest or tremor_count >= 2:
            status = "UNREST"
            last_event = (matched_unrest.get("last_fix_utc") if matched_unrest else None) or base["last_eruption"]
            aviation_code = "Yellow"
        else:
            status = "NON_ACTIVE"
            last_event = base["last_eruption"]
            aviation_code = "Green"

        catalog_list.append(
            {
                "id": base["id"],
                "volcano_number": base["volcano_number"],
                "name": base["name"],
                "country": base["country"],
                "region": base["region"],
                "volcano_type": base["volcano_type"],
                "tectonic_setting": base["tectonic_setting"],
                "lat": lat,
                "lng": lng,
                "elevation_m": matched_active.get("elevation_m", base["elevation_m"]) if matched_active else base["elevation_m"],
                "status": status,
                "aviation_code": aviation_code,
                "last_eruption": base["last_eruption"],
                "last_fix_utc": last_event,
                "tremor_count_50km": matched_active.get("tremor_count_50km", tremor_count) if matched_active else tremor_count,
                "max_quake_mag": matched_active.get("max_quake_mag", max_mag) if matched_active else max_mag,
                "wind_kt": matched_active.get("wind_kt") if matched_active else None,
                "ash_drift_deg": matched_active.get("ash_drift_deg") if matched_active else None,
                "ash_drift_compass": matched_active.get("ash_drift_compass") if matched_active else None,
                "vei_estimate": matched_active.get("vei_estimate") if matched_active else None,
                "consensus_status": matched_active.get("consensus_status") if matched_active else None,
                "votes": matched_active.get("votes") if matched_active else None,
                "signals": matched_active.get("signals") if matched_active else ([] if status == "NON_ACTIVE" else (["EONET <30d"] if matched_unrest else ["USGS M≥2.5 Swarm"])),
                "source_url": matched_active.get("source_url") if matched_active else (matched_unrest.get("source_url") if matched_unrest else None),
            }
        )

    for act in active_live:
        if act["id"] in matched_active_ids:
            continue
        catalog_list.append(
            {
                "id": act["id"],
                "volcano_number": act.get("eonet_id") or act["id"],
                "name": act["name"],
                "country": act.get("airport_sector") or "Active Arc",
                "region": act.get("airport_sector") or "Global Volcanic Arc",
                "volcano_type": "Live Monitored Vent",
                "tectonic_setting": "Active Advisory",
                "lat": act["lat"],
                "lng": act["lng"],
                "elevation_m": act.get("elevation_m", 1450),
                "status": "ACTIVE",
                "aviation_code": act.get("aviation_code", "Yellow"),
                "last_eruption": act.get("last_fix_utc", ""),
                "last_fix_utc": act.get("last_fix_utc", ""),
                "tremor_count_50km": act.get("tremor_count_50km", 0),
                "max_quake_mag": act.get("max_quake_mag"),
                "wind_kt": act.get("wind_kt"),
                "ash_drift_deg": act.get("ash_drift_deg"),
                "ash_drift_compass": act.get("ash_drift_compass"),
                "vei_estimate": act.get("vei_estimate"),
                "consensus_status": act.get("consensus_status"),
                "votes": act.get("votes"),
                "signals": act.get("signals", ["EONET"]),
                "source_url": act.get("source_url"),
            }
        )

    active_names = [v["name"] for v in catalog_list if v["status"] == "ACTIVE"]
    active_count = len(active_names)
    unrest_count = sum(1 for v in catalog_list if v["status"] == "UNREST")
    non_active_count = sum(1 for v in catalog_list if v["status"] == "NON_ACTIVE")
    logger.info("Volcano catalog active (%d): %s", active_count, active_names)

    return {
        "status": "ok",
        "active_count": active_count,
        "active_names": active_names,
        "unrest_count": unrest_count,
        "non_active_count": non_active_count,
        "total_count": len(catalog_list),
        "volcanoes": catalog_list,
        "hotspots": GLOBAL_VOLCANIC_HOTSPOTS,
        "sources_health": consensus.get("sources_health"),
        "checked_at_utc": consensus.get("checked_at_utc"),
        "checked_at_iso": consensus.get("checked_at_iso"),
        "catalog_cached_utc": gvp_cached_utc,
    }
