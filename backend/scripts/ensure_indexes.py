"""Create every missing collection and index in the database named by MONGO_URL / DB_NAME. Safe to re-run; the backend also does this on start."""
import asyncio
import logging
import os
import sys

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from shared.database.indexes import ensure_indexes  # noqa: E402


async def main() -> None:
    load_dotenv(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env"))
    client = AsyncIOMotorClient(os.environ["MONGO_URL"])
    await ensure_indexes(client[os.environ["DB_NAME"]])
    client.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
