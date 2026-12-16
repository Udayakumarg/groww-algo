from typing import Any

import pytest

from app.brokers.groww_client import (
    BrokerConfigurationError,
    BrokerNotAuthenticatedError,
    GrowwBrokerClient,
)
from app.core.config import Settings


class FakeGrowwClient:
    def __init__(self, token: str) -> None:
        self.token = token

    def get_user_profile(self) -> dict[str, Any]:
        return {"active_segments": ["CASH"]}


def test_api_key_authentication_uses_sdk_token_and_client_factories() -> None:
    calls: list[dict[str, str]] = []

    def token_provider(**kwargs: str) -> str:
        calls.append(kwargs)
        return "test-access-token"

    settings = Settings(
        _env_file=None,
        groww_auth_mode="api_key",
        groww_api_key="test-api-key",
        groww_api_secret="test-api-secret",
    )
    broker = GrowwBrokerClient(
        settings,
        token_provider=token_provider,
        client_factory=FakeGrowwClient,
    )

    broker.authenticate()

    assert calls == [{"api_key": "test-api-key", "secret": "test-api-secret"}]
    assert broker.is_authenticated
    assert broker.get_user_profile() == {"active_segments": ["CASH"]}


def test_totp_authentication_generates_code_without_logging_or_returning_token() -> None:
    captured: dict[str, str] = {}

    class FixedTotp:
        def __init__(self, secret: str) -> None:
            captured["totp_secret"] = secret

        def now(self) -> str:
            return "123456"

    def token_provider(**kwargs: str) -> str:
        captured.update(kwargs)
        return "test-access-token"

    settings = Settings(
        _env_file=None,
        groww_auth_mode="totp",
        groww_totp_token="test-totp-token",
        groww_totp_secret="test-totp-secret",
    )
    broker = GrowwBrokerClient(
        settings,
        token_provider=token_provider,
        client_factory=FakeGrowwClient,
        totp_factory=FixedTotp,
    )

    result = broker.authenticate()

    assert result is None
    assert captured == {
        "totp_secret": "test-totp-secret",
        "api_key": "test-totp-token",
        "totp": "123456",
    }
    assert broker.is_authenticated


def test_authentication_requires_credentials_for_selected_flow() -> None:
    broker = GrowwBrokerClient(Settings(_env_file=None))

    with pytest.raises(BrokerConfigurationError, match="GROWW_TOTP_TOKEN"):
        broker.authenticate()


def test_profile_requires_authentication() -> None:
    broker = GrowwBrokerClient(Settings(_env_file=None))

    with pytest.raises(BrokerNotAuthenticatedError):
        broker.get_user_profile()


def test_invalid_sdk_token_is_rejected() -> None:
    settings = Settings(
        _env_file=None,
        groww_auth_mode="api_key",
        groww_api_key="test-api-key",
        groww_api_secret="test-api-secret",
    )
    broker = GrowwBrokerClient(
        settings,
        token_provider=lambda **_: {"unexpected": "shape"},
        client_factory=FakeGrowwClient,
    )

    with pytest.raises(BrokerConfigurationError, match="invalid access token"):
        broker.authenticate()
