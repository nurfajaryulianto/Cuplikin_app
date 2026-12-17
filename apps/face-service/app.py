from fastapi import FastAPI

app = FastAPI(title="Cuplikin Face Service")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "face-service"}
