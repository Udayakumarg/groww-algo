# Groww Algo Trading — Milestone 1

This repository contains the initial application foundation only:

- FastAPI liveness and database-readiness endpoints.
- Pydantic settings loaded from environment variables and the workspace `.env`.
- SQLAlchemy engine and declarative base, with Alembic migration configuration.
- An authentication-only adapter for the installed official `growwapi` SDK.
- Mocked tests. No strategy, order submission, paper broker, or live-trading endpoint is implemented.

## Requirements

- Python 3.11 or newer.
- PostgreSQL for readiness checks and future persistence.
- Groww Trading API access and credentials only if you intend to call the authentication adapter.

The project pins `growwapi` to 1.5.0, the version inspected during this milestone. The official SDK docs show `GrowwAPI.get_access_token(...)`, `GrowwAPI(access_token)`, and `get_user_profile()`. Authentication and network behavior are mocked in tests; no broker request is made by tests or at application startup.

## Local setup (PowerShell)

Create a virtual environment and install the project:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -e ".[dev]"
```

Copy `.env.example` to `.env` only if you do not already have a `.env`; do not overwrite existing credentials. Configure `DATABASE_URL` for your local PostgreSQL instance. The example DSN is a placeholder, not a production credential.

Run the initial database migration and API:

```powershell
alembic upgrade head
uvicorn app.main:app --reload
```

Check `GET /health/live`, `GET /health/ready`, and `/docs`. Liveness reports whether the process responds; readiness checks PostgreSQL and returns HTTP 503 when it is unavailable.

## Groww authentication adapter

Select one flow with `GROWW_AUTH_MODE`:

- `totp`: requires `GROWW_TOTP_TOKEN` and `GROWW_TOTP_SECRET`.
- `api_key`: requires `GROWW_API_KEY` and `GROWW_API_SECRET`.

The API-key flow may require daily approval in Groww Cloud. The TOTP secret is used to generate a current code locally. The adapter does not log or return the access token; the SDK authentication exceptions are allowed to propagate to the caller.

Example (run deliberately from a local Python shell after configuring credentials):

```python
from app.brokers.groww_client import GrowwBrokerClient
from app.core.config import get_settings

broker = GrowwBrokerClient(get_settings())
broker.authenticate()
broker.get_user_profile()
print("Groww authentication succeeded")
```

The profile can contain account identifiers and permissions; handle it as sensitive data and do not print it to shared logs.

## Tests and checks

```powershell
pytest
ruff check .
alembic history
```

Tests use fake token providers and fake broker clients. They do not authenticate with Groww, place orders, or require production credentials.

## Security and scope

- Keep `.env` local; `.gitignore` excludes it. Never commit or log API keys, TOTP secrets, access tokens, or database passwords.
- `ENABLE_LIVE_ORDERS` defaults to `false` and is not connected to any execution path in this milestone.
- No live order endpoint or strategy startup behavior exists yet.
- The initial Alembic revision is intentionally empty: no trading-domain schema is introduced in Milestone 1.

Official references:

- [Groww Python SDK](https://groww.in/trade-api/docs/python-sdk)
- [Authentication and getting started](https://groww.in/trade-api/docs/python-sdk#step-3-authentication)
- [User profile API](https://groww.in/trade-api/docs/python-sdk/user)
