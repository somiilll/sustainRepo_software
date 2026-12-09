"""Runtime settings for the Materiality module, taken from the host app's environment."""
import os


class _Settings:
    adapter = "app"

    @property
    def public_base_url(self) -> str:
        return os.environ["FRONTEND_URL"].rstrip("/")


settings = _Settings()
