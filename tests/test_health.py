import asyncio

import httpx
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import Settings
from app.main import create_app


def get(app: object, path: str) -> httpx.Response:
    async def request() -> httpx.Response:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://test",
        ) as client:
            return await client.get(path)

    return asyncio.run(request())


def test_liveness_does_not_depend_on_database() -> None:
    app = create_app(
        Settings(_env_file=None),
        database_probe=lambda: (_ for _ in ()).throw(SQLAlchemyError("database down")),
    )

    response = get(app, "/health/live")

    assert response.status_code == 200
    assert response.json() == {"status": "alive"}


def test_readiness_returns_success_when_database_probe_succeeds() -> None:
    app = create_app(Settings(_env_file=None), database_probe=lambda: None)

    response = get(app, "/health/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ready", "database": "available"}


def test_readiness_returns_503_when_database_probe_fails() -> None:
    def failed_probe() -> None:
        raise SQLAlchemyError("database unavailable")

    app = create_app(Settings(_env_file=None), database_probe=failed_probe)

    response = get(app, "/health/ready")

    assert response.status_code == 503
    assert response.json()["detail"] == {
        "status": "not_ready",
        "dependency": "database",
    }
