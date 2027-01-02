from __future__ import annotations

from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from chinese_8_ball_api.db import (
    connect,
    ensure_database_exists,
    ensure_schema,
    require_isolated_test_database,
    use_database_url,
)
from chinese_8_ball_api.main import app


@pytest.fixture(scope="module")
def client() -> TestClient:
    test_url = require_isolated_test_database()
    ensure_database_exists(test_url)
    use_database_url(test_url)
    ensure_schema(purge_api_fixtures=False)
    with TestClient(app) as test_client:
        yield test_client
    use_database_url(None)


def trial_payload(session_id: str, index: int, error_mm: float) -> dict:
    return {
        "id": str(uuid4()),
        "sessionId": session_id,
        "trialIndex": index,
        "layoutId": f"test-{index}",
        "distanceBand": "near" if index < 3 else "mid" if index < 7 else "far",
        "pocketId": "top-right",
        "cutSide": "left" if index < 5 else "right",
        "cueX": -120.0,
        "cueY": -50.0,
        "objectX": 210.0,
        "objectY": 70.0,
        "ghostX": 160.0,
        "ghostY": 55.0,
        "estimateX": 160.0 + error_mm,
        "estimateY": 55.0,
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
        "elapsedMs": 1500,
        "addressEyeHeightMm": 1582.0,
        "addressEyeX": -760.0,
        "addressEyeY": -180.0,
        "addressEyeZ": 1582.0,
        "startedAt": "2027-01-01T12:00:00+00:00",
        "confirmedAt": "2027-01-01T12:00:02+00:00",
        "firstEstimateX": 161.0,
        "firstEstimateY": 55.0,
        "firstPlacedAt": "2027-01-01T12:00:01+00:00",
        "nudgeCount": 2,
        "placementCount": 1,
        "observeMs": 800,
        "addressMs": 700,
        "minEyeHeightMm": 1400.0,
        "crouchMs": 200,
        "yawSpanDeg": 35.0,
        "addressCount": 1,
        "confirmLookHeadingDeg": 12.0,
        "confirmLookPitchDeg": -18.0,
        "viewportWidth": 1280,
        "viewportHeight": 720,
        "markerStyle": "practice-ghost",
        "seenBefore": False,
        "drawSeed": 42,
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
        "schemaVersion": "1.1.0",
        "geometryVersion": "0.2.0",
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
        "source": "automation",
        "trials": trials,
    }


def practice_session_payload(session_id: str) -> dict:
    return {
        "id": session_id,
        "mode": "practice",
        "schemaVersion": "1.1.0",
        "geometryVersion": "0.2.0",
        "randomSeed": 99,
        "tableSnapshot": {"lengthMm": 2540, "widthMm": 1260, "ballDiameterMm": 57.15},
        "playerSnapshot": {"eyeHeightMm": 1582},
        "displaySnapshot": {"fovDeg": 50},
        "thresholdMm": 10,
        "trialCount": 0,
        "withinThresholdCount": None,
        "accuracy5mm": None,
        "accuracy10mm": None,
        "accuracy15mm": None,
        "source": "automation",
        "trials": [],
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
    assert body["source"] == "automation"
    assert body["trials"][0]["startedAt"] is not None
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
    practice = practice_session_payload(practice_id)
    assert client.post("/api/training-sessions", json=practice).status_code == 200
    appended = client.post(
        f"/api/training-sessions/{practice_id}/trials",
        json=trial_payload(practice_id, 0, 3),
    )
    assert appended.status_code == 200
    body = appended.json()
    assert body["trialCount"] == 1
    assert body["accuracy10mm"] is None
    assert body["withinThresholdCount"] is None
    retry = client.post(
        f"/api/training-sessions/{practice_id}/trials",
        json=body["trials"][0],
    )
    assert retry.status_code == 200
    conflict = trial_payload(practice_id, 0, 9)
    conflict["id"] = body["trials"][0]["id"]
    rejected = client.post(
        f"/api/training-sessions/{practice_id}/trials",
        json=conflict,
    )
    assert rejected.status_code == 409
    blind_read = client.get(f"/api/training-sessions/{blind_id}").json()
    assert blind_read["accuracy10mm"] == blind["accuracy10mm"]
    assert blind_read["trialCount"] == 10


def test_ablation_sessions_accept_appended_trials(client: TestClient) -> None:
    for mode in ("radial_training", "angular_training"):
        session_id = str(uuid4())
        payload = practice_session_payload(session_id)
        payload["mode"] = mode
        created = client.post("/api/training-sessions", json=payload)
        assert created.status_code == 200
        appended = client.post(
            f"/api/training-sessions/{session_id}/trials",
            json=trial_payload(session_id, 0, 3),
        )
        assert appended.status_code == 200
        body = appended.json()
        assert body["mode"] == mode
        assert body["trialCount"] == 1
        assert body["accuracy10mm"] is None


def test_accepts_legacy_schema_without_new_fields(client: TestClient) -> None:
    session_id = str(uuid4())
    payload = session_payload(session_id, [4, 8, 12, 3, 9, 11, 6, 20, 7, 2])
    payload["schemaVersion"] = "1.0.0"
    payload["geometryVersion"] = "0.1.0"
    payload.pop("source")
    for trial in payload["trials"]:
        for field in (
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
        ):
            trial.pop(field)
    response = client.post("/api/training-sessions", json=payload)
    assert response.status_code == 200
    stored = response.json()
    assert stored["schemaVersion"] == "1.0.0"
    assert stored["trials"][0]["startedAt"] is None
