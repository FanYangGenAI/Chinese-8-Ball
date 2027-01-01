from __future__ import annotations

from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

SCHEMA_VERSION = "1.0.0"
THRESHOLD_MM = 10.0


class TrainingTrialIn(BaseModel):
    id: UUID
    sessionId: UUID
    trialIndex: int = Field(ge=0)
    layoutId: str
    distanceBand: Literal["near", "mid", "far", "custom", "preset"]
    pocketId: Literal[
        "top-right",
        "top-left",
        "bottom-right",
        "bottom-left",
        "top-side",
        "bottom-side",
    ]
    cutSide: Literal["left", "right", "straight"]
    cueX: float
    cueY: float
    objectX: float
    objectY: float
    ghostX: float
    ghostY: float
    estimateX: float
    estimateY: float
    cueObjectDistanceMm: float
    objectPocketDistanceMm: float
    cutAngleDeg: float
    positionErrorMm: float
    radialErrorMm: float
    tangentialErrorMm: float
    directionErrorDeg: float | None
    aimDirectionErrorDeg: float | None
    thicknessKind: str
    thicknessDelta: float | None
    withinThreshold: bool
    elapsedMs: int = Field(ge=0)
    addressEyeHeightMm: float
    addressEyeX: float
    addressEyeY: float
    addressEyeZ: float


class TrainingSessionIn(BaseModel):
    id: UUID
    mode: Literal["practice", "blind_test"]
    schemaVersion: str
    geometryVersion: str
    randomSeed: int | None
    tableSnapshot: dict[str, Any]
    playerSnapshot: dict[str, Any]
    displaySnapshot: dict[str, Any]
    thresholdMm: float = Field(gt=0)
    trialCount: int = Field(ge=0)
    withinThresholdCount: int = Field(ge=0)
    accuracy5mm: float = Field(ge=0, le=1)
    accuracy10mm: float = Field(ge=0, le=1)
    accuracy15mm: float = Field(ge=0, le=1)
    trials: list[TrainingTrialIn]

    @field_validator("schemaVersion")
    @classmethod
    def schema_version_supported(cls, value: str) -> str:
        if value != SCHEMA_VERSION:
            raise ValueError("unsupported schemaVersion")
        return value

    @model_validator(mode="after")
    def validate_consistency(self) -> TrainingSessionIn:
        if self.trialCount != len(self.trials):
            raise ValueError("trialCount does not match trials length")
        if self.mode == "blind_test" and self.trialCount != 10:
            raise ValueError("blind_test requires 10 trials")
        if any(trial.sessionId != self.id for trial in self.trials):
            raise ValueError("trial sessionId must match session id")
        indexes = [trial.trialIndex for trial in self.trials]
        if sorted(indexes) != list(range(self.trialCount)):
            raise ValueError("trialIndex values must be 0..trialCount-1")
        within5 = sum(1 for trial in self.trials if trial.positionErrorMm <= 5)
        within10 = sum(1 for trial in self.trials if trial.positionErrorMm <= 10)
        within15 = sum(1 for trial in self.trials if trial.positionErrorMm <= 15)
        if self.withinThresholdCount != within10:
            raise ValueError("withinThresholdCount does not match 10 mm results")
        if self.trialCount == 0:
            expected = (0.0, 0.0, 0.0)
        else:
            expected = (
                within5 / self.trialCount,
                within10 / self.trialCount,
                within15 / self.trialCount,
            )
        actual = (self.accuracy5mm, self.accuracy10mm, self.accuracy15mm)
        if any(abs(left - right) > 1e-6 for left, right in zip(actual, expected, strict=True)):
            raise ValueError("accuracy values do not match trial results")
        mismatched = any(
            trial.withinThreshold != (trial.positionErrorMm <= self.thresholdMm)
            for trial in self.trials
        )
        if mismatched:
            raise ValueError("withinThreshold does not match thresholdMm")
        return self
