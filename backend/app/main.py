import logging
import logging.config
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.core.config import get_settings
from app.core.database import Base, engine
from app.models import Execution, ExecutionStep, Task, TaskVersion  # noqa: F401  (register models)
from app.clients.playwright_controller import DATA_ROOT
from app.routers import executions, planner, tasks

LOGGING_CONFIG = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "detailed": {
            "format": "%(asctime)s [%(levelname)s] %(name)s - %(message)s",
            "datefmt": "%Y-%m-%d %H:%M:%S",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "detailed",
            "stream": "ext://sys.stdout",
        },
    },
    "loggers": {
        "app": {"level": "DEBUG", "handlers": ["console"], "propagate": False},
        "uvicorn.access": {"level": "INFO", "handlers": ["console"], "propagate": False},
    },
    "root": {"level": "WARNING", "handlers": ["console"]},
}

logging.config.dictConfig(LOGGING_CONFIG)
logger = logging.getLogger("app.main")


@asynccontextmanager
async def lifespan(app: FastAPI):  # noqa: ARG001
    settings = get_settings()
    logger.info(
        "서버 시작 — region=%s model=%s",
        settings.aws_region,
        settings.bedrock_model_id,
    )
    Base.metadata.create_all(bind=engine)
    # Add columns that may be missing from older DB schemas (idempotent)
    with engine.connect() as conn:
        conn.execute(
            __import__("sqlalchemy").text(
                "ALTER TABLE executions ADD COLUMN IF NOT EXISTS mode VARCHAR(32) DEFAULT 'browser'"
            )
        )
        conn.commit()
    yield
    logger.info("서버 종료")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Computer Use Claude API", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[settings.frontend_origin],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(tasks.router, prefix="/api")
    app.include_router(executions.router, prefix="/api")
    app.include_router(planner.router, prefix="/api")
    app.mount("/files", StaticFiles(directory=str(DATA_ROOT)), name="files")

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.get("/api/config")
    def get_public_config():
        return {
            "bedrock_enabled": bool(settings.aws_access_key_id and settings.aws_secret_access_key),
        }

    return app


app = create_app()  
