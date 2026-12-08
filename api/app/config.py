from pathlib import Path
from typing import Annotated

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Maldives Storm Intelligence API"
    islands_path: Path = ROOT / "data" / "islands.json"
    open_meteo_forecast_url: str = "https://api.open-meteo.com/v1/forecast"
    open_meteo_marine_url: str = "https://marine-api.open-meteo.com/v1/marine"
    open_meteo_ensemble_url: str = "https://ensemble-api.open-meteo.com/v1/ensemble"
    # Comma-separated origins in .env, e.g. https://kaani.example.com,https://www.kaani.example.com
    # NoDecode: stop pydantic-settings from JSON-parsing before our CSV splitter.
    cors_origins: Annotated[list[str], NoDecode] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
    # Auto-refresh JTWC warning into api/data/storms/kaani.json
    storm_refresh_enabled: bool = True
    storm_refresh_interval_sec: int = 600

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_cors(cls, value: object) -> object:
        if isinstance(value, str):
            parts = [part.strip() for part in value.split(",") if part.strip()]
            return parts or [
                "http://localhost:3000",
                "http://127.0.0.1:3000",
            ]
        return value


settings = Settings()
