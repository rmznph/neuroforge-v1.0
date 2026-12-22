from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings, read from NEUROFORGE_* environment variables."""

    model_config = SettingsConfigDict(env_prefix="NEUROFORGE_")

    app_name: str = "NEUROFORGE"
    api_prefix: str = "/api/v1"


@lru_cache
def get_settings() -> Settings:
    return Settings()
