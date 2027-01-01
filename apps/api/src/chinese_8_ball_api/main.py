from fastapi import FastAPI

app = FastAPI(
    title="Chinese 8-Ball API",
    version="0.1.0",
    description="Skeleton API for session upload and analysis orchestration.",
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
