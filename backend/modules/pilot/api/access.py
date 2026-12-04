"""Who may see an answer, and who is signed in."""
from __future__ import annotations

from fastapi import APIRouter, Depends

from ..core.auth import User, current_user

router = APIRouter(prefix="/api/pilot")


def can_see(row: dict | None, user: User) -> bool:
    """Administrators see every answer of the organisation; everyone else only their own."""
    if not row:
        return False
    if row.get("deleted_at"):          # a deleted chat is hidden from its owner but kept for the administrators (audit)
        return user.role == "admin"
    return user.role == "admin" or row.get("created_by") == user.email


@router.get("/me")
async def me(user: User = Depends(current_user)):
    return {"email": user.email, "role": user.role}
