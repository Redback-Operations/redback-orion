from dotenv import load_dotenv

load_dotenv(".env.example")

import asyncio
import logging
import os
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.routes import health, test, players, crowd, auth, upload, jobs, analytics
from app.database import engine, SessionLocal
from app.services.job_manager import recover_interrupted_jobs, process_retry
from app.models import Base
from app import config
from contextlib import asynccontextmanager

logging.basicConfig(
    level=config.LOG_LEVEL,
    format="%(asctime)s - %(levelname)s - %(name)s - %(message)s"
)
logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    if os.getenv("TESTING") != "true":
        if not getattr(app.state, "db_initialized", False):
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            app.state.db_initialized = True
            logger.info("Database tables created/verified")
        
        # Resume (or fail) jobs that were cut off by a restart.
        app.state.recovery_tasks = []
        try:
            db = SessionLocal()
            try:
                job_ids = recover_interrupted_jobs(db)
            finally:
                db.close()

            for job_id in job_ids:
                # Keep a reference so the task isn't garbage-collected.
                app.state.recovery_tasks.append(
                    asyncio.create_task(process_retry(job_id))
                )

            if job_ids:
                logger.info(f"Resumed {len(job_ids)} interrupted job(s)")
        except Exception as error:
            # Recovery must never stop the server from starting.
            logger.error(f"Startup job recovery failed: {error}")
            
    else:
        logger.info("TESTING=true, skipping database table creation")

    yield

app = FastAPI(
    title="Project Orion Backend API",
    description="API for player tracking and crowd monitoring",
    version="1.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:8080"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Unhandled error: {str(exc)}")
    return JSONResponse(
        status_code=500,
        content={
            "message": "Internal Server Error",
            "details": str(exc) if config.DEBUG else "Something went wrong"
        },
    )


@app.get("/")
def read_root():
    logger.info("Root endpoint hit")
    return {
        "status": "success",
        "message": "Backend is running!"
    }


app.include_router(health.router)
app.include_router(auth.router, prefix="/auth", tags=["Auth"])
app.include_router(upload.router, tags=["Upload"])
app.include_router(jobs.router, tags=["Jobs"])
app.include_router(test.router)
app.include_router(players.router)
app.include_router(crowd.router)
app.include_router(analytics.router)