"""Placeholder stages for synchronized multi-camera analysis."""

PIPELINE_STAGES: tuple[str, ...] = (
    "ingest",
    "sync",
    "calibrate",
    "detect_track",
    "reconstruct",
    "report",
)


def describe_pipeline() -> tuple[str, ...]:
    """Return the reserved pipeline stages without running any analysis."""
    return PIPELINE_STAGES
