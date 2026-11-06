#!/usr/bin/env python3
"""Upload a verified immutable signed-update artifact; never publish a private key."""
import hashlib
import json
import os
from pathlib import Path

BUCKET = "linsumi-downloads"


def publish_update(s3, archive, manifest):
    release_id = manifest["releaseId"]
    key = f"updates/stable/{release_id}.zip"
    if not archive.is_file() or not archive.stat().st_size:
        raise RuntimeError("Update archive missing")
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    if digest != manifest["sha256"] or archive.stat().st_size != manifest["artifactSize"]:
        raise RuntimeError("Update artifact hash/size mismatch")
    if manifest["channel"] != "stable" or manifest["artifactUrl"] != (
        f"https://ai.linhsumi.io.vn/updates/{release_id}.zip"
    ):
        raise RuntimeError("Unexpected stable update destination")
    if os.getenv("GITHUB_REPOSITORY") != "duongtuanvu/mcp" or os.getenv("GITHUB_REF") != "refs/heads/product":
        raise RuntimeError("Only product branch may publish stable updates")
    existing = None
    try:
        existing = s3.head_object(Bucket=BUCKET, Key=key)
    except Exception as exc:
        if getattr(exc, "response", {}).get("Error", {}).get("Code") not in (
            "404", "NoSuchKey", "NotFound"
        ):
            raise
    if existing:
        if existing["ContentLength"] != archive.stat().st_size or (
            existing.get("Metadata") or {}
        ).get("sha256") != digest:
            raise RuntimeError("Immutable release ID already used for different content")
    else:
        s3.upload_file(str(archive), BUCKET, key, ExtraArgs={
            "ContentType": "application/zip",
            "CacheControl": "public, max-age=3600",
            "Metadata": {"sha256": digest},
        })
    downloaded = s3.get_object(Bucket=BUCKET, Key=key)["Body"]
    try:
        remote_hash = hashlib.sha256()
        for chunk in iter(lambda: downloaded.read(8 * 1024 * 1024), b""):
            remote_hash.update(chunk)
        if remote_hash.hexdigest() != digest:
            raise RuntimeError("Uploaded release artifact verification failed")
    finally:
        downloaded.close()
    return key


def publish_inventory(s3, inventory_path):
    inventory = json.loads(inventory_path.read_text(encoding="utf-8"))
    version = inventory.get("version")
    if version != os.environ.get("LINSUMI_RELEASE_VERSION") or not isinstance(inventory.get("files"), dict):
        raise RuntimeError("Invalid current-stage inventory")
    key = f"updates/inventories/stable/{version}.json"
    data = json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()
    try:
        existing = s3.get_object(Bucket=BUCKET, Key=key)["Body"]
        try:
            old = json.loads(existing.read())
        finally:
            existing.close()
        if old != inventory:
            raise RuntimeError("Immutable inventory conflict")
    except Exception as exc:
        if getattr(exc, "response", {}).get("Error", {}).get("Code") not in ("404", "NoSuchKey", "NotFound"):
            raise
        s3.put_object(Bucket=BUCKET, Key=key, Body=data,
                      ContentType="application/json", CacheControl="private, max-age=3600")
    return key


def main():
    if not all(os.getenv(n) for n in ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY")):
        raise RuntimeError("R2 credentials not provisioned")
    import boto3
    stage = Path(os.environ.get("UPDATE_DIST", "packaging/dist"))
    patches = json.loads((stage / "LinSuMi-Patches.json").read_text(encoding="utf-8"))
    client = boto3.client(
        "s3", region_name="auto",
        endpoint_url="https://" + os.environ["R2_ACCOUNT_ID"] + ".r2.cloudflarestorage.com",
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
    )
    uploaded = []
    for patch in patches:
        manifest = json.loads((stage / patch["manifest"]).read_text(encoding="utf-8"))
        if manifest.get("rolloutPolicy", {}).get("baseVersion") != patch["baseVersion"] or manifest.get("updateType") != "patch":
            raise RuntimeError("Delta manifest mismatch")
        uploaded.append(publish_update(client, stage / patch["archive"], manifest))
    if uploaded:
        publish_inventory(client, stage / "LinSuMi-Stage-Inventory.json")
    print(json.dumps({"uploadedUpdateKeys": uploaded, "count": len(uploaded)}))


if __name__ == "__main__":
    main()
