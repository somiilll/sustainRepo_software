"""Reminders and escalation for open supplier tasks. Runs from a loop in the API and on demand.

A task needs a reminder when it is still with the supplier (Assigned, In progress, Returned), and it is due within
`reminder_every_days` or already overdue, and the last reminder is at least `reminder_every_days` old, and fewer than
`max_reminders` were sent. After the last reminder, an overdue task is escalated once to `escalation_email`.
Every mail goes to the Outbox (no SMTP yet).
"""
import asyncio
import logging
from datetime import date, datetime, timezone

from . import audit, outbox
from .settings import get_settings
from .store import now, store

log = logging.getLogger("scope31.workflow")
WITH_SUPPLIER = ("Assigned", "In progress", "Returned")


def _days_since(iso: str | None, today: date) -> int | None:
    if not iso:
        return None
    return (today - datetime.fromisoformat(iso).date()).days


async def remind_one(customer_id: str, a: dict, actor: str, manual: bool = False, stamp: str | None = None) -> int:
    """Mail every active user of the supplier. Returns the number of mails. A supplier without an active user still counts the
    reminder (so escalation can happen) and the history says that nobody was mailed."""
    item = await store.items.get(a["item_id"]) or {}
    users = await store.supplier_users.find({"supplier_id": a["supplier_id"], "status": "active"})
    for u in users:
        await outbox.send(customer_id, u["email"], f"Reminder: footprint for {item.get('name', 'an item')} is due {a.get('due_date')}",
                          "Please complete and submit your footprint in the supplier portal.", kind="reminder")
    await store.assignments.update(a["id"], {"reminders_sent": a.get("reminders_sent", 0) + 1, "last_reminder": stamp or now(),
                                             "history": [*a.get("history", []), {"at": now(), "event": ("Reminder sent" if users else "Reminder not sent: no active user")
                                                                                 + (" (manual)" if manual else ""), "by": actor}]})
    return len(users)


async def run_once(today: date | None = None, customer_id: str | None = None) -> dict:
    today = today or datetime.now(timezone.utc).date()
    out = {"reminders": 0, "escalations": 0}
    customers = [c for c in await store.customers.find() if not customer_id or c["id"] == customer_id]
    for c in customers:
        cfg = await get_settings(c["id"])
        if not cfg["auto_reminders"]:
            continue
        every, cap = int(cfg["reminder_every_days"]), int(cfg["max_reminders"])
        for a in await store.assignments.find({"customer_id": c["id"]}):
            if a["status"] not in WITH_SUPPLIER or not a.get("due_date"):
                continue
            left = (date.fromisoformat(a["due_date"]) - today).days
            sent, last = a.get("reminders_sent", 0), _days_since(a.get("last_reminder"), today)
            if left <= every and sent < cap and (last is None or last >= every):
                if await remind_one(c["id"], a, "system", stamp=f"{today.isoformat()}T00:00:00+00:00"):
                    out["reminders"] += 1
            elif left < 0 and sent >= cap and cfg["escalation_email"] and not a.get("escalated"):
                item, sup = await store.items.get(a["item_id"]) or {}, await store.suppliers.get(a["supplier_id"]) or {}
                await outbox.send(c["id"], cfg["escalation_email"], f"Escalation: {sup.get('name')} is overdue on {item.get('name')}",
                                  f"Due {a['due_date']}, {sent} reminders sent without a result.", kind="escalation")
                await store.assignments.update(a["id"], {"escalated": True, "history": [*a["history"], {"at": now(), "event": "Escalated", "by": "system"}]})
                await audit.log(c["id"], "system", "task.escalated", a["id"], {})
                out["escalations"] += 1
    return out


async def loop(every_seconds: int = 3600):
    while True:
        try:
            await run_once()
        except Exception:                      # a failed run must not stop the loop
            log.exception("workflow run failed")
        await asyncio.sleep(every_seconds)


def start_loop() -> asyncio.Task:
    return asyncio.create_task(loop())

