import json
from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Environment = Literal["development", "staging", "production", "test"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ENVIRONMENT: Environment = "development"
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/kwentai"
    SUPABASE_URL: str = ""
    GEMINI_API_KEY: SecretStr = SecretStr("")
    GEMINI_PRIMARY_MODEL: str = ""
    GEMINI_FALLBACK_MODEL: str = ""
    DAILY_SCAN_LIMIT: int = Field(default=15, ge=0)
    GLOBAL_DAILY_SCAN_LIMIT: int = Field(default=100, ge=0)
    CORS_ORIGINS: str = "http://localhost:3000"
    DEV_AUTO_PROVISION_ACTIVE_PROFILE: bool = False
    PORT: int = Field(default=8000, ge=1, le=65535)

    @property
    def cors_origins_list(self) -> list[str]:
        raw = self.CORS_ORIGINS.strip()
        if not raw:
            return []
        if raw.startswith("["):
            parsed = json.loads(raw)
            return [str(origin).strip() for origin in parsed if str(origin).strip()]
        return [origin.strip() for origin in raw.split(",") if origin.strip()]

    @model_validator(mode="after")
    def validate_production_guardrails(self) -> Settings:
        if self.ENVIRONMENT == "production" and self.DEV_AUTO_PROVISION_ACTIVE_PROFILE:
            raise ValueError(
                "DEV_AUTO_PROVISION_ACTIVE_PROFILE must be false when ENVIRONMENT is 'production'."
            )
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
