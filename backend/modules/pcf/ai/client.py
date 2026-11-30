"""Thin wrapper around the Claude API: one JSON-schema-constrained call, with errors mapped to AIUnavailable.

Callers always have a non-AI fallback, so any failure here (no key, network, rate limit, refusal) degrades to
rule-based output instead of breaking the page.
"""
import json
import logging

import anthropic

from ..core.config import settings

log = logging.getLogger("pcf.ai")
_client: anthropic.AsyncAnthropic | None = None


class AIUnavailable(Exception):
    pass


def enabled() -> bool:
    return bool(settings.anthropic_api_key)


def _get() -> anthropic.AsyncAnthropic:
    global _client
    if not enabled():
        raise AIUnavailable("AI is not configured (set ANTHROPIC_API_KEY in backend/.env)")
    if _client is None:
        _client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key, timeout=60, max_retries=2)
    return _client


async def call_json(system: str, content: list[dict] | str, schema: dict, effort: str = "low", max_tokens: int = 4000) -> dict:
    """One Messages call whose text output is constrained to `schema`. Returns the parsed JSON object."""
    client = _get()
    try:
        resp = await client.messages.create(
            model=settings.ai_model,
            max_tokens=max_tokens,
            system=system,
            messages=[{"role": "user", "content": content}],
            output_config={"effort": effort, "format": {"type": "json_schema", "schema": schema}},
        )
    except anthropic.AuthenticationError as e:
        raise AIUnavailable("The Anthropic API key was rejected") from e
    except anthropic.RateLimitError as e:
        raise AIUnavailable("AI rate limit reached – try again in a moment") from e
    except anthropic.BadRequestError as e:
        log.warning("AI bad request: %s", e)
        raise AIUnavailable(f"AI request rejected: {e.message}") from e
    except anthropic.APIStatusError as e:
        raise AIUnavailable(f"AI service error ({e.status_code})") from e
    except anthropic.APIConnectionError as e:
        raise AIUnavailable("Could not reach the AI service") from e
    if resp.stop_reason == "refusal":
        raise AIUnavailable("The AI declined this request")
    if resp.stop_reason == "max_tokens":
        raise AIUnavailable("AI response was cut off")
    text = next((b.text for b in resp.content if b.type == "text"), None)
    if not text:
        raise AIUnavailable("AI returned no answer")
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        raise AIUnavailable("AI returned invalid JSON") from e
