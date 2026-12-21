"""
Self-Hosted SQLite Persistence Engine for CHAKRA-AI v3.0
Replaces external BaaS dependencies with a local ACID SQLite database (backend/chakra.db).
Uses WAL mode and thread-safe locking for concurrent FastAPI + WebSocket operations.
"""

import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

DB_PATH = Path(os.getenv("CHAKRA_DB_PATH", Path(__file__).resolve().parent / "chakra.db"))

DEFAULT_WEBHOOKS: List[Dict[str, Any]] = [
    {
        "id": "wh_01",
        "org_name": "Puri Municipal Corporation (Smart City Command)",
        "org_type": "MUNICIPALITY",
        "target_url": "https://api.purimunicipality.gov.in/v2/chakra-webhook",
        "events": ["evacuation.directive.updated", "surge.inundation.red"],
        "enabled": True,
        "last_status": "ACTIVE",
        "last_latency_ms": None,
    },
    {
        "id": "wh_02",
        "org_name": "Red Cross & Sphere India Relief Logistics",
        "org_type": "NGO_RELIEF",
        "target_url": "https://hooks.sphereindia.org.in/cyclone-dispatch",
        "events": ["shelter.capacity.critical", "sar.grid.priority_p1"],
        "enabled": True,
        "last_status": "ACTIVE",
        "last_latency_ms": None,
    },
    {
        "id": "wh_03",
        "org_name": "Odisha State Road Transport & Supply Chain API",
        "org_type": "LOGISTICS_FLEET",
        "target_url": "https://fleet.osrtc.in/webhooks/corridor-contraflow",
        "events": ["corridor.contraflow.activated", "wind.cutoff.t_minus_3h"],
        "enabled": True,
        "last_status": "ACTIVE",
        "last_latency_ms": None,
    },
]


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _hash_password(password: str, salt_hex: Optional[str] = None) -> tuple[str, str]:
    salt_bytes = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_bytes, 200_000)
    return salt_bytes.hex(), digest.hex()


def _verify_password(password: str, salt_hex: str, expected_hash_hex: str) -> bool:
    _, candidate = _hash_password(password, salt_hex)
    return hmac.compare_digest(candidate, expected_hash_hex)


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


DEFAULT_USERS: List[Dict[str, str]] = [
    {
        "id": "usr_imd_rsmc_01",
        "email": "dr.pattanaik@imd.gov.in",
        "full_name": "Dr. D. R. Pattanaik",
        "role": "IMD_SCIENTIST",
        "password": os.getenv("CHAKRA_DEMO_IMD_PASS", "Imd@2026#Rsmc"),
    },
    {
        "id": "usr_ndrf_cmd_01",
        "email": "commander.odisha@ndrf.gov.in",
        "full_name": "NDRF / SDMA Commander",
        "role": "NDRF_COMMANDER",
        "password": os.getenv("CHAKRA_DEMO_NDRF_PASS", "Ndrf@2026#Cmd"),
    },
    {
        "id": "usr_pub_cit_01",
        "email": "observer@mausam.public.in",
        "full_name": "Public Citizen Observer",
        "role": "PUBLIC_OBSERVER",
        "password": os.getenv("CHAKRA_DEMO_PUB_PASS", "Observer@2026"),
    },
    {
        "id": "usr_imd_01",
        "email": "duty.forecaster@imd.gov.in",
        "full_name": "Dr. D. R. Pattanaik (IMD RSMC)",
        "role": "IMD_SCIENTIST",
        "password": os.getenv("CHAKRA_DEMO_IMD_PASS", "Imd@2026#Rsmc"),
    },
    {
        "id": "usr_ndrf_01",
        "email": "incident.commander@ndrf.gov.in",
        "full_name": "NDRF Incident Commander",
        "role": "NDRF_COMMANDER",
        "password": os.getenv("CHAKRA_DEMO_NDRF_PASS", "Ndrf@2026#Cmd"),
    },
    {
        "id": "usr_pub_01",
        "email": "observer.public@imd.gov.in",
        "full_name": "Public / Academic Observer",
        "role": "PUBLIC_OBSERVER",
        "password": os.getenv("CHAKRA_DEMO_PUB_PASS", "Observer@2026"),
    },
]


class ChakraDatabase:
    def __init__(self, db_path: Path = DB_PATH) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._init_schema()
        self._seed_defaults()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS storm_telemetry_snapshots (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    storm_id TEXT NOT NULL,
                    lat_delta_deg REAL NOT NULL,
                    lng_delta_deg REAL NOT NULL,
                    timeline_offset_hours REAL NOT NULL,
                    intensity_delta_kt REAL NOT NULL,
                    total_population_at_risk INTEGER NOT NULL,
                    population_delta_percent REAL NOT NULL,
                    peak_sustained_wind_kt INTEGER NOT NULL,
                    peak_gusts_kt INTEGER NOT NULL,
                    central_pressure_hpa INTEGER NOT NULL,
                    projected_surge_meters REAL NOT NULL,
                    shelter_occupancy_percent INTEGER NOT NULL,
                    shifted_lat REAL NOT NULL,
                    shifted_lng REAL NOT NULL,
                    recalculation_reason TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS webhook_subscriptions (
                    id TEXT PRIMARY KEY,
                    org_name TEXT NOT NULL,
                    org_type TEXT NOT NULL,
                    target_url TEXT NOT NULL,
                    events_json TEXT NOT NULL,
                    enabled INTEGER NOT NULL DEFAULT 1,
                    last_status TEXT NOT NULL DEFAULT 'ACTIVE',
                    last_latency_ms INTEGER,
                    created_at_utc TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS webhook_deliveries (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    webhook_id TEXT NOT NULL,
                    storm_id TEXT NOT NULL,
                    event_name TEXT NOT NULL,
                    status TEXT NOT NULL,
                    latency_ms INTEGER,
                    signature TEXT NOT NULL,
                    dispatched_at_utc TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sar_dispatch_logs (
                    storm_id TEXT NOT NULL,
                    grid_id TEXT NOT NULL,
                    damage_class TEXT NOT NULL,
                    stranded_estimate INTEGER NOT NULL,
                    active INTEGER NOT NULL,
                    dispatched_at_utc TEXT NOT NULL,
                    PRIMARY KEY (storm_id, grid_id)
                );

                CREATE TABLE IF NOT EXISTS shelter_reroutes (
                    storm_id TEXT NOT NULL,
                    shelter_id TEXT NOT NULL,
                    transferred_count INTEGER NOT NULL,
                    rerouted INTEGER NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    PRIMARY KEY (storm_id, shelter_id)
                );

                CREATE TABLE IF NOT EXISTS district_deployments (
                    storm_id TEXT NOT NULL,
                    district_name TEXT NOT NULL,
                    deployed INTEGER NOT NULL,
                    updated_at_utc TEXT NOT NULL,
                    PRIMARY KEY (storm_id, district_name)
                );

                CREATE TABLE IF NOT EXISTS agent_command_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    storm_id TEXT NOT NULL,
                    query_text TEXT NOT NULL,
                    action_executed TEXT NOT NULL,
                    reply_text TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    email TEXT UNIQUE NOT NULL,
                    full_name TEXT NOT NULL,
                    role TEXT NOT NULL,
                    password_salt TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS auth_sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    expires_at_utc TEXT NOT NULL,
                    revoked INTEGER NOT NULL DEFAULT 0,
                    created_at_utc TEXT NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS auth_audit_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    email TEXT NOT NULL,
                    role TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    detail TEXT NOT NULL,
                    created_at_utc TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS landslide_reports (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    region TEXT NOT NULL,
                    blocked_highway TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    lat REAL NOT NULL,
                    lng REAL NOT NULL,
                    description TEXT NOT NULL,
                    reported_at_utc TEXT NOT NULL
                );
                """
            )
            conn.commit()

    def _seed_defaults(self) -> None:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT COUNT(*) AS cnt FROM webhook_subscriptions").fetchone()
            if row and row["cnt"] == 0:
                now = _utc_now_iso()
                for item in DEFAULT_WEBHOOKS:
                    conn.execute(
                        """
                        INSERT INTO webhook_subscriptions
                        (id, org_name, org_type, target_url, events_json, enabled, last_status, last_latency_ms, created_at_utc)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            item["id"],
                            item["org_name"],
                            item["org_type"],
                            item["target_url"],
                            json.dumps(item["events"]),
                            1 if item["enabled"] else 0,
                            item["last_status"],
                            item["last_latency_ms"],
                            now,
                        ),
                    )
            now = _utc_now_iso()
            for u in DEFAULT_USERS:
                exists = conn.execute(
                    "SELECT 1 FROM users WHERE email = ?", (u["email"].lower(),)
                ).fetchone()
                if not exists:
                    salt_hex, pw_hash = _hash_password(u["password"])
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO users (id, email, full_name, role, password_salt, password_hash, created_at_utc)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            u["id"],
                            u["email"].lower(),
                            u["full_name"],
                            u["role"],
                            salt_hex,
                            pw_hash,
                            now,
                        ),
                    )
            conn.commit()

    @staticmethod
    def _row_to_webhook(row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "id": row["id"],
            "org_name": row["org_name"],
            "org_type": row["org_type"],
            "target_url": row["target_url"],
            "events": json.loads(row["events_json"]),
            "enabled": bool(row["enabled"]),
            "last_status": row["last_status"],
            "last_latency_ms": row["last_latency_ms"],
            "created_at_utc": row["created_at_utc"],
        }

    def get_stats(self) -> Dict[str, Any]:
        with self._lock, self._connect() as conn:
            telemetry_cnt = conn.execute("SELECT COUNT(*) FROM storm_telemetry_snapshots").fetchone()[0]
            webhooks_cnt = conn.execute("SELECT COUNT(*) FROM webhook_subscriptions").fetchone()[0]
            sar_active_cnt = conn.execute("SELECT COUNT(*) FROM sar_dispatch_logs WHERE active = 1").fetchone()[0]
            reroutes_cnt = conn.execute("SELECT COUNT(*) FROM shelter_reroutes WHERE rerouted = 1").fetchone()[0]
            deployments_cnt = conn.execute("SELECT COUNT(*) FROM district_deployments WHERE deployed = 1").fetchone()[0]
            users_cnt = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
            active_sessions_cnt = conn.execute("SELECT COUNT(*) FROM auth_sessions WHERE revoked = 0").fetchone()[0]
            return {
                "engine": "sqlite_persistent",
                "db_file": str(self.db_path.name),
                "telemetry_snapshots": telemetry_cnt,
                "webhook_subscriptions": webhooks_cnt,
                "active_sar_dispatches": sar_active_cnt,
                "active_shelter_reroutes": reroutes_cnt,
                "active_district_deployments": deployments_cnt,
                "registered_users": users_cnt,
                "active_sessions": active_sessions_cnt,
            }

    def save_telemetry_snapshot(self, storm_id: str, metrics: Dict[str, Any], shift: Dict[str, Any]) -> None:
        now = _utc_now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO storm_telemetry_snapshots (
                    storm_id, lat_delta_deg, lng_delta_deg, timeline_offset_hours, intensity_delta_kt,
                    total_population_at_risk, population_delta_percent, peak_sustained_wind_kt,
                    peak_gusts_kt, central_pressure_hpa, projected_surge_meters, shelter_occupancy_percent,
                    shifted_lat, shifted_lng, recalculation_reason, created_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    storm_id,
                    shift.get("lat_delta_deg", 0.0),
                    shift.get("lng_delta_deg", 0.0),
                    shift.get("timeline_offset_hours", 0.0),
                    shift.get("intensity_delta_kt", 0.0),
                    metrics["total_population_at_risk"],
                    metrics["population_delta_percent"],
                    metrics["peak_sustained_wind_kt"],
                    metrics["peak_gusts_kt"],
                    metrics["central_pressure_hpa"],
                    metrics["projected_surge_meters"],
                    metrics["shelter_occupancy_percent"],
                    metrics["shifted_landfall_coords"]["lat"],
                    metrics["shifted_landfall_coords"]["lng"],
                    metrics["recalculation_reason"],
                    now,
                ),
            )
            conn.commit()

    def get_telemetry_history(self, storm_id: str, limit: int = 20) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT * FROM storm_telemetry_snapshots
                WHERE storm_id = ?
                ORDER BY id DESC
                LIMIT ?
                """,
                (storm_id, limit),
            ).fetchall()
            return [dict(r) for r in rows]

    def list_webhooks(self) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute("SELECT * FROM webhook_subscriptions ORDER BY created_at_utc ASC").fetchall()
            return [self._row_to_webhook(r) for r in rows]

    def add_webhook(self, record: Dict[str, Any]) -> Dict[str, Any]:
        now = _utc_now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO webhook_subscriptions
                (id, org_name, org_type, target_url, events_json, enabled, last_status, last_latency_ms, created_at_utc)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record["id"],
                    record["org_name"],
                    record["org_type"],
                    record["target_url"],
                    json.dumps(record["events"]),
                    1 if record.get("enabled", True) else 0,
                    record.get("last_status", "ACTIVE"),
                    record.get("last_latency_ms"),
                    now,
                ),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM webhook_subscriptions WHERE id = ?", (record["id"],)).fetchone()
            return self._row_to_webhook(row) if row else record

    def update_webhook(self, webhook_id: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            existing = conn.execute("SELECT * FROM webhook_subscriptions WHERE id = ?", (webhook_id,)).fetchone()
            if not existing:
                return None

            enabled = 1 if patch.get("enabled", bool(existing["enabled"])) else 0
            last_status = patch.get("last_status", existing["last_status"])
            last_latency_ms = patch["last_latency_ms"] if "last_latency_ms" in patch else existing["last_latency_ms"]

            conn.execute(
                """
                UPDATE webhook_subscriptions
                SET enabled = ?, last_status = ?, last_latency_ms = ?
                WHERE id = ?
                """,
                (enabled, last_status, last_latency_ms, webhook_id),
            )
            conn.commit()
            updated = conn.execute("SELECT * FROM webhook_subscriptions WHERE id = ?", (webhook_id,)).fetchone()
            return self._row_to_webhook(updated) if updated else None

    def delete_webhook(self, webhook_id: str) -> bool:
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM webhook_subscriptions WHERE id = ?", (webhook_id,))
            conn.commit()
            return cur.rowcount > 0

    def record_webhook_delivery(
        self,
        webhook_id: str,
        storm_id: str,
        event_name: str,
        status: str,
        latency_ms: Optional[int],
        signature: str,
    ) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO webhook_deliveries
                (webhook_id, storm_id, event_name, status, latency_ms, signature, dispatched_at_utc)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (webhook_id, storm_id, event_name, status, latency_ms, signature, _utc_now_iso()),
            )
            conn.commit()

    def list_webhook_deliveries(self, limit: int = 25) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM webhook_deliveries ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]

    def record_sar_dispatch(
        self, storm_id: str, grid_id: str, damage_class: str, stranded_estimate: int, active: bool
    ) -> Dict[str, Any]:
        now = _utc_now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO sar_dispatch_logs (storm_id, grid_id, damage_class, stranded_estimate, active, dispatched_at_utc)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(storm_id, grid_id) DO UPDATE SET
                    damage_class = excluded.damage_class,
                    stranded_estimate = excluded.stranded_estimate,
                    active = excluded.active,
                    dispatched_at_utc = excluded.dispatched_at_utc
                """,
                (storm_id, grid_id, damage_class, stranded_estimate, 1 if active else 0, now),
            )
            conn.commit()
        return {
            "storm_id": storm_id,
            "grid_id": grid_id,
            "damage_class": damage_class,
            "stranded_estimate": stranded_estimate,
            "active": active,
            "dispatched_at_utc": now,
        }

    def get_sar_dispatches(self, storm_id: str) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM sar_dispatch_logs WHERE storm_id = ? AND active = 1",
                (storm_id,),
            ).fetchall()
            return [dict(r) for r in rows]

    def record_shelter_reroute(
        self, storm_id: str, shelter_id: str, transferred_count: int, undo: bool = False
    ) -> Dict[str, Any]:
        now = _utc_now_iso()
        rerouted = False if undo else True
        effective_count = 0 if undo else transferred_count
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO shelter_reroutes (storm_id, shelter_id, transferred_count, rerouted, updated_at_utc)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(storm_id, shelter_id) DO UPDATE SET
                    transferred_count = excluded.transferred_count,
                    rerouted = excluded.rerouted,
                    updated_at_utc = excluded.updated_at_utc
                """,
                (storm_id, shelter_id, effective_count, 1 if rerouted else 0, now),
            )
            conn.commit()
        return {
            "storm_id": storm_id,
            "shelter_id": shelter_id,
            "transferred_count": effective_count,
            "rerouted": rerouted,
            "updated_at_utc": now,
        }

    def get_shelter_reroutes(self, storm_id: str) -> Dict[str, int]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT shelter_id, transferred_count FROM shelter_reroutes WHERE storm_id = ? AND rerouted = 1",
                (storm_id,),
            ).fetchall()
            return {r["shelter_id"]: r["transferred_count"] for r in rows}

    def record_district_deployment(self, storm_id: str, district_name: str, deployed: bool) -> Dict[str, Any]:
        now = _utc_now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO district_deployments (storm_id, district_name, deployed, updated_at_utc)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(storm_id, district_name) DO UPDATE SET
                    deployed = excluded.deployed,
                    updated_at_utc = excluded.updated_at_utc
                """,
                (storm_id, district_name, 1 if deployed else 0, now),
            )
            conn.commit()
        return {
            "storm_id": storm_id,
            "district_name": district_name,
            "deployed": deployed,
            "updated_at_utc": now,
        }

    def get_district_deployments(self, storm_id: str) -> Dict[str, bool]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT district_name, deployed FROM district_deployments WHERE storm_id = ? AND deployed = 1",
                (storm_id,),
            ).fetchall()
            return {r["district_name"]: bool(r["deployed"]) for r in rows}

    def record_agent_command(self, storm_id: str, query_text: str, action_executed: str, reply_text: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO agent_command_logs (storm_id, query_text, action_executed, reply_text, created_at_utc)
                VALUES (?, ?, ?, ?, ?)
                """,
                (storm_id, query_text, action_executed, reply_text, _utc_now_iso()),
            )
            conn.commit()

    # ------------------------------------------------------------------
    # AUTHENTICATION, USER MANAGEMENT & AUDIT LOGS
    # ------------------------------------------------------------------

    @staticmethod
    def _row_to_user(row: sqlite3.Row) -> Dict[str, Any]:
        return {
            "id": row["id"],
            "email": row["email"],
            "full_name": row["full_name"],
            "role": row["role"],
            "created_at_utc": row["created_at_utc"],
        }

    def record_auth_event(self, email: str, role: str, event_type: str, detail: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO auth_audit_logs (email, role, event_type, detail, created_at_utc)
                VALUES (?, ?, ?, ?, ?)
                """,
                (email.lower(), role, event_type, detail, _utc_now_iso()),
            )
            conn.commit()

    def list_auth_audit(self, limit: int = 20) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM auth_audit_logs ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]

    def create_user(self, email: str, full_name: str, role: str, password: str) -> Optional[Dict[str, Any]]:
        normalized_email = email.strip().lower()
        now = _utc_now_iso()
        user_id = f"usr_{secrets.token_hex(6)}"
        salt_hex, pw_hash = _hash_password(password)
        with self._lock, self._connect() as conn:
            existing = conn.execute("SELECT id FROM users WHERE email = ?", (normalized_email,)).fetchone()
            if existing:
                return None
            conn.execute(
                """
                INSERT INTO users (id, email, full_name, role, password_salt, password_hash, created_at_utc)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (user_id, normalized_email, full_name.strip(), role, salt_hex, pw_hash, now),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            return self._row_to_user(row) if row else None

    def authenticate_user(self, email: str, password: str, expected_role: Optional[str] = None) -> tuple[Optional[Dict[str, Any]], str]:
        normalized_email = email.strip().lower()
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM users WHERE email = ?", (normalized_email,)).fetchone()
            if not row:
                return None, "INVALID_CREDENTIALS"
            if not _verify_password(password, row["password_salt"], row["password_hash"]):
                return None, "INVALID_CREDENTIALS"
            if expected_role and row["role"] != expected_role:
                return None, f"ROLE_MISMATCH:{row['role']}"
            return self._row_to_user(row), "OK"

    def create_session(self, user_id: str, ttl_hours: int = 24) -> Dict[str, Any]:
        raw_token = f"chk_tok_{secrets.token_urlsafe(32)}"
        token_hash = _hash_token(raw_token)
        now_dt = datetime.now(timezone.utc)
        expires_dt = now_dt + timedelta(hours=ttl_hours)
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO auth_sessions (token_hash, user_id, expires_at_utc, revoked, created_at_utc)
                VALUES (?, ?, ?, 0, ?)
                """,
                (token_hash, user_id, expires_dt.isoformat(), now_dt.isoformat()),
            )
            conn.commit()
        return {
            "token": raw_token,
            "expires_at_utc": expires_dt.isoformat(),
        }

    def get_session_user(self, raw_token: str) -> Optional[Dict[str, Any]]:
        token_hash = _hash_token(raw_token)
        now_iso = _utc_now_iso()
        with self._lock, self._connect() as conn:
            row = conn.execute(
                """
                SELECT u.*, s.expires_at_utc, s.revoked
                FROM auth_sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token_hash = ?
                """,
                (token_hash,),
            ).fetchone()
            if not row or row["revoked"]:
                return None
            if row["expires_at_utc"] <= now_iso:
                conn.execute("UPDATE auth_sessions SET revoked = 1 WHERE token_hash = ?", (token_hash,))
                conn.commit()
                return None
            user = self._row_to_user(row)
            user["expires_at_utc"] = row["expires_at_utc"]
            return user

    def revoke_session(self, raw_token: str) -> bool:
        token_hash = _hash_token(raw_token)
        with self._lock, self._connect() as conn:
            cur = conn.execute("UPDATE auth_sessions SET revoked = 1 WHERE token_hash = ?", (token_hash,))
            conn.commit()
            return cur.rowcount > 0

    # --- Landslide Field Reports ---

    def list_landslide_reports(self, limit: int = 100) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT * FROM landslide_reports
                ORDER BY reported_at_utc DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [
                {
                    "id": r["id"],
                    "title": r["title"],
                    "region": r["region"],
                    "blockedHighway": r["blocked_highway"],
                    "severity": r["severity"],
                    "lat": r["lat"],
                    "lng": r["lng"],
                    "description": r["description"],
                    "dateIso": r["reported_at_utc"],
                    "isFieldReport": True,
                }
                for r in rows
            ]

    def create_landslide_report(
        self,
        *,
        title: str,
        region: str,
        blocked_highway: str,
        severity: str,
        lat: float,
        lng: float,
        description: str,
    ) -> Dict[str, Any]:
        rep_id = f"field-ls-{int(datetime.now(timezone.utc).timestamp() * 1000)}"
        now_iso = _utc_now_iso()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO landslide_reports
                (id, title, region, blocked_highway, severity, lat, lng, description, reported_at_utc)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rep_id,
                    title.strip(),
                    region.strip(),
                    blocked_highway.strip(),
                    severity.strip(),
                    float(lat),
                    float(lng),
                    description.strip(),
                    now_iso,
                ),
            )
            conn.commit()
        return {
            "id": rep_id,
            "title": title.strip(),
            "region": region.strip(),
            "blockedHighway": blocked_highway.strip(),
            "severity": severity.strip(),
            "lat": float(lat),
            "lng": float(lng),
            "description": description.strip(),
            "dateIso": now_iso,
            "isFieldReport": True,
        }


chakra_db = ChakraDatabase()
