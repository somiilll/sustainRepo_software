"""Thin wrapper around the Claude API: one JSON-schema-constrained call, errors mapped to AIUnavailable.

Callers always have a non-AI fallback (show the best passages), so any failure here degrades instead of breaking.
"""
import json
import logging

import anthropic

from ..core.config import settings

log = logging.getLogger("pilot.ai")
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
        _client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key, timeout=180, max_retries=2)
    return _client


MODES = ("standard", "deep")


FEATURES = ("ask", "extract", "briefing")


def model_for(mode: str, feature: str = "ask") -> tuple[str, str]:
    """(model, effort) for a feature in a reasoning mode. An unknown mode is Standard; an unknown feature is Ask."""
    feature = feature if feature in FEATURES else "ask"
    setting = getattr(settings, f"ai_{feature}_{'deep' if mode == 'deep' else 'standard'}")
    model, _, effort = setting.partition(":")
    return model.strip(), (effort.strip() or "medium")


def models() -> dict:
    """What each feature uses in each mode, for the health check and the usage screen."""
    return {f: {m: model_for(m, f)[0] for m in MODES} for f in FEATURES}


async def call_json(system: str, content: str, schema: dict, max_tokens: int = 16000, mode: str = "standard", feature: str = "ask") -> tuple[dict, dict]:
    """One Messages call whose text output is constrained to `schema`.

    Returns (parsed JSON, usage) where usage = {model, input_tokens, output_tokens}.
        """
    client = _get()
    model, effort = model_for(mode, feature)
    try:
        resp = await client.messages.create(
            model=model,
            max_tokens=max_tokens,
            system=system,
            messages=[{"role": "user", "content": content}],
            output_config={"effort": effort, "format": {"type": "json_schema", "schema": schema}},
        )
    except anthropic.AuthenticationError as e:
        raise AIUnavailable("The Anthropic API key was rejected") from e
    except anthropic.RateLimitError as e:
        raise AIUnavailable("AI rate limit reached, try again in a moment") from e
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
        data = json.loads(text)
    except json.JSONDecodeError as e:
        raise AIUnavailable("AI returned invalid JSON") from e
    usage = {"mode": "deep" if mode == "deep" else "standard", "model": resp.model, "input_tokens": resp.usage.input_tokens, "output_tokens": resp.usage.output_tokens}
    return data, usage
