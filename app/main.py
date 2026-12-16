import logging
from collections.abc import Callable

from fastapi import FastAPI, HTTPException
from sqlalchemy import Engine
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import Settings, get_settings
from app.core.database import check_database_connection, create_database_engine

logger = logging.getLogger(__name__)


def create_app(
    settings: Settings | None = None,
    *,
    database_probe: Callable[[], None] | None = None,
) -> FastAPI:
    app_settings = settings or get_settings()
    engine: Engine | None = None

    if database_probe is None:
        engine = create_database_engine(app_settings.database_url.get_secret_value())

        def probe() -> None:
            assert engine is not None
            check_database_connection(engine)

    else:
        probe = database_probe

    application = FastAPI(
        title="Groww Algo Trading API",
        version="0.1.0",
        description="Milestone 1 foundation; no trading or order-submission routes are enabled.",
    )

    @application.get("/health/live", tags=["health"])
    def liveness() -> dict[str, str]:
        return {"status": "alive"}

    @application.get("/health/ready", tags=["health"])
    def readiness() -> dict[str, str]:
        try:
            probe()
        except SQLAlchemyError as exc:
            logger.warning("Database readiness probe failed: %s", type(exc).__name__)
            raise HTTPException(
                status_code=503,
                detail={"status": "not_ready", "dependency": "database"},
            ) from exc
        return {"status": "ready", "database": "available"}

    return application


app = create_app()
