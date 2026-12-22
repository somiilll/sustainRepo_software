"""Structured, customer-safe application logging."""
import contextvars
import json
import logging
import sys
import uuid
from typing import Any, Optional

_CONFIGURED = False
_REQUEST_ID: contextvars.ContextVar[Optional[str]] = contextvars.ContextVar("request_id", default=None)
_OPERATION_ID: contextvars.ContextVar[Optional[str]] = contextvars.ContextVar("operation_id", default=None)
_SENSITIVE_KEY_PARTS = {"password", "secret", "token", "authorization", "cookie", "email", "phone", "content", "file", "evidence", "input", "answer"}


class _StructuredJsonFormatter(logging.Formatter):
    """Render application events as searchable JSON without leaking request data."""

    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": self.formatTime(record, self.datefmt),
            "level": record.levelname,
            "logger": record.name,
            "event": record.getMessage(),
            "request_id": getattr(record, "request_id", None) or get_request_id() or "unavailable",
            "operation_id": getattr(record, "operation_id", None) or get_operation_id() or "unavailable",
            "action": getattr(record, "action", None) or "application.log",
            "outcome": getattr(record, "outcome", None) or "recorded",
        }
        if getattr(record, "error_code", None):
            payload["error_code"] = record.error_code
        if getattr(record, "context", None):
            payload["context"] = record.context
        if record.exc_info:
            payload["stack_trace"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str, separators=(",", ":"))


def configure_logging(level: int = logging.INFO) -> None:
    """Configure the existing platform logger once using JSON event output."""
    global _CONFIGURED
    if _CONFIGURED:
        return
    handler = logging.StreamHandler(sys.stdout)
    handler.set_name("platform-structured-json")
    handler.setFormatter(_StructuredJsonFormatter(datefmt="%Y-%m-%dT%H:%M:%S%z"))
    root = logging.getLogger()
    if not any(handler.get_name() == "platform-structured-json" for handler in root.handlers):
        root.addHandler(handler)
    root.setLevel(level)
    _CONFIGURED = True


def get_logger(name: Optional[str] = None) -> logging.Logger:
    """Return the platform logger configured for structured event output."""
    configure_logging()
    return logging.getLogger(name or "ghg")


def set_request_context(request_id: str, operation_id: Optional[str] = None) -> tuple[contextvars.Token, contextvars.Token]:
    """Bind safe correlation identifiers for the lifetime of one API request."""
    return (
        _REQUEST_ID.set(request_id),
        _OPERATION_ID.set(operation_id or str(uuid.uuid4())),
    )


def reset_request_context(tokens: tuple[contextvars.Token, contextvars.Token]) -> None:
    _REQUEST_ID.reset(tokens[0])
    _OPERATION_ID.reset(tokens[1])


def get_request_id() -> Optional[str]:
    return _REQUEST_ID.get()


def get_operation_id() -> Optional[str]:
    return _OPERATION_ID.get()


def _safe_context(value: Any, key: str = "") -> Any:
    """Keep operational identifiers and counts while dropping sensitive payload values."""
    normalized_key = key.casefold()
    if any(part in normalized_key for part in _SENSITIVE_KEY_PARTS):
        return "[redacted]"
    if isinstance(value, dict):
        return {
            str(item_key): sanitized
            for item_key, item_value in value.items()
            if (sanitized := _safe_context(item_value, str(item_key))) is not None
        }
    if isinstance(value, (list, tuple, set)):
        return [_safe_context(item, key) for item in list(value)[:25]]
    if isinstance(value, str):
        return value[:256]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)[:256]


def log_event(
    logger: logging.Logger,
    level: int,
    event: str,
    *,
    action: str,
    outcome: str,
    error_code: Optional[str] = None,
    context: Optional[dict[str, Any]] = None,
    exc_info: bool = False,
) -> None:
    """Emit one safe, correlated structured event through the existing logger."""
    logger.log(
        level,
        event,
        extra={
            "request_id": get_request_id() or "unavailable",
            "operation_id": get_operation_id() or "unavailable",
            "action": action,
            "outcome": outcome,
            "error_code": error_code,
            "context": _safe_context(context or {}),
        },
        exc_info=exc_info,
    )

def timed_op(event: str, *, slow_s: float = 3.0, action: str = "op"):
    """Decorator: log how long a heavy operation took (warning when slow) and its stack trace when it fails. Works for sync and async functions."""
    import asyncio
    import functools
    import time

    def deco(fn):
        log = logging.getLogger(fn.__module__)

        def done(t0, ctx, exc=None):
            secs = round(time.perf_counter() - t0, 2)
            if exc:
                log_event(log, logging.ERROR, f"{event}.failed", action=action, outcome="failed", error_code="OP_FAILED", exc_info=True,
                          context={**ctx, "seconds": secs, "error": f"{type(exc).__name__}: {exc}"[:300]})
            else:
                log_event(log, logging.WARNING if secs >= slow_s else logging.INFO, f"{event}.slow" if secs >= slow_s else f"{event}.done", action=action,
                          outcome="succeeded", error_code="SLOW_OP" if secs >= slow_s else None, context={**ctx, "seconds": secs})

        def ctx_of(args, kwargs):
            names = fn.__code__.co_varnames[: fn.__code__.co_argcount]
            bound = {**dict(zip(names, args)), **kwargs}
            return {k: str(v)[:80] for k, v in bound.items() if k in ("org_id", "reporting_period", "framework", "section", "target_id", "format", "year") and v is not None}

        if asyncio.iscoroutinefunction(fn):
            @functools.wraps(fn)
            async def wrapper(*args, **kwargs):
                t0, ctx = time.perf_counter(), ctx_of(args, kwargs)
                try:
                    out = await fn(*args, **kwargs)
                except Exception as exc:
                    done(t0, ctx, exc)
                    raise
                done(t0, ctx)
                return out
        else:
            @functools.wraps(fn)
            def wrapper(*args, **kwargs):
                t0, ctx = time.perf_counter(), ctx_of(args, kwargs)
                try:
                    out = fn(*args, **kwargs)
                except Exception as exc:
                    done(t0, ctx, exc)
                    raise
                done(t0, ctx)
                return out
        return wrapper
    return deco
