"""Outbound notifications (supplier reminders, verifier invites).

With RESEND_API_KEY set the message is e-mailed through the platform's Resend helper. Without it LogNotifier only
records the message in the audit trail and returns a mailto: link the user can open.
"""
import html
import os
from dataclasses import dataclass
from urllib.parse import quote

from . import db
from .config import settings


@dataclass
class Message:
    to: str
    subject: str
    body: str


class LogNotifier:
    channel = "log"

    async def send(self, org_id: str, user: str, msg: Message, entity: str, entity_id: str) -> dict:
        await db.audit(org_id, user, entity, entity_id, "notify", None, {"to": msg.to, "subject": msg.subject, "body": msg.body})
        return {"sent": False, "channel": self.channel,
                "mailto": f"mailto:{msg.to}?subject={quote(msg.subject)}&body={quote(msg.body)}"}


class ResendNotifier(LogNotifier):
    channel = "resend"

    async def send(self, org_id, user, msg, entity, entity_id):
        from shared.helpers.email import send_email
        paragraphs = "".join(f"<p>{html.escape(line)}</p>" for line in msg.body.splitlines() if line.strip())
        sent = await send_email(msg.to, msg.subject, paragraphs)
        result = await super().send(org_id, user, msg, entity, entity_id)
        return {**result, "sent": sent, "channel": self.channel}


def get_notifier() -> LogNotifier:
    return ResendNotifier() if os.environ.get("RESEND_API_KEY") else LogNotifier()
