"""Survey invitations go out through the host app's email sender."""
from app.config.env import RESEND_API_KEY, SENDER_EMAIL
from shared.helpers.email import send_email


def configured() -> bool:
    return bool(RESEND_API_KEY)


def sender() -> str:
    return SENDER_EMAIL or ""


async def send(to: str, subject: str, html: str) -> None:
    """Raises when the email could not be sent."""
    if not await send_email(to, subject, html):
        raise RuntimeError("The email service did not accept the message")
