"""Audit log. Secrets (tokens, passwords) are scrubbed from `detail`."""
from .store import store

SECRET_KEYS = {"token", "password", "password_hash", "invite_token"}


def _scrub(d):
    if isinstance(d, dict):
        return {k: ("***" if k in SECRET_KEYS else _scrub(v)) for k, v in d.items()}
    if isinstance(d, list):
        return [_scrub(x) for x in d]
    return d


async def log(customer_id: str, actor: str, action: str, target: str = "", detail: dict | None = None):
    await store.audit.insert({"customer_id": customer_id, "actor": actor, "action": action, "target": target,
                              "detail": _scrub(detail or {})})
