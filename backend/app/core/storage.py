"""Files of users: behind the S3 API (SeaweedFS or any compatible service), or in a folder
of the desktop application."""

import os
import shutil
from functools import lru_cache
from pathlib import Path
from typing import Any, BinaryIO

from app.core.config import get_settings


@lru_cache
def _client() -> Any:
    # The desktop application does not have these large libraries.
    import boto3
    from botocore.config import Config
    from botocore.exceptions import ClientError

    settings = get_settings()
    client = boto3.client(
        "s3",
        endpoint_url=settings.s3_endpoint,
        aws_access_key_id=settings.s3_access_key,
        aws_secret_access_key=settings.s3_secret_key.get_secret_value(),
        region_name="us-east-1",
        config=Config(
            s3={"addressing_style": "path"},
            connect_timeout=5,
            retries={"total_max_attempts": 3},
        ),
    )
    try:
        client.head_bucket(Bucket=settings.s3_bucket)
    except ClientError as error:
        if error.response["ResponseMetadata"]["HTTPStatusCode"] != 404:
            raise
        client.create_bucket(Bucket=settings.s3_bucket)
    return client


def _local_path(key: str) -> Path | None:
    """Where the desktop application keeps the file. None on a server."""
    data_dir = get_settings().data_dir
    return data_dir / "files" / key if data_dir else None


def save(key: str, file: BinaryIO) -> None:
    if path := _local_path(key):
        path.parent.mkdir(parents=True, exist_ok=True)
        # Closing the program in the middle must not spoil the previous file.
        draft = path.with_name(f"{path.name}.part")
        with draft.open("wb") as target:
            shutil.copyfileobj(file, target)
        os.replace(draft, path)
        return
    _client().put_object(Bucket=get_settings().s3_bucket, Key=key, Body=file)


def load(key: str) -> bytes:
    if path := _local_path(key):
        return path.read_bytes()
    return _client().get_object(Bucket=get_settings().s3_bucket, Key=key)["Body"].read()


def delete_prefix(prefix: str) -> None:
    """Delete a folder. The prefix ends with a slash."""
    if path := _local_path(prefix):
        if path.exists():
            shutil.rmtree(path)
        return
    bucket = get_settings().s3_bucket
    pages = _client().get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix)
    for page in pages:
        for item in page.get("Contents", []):
            _client().delete_object(Bucket=bucket, Key=item["Key"])
