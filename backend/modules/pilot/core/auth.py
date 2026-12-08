"""Auth: the host app's login. Roles are mapped to admin / editor / viewer."""
from dataclasses import dataclass

from fastapi import Depends, HTTPException, status

from modules.auth.dependencies import get_current_user
from modules.entitlements.service import entitlement_access_map, resolve_entitlement_config
from shared.database.mongo import db as app_db


@dataclass
class User:
    id: str
    email: str
    org_id: str
    org_name: str
    role: str


async def current_user(user: dict = Depends(get_current_user)) -> User:
    org_id = user.get("organization_id")
    if not org_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This feature belongs to an organization")
    org = await app_db.organizations.find_one({"id": org_id}, {"_id": 0, "name": 1}) or {}
    role = user.get("role")
    mapped = "admin" if role in ("admin", "super_admin") else "viewer" if role in ("viewer", "auditor") else "editor"
    return User(user["id"], user.get("email", ""), org_id, org.get("name") or org_id, mapped)


def require_role(*roles: str):
    async def dep(user: User = Depends(current_user)) -> User:
        if user.role != "admin" and user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Requires role: {', '.join(roles) or 'admin'}")
        return user

    return dep


async def assert_access(org_id: str, *keys: str) -> None:
    """403 unless the organisation configuration enables at least one of these entitlements."""
    access = entitlement_access_map(await resolve_entitlement_config(org_id, migrate=True))
    if not any(access.get(k) for k in keys):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This feature is not enabled for your organization")


def require_access(*keys: str):
    async def dep(user: User = Depends(current_user)) -> User:
        await assert_access(user.org_id, *keys)
        return user

    return dep
