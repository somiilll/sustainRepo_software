"""No SMTP yet: every mail is written to the Outbox collection and shown in the customer portal."""
from .store import store


async def send(customer_id: str, to: str, subject: str, body: str, kind: str = "notice", link: str = "") -> dict:
    return await store.outbox.insert({"customer_id": customer_id, "to": to, "subject": subject, "body": body,
                                      "kind": kind, "link": link, "status": "Queued (no SMTP set)"})
