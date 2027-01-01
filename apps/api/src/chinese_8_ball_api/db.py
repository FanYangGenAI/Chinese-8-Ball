from __future__ import annotations

import os
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlparse, urlunparse

import psycopg
from psycopg.rows import dict_row

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS training_session (
  id UUID PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  mode TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  geometry_version TEXT NOT NULL,
  random_seed INTEGER,
  table_snapshot JSONB NOT NULL,
  player_snapshot JSONB NOT NULL,
  display_snapshot JSONB NOT NULL,
  threshold_mm DOUBLE PRECISION NOT NULL,
  trial_count INTEGER NOT NULL,
  within_threshold_count INTEGER,
  accuracy_5mm DOUBLE PRECISION,
  accuracy_10mm DOUBLE PRECISION,
  accuracy_15mm DOUBLE PRECISION,
  source TEXT NOT NULL DEFAULT 'legacy'
);

CREATE TABLE IF NOT EXISTS training_trial (
  id UUID PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES training_session(id) ON DELETE CASCADE,
  trial_index INTEGER NOT NULL,
  layout_id TEXT NOT NULL,
  distance_band TEXT NOT NULL,
  pocket_id TEXT NOT NULL,
  cut_side TEXT NOT NULL,
  cue_x DOUBLE PRECISION NOT NULL,
  cue_y DOUBLE PRECISION NOT NULL,
  object_x DOUBLE PRECISION NOT NULL,
  object_y DOUBLE PRECISION NOT NULL,
  ghost_x DOUBLE PRECISION NOT NULL,
  ghost_y DOUBLE PRECISION NOT NULL,
  estimate_x DOUBLE PRECISION NOT NULL,
  estimate_y DOUBLE PRECISION NOT NULL,
  cue_object_distance_mm DOUBLE PRECISION NOT NULL,
  object_pocket_distance_mm DOUBLE PRECISION NOT NULL,
  cut_angle_deg DOUBLE PRECISION NOT NULL,
  position_error_mm DOUBLE PRECISION NOT NULL,
  radial_error_mm DOUBLE PRECISION NOT NULL,
  tangential_error_mm DOUBLE PRECISION NOT NULL,
  direction_error_deg DOUBLE PRECISION,
  aim_direction_error_deg DOUBLE PRECISION,
  thickness_kind TEXT NOT NULL,
  thickness_delta DOUBLE PRECISION,
  within_threshold BOOLEAN NOT NULL,
  elapsed_ms INTEGER NOT NULL,
  address_eye_height_mm DOUBLE PRECISION NOT NULL,
  address_eye_x DOUBLE PRECISION NOT NULL,
  address_eye_y DOUBLE PRECISION NOT NULL,
  address_eye_z DOUBLE PRECISION NOT NULL,
  started_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  first_estimate_x DOUBLE PRECISION,
  first_estimate_y DOUBLE PRECISION,
  first_placed_at TIMESTAMPTZ,
  nudge_count INTEGER,
  placement_count INTEGER,
  observe_ms INTEGER,
  address_ms INTEGER,
  min_eye_height_mm DOUBLE PRECISION,
  crouch_ms INTEGER,
  yaw_span_deg DOUBLE PRECISION,
  address_count INTEGER,
  confirm_look_heading_deg DOUBLE PRECISION,
  confirm_look_pitch_deg DOUBLE PRECISION,
  viewport_width INTEGER,
  viewport_height INTEGER,
  marker_style TEXT,
  seen_before BOOLEAN,
  draw_seed INTEGER,
  UNIQUE (session_id, trial_index)
);
"""

MIGRATION_SQL = (
    "ALTER TABLE training_session ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'legacy'",
    "ALTER TABLE training_session ALTER COLUMN within_threshold_count DROP NOT NULL",
    "ALTER TABLE training_session ALTER COLUMN accuracy_5mm DROP NOT NULL",
    "ALTER TABLE training_session ALTER COLUMN accuracy_10mm DROP NOT NULL",
    "ALTER TABLE training_session ALTER COLUMN accuracy_15mm DROP NOT NULL",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS first_estimate_x DOUBLE PRECISION",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS first_estimate_y DOUBLE PRECISION",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS first_placed_at TIMESTAMPTZ",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS nudge_count INTEGER",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS placement_count INTEGER",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS observe_ms INTEGER",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS address_ms INTEGER",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS min_eye_height_mm DOUBLE PRECISION",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS crouch_ms INTEGER",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS yaw_span_deg DOUBLE PRECISION",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS address_count INTEGER",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS confirm_look_heading_deg DOUBLE PRECISION",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS confirm_look_pitch_deg DOUBLE PRECISION",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS viewport_width INTEGER",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS viewport_height INTEGER",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS marker_style TEXT",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS seen_before BOOLEAN",
    "ALTER TABLE training_trial ADD COLUMN IF NOT EXISTS draw_seed INTEGER",
)

DELETE_API_FIXTURE_SQL = """
DELETE FROM training_session
WHERE id IN (
  SELECT s.id
  FROM training_session s
  JOIN training_trial t ON t.session_id = s.id
  GROUP BY s.id, s.mode, s.random_seed
  HAVING COUNT(*) = COUNT(*) FILTER (
    WHERE t.cue_x = -100
      AND t.cue_y = -40
      AND t.object_x = 200
      AND t.object_y = 80
      AND t.ghost_x = 150
      AND t.ghost_y = 60
      AND t.elapsed_ms = 1200
      AND t.address_eye_x = -800
      AND t.address_eye_y = -200
  )
  AND (
    (s.mode = 'blind_test' AND s.random_seed = 17 AND COUNT(*) = 10)
    OR (s.mode = 'practice' AND COUNT(*) = 1)
  )
)
"""

MARK_LEGACY_SQL = """
UPDATE training_session
SET source = 'legacy'
WHERE source IS NULL OR source = ''
"""

_database_url_override: str | None = None


def load_local_env() -> None:
    env_path = Path(__file__).resolve().parents[4] / ".env"
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key, value = stripped.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


def use_database_url(url: str | None) -> None:
    global _database_url_override
    _database_url_override = url


def database_url() -> str:
    if _database_url_override:
        return _database_url_override
    load_local_env()
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    return url


def _database_name(url: str) -> str:
    path = urlparse(url).path.lstrip("/")
    return path.split("?")[0]


def require_isolated_test_database() -> str:
    load_local_env()
    test_url = os.environ.get("TEST_DATABASE_URL")
    prod_url = os.environ.get("DATABASE_URL")
    if not test_url:
        raise RuntimeError("TEST_DATABASE_URL is not set")
    if prod_url and (
        test_url == prod_url or _database_name(test_url) == _database_name(prod_url)
    ):
        raise RuntimeError("TEST_DATABASE_URL must not point at the training database")
    return test_url


def ensure_database_exists(url: str) -> None:
    parsed = urlparse(url)
    database_name = _database_name(url)
    if not database_name:
        raise RuntimeError("database name is missing from URL")
    if not database_name.replace("_", "").isalnum():
        raise RuntimeError("database name is invalid")
    admin_candidates = [
        urlunparse(parsed._replace(path="/postgres")),
        urlunparse(parsed._replace(path="/chinese8")),
    ]
    last_error: Exception | None = None
    for admin_url in admin_candidates:
        try:
            with psycopg.connect(admin_url, autocommit=True) as connection:
                exists = connection.execute(
                    "SELECT 1 FROM pg_database WHERE datname = %s",
                    (database_name,),
                ).fetchone()
                if exists is None:
                    connection.execute(f'CREATE DATABASE "{database_name}"')
                return
        except psycopg.Error as error:
            last_error = error
    raise RuntimeError("unable to create the isolated test database") from last_error


@contextmanager
def connect() -> Iterator[psycopg.Connection]:
    with psycopg.connect(database_url(), row_factory=dict_row) as connection:
        yield connection


def migrate_schema(connection: psycopg.Connection, *, purge_api_fixtures: bool) -> None:
    connection.execute(SCHEMA_SQL)
    for statement in MIGRATION_SQL:
        connection.execute(statement)
    if purge_api_fixtures:
        connection.execute(DELETE_API_FIXTURE_SQL)
    connection.execute(MARK_LEGACY_SQL)


def ensure_schema(*, purge_api_fixtures: bool = True) -> None:
    with connect() as connection:
        migrate_schema(connection, purge_api_fixtures=purge_api_fixtures)
        connection.commit()
