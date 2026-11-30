"""Per-customer workflow settings with defaults."""
from .store import store

DEFAULTS = {"default_due_days": 30, "reminder_every_days": 7, "max_reminders": 3, "escalation_email": "",
            "outlier_pct": 25, "min_measured_pct": 50, "auto_reminders": True, "currency": "EUR", "carbon_price": 100}
CURRENCIES = ("EUR", "USD", "GBP", "INR", "CHF", "SEK", "PLN", "JPY", "CNY")


async def get_settings(customer_id: str) -> dict:
    s = await store.settings.one({"customer_id": customer_id}) or {}
    return {**DEFAULTS, **{k: v for k, v in s.items() if k in DEFAULTS}}


async def save_settings(customer_id: str, patch: dict) -> dict:
    s = await store.settings.one({"customer_id": customer_id})
    clean = {k: v for k, v in patch.items() if k in DEFAULTS}
    if s:
        await store.settings.update(s["id"], clean)
    else:
        await store.settings.insert({"customer_id": customer_id, **clean})
    return await get_settings(customer_id)
