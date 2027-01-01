from __future__ import annotations

from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from chinese_8_ball_api.db import connect, ensure_schema, load_local_env
from chinese_8_ball_api.main import app


@pytest.fixture(scope="module")
def client() -> TestClient:
    load_local_env()
    ensure_schema()
    with TestClient(app) as test_client:
        yield test_client


def trial_payload(session_id: str, index: int, error_mm: float) -> dict:
    return {
        "id": str(uuid4()),
        "sessionId": session_id,
        "trialIndex": index,
        "layoutId": f"blind-{index}",
        "distanceBand": "near" if index < 3 else "mid" if index < 7 else "far",
        "pocketId": "top-right",
        "cutSide": "left" if index < 5 else "right",
        "cueX": -100.0,
        "cueY": -40.0,
        "objectX": 200.0,
        "objectY": 80.0,
        "ghostX": 150.0,
        "ghostY": 60.0,
        "estimateX": 150.0 + error_mm,
        "estimateY": 60.0,
        "cueObjectDistanceMm": 400.0,
        "objectPocketDistanceMm": 800.0,
        "cutAngleDeg": 18.0,
        "positionErrorMm": error_mm,
        "radialErrorMm": 1.0,
        "tangentialErrorMm": -0.5,
        "directionErrorDeg": 2.0,
        "aimDirectionErrorDeg": 1.5,
        "thicknessKind": "hit",
        "thicknessDelta": 0.02,
        "withinThreshold": error_mm <= 10,
        "elapsedMs": 1200,
        "addressEyeHeightMm": 1582.0,
        "addressEyeX": -800.0,
        "addressEyeY": -200.0,
        "addressEyeZ": 1582.0,
    }


def session_payload(session_id: str, errors: list[float]) -> dict:
    trials = [trial_payload(session_id, index, error) for index, error in enumerate(errors)]
    within5 = sum(1 for error in errors if error <= 5)
    within10 = sum(1 for error in errors if error <= 10)
    within15 = sum(1 for error in errors if error <= 15)
    count = len(errors)
    return {
        "id": session_id,
        "mode": "blind_test",
        "schemaVersion": "1.0.0",
        "geometryVersion": "0.1.0",
        "randomSeed": 17,
        "tableSnapshot": {"lengthMm": 2540, "widthMm": 1260, "ballDiameterMm": 57.15},
        "playerSnapshot": {"eyeHeightMm": 1582},
        "displaySnapshot": {"fovDeg": 50},
        "thresholdMm": 10,
        "trialCount": count,
        "withinThresholdCount": within10,
        "accuracy5mm": within5 / count,
        "accuracy10mm": within10 / count,
        "accuracy15mm": within15 / count,
        "trials": trials,
    }


def test_idempotent_retry_and_readback(client: TestClient) -> None:
    session_id = str(uuid4())
    payload = session_payload(session_id, [4, 8, 12, 3, 9, 11, 6, 20, 7, 2])
    first = client.post("/api/training-sessions", json=payload)
    assert first.status_code == 200
    second = client.post("/api/training-sessions", json=payload)
    assert second.status_code == 200
    stored = client.get(f"/api/training-sessions/{session_id}")
    assert stored.status_code == 200
    body = stored.json()
    assert body["trialCount"] == 10
    assert len(body["trials"]) == 10
    assert body["withinThresholdCount"] == payload["withinThresholdCount"]
    with connect() as connection:
        count = connection.execute(
            "SELECT COUNT(*) AS n FROM training_session WHERE id = %s",
            (session_id,),
        ).fetchone()
        assert count is not None
        assert count["n"] == 1


def test_rejects_wrong_trial_count(client: TestClient) -> None:
    session_id = str(uuid4())
    payload = session_payload(session_id, [4, 8, 12, 3, 9, 11, 6, 20, 7])
    response = client.post("/api/training-sessions", json=payload)
    assert response.status_code == 422


def test_rejects_inconsistent_summary(client: TestClient) -> None:
    session_id = str(uuid4())
    payload = session_payload(session_id, [4, 8, 12, 3, 9, 11, 6, 20, 7, 2])
    payload["withinThresholdCount"] = 1
    response = client.post("/api/training-sessions", json=payload)
    assert response.status_code == 422


def test_practice_append_does_not_change_blind_accuracy(client: TestClient) -> None:
    blind_id = str(uuid4())
    blind = session_payload(blind_id, [4, 8, 12, 3, 9, 11, 6, 20, 7, 2])
    created = client.post("/api/training-sessions", json=blind)
    assert created.status_code == 200
    practice_id = str(uuid4())
    practice = {
        **session_payload(practice_id, [3]),
        "mode": "practice",
        "trialCount": 0,
        "withinThresholdCount": 0,
        "accuracy5mm": 0,
        "accuracy10mm": 0,
        "accuracy15mm": 0,
        "trials": [],
        "randomSeed": None,
    }
    assert client.post("/api/training-sessions", json=practice).status_code == 200
    appended = client.post(
        f"/api/training-sessions/{practice_id}/trials",
        json=trial_payload(practice_id, 0, 3),
    )
    assert appended.status_code == 200
    assert appended.json()["trialCount"] == 1
    blind_read = client.get(f"/api/training-sessions/{blind_id}").json()
    assert blind_read["accuracy10mm"] == blind["accuracy10mm"]
    assert blind_read["trialCount"] == 10
