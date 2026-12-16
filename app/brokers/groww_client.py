from collections.abc import Callable
from typing import Any, Protocol

import pyotp
from growwapi import GrowwAPI

from app.core.config import Settings


class GrowwClient(Protocol):
    def get_user_profile(self) -> dict[str, Any]: ...


TokenProvider = Callable[..., object]
ClientFactory = Callable[[str], GrowwClient]
TotpFactory = Callable[[str], pyotp.TOTP]


class BrokerConfigurationError(RuntimeError):
    """Raised when Groww credentials are missing or invalid for the selected flow."""


class BrokerNotAuthenticatedError(RuntimeError):
    """Raised when an authenticated Groww client is required but unavailable."""


class GrowwBrokerClient:
    """Small authentication adapter around the documented Groww Python SDK."""

    def __init__(
        self,
        settings: Settings,
        *,
        token_provider: TokenProvider | None = None,
        client_factory: ClientFactory | None = None,
        totp_factory: TotpFactory | None = None,
    ) -> None:
        self._settings = settings
        self._token_provider = token_provider or GrowwAPI.get_access_token
        self._client_factory = client_factory or GrowwAPI
        self._totp_factory = totp_factory or pyotp.TOTP
        self._client: GrowwClient | None = None

    @property
    def is_authenticated(self) -> bool:
        return self._client is not None

    def authenticate(self) -> None:
        if self._settings.groww_auth_mode == "api_key":
            api_key = self._settings.groww_api_key.get_secret_value()
            api_secret = self._settings.groww_api_secret.get_secret_value()
            if not api_key or not api_secret:
                raise BrokerConfigurationError(
                    "GROWW_API_KEY and GROWW_API_SECRET are required for api_key authentication"
                )
            token = self._token_provider(api_key=api_key, secret=api_secret)
        else:
            totp_token = self._settings.groww_totp_token.get_secret_value()
            totp_secret = self._settings.groww_totp_secret.get_secret_value()
            if not totp_token or not totp_secret:
                raise BrokerConfigurationError(
                    "GROWW_TOTP_TOKEN and GROWW_TOTP_SECRET are required for totp authentication"
                )
            totp = self._totp_factory(totp_secret).now()
            token = self._token_provider(api_key=totp_token, totp=totp)

        if not isinstance(token, str) or not token:
            raise BrokerConfigurationError("Groww SDK returned an empty or invalid access token")
        self._client = self._client_factory(token)

    def get_user_profile(self) -> dict[str, Any]:
        if self._client is None:
            raise BrokerNotAuthenticatedError("Authenticate before requesting the Groww profile")
        return self._client.get_user_profile()
