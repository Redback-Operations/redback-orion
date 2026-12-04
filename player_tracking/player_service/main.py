import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))

from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

import config
from routes import tracking, path_trajectory, jersey_color, tackle, formation, analyse


@asynccontextmanager
async def lifespan(app):
    # Fetch the model at startup so the first upload doesn't wait for it.
    # If it fails, the service still starts and /tracking explains the problem.
    try:
        config.ensure_model()
    except config.DownloadError as e:
        print(f"Warning: tracking model not downloaded yet.\n{e}")
    yield


app = FastAPI(
    title="AFL Player Tracking Service",
    description="Microservice for AFL player tracking, jersey colour, tackle detection and formation analysis",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(tracking.router,        tags=["Tracking"])
app.include_router(path_trajectory.router, tags=["Path Trajectory"])
app.include_router(jersey_color.router,    tags=["Jersey Colour"])
app.include_router(tackle.router,          tags=["Tackle Detection"])
app.include_router(formation.router,       tags=["Formation Analysis"])
app.include_router(analyse.router,         tags=["Analyse (all stages)"])


@app.get("/outputs/{path:path}")
async def download(path: str):
    # Any depth, since /analyse writes into subfolders (teams/, movement/, heatmaps/).
    outputs = config.OUTPUTS_DIR.resolve()
    file_path = (outputs / path).resolve()
    if not file_path.is_relative_to(outputs) or not file_path.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(str(file_path))


@app.get("/")
def root():
    return {
        "status": "running",
        "service": "AFL Player Tracking Service",
        "port": 8080,
        "endpoints": [
            "POST /tracking",
            "POST /path_trajectory",
            "POST /jersey_color",
            "POST /tackle",
            "POST /formation",
            "POST /analyse",
            "GET /analyse/{job_id}",
        ]
    }


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8001)
