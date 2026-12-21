"""Repo-Pilot readers must reach organisation data only through engine/scoped.py."""
import pathlib
import re

import pytest

import modules.pilot.engine.scoped as scoped

PILOT = pathlib.Path(__file__).resolve().parents[1] / "modules" / "pilot"


def test_readers_do_not_import_the_database_directly():
    offenders = [str(p.relative_to(PILOT)) for folder in ("engine", "api") for p in (PILOT / folder).glob("*.py")
                 if p.name != "scoped.py" and re.search(r"shared\.database\.mongo import .*\bdb\b", p.read_text())]
    assert not offenders, f"read data through OrgDB instead: {offenders}"


class _Col:
    def __init__(self, log):
        self.log = log

    def find(self, query, projection):
        self.log.append(query)
        return self


@pytest.fixture
def log(monkeypatch):
    calls = []
    monkeypatch.setattr(scoped, "app_db", {name: _Col(calls) for name in [*scoped.ORG_FIELD, *scoped.REFERENCE]})
    return calls


def test_find_adds_the_organisation_filter(log):
    scoped.OrgDB("org-1").find("esg_targets", {"status": "active"})
    scoped.OrgDB("org-1").find("social_records")
    assert log[0] == {"$and": [{"organization_id": "org-1"}, {"status": "active"}]}
    assert log[1] == {"org_id": "org-1"}


def test_unlisted_collection_and_unlisted_reference_fail():
    with pytest.raises(KeyError):
        scoped.OrgDB("org-1").find("some_other_collection")
    with pytest.raises(KeyError):
        scoped.OrgDB("org-1").reference("esg_targets")


def test_an_organisation_is_required():
    with pytest.raises(ValueError):
        scoped.OrgDB("")


def test_child_rows_need_a_parent_of_the_organisation(monkeypatch):
    import asyncio

    async def no_parent(self, name, query=None, projection=None):
        return None

    monkeypatch.setattr(scoped.OrgDB, "find_one", no_parent)
    assert asyncio.run(scoped.OrgDB("org-1").child("esg_target_versions", "target_id", "esg_targets", "someone-elses-target")) == []
