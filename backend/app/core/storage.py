"""File storage behind the S3 API (SeaweedFS locally, any compatible service elsewhere)."""

from functools import lru_cache
from typing import Any, BinaryIO

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from app.core.config import get_settings


@lru_cache
def _client() -> Any:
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


def save(key: str, file: BinaryIO) -> None:
    _client().put_object(Bucket=get_settings().s3_bucket, Key=key, Body=file)


def load(key: str) -> bytes:
    return _client().get_object(Bucket=get_settings().s3_bucket, Key=key)["Body"].read()


def delete_prefix(prefix: str) -> None:
    """Delete every object whose key starts with `prefix`."""
    bucket = get_settings().s3_bucket
    pages = _client().get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix)
    for page in pages:
        for item in page.get("Contents", []):
            _client().delete_object(Bucket=bucket, Key=item["Key"])
