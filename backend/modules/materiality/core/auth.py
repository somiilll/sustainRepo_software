"""Auth for the Materiality module: the host app's login, with its roles mapped to admin / approver / assessor / viewer."""
from dataclasses import dataclass

from fastapi import Depends, HTTPException, status

from modules.auth.dependencies import get_current_user
from shared.database.mongo import db as app_db


@dataclass
class User:
    id: str
    email: str
    org_id: str
    org_name: str
    role: str


async def _role_for(user: dict) -> str:
    if user.get("role") in ("admin", "super_admin"):
        return "admin"
    if user.get("role") in ("viewer", "auditor"):
        return "viewer"
    is_approver = await app_db.esg_assignments.find_one(
        {"organization_id": user.get("organization_id"), "$or": [{"approver_id": user["id"]}, {"approval_chain": user["id"]}]}, {"_id": 1})
    return "approver" if is_approver else "assessor"


async def current_user(user: dict = Depends(get_current_user)) -> User:
    org_id = user.get("organization_id")
    if not org_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Materiality assessments belong to an organization")
    org = await app_db.organizations.find_one({"id": org_id}, {"_id": 0, "name": 1}) or {}
    return User(user["id"], user.get("email", ""), org_id, org.get("name") or org_id, await _role_for(user))


def require_role(*roles: str):
    async def dep(user: User = Depends(current_user)) -> User:
        if user.role != "admin" and user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Requires role: {', '.join(roles) or 'admin'}")
        return user

    return dep
