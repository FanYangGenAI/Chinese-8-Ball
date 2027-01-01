from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from psycopg.types.json import Jsonb

from chinese_8_ball_api.db import connect, ensure_schema
from chinese_8_ball_api.training import TrainingSessionIn, TrainingTrialIn

app = FastAPI(
    title="Chinese 8-Ball API",
    version="0.1.0",
    description="Local training-record API. Geometry stays in the browser.",
)


@app.on_event("startup")
def startup() -> None:
    ensure_schema()


@app.get("/health")
@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/training-sessions")
def create_training_session(payload: TrainingSessionIn) -> dict[str, Any]:
    with connect() as connection:
        existing = connection.execute(
            "SELECT id FROM training_session WHERE id = %s",
            (str(payload.id),),
        ).fetchone()
        if existing:
            stored = read_session(connection, payload.id)
            if stored is None:
                raise HTTPException(status_code=500, detail="stored session missing")
            if not sessions_match(stored, payload):
                raise HTTPException(
                    status_code=409,
                    detail="session UUID already exists with different content",
                )
            return stored
        insert_session(connection, payload)
        for trial in payload.trials:
            insert_trial(connection, trial)
        connection.commit()
        stored = read_session(connection, payload.id)
        if stored is None:
            raise HTTPException(status_code=500, detail="failed to read stored session")
        return stored


@app.get("/api/training-sessions/{session_id}")
def get_training_session(session_id: UUID) -> dict[str, Any]:
    with connect() as connection:
        stored = read_session(connection, session_id)
        if stored is None:
            raise HTTPException(status_code=404, detail="session not found")
        return stored


@app.post("/api/training-sessions/{session_id}/trials")
def append_training_trial(session_id: UUID, trial: TrainingTrialIn) -> dict[str, Any]:
    if trial.sessionId != session_id:
        raise HTTPException(status_code=400, detail="trial sessionId mismatch")
    with connect() as connection:
        session = connection.execute(
            "SELECT mode FROM training_session WHERE id = %s",
            (str(session_id),),
        ).fetchone()
        if session is None:
            raise HTTPException(status_code=404, detail="session not found")
        if session["mode"] != "practice":
            raise HTTPException(
                status_code=400,
                detail="only practice sessions accept appended trials",
            )
        existing = connection.execute(
            "SELECT id FROM training_trial WHERE id = %s OR (session_id = %s AND trial_index = %s)",
            (str(trial.id), str(session_id), trial.trialIndex),
        ).fetchone()
        if existing:
            stored = read_session(connection, session_id)
            if stored is None:
                raise HTTPException(status_code=500, detail="stored session missing")
            return stored
        insert_trial(connection, trial)
        refresh_practice_totals(connection, session_id)
        connection.commit()
        stored = read_session(connection, session_id)
        if stored is None:
            raise HTTPException(status_code=500, detail="failed to read stored session")
        return stored


def insert_session(connection: Any, payload: TrainingSessionIn) -> None:
    connection.execute(
        """
        INSERT INTO training_session (
          id, mode, schema_version, geometry_version, random_seed,
          table_snapshot, player_snapshot, display_snapshot, threshold_mm,
          trial_count, within_threshold_count, accuracy_5mm, accuracy_10mm, accuracy_15mm
        ) VALUES (
          %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
        )
        """,
        (
            str(payload.id),
            payload.mode,
            payload.schemaVersion,
            payload.geometryVersion,
            payload.randomSeed,
            Jsonb(payload.tableSnapshot),
            Jsonb(payload.playerSnapshot),
            Jsonb(payload.displaySnapshot),
            payload.thresholdMm,
            payload.trialCount,
            payload.withinThresholdCount,
            payload.accuracy5mm,
            payload.accuracy10mm,
            payload.accuracy15mm,
        ),
    )


def insert_trial(connection: Any, trial: TrainingTrialIn) -> None:
    connection.execute(
        """
        INSERT INTO training_trial (
          id, session_id, trial_index, layout_id, distance_band, pocket_id, cut_side,
          cue_x, cue_y, object_x, object_y, ghost_x, ghost_y, estimate_x, estimate_y,
          cue_object_distance_mm, object_pocket_distance_mm, cut_angle_deg,
          position_error_mm, radial_error_mm, tangential_error_mm,
          direction_error_deg, aim_direction_error_deg, thickness_kind, thickness_delta,
          within_threshold, elapsed_ms, address_eye_height_mm,
          address_eye_x, address_eye_y, address_eye_z
        ) VALUES (
          %s, %s, %s, %s, %s, %s, %s,
          %s, %s, %s, %s, %s, %s, %s, %s,
          %s, %s, %s,
          %s, %s, %s,
          %s, %s, %s, %s,
          %s, %s, %s,
          %s, %s, %s
        )
        """,
        (
            str(trial.id),
            str(trial.sessionId),
            trial.trialIndex,
            trial.layoutId,
            trial.distanceBand,
            trial.pocketId,
            trial.cutSide,
            trial.cueX,
            trial.cueY,
            trial.objectX,
            trial.objectY,
            trial.ghostX,
            trial.ghostY,
            trial.estimateX,
            trial.estimateY,
            trial.cueObjectDistanceMm,
            trial.objectPocketDistanceMm,
            trial.cutAngleDeg,
            trial.positionErrorMm,
            trial.radialErrorMm,
            trial.tangentialErrorMm,
            trial.directionErrorDeg,
            trial.aimDirectionErrorDeg,
            trial.thicknessKind,
            trial.thicknessDelta,
            trial.withinThreshold,
            trial.elapsedMs,
            trial.addressEyeHeightMm,
            trial.addressEyeX,
            trial.addressEyeY,
            trial.addressEyeZ,
        ),
    )


def refresh_practice_totals(connection: Any, session_id: UUID) -> None:
    rows = connection.execute(
        "SELECT position_error_mm FROM training_trial WHERE session_id = %s",
        (str(session_id),),
    ).fetchall()
    trial_count = len(rows)
    within5 = sum(1 for row in rows if row["position_error_mm"] <= 5)
    within10 = sum(1 for row in rows if row["position_error_mm"] <= 10)
    within15 = sum(1 for row in rows if row["position_error_mm"] <= 15)
    connection.execute(
        """
        UPDATE training_session
        SET trial_count = %s,
            within_threshold_count = %s,
            accuracy_5mm = %s,
            accuracy_10mm = %s,
            accuracy_15mm = %s
        WHERE id = %s
        """,
        (
            trial_count,
            within10,
            0 if trial_count == 0 else within5 / trial_count,
            0 if trial_count == 0 else within10 / trial_count,
            0 if trial_count == 0 else within15 / trial_count,
            str(session_id),
        ),
    )


def read_session(connection: Any, session_id: UUID) -> dict[str, Any] | None:
    session = connection.execute(
        "SELECT * FROM training_session WHERE id = %s",
        (str(session_id),),
    ).fetchone()
    if session is None:
        return None
    trials = connection.execute(
        "SELECT * FROM training_trial WHERE session_id = %s ORDER BY trial_index",
        (str(session_id),),
    ).fetchall()
    return {
        "id": str(session["id"]),
        "mode": session["mode"],
        "schemaVersion": session["schema_version"],
        "geometryVersion": session["geometry_version"],
        "randomSeed": session["random_seed"],
        "tableSnapshot": session["table_snapshot"],
        "playerSnapshot": session["player_snapshot"],
        "displaySnapshot": session["display_snapshot"],
        "thresholdMm": session["threshold_mm"],
        "trialCount": session["trial_count"],
        "withinThresholdCount": session["within_threshold_count"],
        "accuracy5mm": session["accuracy_5mm"],
        "accuracy10mm": session["accuracy_10mm"],
        "accuracy15mm": session["accuracy_15mm"],
        "trials": [serialize_trial(trial) for trial in trials],
    }


def serialize_trial(trial: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(trial["id"]),
        "sessionId": str(trial["session_id"]),
        "trialIndex": trial["trial_index"],
        "layoutId": trial["layout_id"],
        "distanceBand": trial["distance_band"],
        "pocketId": trial["pocket_id"],
        "cutSide": trial["cut_side"],
        "cueX": trial["cue_x"],
        "cueY": trial["cue_y"],
        "objectX": trial["object_x"],
        "objectY": trial["object_y"],
        "ghostX": trial["ghost_x"],
        "ghostY": trial["ghost_y"],
        "estimateX": trial["estimate_x"],
        "estimateY": trial["estimate_y"],
        "cueObjectDistanceMm": trial["cue_object_distance_mm"],
        "objectPocketDistanceMm": trial["object_pocket_distance_mm"],
        "cutAngleDeg": trial["cut_angle_deg"],
        "positionErrorMm": trial["position_error_mm"],
        "radialErrorMm": trial["radial_error_mm"],
        "tangentialErrorMm": trial["tangential_error_mm"],
        "directionErrorDeg": trial["direction_error_deg"],
        "aimDirectionErrorDeg": trial["aim_direction_error_deg"],
        "thicknessKind": trial["thickness_kind"],
        "thicknessDelta": trial["thickness_delta"],
        "withinThreshold": trial["within_threshold"],
        "elapsedMs": trial["elapsed_ms"],
        "addressEyeHeightMm": trial["address_eye_height_mm"],
        "addressEyeX": trial["address_eye_x"],
        "addressEyeY": trial["address_eye_y"],
        "addressEyeZ": trial["address_eye_z"],
    }


def sessions_match(stored: dict[str, Any], payload: TrainingSessionIn) -> bool:
    comparable = payload.model_dump(mode="json")
    return (
        stored["mode"] == comparable["mode"]
        and stored["trialCount"] == comparable["trialCount"]
        and stored["withinThresholdCount"] == comparable["withinThresholdCount"]
        and abs(stored["accuracy10mm"] - comparable["accuracy10mm"]) <= 1e-6
        and len(stored["trials"]) == len(comparable["trials"])
    )


@app.exception_handler(ValueError)
def value_error_handler(_request: Any, exc: ValueError) -> JSONResponse:
    return JSONResponse(status_code=422, content={"detail": str(exc)})
