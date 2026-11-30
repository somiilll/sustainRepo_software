"""Value Chain module runtime configuration, read from the host backend/.env."""
import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings:
    data_dir = BACKEND_DIR / "storage" / "value_chain"

    @property
    def anthropic_api_key(self) -> str:
        return os.environ.get("ANTHROPIC_API_KEY", "")

    @property
    def ai_model(self) -> str:
        return os.environ.get("VC_AI_MODEL", "claude-haiku-5-5")

    @property
    def public_base_url(self) -> str:
        return os.environ.get("FRONTEND_URL", "").rstrip("/")


settings = Settings()
