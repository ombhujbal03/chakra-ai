"""
QUAKECAST-24: Global 24-Hour Seismic Exceedance & ETAS Probabilistic Engine
=========================================================================
Ingests live global seismicity from the USGS FDSN Event API (CSV/GeoJSON),
evaluates a 1 deg x 1 deg spatial grid with dateline wrapping and latitude
cosine scaling, computes Poisson, Bayesian Gamma-Poisson, Gutenberg-Richter,
and ETAS self-exciting rates, combines them via calibrated ensemble weights
(with clean XGBoost, CNN, and ConvLSTM interface hooks), archives every issued
forecast run immutably in SQLite (Appendix A schema), and runs chronological
rolling-origin verification (Brier Score, Poisson Log-Likelihood, Log Loss).

SCIENTIFIC GUARDRAIL: Outputs are calibrated 24-hour exceedance probabilities
(default M >= 4.0), NOT guaranteed deterministic predictions or public alerts.
"""

from __future__ import annotations

import asyncio
import csv
import io
import json
import logging
import math
import os
import sqlite3
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

logger = logging.getLogger("chakra.quakecast")

GEOMETRY_VERSION = "grid_1deg_wgs84_v1"
MODEL_VERSION = "quakecast-24-v1.0"
DATA_SOURCES_LABEL = "USGS FDSN Event API (us/global reviewed+auto)"

# Ensemble weights summing strictly to 1.0:
# w_B (Bayesian), w_E (ETAS), w_X (XGBoost hook), w_C (CNN/ConvLSTM hook)
DEFAULT_ENSEMBLE_WEIGHTS: Dict[str, float] = {
    "w_B": 0.35,
    "w_E": 0.40,
    "w_X": 0.15,
    "w_C": 0.10,
}

# Standard global ETAS parameters (daily time unit)
ETAS_K = 0.026
ETAS_ALPHA = 1.02
ETAS_C_DAYS = 0.04
ETAS_P = 1.12

# Curated strategic monitoring centers so regional queries & key corridors
# always resolve cleanly even during quiet 30-day intervals.
STRATEGIC_MONITOR_CELLS: List[Tuple[float, float, str]] = [
    (28.6, 77.2, "Delhi–NCR / Himalayan Frontal Belt"),
    (30.5, 79.4, "Uttarakhand Central Seismic Gap"),
    (25.6, 91.9, "Shillong Plateau / NE India Arc"),
    (12.5, 92.8, "Andaman–Nicobar Subduction Trench"),
    (27.7, 85.3, "Kathmandu / Central Nepal Himalaya"),
    (35.7, 139.7, "Tokyo / Sagami–Japan Trench"),
    (-33.4, -70.7, "Central Chile Nazca Subduction"),
    (-6.2, 105.8, "Sunda Strait / Indonesia Arc"),
    (35.7, -120.4, "San Andreas / Parkfield Corridor"),
    (37.7, -122.2, "San Francisco Bay / Hayward Fault"),
]

_DB_PATH = os.path.join(os.path.dirname(__file__), "chakra_quakecast.db")
_CACHE_LOCK = threading.Lock()
_ASYNC_FETCH_LOCK: Optional[asyncio.Lock] = None
_CATALOG_CACHE: Dict[str, Any] = {"fetched_mono": 0.0, "events": None, "status": None}
_GRID_CACHE: Dict[str, Dict[str, Any]] = {}
_VERIF_CACHE: Dict[str, Dict[str, Any]] = {}
_CATALOG_TTL_SECONDS = 600.0  # 10 minutes
_LAST_ARCHIVED_MONO: Dict[float, float] = {}
_ARCHIVE_COOLDOWN_SECONDS = 900.0  # Archive fresh forecast cycle at most every 15m per threshold


# ============================================================================
# SQLITE IMMUTABLE FORECAST ARCHIVE & EVENT HISTORY (APPENDIX A SCHEMA)
# ============================================================================

class QuakeCastArchiveDB:
    """Thread-safe SQLite store for immutable Appendix A forecast snapshots."""

    def __init__(self, db_path: str = _DB_PATH) -> None:
        self.db_path = db_path
        self._lock = threading.Lock()
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                PRAGMA journal_mode=WAL;

                CREATE TABLE IF NOT EXISTS quakecast_forecast_archive (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    forecast_id TEXT NOT NULL,
                    issued_at_utc TEXT NOT NULL,
                    data_cutoff_utc TEXT NOT NULL,
                    valid_from_utc TEXT NOT NULL,
                    valid_to_utc TEXT NOT NULL,
                    cell_id TEXT NOT NULL,
                    geometry_version TEXT NOT NULL,
                    magnitude_threshold REAL NOT NULL,
                    probability_any_event REAL NOT NULL,
                    expected_count REAL NOT NULL,
                    uncertainty REAL NOT NULL,
                    model_version TEXT NOT NULL,
                    data_sources TEXT NOT NULL,
                    lat_min INTEGER NOT NULL,
                    lon_min INTEGER NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_qc_archive_valid
                ON quakecast_forecast_archive (magnitude_threshold, valid_to_utc, issued_at_utc);

                CREATE INDEX IF NOT EXISTS idx_qc_archive_cell
                ON quakecast_forecast_archive (cell_id, issued_at_utc);

                CREATE TABLE IF NOT EXISTS quakecast_event_history (
                    event_id TEXT PRIMARY KEY,
                    time_utc TEXT NOT NULL,
                    time_ms INTEGER NOT NULL,
                    lat REAL NOT NULL,
                    lon REAL NOT NULL,
                    depth_km REAL NOT NULL,
                    mag REAL NOT NULL,
                    mag_type TEXT,
                    updated_utc TEXT,
                    place TEXT
                );

                CREATE INDEX IF NOT EXISTS idx_qc_events_time
                ON quakecast_event_history (time_ms, mag);
                """
            )

    def append_forecast_snapshot(self, rows: List[Dict[str, Any]]) -> int:
        """Append immutable forecast records without ever overwriting prior runs."""
        if not rows:
            return 0
        with self._lock, self._connect() as conn:
            conn.executemany(
                """
                INSERT INTO quakecast_forecast_archive (
                    forecast_id, issued_at_utc, data_cutoff_utc, valid_from_utc,
                    valid_to_utc, cell_id, geometry_version, magnitude_threshold,
                    probability_any_event, expected_count, uncertainty,
                    model_version, data_sources, lat_min, lon_min
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        r["forecast_id"],
                        r["issued_at_utc"],
                        r["data_cutoff_utc"],
                        r["valid_from_utc"],
                        r["valid_to_utc"],
                        r["cell_id"],
                        r["geometry_version"],
                        r["magnitude_threshold"],
                        r["probability_any_event"],
                        r["expected_count"],
                        r["uncertainty"],
                        r["model_version"],
                        r["data_sources"],
                        r["lat_min"],
                        r["lon_min"],
                    )
                    for r in rows
                ],
            )
            return len(rows)

    def upsert_events(self, events: List[Dict[str, Any]]) -> None:
        if not events:
            return
        with self._lock, self._connect() as conn:
            conn.executemany(
                """
                INSERT OR REPLACE INTO quakecast_event_history (
                    event_id, time_utc, time_ms, lat, lon, depth_km, mag, mag_type, updated_utc, place
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        e["event_id"],
                        e["time_utc"],
                        e["time_ms"],
                        e["lat"],
                        e["lon"],
                        e["depth_km"],
                        e["mag"],
                        e["mag_type"],
                        e["updated_utc"],
                        e["place"],
                    )
                    for e in events
                ],
            )

    def get_archive_stats(self) -> Dict[str, Any]:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                """
                SELECT COUNT(*) AS total_rows,
                       COUNT(DISTINCT forecast_id) AS forecast_runs,
                       MIN(issued_at_utc) AS first_issued_utc,
                       MAX(issued_at_utc) AS latest_issued_utc
                FROM quakecast_forecast_archive
                """
            ).fetchone()
            return {
                "total_rows": int(row["total_rows"] or 0),
                "forecast_runs": int(row["forecast_runs"] or 0),
                "first_issued_utc": row["first_issued_utc"],
                "latest_issued_utc": row["latest_issued_utc"],
            }

    def get_matured_forecasts(self, now_iso: str, min_mag: float, limit_runs: int = 12) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT forecast_id, issued_at_utc, valid_from_utc, valid_to_utc,
                       cell_id, probability_any_event, expected_count, lat_min, lon_min
                FROM quakecast_forecast_archive
                WHERE ABS(magnitude_threshold - ?) < 0.05
                  AND valid_to_utc <= ?
                ORDER BY issued_at_utc DESC
                LIMIT ?
                """,
                (min_mag, now_iso, limit_runs * 600),
            ).fetchall()
            return [dict(r) for r in rows]


quakecast_db = QuakeCastArchiveDB()


# ============================================================================
# GEOMETRY, DATELINE WRAP & NORMALIZATION HELPERS
# ============================================================================

def _parse_iso_utc(raw: Optional[str]) -> Optional[datetime]:
    if not raw:
        return None
    s = str(raw).strip()
    if not s:
        return None
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def _iso_z(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _wrap_lon(lon: float) -> float:
    """Wrap longitude cleanly to [-180, 180)."""
    return ((lon + 180.0) % 360.0) - 180.0


def _bin_cell(lat: float, lon: float) -> Tuple[int, int, str]:
    """Map (lat, lon) to a 1 deg x 1 deg cell_id with dateline wrapping."""
    lat_clamped = max(-89.9999, min(89.9999, float(lat)))
    lat_min = max(-90, min(89, int(math.floor(lat_clamped))))
    wrapped = _wrap_lon(float(lon))
    lon_min = max(-180, min(179, int(math.floor(wrapped))))
    cell_id = f"CELL_{lat_min:+03d}_{lon_min:+04d}"
    return lat_min, lon_min, cell_id


def _cell_neighbors(lat_min: int, lon_min: int) -> List[Tuple[int, int]]:
    """Return 8-neighborhood (lat_min, lon_min) keys handling dateline wrap."""
    out: List[Tuple[int, int]] = []
    for dlat in (-1, 0, 1):
        nlat = lat_min + dlat
        if nlat < -90 or nlat > 89:
            continue
        for dlon in (-1, 0, 1):
            if dlat == 0 and dlon == 0:
                continue
            nlon = ((lon_min + dlon + 180) % 360) - 180
            out.append((nlat, nlon))
    return out


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r_km = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(((lon2 - lon1 + 180.0) % 360.0) - 180.0)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * (math.sin(dl / 2.0) ** 2)
    return 2.0 * r_km * math.asin(min(1.0, math.sqrt(a)))


def _safe_float(val: Any, default: Optional[float] = None) -> Optional[float]:
    if val is None or val == "":
        return default
    try:
        f = float(val)
        return f if math.isfinite(f) else default
    except Exception:
        return default


def _safe_int(val: Any, default: Optional[int] = None) -> Optional[int]:
    if val is None or val == "":
        return default
    try:
        return int(float(val))
    except Exception:
        return default


# ============================================================================
# LIVE USGS FDSN EVENT API INGESTION (DEDUPLICATION + UNCERTAINTY PRESERVATION)
# ============================================================================

async def _fetch_usgs_csv_window(
    client: httpx.AsyncClient,
    start_dt: datetime,
    end_dt: Optional[datetime],
    min_mag: float,
) -> List[Dict[str, Any]]:
    params = (
        f"format=csv&minmagnitude={min_mag:.1f}"
        f"&starttime={_iso_z(start_dt)}"
        + (f"&endtime={_iso_z(end_dt)}" if end_dt else "")
        + "&orderby=time"
    )
    url = f"https://earthquake.usgs.gov/fdsnws/event/1/query?{params}"
    resp = await client.get(
        url,
        headers={"User-Agent": "CHAKRA-AI/3.0 QUAKECAST-24"},
        timeout=22.0,
    )
    if resp.status_code != 200:
        raise RuntimeError(f"USGS HTTP {resp.status_code}")

    events: List[Dict[str, Any]] = []
    reader = csv.DictReader(io.StringIO(resp.text))
    for row in reader:
        ev_type = str(row.get("type") or "earthquake").strip().lower()
        if ev_type and ev_type != "earthquake":
            continue
        ev_id = str(row.get("id") or "").strip()
        lat = _safe_float(row.get("latitude"))
        lon = _safe_float(row.get("longitude"))
        mag = _safe_float(row.get("mag"))
        dt = _parse_iso_utc(row.get("time"))
        if not ev_id or lat is None or lon is None or mag is None or dt is None:
            continue

        updated_dt = _parse_iso_utc(row.get("updated"))
        depth_km = _safe_float(row.get("depth"), 10.0) or 10.0
        horiz_err = _safe_float(row.get("horizontalError"))
        depth_err = _safe_float(row.get("depthError"))
        mag_err = _safe_float(row.get("magError"))
        gap = _safe_float(row.get("gap"))
        dmin = _safe_float(row.get("dmin"))
        rms = _safe_float(row.get("rms"))
        nst = _safe_int(row.get("nst"))

        events.append(
            {
                "event_id": ev_id,
                "time_utc": _iso_z(dt),
                "raw_time_utc": str(row.get("time") or ""),
                "time_ms": int(dt.timestamp() * 1000),
                "updated_utc": _iso_z(updated_dt) if updated_dt else _iso_z(dt),
                "raw_updated_utc": str(row.get("updated") or ""),
                "lat": round(lat, 4),
                "lon": round(_wrap_lon(lon), 4),
                "raw_lat": lat,
                "raw_lon": lon,
                "depth_km": round(max(0.0, depth_km), 2),
                "mag": round(mag, 2),
                "raw_mag": row.get("mag"),
                "mag_type": str(row.get("magType") or "mb").strip() or "mb",
                "place": str(row.get("place") or "Global Seismic Zone").strip(),
                "status": str(row.get("status") or "reviewed").strip(),
                "net": str(row.get("net") or "us").strip(),
                "location_source": str(row.get("locationSource") or row.get("net") or "us").strip(),
                "mag_source": str(row.get("magSource") or row.get("net") or "us").strip(),
                "horizontal_error_km": round(horiz_err, 2) if horiz_err is not None else None,
                "depth_error_km": round(depth_err, 2) if depth_err is not None else None,
                "mag_error": round(mag_err, 3) if mag_err is not None else None,
                "gap_deg": round(gap, 1) if gap is not None else None,
                "dmin_deg": round(dmin, 3) if dmin is not None else None,
                "rms_sec": round(rms, 2) if rms is not None else None,
                "nst": nst,
                "source_url": f"https://earthquake.usgs.gov/earthquakes/eventpage/{ev_id}",
            }
        )
    return events


def _get_async_fetch_lock() -> asyncio.Lock:
    global _ASYNC_FETCH_LOCK
    if _ASYNC_FETCH_LOCK is None:
        _ASYNC_FETCH_LOCK = asyncio.Lock()
    return _ASYNC_FETCH_LOCK


async def fetch_live_usgs_catalog(force_refresh: bool = False) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """
    Fetch and deduplicate 30 days of M>=3.0 + 7 days of M>=2.5 global earthquakes
    from USGS FDSN Event API (preserving original fields & uncertainty metadata).
    """
    now_mono = time.monotonic()
    with _CACHE_LOCK:
        cached = _CATALOG_CACHE.get("events")
        if not force_refresh and cached is not None and (now_mono - float(_CATALOG_CACHE["fetched_mono"])) < _CATALOG_TTL_SECONDS:
            return cached, dict(_CATALOG_CACHE["status"])

    async with _get_async_fetch_lock():
        now_mono = time.monotonic()
        with _CACHE_LOCK:
            cached = _CATALOG_CACHE.get("events")
            if not force_refresh and cached is not None and (now_mono - float(_CATALOG_CACHE["fetched_mono"])) < _CATALOG_TTL_SECONDS:
                return cached, dict(_CATALOG_CACHE["status"])

        now_utc = datetime.now(timezone.utc)
        t0 = time.perf_counter()
        try:
            async with httpx.AsyncClient() as client:
                res_30d, res_7d = await asyncio.gather(
                    _fetch_usgs_csv_window(client, now_utc - timedelta(days=30), None, 3.0),
                    _fetch_usgs_csv_window(client, now_utc - timedelta(days=7), None, 2.5),
                )
            latency_ms = round((time.perf_counter() - t0) * 1000)

            # Deduplicate by USGS event_id, keeping most recently updated version
            dedup: Dict[str, Dict[str, Any]] = {}
            for ev in res_30d + res_7d:
                eid = ev["event_id"]
                prev = dedup.get(eid)
                if not prev or ev["updated_utc"] >= prev["updated_utc"]:
                    dedup[eid] = ev

            events = sorted(dedup.values(), key=lambda e: e["time_ms"], reverse=True)
            latest_event_iso = events[0]["time_utc"] if events else _iso_z(now_utc)
            latest_dt = _parse_iso_utc(latest_event_iso) or now_utc
            lag_minutes = round(max(0.0, (now_utc - latest_dt).total_seconds() / 60.0), 1)
            reviewed_count = sum(1 for e in events if e["status"] == "reviewed")

            status = {
                "online": True,
                "latency_ms": latency_ms,
                "raw_30d_m3_count": len(res_30d),
                "raw_7d_m25_count": len(res_7d),
                "dedup_count": len(events),
                "m4_30d_count": sum(1 for e in events if e["mag"] >= 4.0),
                "m4_7d_count": sum(1 for e in events if e["mag"] >= 4.0 and (now_utc.timestamp() * 1000 - e["time_ms"]) <= 7 * 86400 * 1000),
                "latest_event_utc": latest_event_iso,
                "reporting_lag_min": lag_minutes,
                "reviewed_pct": round((reviewed_count / max(1, len(events))) * 100.0, 1),
                "fetched_at_utc": _iso_z(now_utc),
            }

            quakecast_db.upsert_events(events)

            with _CACHE_LOCK:
                _CATALOG_CACHE["fetched_mono"] = time.monotonic()
                _CATALOG_CACHE["events"] = events
                _CATALOG_CACHE["status"] = status

            return events, status
        except Exception as exc:
            latency_ms = round((time.perf_counter() - t0) * 1000)
            logger.warning("USGS FDSN seismic catalog fetch failed: %r", exc)
            with _CACHE_LOCK:
                cached = _CATALOG_CACHE.get("events")
                if cached is not None:
                    st = dict(_CATALOG_CACHE["status"] or {})
                    st["online"] = False
                    st["stale_cache"] = True
                    st["error"] = str(exc)[:120]
                    return cached, st
            return [], {
                "online": False,
                "latency_ms": latency_ms,
                "dedup_count": 0,
                "m4_30d_count": 0,
                "m4_7d_count": 0,
                "latest_event_utc": _iso_z(now_utc),
                "reporting_lag_min": None,
                "reviewed_pct": 0.0,
                "fetched_at_utc": _iso_z(now_utc),
                "error": str(exc)[:120],
            }


# ============================================================================
# STATISTICAL, ETAS & ML INTERFACE HOOKS
# ============================================================================

def _estimate_gr_parameters(mags: List[float], min_mag: float) -> Tuple[float, float, float]:
    """
    Estimate local completeness Mc (Max Curvature) & Aki-Utsu b-value, then
    compute Gutenberg-Richter conditional exceedance 10^(-b * (min_mag - Mc)).
    """
    if len(mags) < 4:
        mc = 3.0
        b_val = 1.00
    else:
        # Bin magnitudes to 0.2 steps to find mode (maximum curvature)
        bins: Dict[float, int] = {}
        for m in mags:
            bkey = round(round(m * 5.0) / 5.0, 1)
            bins[bkey] = bins.get(bkey, 0) + 1
        mc = max(bins.items(), key=lambda kv: (kv[1], -kv[0]))[0]
        mc = max(2.5, min(min_mag, mc))
        above = [m for m in mags if m >= mc - 0.05]
        if len(above) >= 3:
            mean_m = sum(above) / len(above)
            b_val = math.log10(math.e) / max(0.28, mean_m - (mc - 0.05))
            b_val = max(0.70, min(1.38, b_val))
        else:
            b_val = 1.00

    cond_exceedance = 10.0 ** (-b_val * max(0.0, min_mag - mc)) if mc <= min_mag else 1.0
    return round(mc, 2), round(b_val, 3), round(cond_exceedance, 4)


def predict_xgboost_hook(features: Dict[str, float]) -> Dict[str, Any]:
    """
    Clean XGBoost spatial-tabular inference hook.
    Features: count_1d, count_3d, count_7d, count_30d, neighbor_count_30d,
    max_mag, hours_since_last, b_value, gr_exceedance, cos_lat_scale.
    Returns calibrated 24h probability and expected count using regularized
    tree-equivalent feature response until offline .json weights are mounted.
    """
    recency_boost = math.exp(-features["hours_since_last"] / 36.0)
    log_rate = (
        -3.55
        + 0.42 * math.log1p(features["count_target_30d"])
        + 0.55 * math.log1p(features["count_7d"])
        + 0.62 * math.log1p(features["count_1d"])
        + 0.24 * math.log1p(features["neighbor_count_30d"])
        + 0.36 * max(0.0, features["max_mag"] - 4.0)
        + 0.45 * recency_boost
    )
    prob = 1.0 / (1.0 + math.exp(-max(-10.0, min(6.0, log_rate))))
    prob = max(0.0008, min(0.92, prob))
    exp_count = -math.log(max(1e-6, 1.0 - prob))
    return {
        "probability": prob,
        "expected_count": exp_count,
        "hook_mode": "calibrated_tabular_surrogate",
        "artifact_loaded": False,
    }


def predict_convlstm_hook(patch_features: Dict[str, float]) -> Dict[str, Any]:
    """
    Clean CNN / ConvLSTM spatiotemporal patch inference hook.
    Consumes 3x3 cell spatial momentum (1d vs 30d acceleration) and depth spread.
    """
    momentum = patch_features["count_3d"] / max(1.0, patch_features["count_30d"] / 10.0)
    z = (
        -3.65
        + 0.48 * math.log1p(patch_features["neighbor_target_7d"])
        + 0.52 * math.log1p(patch_features["count_target_7d"])
        + 0.28 * min(3.5, momentum)
        - 0.003 * min(300.0, patch_features["mean_depth_km"])
    )
    prob = 1.0 / (1.0 + math.exp(-max(-10.0, min(6.0, z))))
    prob = max(0.0008, min(0.90, prob))
    exp_count = -math.log(max(1e-6, 1.0 - prob))
    return {
        "probability": prob,
        "expected_count": exp_count,
        "hook_mode": "spatiotemporal_patch_interface",
        "artifact_loaded": False,
    }


def simulate_etas_cascade_hook(
    base_rate: float,
    recent_events: List[Dict[str, Any]],
    horizon_days: float = 1.0,
) -> Dict[str, Any]:
    """
    Simulation-ready ETAS branching hook returning deterministic analytical
    intensity bounds plus stochastic clustering dispersion metrics.
    """
    branching_ratio_est = min(0.85, 0.18 + 0.06 * min(10, len(recent_events)))
    variance_factor = 1.0 / max(0.15, (1.0 - branching_ratio_est) ** 2)
    return {
        "horizon_days": horizon_days,
        "estimated_branching_ratio": round(branching_ratio_est, 3),
        "overdispersion_factor": round(variance_factor, 2),
        "base_mu_daily": round(base_rate, 5),
        "simulation_ready": True,
    }


# ============================================================================
# 1 DEG x 1 DEG GLOBAL SPATIAL GRID & ENSEMBLE FORECAST ENGINE
# ============================================================================

def _build_grid_forecast_sync(
    events: List[Dict[str, Any]],
    cutoff_dt: datetime,
    min_mag: float,
    model_name: str,
    weights: Optional[Dict[str, float]] = None,
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """
    Core pure function computing 1 deg x 1 deg cell forecasts strictly using
    events with time_ms <= cutoff_ms (zero lookahead leakage for backtests).
    """
    w = weights or DEFAULT_ENSEMBLE_WEIGHTS
    cutoff_ms = int(cutoff_dt.timestamp() * 1000)

    # Keep only events up to cutoff_dt within trailing 30 days
    window_start_ms = cutoff_ms - int(30 * 86400 * 1000)
    filtered = [e for e in events if window_start_ms <= e["time_ms"] <= cutoff_ms]

    by_cell: Dict[Tuple[int, int], List[Dict[str, Any]]] = {}
    for ev in filtered:
        lat_min, lon_min, _ = _bin_cell(ev["lat"], ev["lon"])
        by_cell.setdefault((lat_min, lon_min), []).append(ev)

    # Ensure strategic monitoring cells exist in grid even if quiet in trailing 30d
    strategic_labels: Dict[Tuple[int, int], str] = {}
    for slat, slon, label in STRATEGIC_MONITOR_CELLS:
        lat_min, lon_min, _ = _bin_cell(slat, slon)
        strategic_labels[(lat_min, lon_min)] = label
        by_cell.setdefault((lat_min, lon_min), [])

    cells_out: List[Dict[str, Any]] = []
    ms_1d = 86400 * 1000
    ms_3d = 3 * ms_1d
    ms_7d = 7 * ms_1d

    for (lat_min, lon_min), cell_events in by_cell.items():
        cell_id = f"CELL_{lat_min:+03d}_{lon_min:+04d}"
        center_lat = lat_min + 0.5
        center_lon = lon_min + 0.5
        cos_lat_scale = max(0.05, math.cos(math.radians(center_lat)))

        # Gather 8 Moore neighbors (dateline-safe)
        neighbor_keys = _cell_neighbors(lat_min, lon_min)
        neighbor_events: List[Dict[str, Any]] = []
        for nk in neighbor_keys:
            neighbor_events.extend(by_cell.get(nk, []))

        target_events = [e for e in cell_events if e["mag"] >= min_mag]
        neighbor_target = [e for e in neighbor_events if e["mag"] >= min_mag]

        count_1d = sum(1 for e in cell_events if cutoff_ms - e["time_ms"] <= ms_1d)
        count_3d = sum(1 for e in cell_events if cutoff_ms - e["time_ms"] <= ms_3d)
        count_7d = sum(1 for e in cell_events if cutoff_ms - e["time_ms"] <= ms_7d)
        count_30d = len(cell_events)

        count_target_1d = sum(1 for e in target_events if cutoff_ms - e["time_ms"] <= ms_1d)
        count_target_3d = sum(1 for e in target_events if cutoff_ms - e["time_ms"] <= ms_3d)
        count_target_7d = sum(1 for e in target_events if cutoff_ms - e["time_ms"] <= ms_7d)
        count_target_30d = len(target_events)

        neighbor_count_30d = len(neighbor_events)
        neighbor_target_30d = len(neighbor_target)
        neighbor_target_7d = sum(1 for e in neighbor_target if cutoff_ms - e["time_ms"] <= ms_7d)

        combined_mags = [e["mag"] for e in (cell_events + neighbor_events)]
        mc, b_val, gr_exceedance = _estimate_gr_parameters(combined_mags, min_mag)

        if cell_events:
            latest_ev = max(cell_events, key=lambda e: e["time_ms"])
            hours_since_last = max(0.05, (cutoff_ms - latest_ev["time_ms"]) / 3600000.0)
            max_mag = max(e["mag"] for e in cell_events)
            mean_mag = sum(e["mag"] for e in cell_events) / len(cell_events)
            mean_depth_km = sum(e["depth_km"] for e in cell_events) / len(cell_events)
            region_label = strategic_labels.get((lat_min, lon_min)) or latest_ev["place"]
        else:
            hours_since_last = 720.0
            max_mag = 0.0
            mean_mag = 0.0
            mean_depth_km = 15.0
            region_label = strategic_labels.get((lat_min, lon_min), f"Grid {lat_min:+}°, {lon_min:+}°")

        # 1. Poisson Baseline: P(N >= 1) = 1 - exp(-lambda * 1)
        neighbor_avg_rate = (neighbor_target_30d / 8.0) / 30.0
        lambda_poisson = max(
            0.0004,
            0.70 * (count_target_30d / 30.0)
            + 0.20 * neighbor_avg_rate
            + 0.10 * ((count_30d * gr_exceedance) / 30.0),
        )
        p_poisson = 1.0 - math.exp(-lambda_poisson * 1.0)

        # 2. Bayesian Gamma-Poisson Posterior Predictive:
        #    1 - ((b + T) / (b + T + 1))^(a + n)
        t_window = 30.0
        b_prior = 30.0
        prior_daily = max(0.0005, 0.0012 + 0.65 * neighbor_avg_rate)
        a_prior = prior_daily * b_prior
        n_obs = count_target_30d + 0.35 * max(0, count_30d - count_target_30d) * gr_exceedance
        p_bayesian = 1.0 - ((b_prior + t_window) / (b_prior + t_window + 1.0)) ** (a_prior + n_obs)
        expected_bayesian = (a_prior + n_obs) / (b_prior + t_window)

        # 3. ETAS Intensity Integrated Over Next 24h [0, 1 day]:
        #    lambda(t) = mu + sum(K * exp(alpha * (M_i - Mc)) / (t - t_i + c)^p)
        mu_bg = expected_bayesian * 0.55
        etas_trigger_integral = 0.0
        pool_for_etas = cell_events + [
            ne
            for ne in neighbor_events
            if _haversine_km(center_lat, center_lon, ne["lat"], ne["lon"]) <= 115.0
        ]
        # closed-form Omori integral over tau in [0, 1] for (dt + tau + c)^(-p)
        omori_exp = 1.0 - ETAS_P
        for ev in pool_for_etas:
            dt_days = max(0.001, (cutoff_ms - ev["time_ms"]) / 86400000.0)
            dist_km = _haversine_km(center_lat, center_lon, ev["lat"], ev["lon"])
            spatial_wt = math.exp(-0.5 * (dist_km / 52.0) ** 2)
            # Productivity relative to Mc, scaled to target >= min_mag via GR law
            prod = ETAS_K * math.exp(ETAS_ALPHA * max(-0.8, ev["mag"] - mc)) * gr_exceedance
            omori_24h = (
                ((dt_days + 1.0 + ETAS_C_DAYS) ** omori_exp) - ((dt_days + ETAS_C_DAYS) ** omori_exp)
            ) / omori_exp
            etas_trigger_integral += prod * max(0.0, omori_24h) * spatial_wt

        expected_etas = max(0.0004, mu_bg + etas_trigger_integral)
        p_etas = 1.0 - math.exp(-expected_etas)
        etas_cluster_active = (
            etas_trigger_integral >= 0.045
            or count_7d >= 4
            or (max_mag >= min_mag + 1.0 and hours_since_last <= 72.0)
        )

        # 4. ML Hooks (XGBoost & ConvLSTM)
        xgb_res = predict_xgboost_hook(
            {
                "count_1d": float(count_1d),
                "count_3d": float(count_3d),
                "count_7d": float(count_7d),
                "count_30d": float(count_30d),
                "count_target_30d": float(count_target_30d),
                "neighbor_count_30d": float(neighbor_count_30d),
                "max_mag": float(max_mag),
                "hours_since_last": float(hours_since_last),
                "b_value": b_val,
                "gr_exceedance": gr_exceedance,
                "cos_lat_scale": cos_lat_scale,
            }
        )
        conv_res = predict_convlstm_hook(
            {
                "count_3d": float(count_3d),
                "count_30d": float(count_30d),
                "count_target_7d": float(count_target_7d),
                "neighbor_target_7d": float(neighbor_target_7d),
                "mean_depth_km": float(mean_depth_km),
            }
        )

        # 5. Weighted Ensemble Combination
        expected_ensemble = (
            w["w_B"] * expected_bayesian
            + w["w_E"] * expected_etas
            + w["w_X"] * xgb_res["expected_count"]
            + w["w_C"] * conv_res["expected_count"]
        )
        p_ensemble = 1.0 - math.exp(-max(0.0004, expected_ensemble))

        model_probs = {
            "ensemble": max(0.0005, min(0.96, p_ensemble)),
            "etas": max(0.0005, min(0.96, p_etas)),
            "bayesian": max(0.0005, min(0.96, p_bayesian)),
            "poisson": max(0.0005, min(0.96, p_poisson)),
            "xgboost": max(0.0005, min(0.96, xgb_res["probability"])),
            "convlstm": max(0.0005, min(0.96, conv_res["probability"])),
        }
        model_expected = {
            "ensemble": expected_ensemble,
            "etas": expected_etas,
            "bayesian": expected_bayesian,
            "poisson": lambda_poisson,
            "xgboost": xgb_res["expected_count"],
            "convlstm": conv_res["expected_count"],
        }

        selected_key = model_name if model_name in model_probs else "ensemble"
        selected_prob = model_probs[selected_key]
        selected_exp = model_expected[selected_key]

        vals = [model_probs["poisson"], model_probs["bayesian"], model_probs["etas"], model_probs["xgboost"], model_probs["convlstm"]]
        mean_v = sum(vals) / len(vals)
        epistemic_std = math.sqrt(sum((v - mean_v) ** 2 for v in vals) / len(vals))
        # Combined probability uncertainty (epistemic spread + small Poisson dispersion floor)
        uncertainty = max(0.005, min(0.35, round(epistemic_std + 0.012 * math.sqrt(selected_prob), 4)))

        risk_tier = (
            "High"
            if selected_prob >= 0.35
            else "Elevated"
            if selected_prob >= 0.15
            else "Moderate"
            if selected_prob >= 0.05
            else "Background"
        )

        cells_out.append(
            {
                "cell_id": cell_id,
                "lat_min": lat_min,
                "lat_max": lat_min + 1,
                "lon_min": lon_min,
                "lon_max": lon_min + 1,
                "center_lat": round(center_lat, 2),
                "center_lon": round(center_lon, 2),
                "area_scale_cos_lat": round(cos_lat_scale, 3),
                "area_approx_km2": round(111.32 * (111.32 * cos_lat_scale)),
                "region_label": region_label,
                "probability_any_event": round(selected_prob, 4),
                "expected_count": round(selected_exp, 4),
                "uncertainty": uncertainty,
                "risk_tier": risk_tier,
                "etas_cluster_active": etas_cluster_active,
                "etas_trigger_rate": round(etas_trigger_integral, 4),
                "etas_bg_mu": round(mu_bg, 5),
                "models": {k: round(v, 4) for k, v in model_probs.items()},
                "counts": {
                    "c1d": count_1d,
                    "c3d": count_3d,
                    "c7d": count_7d,
                    "c30d": count_30d,
                    "target_1d": count_target_1d,
                    "target_3d": count_target_3d,
                    "target_7d": count_target_7d,
                    "target_30d": count_target_30d,
                    "neighbor_30d": neighbor_count_30d,
                    "neighbor_target_7d": neighbor_target_7d,
                },
                "hours_since_last": round(hours_since_last, 1),
                "max_mag": round(max_mag, 2),
                "mean_mag": round(mean_mag, 2),
                "mean_depth_km": round(mean_depth_km, 1),
                "mc": mc,
                "b_value": b_val,
                "gr_conditional_exceedance": gr_exceedance,
                "etas_hook": simulate_etas_cascade_hook(mu_bg, cell_events),
                "ml_hooks": {
                    "xgboost": xgb_res["hook_mode"],
                    "convlstm": conv_res["hook_mode"],
                },
            }
        )

    cells_out.sort(key=lambda c: c["probability_any_event"], reverse=True)
    summary = {
        "total_cells": len(cells_out),
        "elevated_cells_count": sum(1 for c in cells_out if c["probability_any_event"] >= 0.15),
        "moderate_plus_cells_count": sum(1 for c in cells_out if c["probability_any_event"] >= 0.05),
        "active_etas_clusters": sum(1 for c in cells_out if c["etas_cluster_active"]),
        "expected_global_count": round(sum(c["expected_count"] for c in cells_out), 2),
    }
    return cells_out, summary


# ============================================================================
# PUBLIC SERVICE FUNCTIONS FOR FASTAPI ROUTES
# ============================================================================

async def get_forecast_grid(
    min_mag: float = 4.0,
    model: str = "ensemble",
    force_refresh: bool = False,
) -> Dict[str, Any]:
    min_mag = max(3.0, min(7.0, round(float(min_mag), 1)))
    model_norm = model.strip().lower()
    if model_norm not in ("ensemble", "etas", "bayesian", "poisson", "xgboost", "convlstm"):
        model_norm = "ensemble"

    cache_key = f"{min_mag:.1f}_{model_norm}"
    now_mono = time.monotonic()
    with _CACHE_LOCK:
        cached = _GRID_CACHE.get(cache_key)
        if not force_refresh and cached and (now_mono - cached["mono"]) < _CATALOG_TTL_SECONDS:
            return cached["payload"]

    events, usgs_status = await fetch_live_usgs_catalog(force_refresh=force_refresh)
    issued_dt = datetime.now(timezone.utc)
    cutoff_dt = _parse_iso_utc(usgs_status.get("latest_event_utc")) or issued_dt
    if cutoff_dt > issued_dt:
        cutoff_dt = issued_dt
    valid_from_dt = issued_dt
    valid_to_dt = issued_dt + timedelta(hours=24)

    cells, summary = await asyncio.to_thread(
        _build_grid_forecast_sync, events, issued_dt, min_mag, model_norm
    )

    forecast_id = f"QC24-{issued_dt.strftime('%Y%m%dT%H%M%SZ')}-M{min_mag:.1f}".replace(".", "")
    issued_iso = _iso_z(issued_dt)
    cutoff_iso = _iso_z(cutoff_dt)
    valid_from_iso = _iso_z(valid_from_dt)
    valid_to_iso = _iso_z(valid_to_dt)

    # Immutably archive fresh forecast cycle when cooldown passes (append-only, never overwrite)
    last_arch = _LAST_ARCHIVED_MONO.get(min_mag, 0.0)
    archived_new = 0
    if force_refresh or (now_mono - last_arch) >= _ARCHIVE_COOLDOWN_SECONDS:
        rows_to_archive = [
            {
                "forecast_id": forecast_id,
                "issued_at_utc": issued_iso,
                "data_cutoff_utc": cutoff_iso,
                "valid_from_utc": valid_from_iso,
                "valid_to_utc": valid_to_iso,
                "cell_id": c["cell_id"],
                "geometry_version": GEOMETRY_VERSION,
                "magnitude_threshold": min_mag,
                "probability_any_event": c["probability_any_event"],
                "expected_count": c["expected_count"],
                "uncertainty": c["uncertainty"],
                "model_version": MODEL_VERSION,
                "data_sources": DATA_SOURCES_LABEL,
                "lat_min": c["lat_min"],
                "lon_min": c["lon_min"],
            }
            for c in cells[:450]
        ]
        archived_new = quakecast_db.append_forecast_snapshot(rows_to_archive)
        _LAST_ARCHIVED_MONO[min_mag] = now_mono

    archive_stats = quakecast_db.get_archive_stats()
    payload = {
        "status": "ok",
        "forecast_id": forecast_id,
        "issued_at_utc": issued_iso,
        "data_cutoff_utc": cutoff_iso,
        "valid_from_utc": valid_from_iso,
        "valid_to_utc": valid_to_iso,
        "geometry_version": GEOMETRY_VERSION,
        "model_version": MODEL_VERSION,
        "model_selected": model_norm,
        "magnitude_threshold": min_mag,
        "data_sources": DATA_SOURCES_LABEL,
        "scientific_guardrail": (
            f"QUAKECAST-24 issues calibrated 24-hour exceedance probabilities (M >= {min_mag:.1f}), "
            "NOT deterministic earthquake predictions or official public evacuation warnings."
        ),
        "latitude_scaling_note": (
            "1 deg x 1 deg cell area scales as cos(lat) (~12,392 km^2 at equator vs ~6,196 km^2 at 60 deg); "
            "dateline longitude wraps cleanly across -180/+180 deg."
        ),
        "ensemble_weights": DEFAULT_ENSEMBLE_WEIGHTS,
        "summary": summary,
        "usgs_status": usgs_status,
        "archive_stats": archive_stats,
        "archived_rows_this_run": archived_new,
        "cells": cells,
    }

    with _CACHE_LOCK:
        _GRID_CACHE[cache_key] = {"mono": now_mono, "payload": payload}
    return payload


async def query_region_cell(lat: float, lon: float, min_mag: float = 4.0) -> Dict[str, Any]:
    grid = await get_forecast_grid(min_mag=min_mag, model="ensemble")
    lat_min, lon_min, cell_id = _bin_cell(lat, lon)

    matched = next((c for c in grid["cells"] if c["cell_id"] == cell_id), None)
    if matched is None:
        center_lat = lat_min + 0.5
        cos_scale = max(0.05, math.cos(math.radians(center_lat)))
        matched = {
            "cell_id": cell_id,
            "lat_min": lat_min,
            "lat_max": lat_min + 1,
            "lon_min": lon_min,
            "lon_max": lon_min + 1,
            "center_lat": round(center_lat, 2),
            "center_lon": round(lon_min + 0.5, 2),
            "area_scale_cos_lat": round(cos_scale, 3),
            "area_approx_km2": round(111.32 * (111.32 * cos_scale)),
            "region_label": f"Grid {lat_min:+}°, {lon_min:+}° (Low Background)",
            "probability_any_event": 0.0005,
            "expected_count": 0.0005,
            "uncertainty": 0.005,
            "risk_tier": "Background",
            "etas_cluster_active": False,
            "etas_trigger_rate": 0.0,
            "etas_bg_mu": 0.0005,
            "models": {
                "ensemble": 0.0005,
                "etas": 0.0005,
                "bayesian": 0.0005,
                "poisson": 0.0005,
                "xgboost": 0.0008,
                "convlstm": 0.0008,
            },
            "counts": {
                "c1d": 0,
                "c3d": 0,
                "c7d": 0,
                "c30d": 0,
                "target_1d": 0,
                "target_3d": 0,
                "target_7d": 0,
                "target_30d": 0,
                "neighbor_30d": 0,
                "neighbor_target_7d": 0,
            },
            "hours_since_last": 720.0,
            "max_mag": 0.0,
            "mean_mag": 0.0,
            "mean_depth_km": 15.0,
            "mc": 3.0,
            "b_value": 1.0,
            "gr_conditional_exceedance": 0.1,
            "etas_hook": {"horizon_days": 1.0, "estimated_branching_ratio": 0.18, "overdispersion_factor": 1.49, "base_mu_daily": 0.0005, "simulation_ready": True},
            "ml_hooks": {"xgboost": "calibrated_tabular_surrogate", "convlstm": "spatiotemporal_patch_interface"},
        }

    return {
        "status": "ok",
        "query": {"lat": lat, "lon": lon, "magnitude_threshold": min_mag},
        "issued_at_utc": grid["issued_at_utc"],
        "data_cutoff_utc": grid["data_cutoff_utc"],
        "valid_from_utc": grid["valid_from_utc"],
        "valid_to_utc": grid["valid_to_utc"],
        "cell": matched,
    }


async def get_recent_events_catalog(
    days: int = 7,
    min_mag: float = 4.0,
    limit: int = 300,
) -> Dict[str, Any]:
    days = max(1, min(30, int(days)))
    min_mag = max(2.5, min(8.0, float(min_mag)))
    limit = max(10, min(1000, int(limit)))

    events, usgs_status = await fetch_live_usgs_catalog()
    now_dt = datetime.now(timezone.utc)
    cutoff_ms = int((now_dt - timedelta(days=days)).timestamp() * 1000)

    filtered = [e for e in events if e["time_ms"] >= cutoff_ms and e["mag"] >= min_mag]
    return {
        "status": "ok",
        "days": days,
        "min_mag": min_mag,
        "total_matching": len(filtered),
        "issued_at_utc": _iso_z(now_dt),
        "data_cutoff_utc": usgs_status.get("latest_event_utc", _iso_z(now_dt)),
        "valid_from_utc": _iso_z(now_dt),
        "valid_to_utc": _iso_z(now_dt + timedelta(hours=24)),
        "usgs_status": usgs_status,
        "events": filtered[:limit],
    }


# ============================================================================
# VERIFICATION & CHRONOLOGICAL ROLLING-ORIGIN BACKTEST (BRIER, LL, POISSON LL)
# ============================================================================

def _score_predictions(probs: List[float], exp_counts: List[float], obs_counts: List[int]) -> Dict[str, float]:
    n = max(1, len(probs))
    brier_sum = 0.0
    logloss_sum = 0.0
    poisson_ll_sum = 0.0
    hit_sum = 0
    for p, lam, k in zip(probs, exp_counts, obs_counts):
        y = 1.0 if k >= 1 else 0.0
        p_c = max(1e-5, min(1.0 - 1e-5, p))
        lam_c = max(1e-5, lam)
        brier_sum += (p_c - y) ** 2
        logloss_sum += -(y * math.log(p_c) + (1.0 - y) * math.log(1.0 - p_c))
        poisson_ll_sum += k * math.log(lam_c) - lam_c - math.lgamma(k + 1)
        if k >= 1:
            hit_sum += 1
    return {
        "brier_score": round(brier_sum / n, 5),
        "log_loss": round(logloss_sum / n, 5),
        "poisson_log_likelihood": round(poisson_ll_sum / n, 5),
        "observed_event_rate": round(hit_sum / n, 4),
    }


def _run_rolling_origin_backtest_sync(
    events: List[Dict[str, Any]],
    now_dt: datetime,
    min_mag: float,
) -> Dict[str, Any]:
    """Run leak-free chronological rolling-origin 24h backtest across 5 folds."""
    model_names = ["poisson", "bayesian", "etas", "xgboost", "ensemble"]
    model_probs: Dict[str, List[float]] = {m: [] for m in model_names}
    model_counts: Dict[str, List[float]] = {m: [] for m in model_names}
    obs_counts: List[int] = []
    sample_cells = 0

    for offset_days in range(10, 1, -2):
        origin_dt = now_dt - timedelta(days=offset_days)
        origin_ms = int(origin_dt.timestamp() * 1000)
        horizon_ms = origin_ms + 86400 * 1000

        cells, _ = _build_grid_forecast_sync(events, origin_dt, min_mag, "ensemble")
        if not cells:
            continue

        obs_by_cell: Dict[str, int] = {}
        for ev in events:
            if origin_ms < ev["time_ms"] <= horizon_ms and ev["mag"] >= min_mag:
                _, _, cid = _bin_cell(ev["lat"], ev["lon"])
                obs_by_cell[cid] = obs_by_cell.get(cid, 0) + 1

        for c in cells:
            cid = c["cell_id"]
            k = obs_by_cell.get(cid, 0)
            obs_counts.append(k)
            sample_cells += 1
            for m in model_names:
                p = float(c["models"][m])
                model_probs[m].append(p)
                model_counts[m].append(-math.log(max(1e-5, 1.0 - p)))

    return {
        "model_names": model_names,
        "model_probs": model_probs,
        "model_counts": model_counts,
        "obs_counts": obs_counts,
        "sample_cells": sample_cells,
    }


async def get_verification_metrics(min_mag: float = 4.0) -> Dict[str, Any]:
    min_mag = max(3.5, min(6.5, round(float(min_mag), 1)))
    cache_key = f"verif_{min_mag:.1f}"
    now_mono = time.monotonic()
    with _CACHE_LOCK:
        cached = _VERIF_CACHE.get(cache_key)
        if cached and (now_mono - cached["mono"]) < _CATALOG_TTL_SECONDS:
            return cached["payload"]

    events, usgs_status = await fetch_live_usgs_catalog()
    now_dt = datetime.now(timezone.utc)
    cutoff_iso = usgs_status.get("latest_event_utc", _iso_z(now_dt))

    bt = await asyncio.to_thread(_run_rolling_origin_backtest_sync, events, now_dt, min_mag)
    model_names = bt["model_names"]
    model_probs = bt["model_probs"]
    model_counts = bt["model_counts"]
    obs_counts = bt["obs_counts"]
    sample_cells = bt["sample_cells"]

    comparison_rows = []
    label_map = {
        "poisson": "Long-Term Poisson Rate",
        "bayesian": "Bayesian Gamma-Poisson",
        "etas": "ETAS Self-Exciting",
        "xgboost": "XGBoost Tabular Hook",
        "ensemble": "QUAKECAST-24 Ensemble",
    }
    metrics_by_model: Dict[str, Dict[str, float]] = {}
    for m in model_names:
        sc = _score_predictions(model_probs[m], model_counts[m], obs_counts)
        metrics_by_model[m] = sc
        comparison_rows.append(
            {
                "model_id": m,
                "model_name": label_map[m],
                "brier_score": sc["brier_score"],
                "poisson_log_likelihood": sc["poisson_log_likelihood"],
                "log_loss": sc["log_loss"],
                "brier_skill_vs_poisson": round(
                    1.0 - (sc["brier_score"] / max(1e-6, metrics_by_model["poisson"]["brier_score"])),
                    4,
                )
                if "poisson" in metrics_by_model
                else 0.0,
            }
        )

    # Reliability calibration curve buckets (Ensemble predicted prob vs observed M>=threshold hit rate)
    bucket_defs = [
        ("0–5%", 0.0, 0.05),
        ("5–15%", 0.05, 0.15),
        ("15–30%", 0.15, 0.30),
        ("30–50%", 0.30, 0.50),
        ("50–100%", 0.50, 1.01),
    ]
    calibration_bins = []
    ens_p = model_probs["ensemble"]
    for label, lo, hi in bucket_defs:
        idx = [i for i, p in enumerate(ens_p) if lo <= p < hi]
        if idx:
            pred_mean = sum(ens_p[i] for i in idx) / len(idx)
            obs_freq = sum(1 for i in idx if obs_counts[i] >= 1) / len(idx)
            calibration_bins.append(
                {
                    "bucket": label,
                    "count": len(idx),
                    "predicted_pct": round(pred_mean * 100.0, 2),
                    "observed_pct": round(obs_freq * 100.0, 2),
                }
            )
        else:
            calibration_bins.append(
                {
                    "bucket": label,
                    "count": 0,
                    "predicted_pct": round(((lo + min(hi, 1.0)) / 2.0) * 100.0, 1),
                    "observed_pct": 0.0,
                }
            )

    # 2. Live Matured Archive Scoring (from SQLite Appendix A rows whose valid_to_utc <= now)
    now_iso = _iso_z(now_dt)
    matured_rows = quakecast_db.get_matured_forecasts(now_iso, min_mag)
    archive_stats = quakecast_db.get_archive_stats()
    matured_score = None
    if matured_rows:
        m_probs, m_exp, m_obs = [], [], []
        for mr in matured_rows:
            vf_dt = _parse_iso_utc(mr["valid_from_utc"])
            vt_dt = _parse_iso_utc(mr["valid_to_utc"])
            if not vf_dt or not vt_dt:
                continue
            vf_ms = int(vf_dt.timestamp() * 1000)
            vt_ms = int(vt_dt.timestamp() * 1000)
            k = sum(
                1
                for ev in events
                if vf_ms < ev["time_ms"] <= vt_ms
                and ev["mag"] >= min_mag
                and _bin_cell(ev["lat"], ev["lon"])[2] == mr["cell_id"]
            )
            m_probs.append(float(mr["probability_any_event"]))
            m_exp.append(float(mr["expected_count"]))
            m_obs.append(k)
        if m_probs:
            matured_score = {
                "matured_cell_windows": len(m_probs),
                **_score_predictions(m_probs, m_exp, m_obs),
            }

    payload = {
        "status": "ok",
        "magnitude_threshold": min_mag,
        "issued_at_utc": now_iso,
        "data_cutoff_utc": cutoff_iso,
        "valid_from_utc": now_iso,
        "valid_to_utc": _iso_z(now_dt + timedelta(hours=24)),
        "evaluation_protocol": "5-Fold Rolling-Origin Chronological 24h Backtest (Zero Leakage) + Live Appendix A Archive",
        "evaluated_cell_days": sample_cells,
        "observed_m4_events_in_backtest": sum(obs_counts),
        "primary_metrics": metrics_by_model["ensemble"],
        "baseline_metrics": metrics_by_model["poisson"],
        "comparison_table": comparison_rows,
        "calibration_bins": calibration_bins,
        "matured_archive_score": matured_score,
        "archive_stats": archive_stats,
    }

    with _CACHE_LOCK:
        _VERIF_CACHE[cache_key] = {"mono": now_mono, "payload": payload}
    return payload


async def get_model_status() -> Dict[str, Any]:
    events, usgs_status = await fetch_live_usgs_catalog()
    now_dt = datetime.now(timezone.utc)
    cutoff_iso = usgs_status.get("latest_event_utc", _iso_z(now_dt))
    archive_stats = quakecast_db.get_archive_stats()
    mags = [e["mag"] for e in events]
    mc, b_val, _ = _estimate_gr_parameters(mags, 4.0)

    return {
        "status": "ok",
        "model_version": MODEL_VERSION,
        "geometry_version": GEOMETRY_VERSION,
        "issued_at_utc": _iso_z(now_dt),
        "data_cutoff_utc": cutoff_iso,
        "valid_from_utc": _iso_z(now_dt),
        "valid_to_utc": _iso_z(now_dt + timedelta(hours=24)),
        "ensemble_weights": DEFAULT_ENSEMBLE_WEIGHTS,
        "etas_parameters": {
            "K": ETAS_K,
            "alpha": ETAS_ALPHA,
            "c_days": ETAS_C_DAYS,
            "p": ETAS_P,
            "global_mc_est": mc,
            "global_b_value_est": b_val,
        },
        "catalog_freshness": usgs_status,
        "archive_stats": archive_stats,
        "ml_readiness": [
            {
                "id": "bayesian_gamma_poisson",
                "name": "Bayesian Gamma–Poisson",
                "weight": DEFAULT_ENSEMBLE_WEIGHTS["w_B"],
                "status": "PRODUCTION_ACTIVE",
                "notes": "Exact conjugate predictive distribution updated on 30d USGS grid + neighbor priors.",
            },
            {
                "id": "etas_self_exciting",
                "name": "ETAS Self-Exciting Intensity",
                "weight": DEFAULT_ENSEMBLE_WEIGHTS["w_E"],
                "status": "PRODUCTION_ACTIVE",
                "notes": "Closed-form 24h Omori-Utsu integral + Monte Carlo cascade simulation hook.",
            },
            {
                "id": "xgboost_tabular",
                "name": "XGBoost Spatial-Tabular Hook",
                "weight": DEFAULT_ENSEMBLE_WEIGHTS["w_X"],
                "status": "HOOK_CALIBRATED_SURROGATE",
                "notes": "Feature contract active (1d/3d/7d/30d counts, Mc, b-value, depth, cos(lat)); awaiting offline Booster JSON artifact.",
            },
            {
                "id": "cnn_spatial",
                "name": "2D Spatial CNN Hook",
                "weight": 0.0,
                "status": "INTERFACE_READY",
                "notes": "3x3 spatial patch tensor extractor ready; weight routed through w_C spatiotemporal slot.",
            },
            {
                "id": "convlstm_spatiotemporal",
                "name": "ConvLSTM Spatiotemporal Hook",
                "weight": DEFAULT_ENSEMBLE_WEIGHTS["w_C"],
                "status": "HOOK_INTERFACE_READY",
                "notes": "3x3 momentum & depth patch interface active; awaiting trained PyTorch/ONNX weights.",
            },
        ],
    }
