"""Demo data: runs the supplied demo scripts in-process through the module's own endpoints, so every number is calculated.

Demo suppliers are not platform organizations: they exist only inside this customer's PCF data and cannot sign in.
"""
import re
import textwrap
from pathlib import Path

import httpx
from fastapi import APIRouter, FastAPI, Request
from pydantic import BaseModel

from .api import caps, export, factors, products, review, supplier_tasks, suppliers, workflow
from .core import auth
from .core.auth import Principal
from .core.store import new_id, store

DEMO_DIR = Path(__file__).resolve().parent / "demo"
STEPS = ("seed_base.py", "seed_demo_data.py", "seed_more_data.py", "seed_prices.py")
BASE_URL = "http://vc/api/value-chain"
PASSWORD_HINT = "supplier-pass-1"


class SeedStop(Exception):
    pass


class _Sys:
    @staticmethod
    def exit(msg=""):
        raise SeedStop(str(msg))


class _Body(BaseModel):
    model_config = {"extra": "allow"}
    name: str = ""
    country: str = ""
    email: str = ""
    password: str = ""


def _shim() -> APIRouter:
    r = APIRouter(prefix="/api/value-chain")

    @r.post("/customer/login")
    async def login():
        return {"token": "cust"}

    @r.post("/supplier/login")
    async def sup_login(b: _Body):
        s = await store.suppliers.one({"demo_email": b.email.lower()})
        return {"token": f"sup:{s['id']}"}

    @r.post("/supplier/accept-invite")
    async def accept():
        return {"ok": True}

    @r.post("/customer/suppliers")
    async def add_supplier(b: _Body, request: Request):
        cid = request.app.state.customer_id
        return await store.suppliers.insert({"name": b.name, "country": b.country, "sector": "Manufacturing", "contact_email": "",
                                             "contact_name": "", "notes": "", "customer_id": cid, "status": "active", "demo": True})

    @r.post("/customer/suppliers/{sid}/users")
    async def add_user(sid: str, b: _Body, request: Request):
        await store.suppliers.update(sid, {"demo_email": b.email.lower(), "contact_email": b.email.lower()})
        await store.outbox.insert({"customer_id": request.app.state.customer_id, "to": b.email.lower(), "subject": "Demo",
                                   "body": "", "kind": "demo", "link": f"/invite/{new_id()}", "status": "Not sent (demo supplier)"})
        return {"ok": True}

    return r


def _app(customer_id: str) -> FastAPI:
    app = FastAPI()
    app.state.customer_id = customer_id
    app.include_router(_shim())
    for rt in (suppliers.router, factors.router, products.router, review.router, export.router, caps.router, workflow.router,
               supplier_tasks.router, caps.sup_router):
        app.include_router(rt)

    async def cust():
        return Principal(kind="customer", user_id="demo", email="demo@pcf", name="Demo", role="admin", customer_id=customer_id)

    async def sup(request: Request):
        sid = request.headers.get("authorization", "").removeprefix("Bearer ").removeprefix("sup:")
        s = await store.suppliers.get(sid)
        return Principal(kind="supplier", user_id=f"demo-{sid}", email=s.get("demo_email", ""), name=s["name"],
                         customer_id=s["customer_id"], supplier_id=sid)

    app.dependency_overrides[auth.customer_user] = cust
    app.dependency_overrides[auth.supplier_user] = sup
    return app


_CALL = re.compile(r"(?<!def )(?<!await )\b(call|product|line|cap|work)\(")


def _close(s: str, i: int) -> int:
    depth, q = 0, ""
    while i < len(s):
        ch = s[i]
        if q:
            if ch == "\\":
                i += 1
            elif ch == q:
                q = ""
        elif ch in "\"'":
            q = ch
        elif ch == "#":
            i = s.index("\n", i)
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
            if depth == 0:
                return i
        i += 1
    raise ValueError("unbalanced")


def _awaitify(s: str) -> str:
    pos = 0
    while (m := _CALL.search(s, pos)):
        end = _close(s, m.end() - 1)
        s = s[:m.start()] + "(await " + s[m.start():end + 1] + ")" + s[end + 1:]
        pos = m.start() + len("(await ") + len(m.group(0))
    return s


def _compile(path: Path) -> str:
    s = path.read_text(encoding="utf-8")
    s = re.sub(r"^import (httpx|sys)\n", "", s, flags=re.M)
    s = re.sub(r"^BASE = \"http.*\n", "", s, flags=re.M)
    s = re.sub(r"^c = httpx\.Client\(.*\n", "", s, flags=re.M)
    s = re.sub(r"def call\(.*?\n\n\n", "", s, flags=re.S)
    s = re.sub(r"^def (product|line|cap|work)\(", r"async def \1(", s, flags=re.M)
    s = _awaitify(s)
    return "async def __main():\n" + textwrap.indent(s, "    ")


async def run_demo(customer_id: str) -> list[str]:
    log: list[str] = []
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=_app(customer_id)), base_url=BASE_URL, timeout=120) as c:
        async def call(method, path, token=None, **kw):
            r = await c.request(method, path, headers={"Authorization": f"Bearer {token}"} if token else {}, **kw)
            if r.status_code >= 400:
                raise SeedStop(f"{method} {path} -> {r.status_code}: {r.text[:300]}")
            return r.json()

        for step in STEPS:
            env = {"call": call, "c": c, "sys": _Sys, "print": lambda *a, **k: log.append(" ".join(str(x) for x in a))}
            exec(_compile(DEMO_DIR / step), env)
            try:
                await env["__main"]()
            except SeedStop as e:
                log.append(f"{step}: stopped: {e}")
                break
    return log
