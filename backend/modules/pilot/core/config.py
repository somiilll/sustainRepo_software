"""Settings for Repo-Pilot and Peer Benchmarking, taken from the host app's environment."""
import os
import tempfile
from pathlib import Path

from shared.ai_models import ai_model

BACKEND_DIR = Path(__file__).resolve().parents[3]


class _Settings:
    adapter = "app"
    mongo_url = "app"                                  # always the host app's database (disables the in-memory restore paths)
    data_dir: Path = Path(tempfile.gettempdir()) / "sustainrepo_pilot_scratch"    # scratch only, outside the project; every file is kept in object storage (core/blobs.py) and fetched back when missing
    reader_tier = os.environ.get("PILOT_READER_TIER", "agentic")     # cost_effective | agentic | agentic_plus
    reader_mode = os.environ.get("PILOT_READER_MODE", "auto")        # auto = only table / complex / scanned pages; all = every page
    max_upload_mb = 60
    max_pages = 600
    top_k = 8
    ai_ask_standard = property(lambda self: ai_model("PILOT_ASK_STANDARD") + ":medium")
    ai_ask_deep = property(lambda self: ai_model("PILOT_ASK_DEEP") + ":high")
    ai_extract_standard = property(lambda self: ai_model("PILOT_EXTRACT_STANDARD") + ":medium")
    ai_extract_deep = property(lambda self: ai_model("PILOT_EXTRACT_DEEP") + ":high")
    ai_briefing_standard = property(lambda self: ai_model("PILOT_BRIEFING_STANDARD") + ":medium")
    ai_briefing_deep = property(lambda self: ai_model("PILOT_BRIEFING_DEEP") + ":high")

    @property
    def llama_cloud_api_key(self) -> str:
        return os.environ.get("LLAMA_CLOUD_API_KEY", "")

    @property
    def anthropic_api_key(self) -> str:
        return os.environ.get("ANTHROPIC_API_KEY", "")


settings = _Settings()
