from __future__ import annotations

import os
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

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
  within_threshold_count INTEGER NOT NULL,
  accuracy_5mm DOUBLE PRECISION NOT NULL,
  accuracy_10mm DOUBLE PRECISION NOT NULL,
  accuracy_15mm DOUBLE PRECISION NOT NULL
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
  UNIQUE (session_id, trial_index)
);
"""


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


def database_url() -> str:
    load_local_env()
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    return url


@contextmanager
def connect() -> Iterator[psycopg.Connection]:
    with psycopg.connect(database_url(), row_factory=dict_row) as connection:
        yield connection


def ensure_schema() -> None:
    with connect() as connection:
        connection.execute(SCHEMA_SQL)
        connection.commit()
