"""Regenerates /app/docs/DATABASE_SCHEMA.md from the live MongoDB and scripts/db_schema_descriptions.json.

Run from /app/backend:  python ../scripts/generate_db_schema_doc.py
"""
import asyncio
import json
import os
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient

ROOT = Path(__file__).resolve().parent.parent
DESCRIPTIONS = ROOT / "scripts" / "db_schema_descriptions.json"
OUTPUT = ROOT / "docs" / "DATABASE_SCHEMA.md"
SAMPLE = 300
MAX_KEYS = 15

HEADER = """# Database Schema

This file lists each MongoDB collection (table) and its fields.
The text is in Simplified Technical English (ASD-STE100).

## How to keep this file correct

- Do not edit the field tables by hand. The script makes them from the database.
- When you add, remove or change a collection or a field, do these steps:
  1. Add or change the one-sentence use of the collection in `scripts/db_schema_descriptions.json`.
  2. Run `cd /app/backend && python ../scripts/generate_db_schema_doc.py`.
  3. Make sure this file shows the change.
- A collection with the text `NOT DESCRIBED YET` needs a sentence in the JSON file.
- The script reads up to 300 documents of each collection. A field that few documents have can be missing. Run the script again after you add data.
- A collection with no documents shows no fields. Add the fields to `empty_collection_fields` in the JSON file if they are important.

## How to read the field tables

- **Type**: the data type in MongoDB. A name with a dot, for example `address.city`, is a field inside an object.
- **Present**: `always` means all sampled documents have the field. `some` means only a part of them have it.
"""


def type_name(value):
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, int):
        return "integer"
    if isinstance(value, float):
        return "number"
    if isinstance(value, str):
        return "string"
    if isinstance(value, datetime):
        return "datetime"
    if isinstance(value, list):
        return "list of objects" if value and all(isinstance(v, dict) for v in value) else "list"
    if isinstance(value, dict):
        return "object"
    return type(value).__name__


def flatten(doc, prefix="", depth=0):
    for key, value in doc.items():
        name = f"{prefix}{key}"
        if isinstance(value, dict) and depth < 1 and 0 < len(value) <= MAX_KEYS:
            yield name, "object"
            yield from flatten(value, f"{name}.", depth + 1)
        elif isinstance(value, dict) and len(value) > MAX_KEYS:
            yield name, "object (changing keys)"
        else:
            yield name, type_name(value)


def field_table(docs):
    seen = {}
    for doc in docs:
        for name, kind in flatten(doc):
            entry = seen.setdefault(name, {"types": set(), "count": 0})
            entry["types"].add(kind)
            entry["count"] += 1
    rows = ["| Field | Type | Present |", "| --- | --- | --- |"]
    for name, entry in sorted(seen.items(), key=lambda item: (item[0] != "id", item[0])):
        present = "always" if entry["count"] == len(docs) else "some"
        rows.append(f"| `{name}` | {', '.join(sorted(entry['types']))} | {present} |")
    return rows


async def build():
    load_dotenv(ROOT / "backend" / ".env")
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    config = json.loads(DESCRIPTIONS.read_text())
    empty_fields = config.pop("empty_collection_fields", {})
    names = sorted(set(await db.list_collection_names()) | set(empty_fields))
    lines = [HEADER, f"Collections: {len(names)}. Last made: {datetime.now(timezone.utc).strftime('%Y-%m-%d')}.", "", "## Collection list", "",
             "| Collection | Use |", "| --- | --- |"]
    for name in names:
        lines.append(f"| [`{name}`](#{name.replace('.', '')}) | {config.get(name, 'NOT DESCRIBED YET')} |")
    lines += ["", "## Fields of each collection", ""]
    for name in names:
        docs = await db[name].find({}, {"_id": 0}).limit(SAMPLE).to_list(SAMPLE)
        lines += [f"### {name}", "", config.get(name, "NOT DESCRIBED YET"), ""]
        if docs:
            lines += field_table(docs)
        elif name in empty_fields:
            lines += ["| Field | Type | Present |", "| --- | --- | --- |"] + [f"| `{f}` | {t} | expected |" for f, t in empty_fields[name].items()]
        else:
            lines.append("No documents yet. The fields are not known.")
        lines.append("")
    stale = sorted(set(config) - set(names))
    if stale:
        lines += ["## Descriptions without a collection", ""] + [f"- `{n}`: remove this entry or create the collection." for n in stale] + [""]
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text("\n".join(lines))
    missing = [n for n in names if n not in config]
    print(f"Wrote {OUTPUT} with {len(names)} collections. Missing descriptions: {missing}. Stale descriptions: {stale}")


if __name__ == "__main__":
    asyncio.run(build())
