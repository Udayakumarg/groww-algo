"""Tests for strike selection, paper guard, state recovery, simulator, and /strategies API."""

from __future__ import annotations

import asyncio
from datetime import date
from pathlib import Path
from typing import Any

import httpx

from app.brokers.groww_client import (
    GrowwBrokerClient,
    OptionContract,
    select_option_contract_from_records,
)
from app.core.config import Settings
from app.main import create_app
from app.services.strategy_manager import simulate_strategies
from app.strategies.base import StrategyInstanceConfig
from app.strategies.orb.engine import OpeningRange, ORBState
from app.strategies.orb.runner import ORBStateStore, run_orb_simulation


def _sample_instruments() -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for expiry in ("2026-12-10", "2026-12-22", "2026-12-29"):
        for strike in (24050, 24100, 24150, 24200, 24250):
            for opt_type in ("CE", "PE"):
                rows.append(
                    {
                        "exchange": "NSE",
                        "segment": "FNO",
                        "underlying_symbol": "NIFTY",
                        "instrument_type": opt_type,
                        "expiry_date": expiry,
                        "strike_price": strike,
                        "lot_size": 65,
                        "trading_symbol": f"NIFTY_{expiry}_{strike}{opt_type}",
                        "groww_symbol": f"NSE-NIFTY-{expiry}-{strike}-{opt_type}",
                    }
                )
    return rows


def test_select_atm_and_1_step_itm_option_contracts() -> None:
    records = _sample_instruments()

    atm_ce = select_option_contract_from_records(
        records,
        underlying="NIFTY",
        spot_price=24142.0,
        option_type="CE",
        as_of_date=date(2026, 12, 16),
        strike_offset=0,
    )
    assert atm_ce.expiry_date == "2026-12-22"
    assert atm_ce.strike_price == 24150.0
    assert atm_ce.lot_size == 65

    itm_ce = select_option_contract_from_records(
        records,
        underlying="NIFTY",
        spot_price=24142.0,
        option_type="CE",
        as_of_date=date(2026, 12, 16),
        strike_offset=1,
    )
    assert itm_ce.strike_price == 24100.0

    itm_pe = select_option_contract_from_records(
        records,
        underlying="NIFTY",
        spot_price=24142.0,
        option_type="PE",
        as_of_date=date(2026, 12, 16),
        strike_offset=1,
    )
    assert itm_pe.strike_price == 24200.0


def test_paper_mode_never_calls_live_sdk_place_order() -> None:
    class GuardClient:
        def __init__(self, _token: str) -> None:
            self.place_order_called = False

        def get_user_profile(self) -> dict[str, Any]:
            return {}

        def place_order(self, **_kwargs: Any) -> dict[str, Any]:
            self.place_order_called = True
            raise AssertionError("place_order must NOT be called when enable_live_orders=False")

    settings = Settings(_env_file=None, enable_live_orders=False)
    broker = GrowwBrokerClient(settings, client_factory=GuardClient)
    contract = OptionContract(
        trading_symbol="NIFTY26D2224150CE",
        groww_symbol="NSE-NIFTY-22Dec26-24150-CE",
        exchange="NSE",
        segment="FNO",
        underlying_symbol="NIFTY",
        expiry_date="2026-12-22",
        strike_price=24150.0,
        option_type="CE",
        lot_size=65,
    )

    resp = broker.place_option_order(
        contract=contract,
        transaction_type="BUY",
        quantity=65,
        reference_price=150.0,
        reason="TEST_PAPER",
    )
    assert resp["paper"] is True
    assert resp["order_id"].startswith("PAPER-")


def test_state_store_isolation_and_daily_rollover(tmp_path: Path) -> None:
    store = ORBStateStore(tmp_path / "orb_nifty_state.json")
    state = ORBState(
        strategy_id="orb_nifty",
        trading_date="2026-12-16",
        underlying="NIFTY",
        trades_today=1,
        long_trades_today=1,
        opening_range=OpeningRange(
            high=24120.0,
            low=24020.0,
            midpoint=24070.0,
            width=100.0,
            width_pct=0.415,
            avg_volume=1000.0,
            candle_count=3,
            computed_at="2026-12-16T09:30:00+05:30",
        ),
    )
    store.save(state)

    recovered = store.load(strategy_id="orb_nifty", trading_date="2026-12-16", underlying="NIFTY")
    assert recovered.trades_today == 1
    assert recovered.opening_range is not None and recovered.opening_range.high == 24120.0

    rolled = store.load(strategy_id="orb_nifty", trading_date="2026-12-17", underlying="NIFTY")
    assert rolled.trades_today == 0
    assert rolled.opening_range is None


def test_full_day_nifty_and_banknifty_simulations() -> None:
    settings = Settings(_env_file=None)

    nifty_entry = StrategyInstanceConfig(
        id="orb_nifty",
        strategy="orb",
        enabled=True,
        index="NIFTY",
        lots=2,
    )
    nifty_res = run_orb_simulation(nifty_entry, settings)
    assert nifty_res["mode"] == "PAPER_SIMULATION"
    assert nifty_res["strategy_id"] == "orb_nifty"
    assert nifty_res["trades_today"] == 2
    assert nifty_res["trade_history"][0]["quantity"] == 130  # 2 lots * 65
    assert nifty_res["trade_history"][0]["option_type"] == "CE"
    assert nifty_res["trade_history"][0]["exit_reason"] == "TARGET_1TO2_HIT"
    assert nifty_res["trade_history"][1]["option_type"] == "PE"
    assert "1515_IST" in nifty_res["trade_history"][1]["exit_reason"]

    bn_entry = StrategyInstanceConfig(
        id="orb_banknifty",
        strategy="orb",
        enabled=True,
        index="BANKNIFTY",
        lots=1,
    )
    bn_res = run_orb_simulation(bn_entry, settings)
    assert bn_res["index"] == "BANKNIFTY"
    assert bn_res["trades_today"] == 2
    assert bn_res["trade_history"][0]["quantity"] == 30  # 1 lot * 30
    assert bn_res["trade_history"][0]["trading_symbol"].startswith("BANKNIFTY")

    sx_entry = StrategyInstanceConfig(
        id="orb_sensex",
        strategy="orb",
        enabled=True,
        index="SENSEX",
        exchange="BSE",
        lots=2,
    )
    sx_res = run_orb_simulation(sx_entry, settings)
    assert sx_res["index"] == "SENSEX"
    assert sx_res["trades_today"] == 2
    assert sx_res["trade_history"][0]["quantity"] == 50  # 2 lots * 25
    assert sx_res["trade_history"][0]["trading_symbol"].startswith("SENSEX")


def test_simulate_strategies_runs_enabled_only_by_default() -> None:
    results = simulate_strategies(Settings(_env_file=None))
    # Default config/strategies.json enables orb_nifty and orb_sensex, disables orb_banknifty
    assert [r["strategy_id"] for r in results] == ["orb_nifty", "orb_sensex"]


def test_multi_strategy_fastapi_routes(tmp_path: Path) -> None:
    app = create_app(
        Settings(_env_file=None, data_dir=str(tmp_path)),
        database_probe=lambda: None,
    )

    async def call_routes() -> tuple[
        httpx.Response, httpx.Response, httpx.Response, httpx.Response
    ]:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://test",
        ) as client:
            r_list = await client.get("/strategies")
            r_state = await client.get("/strategies/orb_nifty/state")
            r_sim = await client.post("/strategies/orb_banknifty/simulate")
            r_404 = await client.get("/strategies/does_not_exist/state")
            return r_list, r_state, r_sim, r_404

    r_list, r_state, r_sim, r_404 = asyncio.run(call_routes())
    assert r_list.status_code == 200
    body = r_list.json()
    assert body["mode"] == "PAPER"
    assert [s["id"] for s in body["strategies"]] == ["orb_nifty", "orb_banknifty", "orb_sensex"]

    assert r_state.status_code == 200
    assert r_state.json()["strategy_id"] == "orb_nifty"

    assert r_sim.status_code == 200
    assert r_sim.json()["strategy_id"] == "orb_banknifty"
    assert r_sim.json()["index"] == "BANKNIFTY"
    assert r_sim.json()["trades_today"] == 2

    assert r_404.status_code == 404
