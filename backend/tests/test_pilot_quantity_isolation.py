"""Records of one organisation never reach another. Needs the test organisation: run scripts/seed_pilot_test_org.py first."""
import asyncio
import os

import pytest
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))
from modules.pilot.engine.dq import run as dqrun  # noqa: E402
from modules.pilot.engine.scoped import OrgDB, app_db  # noqa: E402

TEST_ORG = "pilot-test-org-0001"
OTHER = "9067d872-8a3a-4ed9-8494-e3ef04952f7c"
Q = {"dataset": "ghg", "operation": "sum", "facilities": [], "sources": [], "scopes": [], "group_by": "none", "top_n": 0, "per": "none", "periods": [{"type": "all", "label": "All periods", "text": "", "months": None}]}


def seeded() -> bool:
    return asyncio.run(app_db.organizations.count_documents({"id": TEST_ORG})) == 1


@pytest.mark.skipif(not seeded(), reason="test organisation is not seeded")
def test_each_organisation_sees_only_its_own_records():
    mine = asyncio.run(dqrun.fetch(TEST_ORG, Q, None))
    theirs = asyncio.run(dqrun.fetch(OTHER, Q, None))
    assert mine["rows"] and not ({r["id"] for r in mine["rows"]} & {r["id"] for r in theirs["rows"]})
    assert set(mine["facs"].values()) == {"Plant 1", "Plant 11"}


def test_organisation_is_required():
    with pytest.raises(ValueError):
        OrgDB("")
