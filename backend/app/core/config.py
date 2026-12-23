from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL

API_PREFIX = "/api/v1"
ENV_FILE = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    """Settings from environment variables or the .env file in the repository root."""

    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    # Set only by the desktop application: everything is kept in this folder, and
    # PostgreSQL, Redis and the S3 storage are not needed.
    data_dir: Path | None = None

    postgres_host: str = "localhost"
    postgres_port: int = 5432
    postgres_db: str = "neuroforge"
    postgres_user: str = "neuroforge"
    postgres_password: SecretStr = SecretStr("")

    jwt_secret: SecretStr = Field(min_length=32)
    access_token_minutes: int = 15
    refresh_token_days: int = 30
    # Browsers send Secure cookies over HTTPS only, so local HTTP needs False.
    cookie_secure: bool = True

    redis_url: str = "redis://localhost:6379/0"

    s3_endpoint: str = "http://localhost:8333"
    s3_bucket: str = "neuroforge"
    s3_access_key: str = ""
    s3_secret_key: SecretStr = SecretStr("")

    max_upload_mb: int = 50

    @model_validator(mode="after")
    def _check_services(self) -> "Settings":
        names = ("postgres_password", "s3_access_key", "s3_secret_key")
        missing = [name.upper() for name in names if not getattr(self, name)]
        if missing and not self.data_dir:
            raise ValueError(f"Set {', '.join(missing)} in the environment or .env")
        return self

    @property
    def database_url(self) -> URL:
        if self.data_dir:
            return URL.create("sqlite", database=str(self.data_dir / "neuroforge.db"))
        return URL.create(
            "postgresql+psycopg",
            username=self.postgres_user,
            password=self.postgres_password.get_secret_value(),
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
