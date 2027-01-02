from __future__ import annotations

from datetime import datetime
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

TRIAL_COMPARE_FIELDS = (
    "trialIndex",
    "layoutId",
    "distanceBand",
    "pocketId",
    "cutSide",
    "cueX",
    "cueY",
    "objectX",
    "objectY",
    "ghostX",
    "ghostY",
    "estimateX",
    "estimateY",
    "cueObjectDistanceMm",
    "objectPocketDistanceMm",
    "cutAngleDeg",
    "positionErrorMm",
    "radialErrorMm",
    "tangentialErrorMm",
    "directionErrorDeg",
    "aimDirectionErrorDeg",
    "thicknessKind",
    "thicknessDelta",
    "withinThreshold",
    "elapsedMs",
    "addressEyeHeightMm",
    "addressEyeX",
    "addressEyeY",
    "addressEyeZ",
    "startedAt",
    "confirmedAt",
    "firstEstimateX",
    "firstEstimateY",
    "firstPlacedAt",
    "nudgeCount",
    "placementCount",
    "observeMs",
    "addressMs",
    "minEyeHeightMm",
    "crouchMs",
    "yawSpanDeg",
    "addressCount",
    "confirmLookHeadingDeg",
    "confirmLookPitchDeg",
    "viewportWidth",
    "viewportHeight",
    "markerStyle",
    "seenBefore",
    "drawSeed",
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
        if session["mode"] not in {"practice", "radial_training", "angular_training"}:
            raise HTTPException(
                status_code=400,
                detail="only open training sessions accept appended trials",
            )
        existing = connection.execute(
            """
            SELECT id FROM training_trial
            WHERE id = %s OR (session_id = %s AND trial_index = %s)
            """,
            (str(trial.id), str(session_id), trial.trialIndex),
        ).fetchone()
        if existing:
            stored_trial = read_trial(connection, existing["id"])
            if stored_trial is None:
                raise HTTPException(status_code=500, detail="stored trial missing")
            if not trials_match(stored_trial, trial):
                raise HTTPException(
                    status_code=409,
                    detail="trial index already exists with different content",
                )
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
          trial_count, within_threshold_count, accuracy_5mm, accuracy_10mm, accuracy_15mm,
          source
        ) VALUES (
          %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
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
            payload.source,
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
          address_eye_x, address_eye_y, address_eye_z,
          started_at, confirmed_at, first_estimate_x, first_estimate_y, first_placed_at,
          nudge_count, placement_count, observe_ms, address_ms, min_eye_height_mm,
          crouch_ms, yaw_span_deg, address_count, confirm_look_heading_deg,
          confirm_look_pitch_deg, viewport_width, viewport_height, marker_style,
          seen_before, draw_seed
        ) VALUES (
          %s, %s, %s, %s, %s, %s, %s,
          %s, %s, %s, %s, %s, %s, %s, %s,
          %s, %s, %s,
          %s, %s, %s,
          %s, %s, %s, %s,
          %s, %s, %s,
          %s, %s, %s,
          %s, %s, %s, %s, %s,
          %s, %s, %s, %s, %s,
          %s, %s, %s, %s,
          %s, %s, %s, %s,
          %s, %s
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
            trial.startedAt,
            trial.confirmedAt,
            trial.firstEstimateX,
            trial.firstEstimateY,
            trial.firstPlacedAt,
            trial.nudgeCount,
            trial.placementCount,
            trial.observeMs,
            trial.addressMs,
            trial.minEyeHeightMm,
            trial.crouchMs,
            trial.yawSpanDeg,
            trial.addressCount,
            trial.confirmLookHeadingDeg,
            trial.confirmLookPitchDeg,
            trial.viewportWidth,
            trial.viewportHeight,
            trial.markerStyle,
            trial.seenBefore,
            trial.drawSeed,
        ),
    )


def refresh_practice_totals(connection: Any, session_id: UUID) -> None:
    rows = connection.execute(
        "SELECT COUNT(*) AS n FROM training_trial WHERE session_id = %s",
        (str(session_id),),
    ).fetchone()
    trial_count = 0 if rows is None else int(rows["n"])
    connection.execute(
        """
        UPDATE training_session
        SET trial_count = %s,
            within_threshold_count = NULL,
            accuracy_5mm = NULL,
            accuracy_10mm = NULL,
            accuracy_15mm = NULL
        WHERE id = %s
        """,
        (trial_count, str(session_id)),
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
        "source": session["source"],
        "trials": [serialize_trial(trial) for trial in trials],
    }


def read_trial(connection: Any, trial_id: UUID) -> dict[str, Any] | None:
    trial = connection.execute(
        "SELECT * FROM training_trial WHERE id = %s",
        (str(trial_id),),
    ).fetchone()
    if trial is None:
        return None
    return serialize_trial(trial)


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
        "startedAt": isoformat(trial.get("started_at")),
        "confirmedAt": isoformat(trial.get("confirmed_at")),
        "firstEstimateX": trial.get("first_estimate_x"),
        "firstEstimateY": trial.get("first_estimate_y"),
        "firstPlacedAt": isoformat(trial.get("first_placed_at")),
        "nudgeCount": trial.get("nudge_count"),
        "placementCount": trial.get("placement_count"),
        "observeMs": trial.get("observe_ms"),
        "addressMs": trial.get("address_ms"),
        "minEyeHeightMm": trial.get("min_eye_height_mm"),
        "crouchMs": trial.get("crouch_ms"),
        "yawSpanDeg": trial.get("yaw_span_deg"),
        "addressCount": trial.get("address_count"),
        "confirmLookHeadingDeg": trial.get("confirm_look_heading_deg"),
        "confirmLookPitchDeg": trial.get("confirm_look_pitch_deg"),
        "viewportWidth": trial.get("viewport_width"),
        "viewportHeight": trial.get("viewport_height"),
        "markerStyle": trial.get("marker_style"),
        "seenBefore": trial.get("seen_before"),
        "drawSeed": trial.get("draw_seed"),
    }


def isoformat(value: datetime | None) -> str | None:
    if value is None:
        return None
    return value.isoformat()


def sessions_match(stored: dict[str, Any], payload: TrainingSessionIn) -> bool:
    comparable = payload.model_dump(mode="json")
    stored_accuracy = stored["accuracy10mm"]
    payload_accuracy = comparable["accuracy10mm"]
    accuracy_matches = (
        (stored_accuracy is None and payload_accuracy is None)
        or (
            stored_accuracy is not None
            and payload_accuracy is not None
            and abs(stored_accuracy - payload_accuracy) <= 1e-6
        )
    )
    return (
        stored["mode"] == comparable["mode"]
        and stored["trialCount"] == comparable["trialCount"]
        and stored["withinThresholdCount"] == comparable["withinThresholdCount"]
        and accuracy_matches
        and stored.get("source", "user") == comparable.get("source", "user")
        and len(stored["trials"]) == len(comparable["trials"])
    )


def trials_match(stored: dict[str, Any], trial: TrainingTrialIn) -> bool:
    incoming = trial.model_dump(mode="json")
    if stored["id"] != incoming["id"] or stored["sessionId"] != incoming["sessionId"]:
        return False
    for field in TRIAL_COMPARE_FIELDS:
        if not values_match(stored.get(field), incoming.get(field)):
            return False
    return True


def values_match(left: Any, right: Any) -> bool:
    if left is None or right is None:
        return left is None and right is None
    if isinstance(left, bool) or isinstance(right, bool):
        return left is right
    if isinstance(left, (int, float)) and isinstance(right, (int, float)):
        return abs(float(left) - float(right)) <= 1e-6
    left_time = parse_time(left)
    right_time = parse_time(right)
    if left_time is not None and right_time is not None:
        return left_time == right_time
    return str(left) == str(right)


def parse_time(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        return value
    if not isinstance(value, str):
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


@app.exception_handler(ValueError)
def value_error_handler(_request: Any, exc: ValueError) -> JSONResponse:
    return JSONResponse(status_code=422, content={"detail": str(exc)})
