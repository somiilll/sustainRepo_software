"""Durable copies of the engine's working files (PDFs, page words, reader cache) in object storage.

The engine reads local files under `data_dir`; on a fresh server a missing file is fetched back from the bucket.
"""
import logging
from pathlib import Path

from botocore.exceptions import ClientError

from .config import settings

log = logging.getLogger("pilot.blobs")
BUCKET_TYPE = "ai_documents"
PREFIX = "ai_docs/"


def _r2():
    from r2_storage import get_r2_storage
    r2 = get_r2_storage()
    return r2.client, r2._get_bucket(BUCKET_TYPE)


def _key(path: Path) -> str:
    return PREFIX + path.relative_to(settings.data_dir).as_posix()


def push(path: Path) -> None:
    """Copy a finished local file to the bucket. A failure is logged, never raised: the local copy still works."""
    try:
        client, bucket = _r2()
        client.put_object(Bucket=bucket, Key=_key(path), Body=path.read_bytes())
    except Exception as exc:  # noqa: BLE001
        log.warning("could not store %s in object storage: %s", path.name, exc)


def pull(path: Path) -> bool:
    """Make sure the file exists locally, fetching it from the bucket when needed."""
    if path.exists():
        return True
    try:
        client, bucket = _r2()
        body = client.get_object(Bucket=bucket, Key=_key(path))["Body"].read()
    except ClientError:
        return False
    except Exception as exc:  # noqa: BLE001
        log.warning("could not fetch %s from object storage: %s", path.name, exc)
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(body)
    return True


def remove_folder(folder: Path) -> None:
    try:
        client, bucket = _r2()
        prefix = _key(folder) + "/"
        for page in client.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
            for obj in page.get("Contents", []):
                client.delete_object(Bucket=bucket, Key=obj["Key"])
    except Exception as exc:  # noqa: BLE001
        log.warning("could not remove %s from object storage: %s", folder.name, exc)
