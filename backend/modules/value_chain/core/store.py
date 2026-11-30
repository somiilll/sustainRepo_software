"""Mongo-style async store on the host database. Collections are prefixed `vc_`.

Customers, customer users and supplier users are not stored here: they are the platform's organizations and users,
exposed through read-only collections so the rest of the module keeps its simple queries.
Documents are plain dicts with a string `id`. The Mongo `_id` is never exposed.
"""
import uuid
from datetime import datetime, timezone

from shared.database.mongo import db as host_db

COLLECTIONS = [
    "suppliers", "factors", "products", "items", "product_lines", "allocations",
    "assignments", "supplier_pcfs", "files", "caps", "outbox", "audit", "settings", "trainings", "documents",
]


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def new_id() -> str:
    return uuid.uuid4().hex[:16]


class Collection:
    def __init__(self, name: str, raw):
        self.name, self._raw = name, raw

    @staticmethod
    def _clean(d: dict | None) -> dict | None:
        if d is None:
            return None
        d = dict(d)
        d.pop("_id", None)
        return d

    async def find(self, query: dict | None = None, sort: list | None = None, limit: int = 0) -> list[dict]:
        cur = self._raw.find(query or {})
        if sort:
            cur = cur.sort(sort)
        if limit:
            cur = cur.limit(limit)
        return [self._clean(d) async for d in cur]

    async def get(self, id_: str, **extra) -> dict | None:
        return self._clean(await self._raw.find_one({"id": id_, **extra}))

    async def one(self, query: dict) -> dict | None:
        return self._clean(await self._raw.find_one(query))

    async def insert(self, doc: dict) -> dict:
        doc = dict(doc)
        doc.setdefault("id", new_id())
        doc.setdefault("created_at", now())
        await self._raw.insert_one(dict(doc))
        return doc

    async def update(self, id_: str, patch: dict, **extra) -> dict | None:
        patch = {**patch, "updated_at": now()}
        res = await self._raw.update_one({"id": id_, **extra}, {"$set": patch})
        if not res.matched_count:
            return None
        return await self.get(id_)

    async def replace(self, id_: str, doc: dict) -> None:
        await self._raw.replace_one({"id": id_}, {**doc, "id": id_}, upsert=True)

    async def delete(self, id_: str, **extra) -> bool:
        res = await self._raw.delete_one({"id": id_, **extra})
        return bool(res.deleted_count)

    async def delete_many(self, query: dict) -> int:
        res = await self._raw.delete_many(query)
        return res.deleted_count

    async def count(self, query: dict | None = None) -> int:
        return await self._raw.count_documents(query or {})


_LIVE = {"is_active": {"$ne": False}, "is_deleted": {"$ne": True}}


def _user_doc(u: dict, **extra) -> dict:
    return {"id": u["id"], "email": u.get("email", ""), "name": u.get("full_name") or u.get("email", ""),
            "role": "admin" if u.get("role") in ("admin", "super_admin") else "viewer", "status": "active", **extra}


class HostCustomers:
    """Customer = a (non-supplier) platform organization."""
    async def get(self, id_: str, **_) -> dict | None:
        o = await host_db.organizations.find_one({"id": id_}, {"_id": 0})
        return {"id": o["id"], "name": o.get("name") or o["id"], "country": o.get("country", "")} if o else None

    async def find(self, query: dict | None = None, **_) -> list[dict]:
        q = {"org_type": {"$ne": "supplier"}, **_LIVE}
        return [{"id": o["id"], "name": o.get("name") or o["id"]} async for o in host_db.organizations.find(q, {"_id": 0})]

    async def count(self, query: dict | None = None) -> int:
        return len(await self.find())


class HostCustomerUsers:
    """Active users of a customer organization (used to address notifications)."""
    async def find(self, query: dict | None = None, **_) -> list[dict]:
        cid = (query or {}).get("customer_id")
        if not cid:
            return []
        q = {"organization_id": cid, "user_type": {"$ne": "supplier"}, **_LIVE}
        return [_user_doc(u, customer_id=cid) async for u in host_db.users.find(q, {"_id": 0})]


class HostSupplierUsers:
    """Active platform users of a supplier's organization."""
    def __init__(self, suppliers: Collection):
        self._suppliers = suppliers

    async def find(self, query: dict | None = None, **_) -> list[dict]:
        query = query or {}
        sid = query.get("supplier_id")
        sups = [await self._suppliers.get(sid)] if sid else await self._suppliers.find(
            {"customer_id": query["customer_id"]} if query.get("customer_id") else {})
        out = []
        for s in filter(None, sups):
            if not s.get("supplier_org_id"):
                continue
            q = {"organization_id": s["supplier_org_id"], **_LIVE}
            out += [_user_doc(u, customer_id=s["customer_id"], supplier_id=s["id"]) async for u in host_db.users.find(q, {"_id": 0})]
        return out

    async def count(self, query: dict | None = None) -> int:
        return len(await self.find(query))


class Store:
    def __init__(self):
        self._cols = {n: Collection(n, host_db[f"vc_{n}"]) for n in COLLECTIONS}
        self.customers = HostCustomers()
        self.customer_users = HostCustomerUsers()
        self.supplier_users = HostSupplierUsers(self._cols["suppliers"])

    def __getattr__(self, name: str) -> Collection:
        cols = self.__dict__.get("_cols", {})
        if name in cols:
            return cols[name]
        raise AttributeError(name)

    async def reset(self):
        for c in self._cols.values():
            await c.delete_many({})


store = Store()
