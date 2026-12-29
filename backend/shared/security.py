"""
Security Middleware & Utilities

Centralized security: rate limiting, headers, file validation, regex escaping.
"""

import re
import os
import uuid
from typing import Optional
from fastapi import Request, Response, UploadFile, HTTPException
from starlette.middleware.base import BaseHTTPMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

# =============================================================================
# Rate Limiter (singleton)
# =============================================================================

limiter = Limiter(key_func=get_remote_address)


def rate_limit_exceeded_handler(request: Request, exc: RateLimitExceeded):
    """Custom handler for rate limit errors."""
    from fastapi.responses import JSONResponse
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    message = "Too many requests. Please wait a moment and try again."
    return JSONResponse(
        status_code=429,
        content={"error_code": "RATE_LIMITED", "message": message, "detail": message, "request_id": request_id},
        headers={"X-Request-ID": request_id},
    )


# =============================================================================
# Security Headers Middleware
# =============================================================================

class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Add security headers to all responses."""

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'"
        if request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response


class ExpensiveRouteLimiter(BaseHTTPMiddleware):
    """Per-client sliding-window limit on costly POST endpoints (OCR, report builds, bulk upload)."""

    PREFIXES = ("/api/ocr-invoice", "/api/gri-report/generate", "/api/brsr-report/generate", "/api/mis-reports", "/api/bulk-upload")
    LIMIT, WINDOW = 30, 60.0
    # reading and reviewing extracted lines costs no AI calls and happens many times a minute, so it has its own higher limit
    REVIEW_ACTIONS = re.compile(r"^/api/ocr-invoice/(review/(page|ids)|jobs/[^/]+/(review|save|rows/query|items/[^/]+/similar))$")
    REVIEW_LIMIT = 300
    _hits: dict = {}

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if request.method == "POST" and path.startswith(self.PREFIXES):
            import time
            now = time.monotonic()
            ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "unknown")).split(",")[0].strip()
            review = bool(self.REVIEW_ACTIONS.match(path))
            key, limit = (ip, "ocr-review" if review else path.split("/")[2]), self.REVIEW_LIMIT if review else self.LIMIT
            recent = [t for t in self._hits.get(key, []) if now - t < self.WINDOW]
            if len(recent) >= limit:
                self._hits[key] = recent
                message = "Too many requests. Please wait a minute and try again."
                return JSONResponse(status_code=429, content={"error_code": "RATE_LIMITED", "message": message, "detail": message},
                                    headers={"Retry-After": "60"})
            recent.append(now)
            self._hits[key] = recent
        return await call_next(request)


# =============================================================================
# File Upload Validation
# =============================================================================

ALLOWED_EXTENSIONS = {
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
    ".csv", ".txt", ".json", ".xml",
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif", ".svg",
    ".zip", ".rar", ".7z",
}

ALLOWED_MIME_PREFIXES = {
    "application/pdf", "application/msword", "application/vnd.",
    "text/", "image/", "application/zip", "application/x-rar",
    "application/json", "application/xml", "application/csv",
    "application/octet-stream",
}

MAX_FILE_SIZE = 50 * 1024 * 1024  # 50 MB


def validate_upload(file: UploadFile, content: bytes) -> None:
    """Validate file upload: extension, MIME type, size."""
    # Extension check
    filename = file.filename or ""
    ext = os.path.splitext(filename)[1].lower()
    if ext and ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"File type '{ext}' not allowed")

    # Size check
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=400,
            detail=f"File too large. Maximum size is {MAX_FILE_SIZE // (1024*1024)}MB"
        )

    # MIME type check
    content_type = file.content_type or ""
    if content_type and not any(content_type.startswith(p) for p in ALLOWED_MIME_PREFIXES):
        raise HTTPException(status_code=400, detail=f"Content type '{content_type}' not allowed")


# =============================================================================
# Regex Escaping (prevents ReDoS)
# =============================================================================

def safe_regex(user_input: str) -> str:
    """Escape user input for safe use in MongoDB $regex queries."""
    return re.escape(user_input)


# =============================================================================
# Mass Assignment Protection
# =============================================================================

# Fields that should NEVER be writable by clients
PROTECTED_FIELDS = frozenset({
    "id", "organization_id", "created_by", "created_at", "updated_at",
    "created_by_name", "updated_by", "updated_by_name", "version",
    "is_deleted", "deleted_at", "role", "password_hash", "is_active",
})


def strip_protected_fields(data: dict) -> dict:
    """Remove protected fields from client-submitted data."""
    return {k: v for k, v in data.items() if k not in PROTECTED_FIELDS}
