"""Tests for the zero-dependency Admin Portal static assets and PUT /strategies API."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

import httpx

from app.core.config import Settings
from app.main import create_app


def test_admin_portal_static_assets_served() -> None:
    app = create_app(Settings(_env_file=None), database_probe=lambda: None)

    async def fetch_assets() -> tuple[httpx.Response, httpx.Response, httpx.Response]:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://test",
            follow_redirects=True,
        ) as client:
            r_html = await client.get("/admin")
            r_css = await client.get("/admin/styles.css")
            r_js = await client.get("/admin/app.js")
            return r_html, r_css, r_js

    r_html, r_css, r_js = asyncio.run(fetch_assets())
    assert r_html.status_code == 200
    assert "Groww Algo — Admin Portal" in r_html.text
    assert r_css.status_code == 200
    assert "--bg-canvas" in r_css.text
    assert r_js.status_code == 200
    assert "StorageAdapter" in r_js.text


def test_put_strategies_persists_and_validates(tmp_path: Path) -> None:
    cfg_file = tmp_path / "strategies.json"
    cfg_file.write_text(
        json.dumps(
            {
                "strategies": [
                    {
                        "id": "orb_nifty",
                        "strategy": "orb",
                        "enabled": True,
                        "index": "NIFTY",
                        "lots": 1,
                        "params": {},
                    }
                ]
            }
        ),
        encoding="utf-8",
    )
    app = create_app(
        Settings(
            _env_file=None,
            strategies_config_file=str(cfg_file),
            data_dir=str(tmp_path / "data"),
        ),
        database_probe=lambda: None,
    )

    valid_payload = {
        "strategies": [
            {
                "id": "orb_nifty",
                "strategy": "orb",
                "enabled": True,
                "index": "NIFTY",
                "lots": 2,
                "params": {"window_minutes": 15, "daily_max_loss": -2500.0},
            },
            {
                "id": "orb_banknifty",
                "strategy": "orb",
                "enabled": True,
                "index": "BANKNIFTY",
                "lots": 1,
                "params": {"sl_mode": "midpoint"},
            },
        ]
    }
    bad_payload = {
        "strategies": [
            {"id": "dup", "strategy": "orb", "index": "NIFTY"},
            {"id": "dup", "strategy": "orb", "index": "BANKNIFTY"},
        ]
    }

    async def exercise() -> tuple[httpx.Response, httpx.Response, httpx.Response]:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://test",
        ) as client:
            r_put = await client.put("/strategies", json=valid_payload)
            r_get = await client.get("/strategies")
            r_bad = await client.put("/strategies", json=bad_payload)
            return r_put, r_get, r_bad

    r_put, r_get, r_bad = asyncio.run(exercise())
    assert r_put.status_code == 200
    assert [s["id"] for s in r_put.json()["strategies"]] == ["orb_nifty", "orb_banknifty"]
    assert r_get.json()["strategies"][0]["lots"] == 2
    assert json.loads(cfg_file.read_text(encoding="utf-8"))["strategies"][1]["index"] == "BANKNIFTY"

    assert r_bad.status_code == 422
    assert "Duplicate strategy id" in r_bad.json()["detail"]
