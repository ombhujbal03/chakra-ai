"""
Global Avalanche Monitoring & Early Warning Engine
Queries keyless Open-Meteo Forecast API concurrently via asyncio.gather for
daily snowfall, max temperature, max wind speed, and hourly snow depth across
18 global alpine corridors (Himalayas, European Alps, North America, Japan,
Andes, Oceania), computing a 1-5 Avalanche Danger Level (Low -> Extreme).
"""

import asyncio
import hashlib
import logging
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any, Dict, List, Optional, Tuple

import httpx
from fastapi import APIRouter, Query

logger = logging.getLogger("chakra.avalanche")

router = APIRouter(prefix="/api/v1/avalanche", tags=["avalanche"])

_AVALANCHE_CACHE_TTL_SEC = 120.0
_avalanche_cache: Dict[str, Any] = {"expires_at": 0.0, "payload": None}
_avalanche_lock = asyncio.Lock()

_LIVE_HISTORY_CACHE_TTL_SEC = 900.0  # 15-minute TTL cache for Google News RSS ingestion
_live_history_cache: Dict[str, Any] = {
    "expires_at": 0.0,
    "events": [],
    "last_synced_utc": "",
}
_live_history_lock = asyncio.Lock()

OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
GOOGLE_NEWS_AVALANCHE_RSS_URL = (
    "https://news.google.com/rss/search?q=avalanche+OR+himalayas+avalanche+when:7d&hl=en-IN&gl=IN&ceid=IN:en"
)

AVALANCHE_REGIONS: List[str] = [
    "Himalayas",
    "Alps",
    "North America",
    "Japan",
    "Andes",
    "Oceania",
]

DANGER_LEVEL_META: Dict[int, Dict[str, str]] = {
    1: {"label": "Low", "color": "#10b981"},
    2: {"label": "Moderate", "color": "#eab308"},
    3: {"label": "Considerable", "color": "#f97316"},
    4: {"label": "High", "color": "#ef4444"},
    5: {"label": "Extreme", "color": "#9333ea"},
}

GLOBAL_AVALANCHE_ZONES: List[Dict[str, Any]] = [
    # Himalayas (India)
    {
        "id": "gulmarg",
        "name": "Gulmarg",
        "region": "Himalayas",
        "state_ut": "Jammu & Kashmir, India",
        "highway_corridor": "Tangmarg–Gulmarg–Apharwat Ridge",
        "lat": 34.048,
        "lng": 74.380,
        "elevation_m": 2690,
        "aspect": "N / NE",
        "slope_deg": 37,
        "tactical_note": "Monitor Apharwat leeward bowls for wind-slab loading during western disturbances (DGRE / J&K SDMA).",
    },
    {
        "id": "leh-ladakh",
        "name": "Leh–Ladakh",
        "region": "Himalayas",
        "state_ut": "Ladakh, India",
        "highway_corridor": "Khardung La / Chang La & NH-1 Axis",
        "lat": 34.153,
        "lng": 77.577,
        "elevation_m": 3524,
        "aspect": "NW / N",
        "slope_deg": 34,
        "tactical_note": "High-altitude cold snowpack susceptible to persistent weak faceted layers and cornice fall along BRO passes.",
    },
    {
        "id": "manali-rohtang",
        "name": "Manali / Rohtang",
        "region": "Himalayas",
        "state_ut": "Himachal Pradesh, India",
        "highway_corridor": "Atal Tunnel North Portal · Rohtang NH-3",
        "lat": 32.372,
        "lng": 77.248,
        "elevation_m": 3978,
        "aspect": "S / SE / NE",
        "slope_deg": 39,
        "tactical_note": "Solang–Sissu chutes experience heavy storm-slab release and daytime freeze-thaw glide along NH-3.",
    },
    {
        "id": "kedarnath",
        "name": "Kedarnath",
        "region": "Himalayas",
        "state_ut": "Uttarakhand, India",
        "highway_corridor": "Gaurikund–Kedarnath Mandakini Corridor",
        "lat": 30.735,
        "lng": 79.067,
        "elevation_m": 3583,
        "aspect": "E / SE",
        "slope_deg": 38,
        "tactical_note": "Steep cirque walls above Mandakini valley channel wet-slab debris during afternoon warming.",
    },
    {
        "id": "chamoli-joshimath",
        "name": "Chamoli / Joshimath",
        "region": "Himalayas",
        "state_ut": "Uttarakhand, India",
        "highway_corridor": "Joshimath–Badrinath–Mana NH-7",
        "lat": 30.551,
        "lng": 79.565,
        "elevation_m": 3133,
        "aspect": "N / NW",
        "slope_deg": 36,
        "tactical_note": "Rishi Ganga & Alaknanda tributaries require coordinated BRO convoy timing during storm and thaw cycles.",
    },
    {
        "id": "north-sikkim",
        "name": "North Sikkim",
        "region": "Himalayas",
        "state_ut": "Sikkim, India",
        "highway_corridor": "Lachung–Yumthang–Gurudongmar NH-310A",
        "lat": 27.717,
        "lng": 88.583,
        "elevation_m": 3560,
        "aspect": "NE / E",
        "slope_deg": 35,
        "tactical_note": "Rapid Bay of Bengal moisture surges produce dense snowfall over steep Eastern Himalayan gullies.",
    },
    # European Alps
    {
        "id": "chamonix",
        "name": "Chamonix",
        "region": "Alps",
        "state_ut": "Haute-Savoie, France",
        "highway_corridor": "Mont Blanc Massif · Aiguille du Midi & RN-205",
        "lat": 45.924,
        "lng": 6.870,
        "elevation_m": 2300,
        "aspect": "N / NW",
        "slope_deg": 39,
        "tactical_note": "Cross-check Météo-France BERA & EAWS bulletins for westerly foehn wind-slab formation above 2,200 m.",
    },
    {
        "id": "zermatt",
        "name": "Zermatt",
        "region": "Alps",
        "state_ut": "Valais, Switzerland",
        "highway_corridor": "Matterhorn / Gornergrat & Mattertal Rail Axis",
        "lat": 46.021,
        "lng": 7.749,
        "elevation_m": 2950,
        "aspect": "N / NE",
        "slope_deg": 38,
        "tactical_note": "High-alpine glacial bowls sensitive to southerly storm deposition and weak basal depth hoar (SLF / EAWS).",
    },
    {
        "id": "st-anton",
        "name": "St. Anton",
        "region": "Alps",
        "state_ut": "Tyrol, Austria",
        "highway_corridor": "Arlberg Pass B-197 / Valluga Ridge",
        "lat": 47.129,
        "lng": 10.268,
        "elevation_m": 2100,
        "aspect": "N / E",
        "slope_deg": 37,
        "tactical_note": "Northwest Stau precipitation frequently triggers natural storm-slab releases on Arlberg pass approaches.",
    },
    {
        "id": "cortina-dampezzo",
        "name": "Cortina d'Ampezzo",
        "region": "Alps",
        "state_ut": "Veneto · Dolomites, Italy",
        "highway_corridor": "Tofane / Passo Falzarego SR-48",
        "lat": 46.540,
        "lng": 12.136,
        "elevation_m": 2250,
        "aspect": "NE / SE",
        "slope_deg": 38,
        "tactical_note": "Steep limestone couloirs channel daytime wet loose snow and glide avalanches during warm southerly flow (ARPAV).",
    },
    # North America
    {
        "id": "jackson-hole",
        "name": "Jackson Hole",
        "region": "North America",
        "state_ut": "Wyoming, USA",
        "highway_corridor": "Teton Pass WY-22 / Rendezvous Bowl",
        "lat": 43.583,
        "lng": -110.822,
        "elevation_m": 2940,
        "aspect": "E / NE",
        "slope_deg": 38,
        "tactical_note": "Continental-intermountain snowpack prone to persistent slab propagation over mid-winter facets (Bridger-Teton Center).",
    },
    {
        "id": "mammoth-lakes",
        "name": "Mammoth Lakes",
        "region": "North America",
        "state_ut": "California, USA",
        "highway_corridor": "Eastern Sierra · US-395 & Tioga Corridor",
        "lat": 37.631,
        "lng": -119.033,
        "elevation_m": 3120,
        "aspect": "N / NE",
        "slope_deg": 37,
        "tactical_note": "Heavy atmospheric-river Sierra cement loading plus high-wind ridge transport drives rapid level jumps (ESAC).",
    },
    {
        "id": "whistler",
        "name": "Whistler",
        "region": "North America",
        "state_ut": "British Columbia, Canada",
        "highway_corridor": "Sea-to-Sky Highway 99 · Coast Mountains",
        "lat": 50.116,
        "lng": -122.957,
        "elevation_m": 2180,
        "aspect": "N / NW",
        "slope_deg": 36,
        "tactical_note": "Maritime Pacific storms create deep storm-slab instability and freezing-level rain-on-snow cycles (Avalanche Canada).",
    },
    {
        "id": "banff",
        "name": "Banff",
        "region": "North America",
        "state_ut": "Alberta, Canada",
        "highway_corridor": "Bow Valley · Trans-Canada Hwy 1 & Icefields Pkwy",
        "lat": 51.425,
        "lng": -116.177,
        "elevation_m": 2450,
        "aspect": "N / E",
        "slope_deg": 35,
        "tactical_note": "Cold Rocky Mountain snowpack hosts deep persistent weak layers requiring Parks Canada avalanche control.",
    },
    # Japan
    {
        "id": "niseko",
        "name": "Niseko",
        "region": "Japan",
        "state_ut": "Hokkaido, Japan",
        "highway_corridor": "Annupuri / Mt. Yotei Backcountry Gates",
        "lat": 42.862,
        "lng": 140.699,
        "elevation_m": 1150,
        "aspect": "E / NE",
        "slope_deg": 36,
        "tactical_note": "Sea-of-Japan convective snowbands deposit deep low-density powder over wind-scoured ridge crusts (Niseko Avalanche Info).",
    },
    {
        "id": "hakuba",
        "name": "Hakuba",
        "region": "Japan",
        "state_ut": "Nagano, Japan",
        "highway_corridor": "Northern Japanese Alps · Happo-One & Route 148",
        "lat": 36.702,
        "lng": 137.832,
        "elevation_m": 1830,
        "aspect": "N / E",
        "slope_deg": 38,
        "tactical_note": "Rapid monsoon-burst storm slabs and steep eastern alpine bowls threaten backcountry valleys and Route 148.",
    },
    # Andes (South America)
    {
        "id": "portillo-andes",
        "name": "Portillo / Andes",
        "region": "Andes",
        "state_ut": "Valparaíso, Chile",
        "highway_corridor": "Paso Internacional Los Libertadores · Ruta 60-CH",
        "lat": -32.836,
        "lng": -70.129,
        "elevation_m": 2880,
        "aspect": "S / SW",
        "slope_deg": 40,
        "tactical_note": "High-Andean switchbacks experience intense winter cold fronts and wind-scoured slab release affecting Chile–Argentina transit.",
    },
    # Oceania (New Zealand)
    {
        "id": "queenstown-southern-alps",
        "name": "Queenstown / Southern Alps",
        "region": "Oceania",
        "state_ut": "Otago, New Zealand",
        "highway_corridor": "The Remarkables · Crown Range & Milford SH-94",
        "lat": -45.053,
        "lng": 168.814,
        "elevation_m": 1940,
        "aspect": "S / SE",
        "slope_deg": 37,
        "tactical_note": "Fast Tasman frontal passages generate gale-force northwest wind loading across Southern Alps chutes (NZ Avalanche Advisory).",
    },
]


def compute_avalanche_danger(
    snowfall_cm: float,
    snow_depth_m: float,
    wind_speed_max_kmh: float,
    temp_max_c: float,
) -> Tuple[int, str, str, List[str], bool, bool]:
    """Compute 1-5 Avalanche Danger Level and physical trigger flags."""
    score = 0.2
    drivers: List[str] = []

    if snowfall_cm >= 45.0:
        score += 3.2
        drivers.append("Extreme 24h Snowfall Loading (>=45 cm)")
    elif snowfall_cm >= 25.0:
        score += 2.3
        drivers.append("Heavy 24h Snowfall Loading (>=25 cm)")
    elif snowfall_cm >= 10.0:
        score += 1.4
        drivers.append("Moderate Fresh Storm Snow (>=10 cm)")
    elif snowfall_cm >= 3.0:
        score += 0.6
        drivers.append("Light Fresh Snow Accretion")

    if snow_depth_m >= 1.8:
        score += 1.1
        drivers.append("Deep Snowpack Base (>=1.8 m)")
    elif snow_depth_m >= 1.0:
        score += 0.7
        drivers.append("Substantial Snowpack Base (>=1.0 m)")
    elif snow_depth_m >= 0.35:
        score += 0.3

    wind_slab_risk = (snow_depth_m >= 0.25 or snowfall_cm >= 2.0) and wind_speed_max_kmh >= 30.0
    if snow_depth_m >= 0.2 or snowfall_cm >= 2.0:
        if wind_speed_max_kmh >= 55.0:
            score += 1.2
            drivers.append("Severe Wind-Slab Loading (>=55 km/h)")
        elif wind_speed_max_kmh >= 35.0:
            score += 0.7
            drivers.append("Wind-Slab & Cornice Transport (>=35 km/h)")
        elif wind_speed_max_kmh >= 20.0:
            score += 0.3

    freeze_thaw_risk = temp_max_c > 2.0 and snow_depth_m > 0.3
    if freeze_thaw_risk:
        if temp_max_c >= 6.0:
            score += 1.2
            drivers.append("Critical Rapid Warming / Wet-Slab Risk (>6°C)")
        else:
            score += 0.8
            drivers.append("Freeze-Thaw Meltwater Destabilization (>2°C)")

    if score >= 4.0:
        level = 5
    elif score >= 3.0:
        level = 4
    elif score >= 2.0:
        level = 3
    elif score >= 1.0:
        level = 2
    else:
        level = 1

    if not drivers:
        drivers.append("Consolidated / Stable Cold Snowpack")

    meta = DANGER_LEVEL_META[level]
    return level, meta["label"], meta["color"], drivers, freeze_thaw_risk, wind_slab_risk


def _format_date_label(iso_date: str) -> str:
    try:
        dt = datetime.strptime(iso_date[:10], "%Y-%m-%d")
        return dt.strftime("%b %d")
    except Exception:
        return iso_date[:10]


def _extract_zone_payload(
    zone: Dict[str, Any], raw: Optional[Dict[str, Any]]
) -> Dict[str, Any]:
    daily = (raw or {}).get("daily") or {}
    hourly = (raw or {}).get("hourly") or {}

    dates = daily.get("time") or []
    snowfalls = daily.get("snowfall_sum") or []
    temps_max = daily.get("temperature_2m_max") or []
    winds_max = daily.get("wind_speed_10m_max") or []
    hourly_depths = hourly.get("snow_depth") or []

    forecast_6d: List[Dict[str, Any]] = []
    num_days = min(6, len(dates))

    for day_idx in range(num_days):
        date_str = str(dates[day_idx])
        snow_cm = round(float(snowfalls[day_idx] or 0.0), 2) if day_idx < len(snowfalls) else 0.0
        temp_c = round(float(temps_max[day_idx] or 0.0), 1) if day_idx < len(temps_max) else 0.0
        wind_kmh = round(float(winds_max[day_idx] or 0.0), 1) if day_idx < len(winds_max) else 0.0

        start_h = day_idx * 24
        end_h = start_h + 24
        day_depths = [
            float(val)
            for val in hourly_depths[start_h:end_h]
            if val is not None
        ]
        depth_m = round(max(day_depths), 2) if day_depths else 0.0

        level, rating, color, _, freeze_thaw, _ = compute_avalanche_danger(
            snowfall_cm=snow_cm,
            snow_depth_m=depth_m,
            wind_speed_max_kmh=wind_kmh,
            temp_max_c=temp_c,
        )
        forecast_6d.append(
            {
                "date": date_str,
                "date_label": _format_date_label(date_str),
                "snowfall_cm": snow_cm,
                "snow_depth_m": depth_m,
                "wind_speed_max_kmh": wind_kmh,
                "temp_max_c": temp_c,
                "danger_level": level,
                "rating_label": rating,
                "color_hex": color,
                "freeze_thaw_risk": freeze_thaw,
            }
        )

    if not forecast_6d:
        today_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        forecast_6d.append(
            {
                "date": today_iso,
                "date_label": _format_date_label(today_iso),
                "snowfall_cm": 0.0,
                "snow_depth_m": 0.0,
                "wind_speed_max_kmh": 0.0,
                "temp_max_c": -2.0,
                "danger_level": 1,
                "rating_label": "Low",
                "color_hex": DANGER_LEVEL_META[1]["color"],
                "freeze_thaw_risk": False,
            }
        )

    day0 = forecast_6d[0]
    level, rating, color, drivers, freeze_thaw_risk, wind_slab_risk = compute_avalanche_danger(
        snowfall_cm=day0["snowfall_cm"],
        snow_depth_m=day0["snow_depth_m"],
        wind_speed_max_kmh=day0["wind_speed_max_kmh"],
        temp_max_c=day0["temp_max_c"],
    )

    return {
        "id": zone["id"],
        "name": zone["name"],
        "region": zone["region"],
        "state_ut": zone["state_ut"],
        "highway_corridor": zone["highway_corridor"],
        "lat": zone["lat"],
        "lng": zone["lng"],
        "elevation_m": zone["elevation_m"],
        "aspect": zone["aspect"],
        "slope_deg": zone["slope_deg"],
        "danger_level": level,
        "rating_label": rating,
        "color_hex": color,
        "drivers": drivers,
        "tactical_note": zone["tactical_note"],
        "current_metrics": {
            "snowfall_24h_cm": day0["snowfall_cm"],
            "snow_depth_m": day0["snow_depth_m"],
            "wind_speed_max_kmh": day0["wind_speed_max_kmh"],
            "temp_max_c": day0["temp_max_c"],
            "freeze_thaw_risk": freeze_thaw_risk,
            "wind_slab_risk": wind_slab_risk,
        },
        "forecast_6d": forecast_6d,
    }


async def _fetch_zone_batch(
    client: httpx.AsyncClient, batch: List[Dict[str, Any]]
) -> Tuple[List[Optional[Dict[str, Any]]], bool, Optional[str]]:
    lats = ",".join(f"{z['lat']:.3f}" for z in batch)
    lngs = ",".join(f"{z['lng']:.3f}" for z in batch)
    params = {
        "latitude": lats,
        "longitude": lngs,
        "daily": "snowfall_sum,temperature_2m_max,wind_speed_10m_max",
        "hourly": "snow_depth",
        "forecast_days": 6,
        "timezone": "UTC",
    }
    raw_list: List[Optional[Dict[str, Any]]] = [None] * len(batch)
    try:
        resp = await client.get(OPEN_METEO_FORECAST_URL, params=params)
        if resp.status_code == 200:
            payload = resp.json()
            parsed = payload if isinstance(payload, list) else [payload]
            for idx in range(min(len(batch), len(parsed))):
                if isinstance(parsed[idx], dict):
                    raw_list[idx] = parsed[idx]
            return raw_list, True, None
        return raw_list, False, f"HTTP {resp.status_code}"
    except Exception as exc:
        return raw_list, False, (str(exc) or repr(exc))[:140]


def _filter_and_summarize(
    base_payload: Dict[str, Any], region: Optional[str]
) -> Dict[str, Any]:
    reg_clean = (region or "").strip()
    all_zones: List[Dict[str, Any]] = base_payload.get("zones") or []

    if reg_clean and reg_clean.lower() not in {"all", "all regions"}:
        filtered = [
            z for z in all_zones if z.get("region", "").lower() == reg_clean.lower()
        ]
        active_region = filtered[0]["region"] if filtered else reg_clean
    else:
        filtered = all_zones
        active_region = "All Regions"

    return {
        **base_payload,
        "active_region": active_region,
        "regions": AVALANCHE_REGIONS,
        "summary": {
            "total_zones": len(filtered),
            "high_or_extreme_count": sum(1 for z in filtered if z["danger_level"] >= 4),
            "considerable_plus_count": sum(1 for z in filtered if z["danger_level"] >= 3),
            "peak_danger_level": max((z["danger_level"] for z in filtered), default=1),
            "peak_snowfall_24h_cm": round(
                max((z["current_metrics"]["snowfall_24h_cm"] for z in filtered), default=0.0), 2
            ),
            "peak_snow_depth_m": round(
                max((z["current_metrics"]["snow_depth_m"] for z in filtered), default=0.0), 2
            ),
        },
        "zones": filtered,
    }


async def compute_avalanche_zones(
    force_refresh: bool = False,
    region: Optional[str] = None,
) -> Dict[str, Any]:
    now_mono = time.monotonic()
    if not force_refresh and _avalanche_cache["payload"] is not None and now_mono < float(_avalanche_cache["expires_at"]):
        return _filter_and_summarize(_avalanche_cache["payload"], region)

    async with _avalanche_lock:
        now_mono = time.monotonic()
        if not force_refresh and _avalanche_cache["payload"] is not None and now_mono < float(_avalanche_cache["expires_at"]):
            return _filter_and_summarize(_avalanche_cache["payload"], region)

        chunk_size = 6
        batches = [
            GLOBAL_AVALANCHE_ZONES[i : i + chunk_size]
            for i in range(0, len(GLOBAL_AVALANCHE_ZONES), chunk_size)
        ]

        raw_list: List[Optional[Dict[str, Any]]] = []
        any_online = False
        error_msg: Optional[str] = None
        t0 = time.perf_counter()

        async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
            batch_results = await asyncio.gather(
                *[_fetch_zone_batch(client, batch) for batch in batches]
            )

        latency_ms = round((time.perf_counter() - t0) * 1000)
        for batch_raw, ok, err in batch_results:
            raw_list.extend(batch_raw)
            if ok:
                any_online = True
            elif err and not error_msg:
                error_msg = err

        zones = [
            _extract_zone_payload(zone, raw_list[idx] if idx < len(raw_list) else None)
            for idx, zone in enumerate(GLOBAL_AVALANCHE_ZONES)
        ]

        now_utc = datetime.now(timezone.utc)
        full_result = {
            "status": "ok" if any_online else "degraded",
            "source": "Open-Meteo" if any_online else "Fallback",
            "source_health": {
                "online": any_online,
                "latency_ms": latency_ms,
                "error": error_msg,
            },
            "checked_at_utc": now_utc.strftime("%Y-%m-%d %H:%M UTC"),
            "checked_at_iso": now_utc.isoformat().replace("+00:00", "Z"),
            "regions": AVALANCHE_REGIONS,
            "zones": zones,
        }

        if any_online:
            _avalanche_cache["payload"] = full_result
            _avalanche_cache["expires_at"] = time.monotonic() + _AVALANCHE_CACHE_TTL_SEC
        return _filter_and_summarize(full_result, region)


@router.get("/zones")
async def get_avalanche_zones(
    force_refresh: bool = False,
    region: Optional[str] = Query(
        default=None,
        description="Optional region filter: Himalayas, Alps, North America, Japan, Andes, Oceania",
    ),
):
    """Return global avalanche corridors with snow/wind metrics, 1-5 danger level, and 6-day forecast."""
    return await compute_avalanche_zones(force_refresh=force_refresh, region=region)


HISTORICAL_AVALANCHE_EVENTS: List[Dict[str, Any]] = [
    {
        "id": "hist-kupwara-2026-12",
        "title": "Kupwara Sector Operational Avalanche",
        "location": "Kupwara, Jammu & Kashmir, India",
        "region": "Himalayas",
        "lat": 34.526,
        "lon": 74.254,
        "date": "2026-12-28",
        "avalanche_type": "Slab",
        "estimated_size": 4,
        "danger_level_at_event": 4,
        "fatalities": 4,
        "casualties_note": "4 soldiers killed when high-altitude operational post along LoC was struck",
        "trigger": "Fierce winter storm / heavy snowfall",
        "summary": "Heavy western disturbance snowfall overloaded steep forward ridge lines in Kupwara sector, sweeping an operational high-altitude post during severe winter conditions.",
        "source": "Archived Incident · 2026 Himalayan Record (DGRE / Defence Sitrep)",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-gurez-village-2026-12",
        "title": "Gurez Valley Village Avalanche",
        "location": "Bandipora, Gurez Valley, Jammu & Kashmir, India",
        "region": "Himalayas",
        "lat": 34.633,
        "lon": 74.832,
        "date": "2026-12-26",
        "avalanche_type": "Slab",
        "estimated_size": 4,
        "danger_level_at_event": 4,
        "fatalities": 3,
        "casualties_note": "3 fatalities reported; 8 residential homes damaged in Bandipora / Gurez",
        "trigger": "Heavy snowfall & western disturbance; 8 homes damaged",
        "summary": "Intense Chillai Kalan western disturbance accumulation released a destructive valley-flank slab in Bandipora's Gurez Valley, damaging eight homes and prompting rescue evacuations.",
        "source": "Archived Incident · 2026 Himalayan Record (J&K SDMA)",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-sonamarg-sarbal-2026-12",
        "title": "Sonamarg Sarbal Avalanche",
        "location": "Sonamarg, Jammu & Kashmir, India",
        "region": "Himalayas",
        "lat": 34.303,
        "lon": 75.293,
        "date": "2026-12-22",
        "avalanche_type": "Powder",
        "estimated_size": 3,
        "danger_level_at_event": 3,
        "fatalities": 0,
        "casualties_note": "0 fatalities; temporary road clearance restriction near Sarbal / Zoji La approach",
        "trigger": "Fresh snowfall at Chillai Kalan onset",
        "summary": "Season-opening Chillai Kalan storm snow released a dry powder-slab slide across Sarbal chutes near Sonamarg along the Srinagar–Leh highway corridor.",
        "source": "Archived Incident · 2026 Himalayan Record (J&K Traffic / DGRE)",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-kedartal-2026-10",
        "title": "Kedartal Trek Route Avalanche",
        "location": "Uttarkashi, Uttarakhand, India",
        "region": "Himalayas",
        "lat": 30.892,
        "lon": 78.952,
        "date": "2026-10-29",
        "avalanche_type": "Slab",
        "estimated_size": 4,
        "danger_level_at_event": 4,
        "fatalities": 6,
        "casualties_note": "6 fatalities and 2 trekkers reported missing along high-altitude Kedartal trail",
        "trigger": "High-altitude storm snowpack failure",
        "summary": "Unseasonal late-October alpine snowfall destabilized steep glacial moraine slopes along the Kedartal trek approach above Gangotri in Uttarkashi district.",
        "source": "Archived Incident · 2026 Himalayan Record (SDRF Uttarakhand)",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-himlung-2026-09",
        "title": "Himlung Himal Base Camp Avalanche",
        "location": "Himlung Himal, Nepal",
        "region": "Himalayas",
        "lat": 28.771,
        "lon": 84.422,
        "date": "2026-09-27",
        "avalanche_type": "Slab",
        "estimated_size": 3,
        "danger_level_at_event": 3,
        "fatalities": 0,
        "casualties_note": "Expedition tents and gear caches damaged; mountaineering teams evacuated safely",
        "trigger": "Severe snow loading on base camp slope",
        "summary": "Late-monsoon high-elevation snowfall overloaded upper slopes above Himlung Himal Base Camp in Manaslu–Peri Himal region, sweeping peripheral camp zones.",
        "source": "Archived Incident · 2026 Himalayan Record (Himalayan Expedition Sitrep)",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-langtang-lirung-2026-08",
        "title": "Langtang Lirung Ice-Rock Avalanche",
        "location": "Nepal–Tibet Border",
        "region": "Himalayas",
        "lat": 28.257,
        "lon": 85.516,
        "date": "2026-08-26",
        "avalanche_type": "Ice/Rock-Snow",
        "estimated_size": 4,
        "danger_level_at_event": 4,
        "fatalities": 0,
        "casualties_note": "0 fatalities reported; high-energy ice-rock debris fan blocked upper valley glacier track",
        "trigger": "Bedrock & glacier collapse at ~5,200 m",
        "summary": "Warm-season permafrost and serac instability triggered a multi-phase bedrock, hanging glacier, and snow collapse at ~5,200 m along the Langtang Lirung flank.",
        "source": "Archived Incident · 2026 Himalayan Record (ICIMOD / Regional Monitoring)",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-broad-peak-2026-07",
        "title": "Broad Peak Camp 2–3 Avalanche",
        "location": "Karakoram, Pakistan",
        "region": "Himalayas",
        "lat": 35.811,
        "lon": 76.565,
        "date": "2026-07-30",
        "avalanche_type": "Slab",
        "estimated_size": 4,
        "danger_level_at_event": 4,
        "fatalities": 10,
        "casualties_note": "10 climbers killed along high-altitude Camp 2–Camp 3 ascent face",
        "trigger": "High-altitude slope release at ~6,600 m",
        "summary": "Mid-summer summit push on Broad Peak was struck by a high-altitude snow slab release between Camp 2 and Camp 3 at roughly 6,600 m in the Karakoram.",
        "source": "Archived Incident · 2026 Himalayan Record (Alpine Club Sitrep)",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-chamoli-mana-2025",
        "title": "Chamoli–Mana BRO Winter Storm Slab",
        "location": "Mana Pass / Chamoli, Uttarakhand, India",
        "region": "Himalayas",
        "lat": 30.772,
        "lon": 79.495,
        "date": "2025-02-28",
        "avalanche_type": "Slab",
        "estimated_size": 4,
        "danger_level_at_event": 4,
        "fatalities": 8,
        "casualties_note": "54 highway workers impacted across snowbound shelters; 46 rescued, 8 fatalities",
        "trigger": "Multi-day western disturbance storm snow accumulation (>120 cm)",
        "summary": "Heavy late-February storm snow overloaded steep glacial couloirs above Mana village, sweeping Border Roads Organisation maintenance containers along NH-7 approaches.",
        "source": "Archived Incident · DGRE / Uttarakhand SDMA Historical Record",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-hakuba-niseko-2024",
        "title": "Hokkaido Mt. Yotei Wind-Slab Release",
        "location": "Mt. Yotei / Niseko, Hokkaido, Japan",
        "region": "Japan",
        "lat": 42.845,
        "lon": 140.768,
        "date": "2024-03-11",
        "avalanche_type": "Slab",
        "estimated_size": 3,
        "danger_level_at_event": 3,
        "fatalities": 2,
        "casualties_note": "2 backcountry skiers fatally injured in steep volcanic gully",
        "trigger": "Rider-triggered wind-drifted slab resting over melt-freeze crust",
        "summary": "Strong westerly winds across Mt. Yotei deposited reactive storm slabs in leeward gullies above Niseko, releasing a wide D3 fracture across steep timberline terrain.",
        "source": "Archived Incident · Japan Backcountry / JMA Historical Record",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-portillo-andes-2023",
        "title": "Paso Los Libertadores / Portillo Wet-Slab",
        "location": "Portillo · Ruta 60-CH, Valparaíso, Chile",
        "region": "Andes",
        "lat": -32.838,
        "lon": -70.132,
        "date": "2023-08-22",
        "avalanche_type": "Wet-Snow",
        "estimated_size": 4,
        "danger_level_at_event": 4,
        "fatalities": 0,
        "casualties_note": "0 fatalities; international Chile–Argentina mountain highway closed 5 days",
        "trigger": "Intense Andean winter storm followed by rapid daytime solar warming",
        "summary": "High-volume snow loading and subsequent warming triggered multiple wet-slab slides across Los Caracoles switchbacks near Portillo, halting cross-border freight transit.",
        "source": "Archived Incident · SERNAGEOMIN / Vialidad Chile Historical Archive",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-gulmarg-apharwat-2023",
        "title": "Apharwat Ridge Backcountry Hard Slab",
        "location": "Apharwat Peak, Gulmarg, Jammu & Kashmir, India",
        "region": "Himalayas",
        "lat": 34.032,
        "lon": 74.355,
        "date": "2023-02-01",
        "avalanche_type": "Slab",
        "estimated_size": 3,
        "danger_level_at_event": 4,
        "fatalities": 2,
        "casualties_note": "2 skiers killed and 21 rescued by J&K Police & Gulmarg Ski Patrol",
        "trigger": "Leeward wind-slab fracture along 38° Hapatkhud Kangri slope",
        "summary": "Fresh wind-drifted snow over faceted mid-pack layers released across the upper Apharwat backcountry ridge outside controlled ski bounds.",
        "source": "Archived Incident · DGRE / J&K Disaster Management Historical Archive",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-whistler-duffey-2021",
        "title": "Whistler / Duffey Lake Atmospheric River Slab",
        "location": "Duffey Lake Corridor, Whistler, BC, Canada",
        "region": "North America",
        "lat": 50.258,
        "lon": -122.495,
        "date": "2021-12-31",
        "avalanche_type": "Wet-Snow",
        "estimated_size": 3,
        "danger_level_at_event": 4,
        "fatalities": 2,
        "casualties_note": "2 backcountry fatalities near Sea-to-Sky / Duffey Lake corridor",
        "trigger": "Rapid warming pulse + storm slab failure above buried surface hoar",
        "summary": "Warm Pacific storm moisture elevated freezing levels above buried persistent weak layers in Coast Mountain bowls north of Whistler.",
        "source": "Archived Incident · Avalanche Canada Historical Incident Database",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-southern-alps-milford-2020",
        "title": "Milford Road / Southern Alps Spring Wet-Slab",
        "location": "Homer Tunnel / SH-94, Southern Alps, New Zealand",
        "region": "Oceania",
        "lat": -44.765,
        "lon": 167.986,
        "date": "2020-09-17",
        "avalanche_type": "Wet-Snow",
        "estimated_size": 4,
        "danger_level_at_event": 4,
        "fatalities": 0,
        "casualties_note": "0 fatalities; SH-94 closed under preventative hazard management",
        "trigger": "Gale-force Tasman rain-on-snow and rapid warming across high chutes",
        "summary": "Warm northwest frontal rain saturated deep alpine snowpack along the Darran Mountains and Homer Tunnel approaches, producing large D4 wet-slab cycles onto SH-94.",
        "source": "Archived Incident · NZ Avalanche Advisory Historical Archive",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-zermatt-randa-2018",
        "title": "Zermatt–Randa Extreme Storm-Slab Cycle",
        "location": "Mattertal / Zermatt, Valais, Switzerland",
        "region": "Alps",
        "lat": 46.101,
        "lon": 7.781,
        "date": "2018-01-22",
        "avalanche_type": "Slab",
        "estimated_size": 4,
        "danger_level_at_event": 5,
        "fatalities": 0,
        "casualties_note": "0 fatalities; ~13,000 visitors/residents isolated during Danger Level 5 rail closure",
        "trigger": "Rare Danger Level 5 snowfall cycle (>200 cm in 72h)",
        "summary": "Sustained heavy Alpine snowfall prompted SLF Danger Level 5 alerts across Valais, forcing preventative evacuation and rail closure in the Zermatt valley.",
        "source": "Archived Incident · WSL Institute for Snow and Avalanche Research (SLF) Archive",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-gurez-sonamarg-2017",
        "title": "Gurez–Sonamarg Winter Disturbance Cycle",
        "location": "Sonamarg–Gurez Axis, Jammu & Kashmir, India",
        "region": "Himalayas",
        "lat": 34.298,
        "lon": 75.291,
        "date": "2017-01-25",
        "avalanche_type": "Powder",
        "estimated_size": 4,
        "danger_level_at_event": 4,
        "fatalities": 20,
        "casualties_note": "20 military personnel and civilians killed across Gurez & Sonamarg paths",
        "trigger": "Intense January western disturbance heavy snowfall & powder cloud release",
        "summary": "Back-to-back western disturbance storms triggered destructive high-velocity powder and slab avalanches along steep Kashmir valley ridges.",
        "source": "Archived Incident · SASE / DGRE India Historical Archive",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-jackson-hole-teton-2014",
        "title": "Teton Pass / Glory Bowl Persistent Slab",
        "location": "Teton Pass, Jackson Hole, Wyoming, USA",
        "region": "North America",
        "lat": 43.497,
        "lon": -110.955,
        "date": "2014-12-27",
        "avalanche_type": "Slab",
        "estimated_size": 3,
        "danger_level_at_event": 3,
        "fatalities": 1,
        "casualties_note": "1 backcountry skier fatality along Teton Pass WY-22 corridor",
        "trigger": "Skier-triggered wind slab stepping down to early-season depth hoar",
        "summary": "A moderate storm slab fractured on buried basal facets above Teton Pass highway runout paths following holiday wind transport.",
        "source": "Archived Incident · Bridger-Teton / CAIC Historical Archive",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-siachen-gyari-2012",
        "title": "Gayari / Siachen Sector Glacier-Slab Collapse",
        "location": "Gayari Sector, Baltoro / Siachen, Karakoram",
        "region": "Himalayas",
        "lat": 35.225,
        "lon": 76.762,
        "date": "2012-04-07",
        "avalanche_type": "Ice/Rock-Snow",
        "estimated_size": 5,
        "danger_level_at_event": 5,
        "fatalities": 140,
        "casualties_note": "140 personnel buried beneath ~1 km wide glacial ice, snow & rock debris fan",
        "trigger": "Massive high-altitude hanging glacier & rock-snow slab detachment",
        "summary": "A catastrophic Size 5 ice-rock-snow avalanche descended from >5,500 m Karakoram walls, burying the high-altitude battalion headquarters beneath 25+ m of compacted debris.",
        "source": "Archived Incident · Karakoram Glaciological & Avalanche Historical Archive",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-st-anton-galtur-1999",
        "title": "Paznaun / Arlberg Extreme Powder-Blast",
        "location": "Paznaun / St. Anton Sector, Tyrol, Austria",
        "region": "Alps",
        "lat": 46.968,
        "lon": 10.186,
        "date": "1999-02-23",
        "avalanche_type": "Powder",
        "estimated_size": 5,
        "danger_level_at_event": 5,
        "fatalities": 31,
        "casualties_note": "31 fatalities; catastrophic powder cloud exceeded 250 km/h runout velocity",
        "trigger": "Record >4 m February storm cycle + severe northwest ridge drift",
        "summary": "One of Europe's largest recorded Size 5 powder avalanches during the 1999 Alpine winter crisis, driving major Austrian hazard-zone mapping reforms.",
        "source": "Archived Incident · EAWS / Tyrol Avalanche Warning Service Archive",
        "is_live": False,
        "article_url": None,
    },
    {
        "id": "hist-chamonix-montroc-1999",
        "title": "Montroc / Chamonix Valley Powder Avalanche",
        "location": "Montroc, Chamonix Valley, France",
        "region": "Alps",
        "lat": 45.995,
        "lon": 6.942,
        "date": "1999-02-09",
        "avalanche_type": "Powder",
        "estimated_size": 5,
        "danger_level_at_event": 5,
        "fatalities": 12,
        "casualties_note": "12 fatalities across 14 buried chalets along the upper Arve valley",
        "trigger": "Extreme 180 cm storm snowfall + high-altitude westerly wind loading",
        "summary": "A Size 5 dry-snow slab and powder cloud detached from the Bec Rouge path above Montroc during the extreme February 1999 Alpine winter cycle.",
        "source": "Archived Incident · Météo-France / ANENA Historical Archive",
        "is_live": False,
        "article_url": None,
    },
]

_LOCATION_GEO_LOOKUP: List[Tuple[str, str, str, float, float]] = [
    ("kupwara", "Kupwara, Jammu & Kashmir", "Himalayas", 34.526, 74.254),
    ("gurez", "Gurez Valley, Bandipora, J&K", "Himalayas", 34.633, 74.832),
    ("bandipora", "Bandipora, Jammu & Kashmir", "Himalayas", 34.417, 74.650),
    ("sonamarg", "Sonamarg, Jammu & Kashmir", "Himalayas", 34.303, 75.293),
    ("gulmarg", "Gulmarg, Jammu & Kashmir", "Himalayas", 34.048, 74.380),
    ("leh", "Leh–Ladakh", "Himalayas", 34.153, 77.577),
    ("ladakh", "Ladakh, India", "Himalayas", 34.153, 77.577),
    ("rohtang", "Rohtang / Atal Tunnel, HP", "Himalayas", 32.372, 77.248),
    ("manali", "Manali / Kullu, HP", "Himalayas", 32.243, 77.189),
    ("kedartal", "Kedartal, Uttarkashi, UK", "Himalayas", 30.892, 78.952),
    ("kedarnath", "Kedarnath, Uttarakhand", "Himalayas", 30.735, 79.067),
    ("chamoli", "Chamoli / Joshimath, UK", "Himalayas", 30.551, 79.565),
    ("uttarkashi", "Uttarkashi, Uttarakhand", "Himalayas", 30.727, 78.435),
    ("uttarakhand", "Uttarakhand Himalayas", "Himalayas", 30.551, 79.565),
    ("sikkim", "North Sikkim, India", "Himalayas", 27.717, 88.583),
    ("langtang", "Langtang, Nepal–Tibet Border", "Himalayas", 28.257, 85.516),
    ("nepal", "Nepal Himalayas", "Himalayas", 28.598, 83.931),
    ("broad peak", "Broad Peak, Karakoram", "Himalayas", 35.811, 76.565),
    ("karakoram", "Karakoram Range", "Himalayas", 35.500, 76.500),
    ("kashmir", "Kashmir Himalayas, India", "Himalayas", 34.150, 74.850),
    ("himachal", "Himachal Pradesh, India", "Himalayas", 32.243, 77.189),
    ("himalaya", "Himalayan Arc", "Himalayas", 31.800, 78.000),
    ("chamonix", "Chamonix, France", "Alps", 45.924, 6.870),
    ("zermatt", "Zermatt, Switzerland", "Alps", 46.021, 7.749),
    ("st. anton", "St. Anton, Austria", "Alps", 47.129, 10.268),
    ("st anton", "St. Anton, Austria", "Alps", 47.129, 10.268),
    ("cortina", "Cortina d'Ampezzo, Italy", "Alps", 46.540, 12.136),
    ("switzerland", "Swiss Alps", "Alps", 46.350, 8.200),
    ("austria", "Austrian Alps", "Alps", 47.100, 10.800),
    ("tyrol", "Tyrol, Austrian Alps", "Alps", 47.129, 10.268),
    ("alps", "European Alps", "Alps", 46.400, 9.500),
    ("jackson hole", "Jackson Hole, Wyoming, USA", "North America", 43.583, -110.822),
    ("mammoth", "Mammoth Lakes, California, USA", "North America", 37.631, -119.033),
    ("whistler", "Whistler, BC, Canada", "North America", 50.116, -122.957),
    ("banff", "Banff, Alberta, Canada", "North America", 51.425, -116.177),
    ("niseko", "Niseko, Hokkaido, Japan", "Japan", 42.862, 140.699),
    ("hakuba", "Hakuba, Nagano, Japan", "Japan", 36.702, 137.832),
    ("hokkaido", "Hokkaido, Japan", "Japan", 42.862, 140.699),
    ("japan", "Japanese Alps", "Japan", 36.702, 137.832),
    ("portillo", "Portillo, Andes, Chile", "Andes", -32.836, -70.129),
    ("andes", "Andes Mountains", "Andes", -32.836, -70.129),
    ("chile", "Chilean Andes", "Andes", -32.836, -70.129),
    ("queenstown", "Queenstown, Southern Alps, NZ", "Oceania", -45.053, 168.814),
    ("southern alps", "Southern Alps, New Zealand", "Oceania", -44.765, 167.986),
    ("new zealand", "Southern Alps, New Zealand", "Oceania", -44.765, 167.986),
]

_WORD_NUMBERS: Dict[str, int] = {
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
    "eleven": 11,
    "twelve": 12,
}

_SPORTS_NOISE_RE = re.compile(
    r"\b(nhl|hockey|stanley cup|mackinnon|makar|goalie|shutout|playoffs?|overtime|avalanche vs|avalanche beat|avalanche win|colorado avalanche)\b",
    re.IGNORECASE,
)


def _match_news_geo(headline: str) -> Optional[Tuple[str, str, float, float]]:
    low = headline.lower()
    for kw, loc, region, lat, lon in _LOCATION_GEO_LOOKUP:
        if kw in low:
            return loc, region, lat, lon
    if any(w in low for w in ("snow", "snowfall", "skier", "mountain", "trekker", "soldier", "loc", "glacier")):
        return "Himalayan / Alpine Corridor", "Himalayas", 34.150, 74.850
    return None


def _extract_fatalities_from_headline(headline: str) -> int:
    low = headline.lower()
    if any(phrase in low for phrase in ("no casualties", "no fatalities", "0 killed")):
        return 0
    m_num = re.search(
        r"\b(\d+)\s+(?:soldiers?|people|persons?|killed|dead|skiers?|climbers?|trekkers?|workers?)\b",
        low,
    )
    if m_num:
        return min(200, int(m_num.group(1)))
    m_kill_num = re.search(r"\b(?:kill|kills|killed|dead)\s+(\d+|" + "|".join(_WORD_NUMBERS.keys()) + r")\b", low)
    if m_kill_num:
        tok = m_kill_num.group(1)
        return int(tok) if tok.isdigit() else _WORD_NUMBERS.get(tok, 0)
    m_word = re.search(
        r"\b(" + "|".join(_WORD_NUMBERS.keys()) + r")\s+(?:soldiers?|people|killed|dead|skiers?|climbers?)\b",
        low,
    )
    if m_word:
        return _WORD_NUMBERS.get(m_word.group(1), 0)
    return 0


_HEADLINE_STOPWORDS = {
    "the", "a", "an", "in", "on", "at", "of", "to", "for", "as", "by", "after",
    "and", "or", "is", "are", "was", "were", "with", "from", "over", "under",
    "near", "hit", "hits", "avalanche", "avalanches", "leaves", "triggered", "swept",
}


def _headline_keyword_set(headline: str) -> set[str]:
    tokens = re.findall(r"[a-z0-9]+", headline.lower())
    out: set[str] = set()
    for tok in tokens:
        if tok in _HEADLINE_STOPWORDS:
            continue
        if tok in _WORD_NUMBERS:
            out.add(str(_WORD_NUMBERS[tok]))
        elif len(tok) > 1 or tok.isdigit():
            out.add(tok)
    return out


def _are_near_duplicate_live_incidents(a: Dict[str, Any], b: Dict[str, Any]) -> bool:
    if a["region"] != b["region"]:
        return False
    day_diff = abs((a["_date_obj"] - b["_date_obj"]).days)
    if day_diff > 1:
        return False
    if a["fatalities"] > 0 and a["fatalities"] == b["fatalities"]:
        return True
    toks_a = a["_tokens"]
    toks_b = b["_tokens"]
    if not toks_a or not toks_b:
        return False
    shared = len(toks_a & toks_b)
    overlap = shared / min(len(toks_a), len(toks_b))
    return shared >= 2 and overlap > 0.50


async def fetch_live_avalanche_incidents(
    force_refresh: bool = False,
) -> Tuple[List[Dict[str, Any]], str]:
    """Query keyless Google News RSS for 7-day avalanche incidents with 15-minute TTL cache."""
    now_mono = time.monotonic()
    if (
        not force_refresh
        and _live_history_cache["events"]
        and now_mono < float(_live_history_cache["expires_at"])
    ):
        return list(_live_history_cache["events"]), str(_live_history_cache["last_synced_utc"])

    async with _live_history_lock:
        now_mono = time.monotonic()
        if (
            not force_refresh
            and _live_history_cache["events"]
            and now_mono < float(_live_history_cache["expires_at"])
        ):
            return list(_live_history_cache["events"]), str(_live_history_cache["last_synced_utc"])

        now_utc = datetime.now(timezone.utc)
        now_utc_str = now_utc.strftime("%Y-%m-%d %H:%M UTC")
        deduped_candidates: List[Dict[str, Any]] = []
        seen_headlines: set[str] = set()
        seen_links: set[str] = set()

        try:
            headers = {"User-Agent": "Mozilla/5.0 (compatible; CHAKRA-AI/3.0)"}
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=True, headers=headers) as client:
                resp = await client.get(GOOGLE_NEWS_AVALANCHE_RSS_URL)
            if resp.status_code == 200 and resp.content:
                root = ET.fromstring(resp.content)
                for item in root.findall("./channel/item"):
                    raw_title = (item.findtext("title") or "").strip()
                    link = (item.findtext("link") or "").strip()
                    pub_raw = (item.findtext("pubDate") or "").strip()
                    src_el = item.find("source")
                    source_name = (src_el.text or "").strip() if src_el is not None and src_el.text else "Google News"

                    if not raw_title or not link:
                        continue
                    if _SPORTS_NOISE_RE.search(raw_title):
                        continue

                    # Strip trailing " - Publisher" from Google News RSS titles
                    clean_title = raw_title
                    suffix = f" - {source_name}"
                    if clean_title.endswith(suffix):
                        clean_title = clean_title[: -len(suffix)].strip()
                    elif " - " in clean_title:
                        clean_title = clean_title.rsplit(" - ", 1)[0].strip()

                    geo = _match_news_geo(clean_title)
                    if geo is None:
                        continue

                    norm_head = re.sub(r"[^a-z0-9]+", " ", clean_title.lower()).strip()
                    head_sig = " ".join(norm_head.split()[:8])
                    if link in seen_links or norm_head in seen_headlines or head_sig in seen_headlines:
                        continue
                    seen_links.add(link)
                    seen_headlines.add(norm_head)
                    seen_headlines.add(head_sig)

                    pub_dt = now_utc
                    if pub_raw:
                        try:
                            dt = parsedate_to_datetime(pub_raw)
                            if dt.tzinfo is None:
                                dt = dt.replace(tzinfo=timezone.utc)
                            pub_dt = dt.astimezone(timezone.utc)
                        except Exception:
                            pass
                    date_iso = pub_dt.strftime("%Y-%m-%d")

                    loc, region, lat, lon = geo
                    # Apply tiny deterministic jitter (<= 0.04 deg) if multiple news items hit exact center
                    h_digest = hashlib.md5(norm_head.encode("utf-8")).hexdigest()
                    j_lat = ((int(h_digest[:4], 16) % 80) - 40) * 0.001
                    j_lon = ((int(h_digest[4:8], 16) % 80) - 40) * 0.001

                    fatalities = _extract_fatalities_from_headline(clean_title)
                    low_title = clean_title.lower()
                    if "alert" in low_title or "warning" in low_title or "threat" in low_title:
                        av_type = "Slab"
                        est_size = 3
                        danger_lvl = 4 if "orange" in low_title or "high" in low_title else 3
                        trig = "Heavy snowfall / official avalanche warning"
                    elif "ice" in low_title or "glacier" in low_title or "boulder" in low_title:
                        av_type = "Ice/Rock-Snow"
                        est_size = 4
                        danger_lvl = 4
                        trig = "Snowfall & slope ice/rock instability"
                    else:
                        av_type = "Slab"
                        est_size = 4 if fatalities >= 3 else 3
                        danger_lvl = 4 if fatalities >= 1 else 3
                        trig = "Active winter disturbance / fresh snowfall"

                    casualties_note = (
                        f"{fatalities} fatalities reported in {source_name} dispatch"
                        if fatalities > 0
                        else f"Live field report / advisory published via {source_name}"
                    )

                    cand = {
                        "id": f"live-{h_digest[:12]}",
                        "title": clean_title,
                        "location": loc,
                        "region": region,
                        "lat": round(lat + j_lat, 4),
                        "lon": round(lon + j_lon, 4),
                        "date": date_iso,
                        "avalanche_type": av_type,
                        "estimated_size": est_size,
                        "danger_level_at_event": danger_lvl,
                        "fatalities": fatalities,
                        "casualties_note": casualties_note,
                        "trigger": trig,
                        "summary": f"{clean_title}. Reported by {source_name} ({date_iso}).",
                        "source": f"Live News · {source_name}",
                        "is_live": True,
                        "article_url": link,
                        "_date_obj": pub_dt.date(),
                        "_pub_ts": pub_dt.timestamp(),
                        "_tokens": _headline_keyword_set(clean_title),
                    }

                    # Fuzzy deduplication across live incidents (+/-1d, same region, same fatalities>0 or >50% keyword overlap)
                    dup_idx: Optional[int] = None
                    for idx, existing in enumerate(deduped_candidates):
                        if _are_near_duplicate_live_incidents(cand, existing):
                            dup_idx = idx
                            break

                    if dup_idx is not None:
                        existing = deduped_candidates[dup_idx]
                        cand_score = (len(cand["title"]), cand["_pub_ts"])
                        exist_score = (len(existing["title"]), existing["_pub_ts"])
                        if cand_score > exist_score:
                            deduped_candidates[dup_idx] = cand
                    else:
                        deduped_candidates.append(cand)

        except Exception as exc:
            logger.warning("Google News avalanche RSS ingestion failed: %s", exc)
            if _live_history_cache["events"]:
                return list(_live_history_cache["events"]), str(_live_history_cache["last_synced_utc"])
            return [], now_utc_str

        parsed_events: List[Dict[str, Any]] = []
        for ev in deduped_candidates[:15]:
            clean_ev = {k: v for k, v in ev.items() if not k.startswith("_")}
            parsed_events.append(clean_ev)

        if parsed_events:
            _live_history_cache["events"] = parsed_events
            _live_history_cache["last_synced_utc"] = now_utc_str
            _live_history_cache["expires_at"] = time.monotonic() + _LIVE_HISTORY_CACHE_TTL_SEC
            return list(parsed_events), now_utc_str

        if _live_history_cache["events"]:
            return list(_live_history_cache["events"]), str(_live_history_cache["last_synced_utc"])
        return [], now_utc_str


@router.get("/history")
async def get_avalanche_history(
    region: Optional[str] = Query(
        default=None,
        description="Optional region filter: Himalayas, Alps, North America, Japan, Andes, Oceania",
    ),
    limit: Optional[int] = Query(
        default=None,
        ge=1,
        le=100,
        description="Optional maximum number of historical events to return",
    ),
    force_refresh: bool = False,
):
    """Return curated 2026 Himalayan + global historical events merged with live 7d Google News RSS incidents."""
    live_events, last_synced_utc = await fetch_live_avalanche_incidents(force_refresh=force_refresh)

    # Merge live (is_live=True) + curated baseline (is_live=False), deduplicating identical headlines
    combined: List[Dict[str, Any]] = []
    seen_titles: set[str] = set()
    for ev in [*live_events, *HISTORICAL_AVALANCHE_EVENTS]:
        sig = re.sub(r"[^a-z0-9]+", " ", str(ev.get("title", "")).lower()).strip()
        if sig and sig in seen_titles:
            continue
        if sig:
            seen_titles.add(sig)
        combined.append(ev)

    reg_clean = (region or "").strip()
    if reg_clean and reg_clean.lower() not in {"all", "all regions"}:
        filtered = [
            ev for ev in combined
            if ev["region"].lower() == reg_clean.lower()
        ]
        active_region = filtered[0]["region"] if filtered else reg_clean
    else:
        filtered = combined
        active_region = "All Regions"

    sorted_events = sorted(
        filtered,
        key=lambda e: (e["date"], 1 if e.get("is_live") else 0),
        reverse=True,
    )
    if limit is not None:
        sorted_events = sorted_events[:limit]

    live_count_7d = sum(1 for e in sorted_events if e.get("is_live"))

    return {
        "status": "ok",
        "is_historical_archive": True,
        "active_region": active_region,
        "regions": AVALANCHE_REGIONS,
        "last_synced_utc": last_synced_utc or datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "live_count_7d": live_count_7d,
        "total_count": len(sorted_events),
        "events": sorted_events,
    }
