from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=PROJECT_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: str = "development"
    log_level: str = "INFO"
    database_url: SecretStr = Field(
        default=SecretStr("postgresql+psycopg://groww:change-me@localhost:5432/groww_algo"),
        repr=False,
    )

    groww_auth_mode: Literal["totp", "api_key"] = "totp"
    groww_totp_token: SecretStr = Field(default=SecretStr(""), repr=False)
    groww_totp_secret: SecretStr = Field(default=SecretStr(""), repr=False)
    groww_api_key: SecretStr = Field(default=SecretStr(""), repr=False)
    groww_api_secret: SecretStr = Field(default=SecretStr(""), repr=False)

    enable_live_orders: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings()
