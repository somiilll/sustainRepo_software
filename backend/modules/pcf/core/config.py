"""PCF module runtime configuration, read from the host backend/.env."""
import os

from shared.ai_models import ai_model


class Settings:
    adapter = "mock"
    sustainrepo_api_base = ""

    @property
    def cbam_api_base(self) -> str:
        return os.environ.get("PCF_CBAM_API_BASE", "").rstrip("/")

    @property
    def seed_demo(self) -> bool:
        return os.environ.get("PCF_SEED_DEMO", "true").lower() == "true"

    @property
    def anthropic_api_key(self) -> str:
        return os.environ.get("ANTHROPIC_API_KEY", "")

    @property
    def ai_model(self) -> str:
        return ai_model("PCF")


settings = Settings()
