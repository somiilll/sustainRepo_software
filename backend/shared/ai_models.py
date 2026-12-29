"""Every AI model name comes from backend/.env: AI_MODEL_<FEATURE>[_<TASK>]."""
import os


def ai_model(name: str) -> str:
    return os.environ[f"AI_MODEL_{name}"]
