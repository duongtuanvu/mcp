#!/usr/bin/env python3
"""Resolve immutable PC runtime inventories for delta releases.

Only read signed-release records from Monitor and prior immutable R2 artifacts.
Legacy full ZIPs are hashed once; subsequent builds reuse tiny R2 inventories.
"""
import hashlib
import json
import os
import tempfile
import zipfile
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

BUCKET = "linsumi-downloads"
PREFIX = "updates/inventories/stable/"
MIN_BASE = (4, 0, 20)


def version_key(version):
    parts = version.split(".")
    if len(parts) != 3 or not all(part.isdigit() for part in parts):
        raise RuntimeError("UNEXPECTED_RELEASE_VERSION")
    return tuple(map(int, parts))


def s3_client():
    for name in ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"):
        if not os.environ.get(name):
            raise RuntimeError("R2_ENV_MISSING:" + name)
    import boto3
    return boto3.client(
        "s3", region_name="auto",
        endpoint_url="https://" + os.environ["R2_ACCOUNT_ID"] + ".r2.cloudflarestorage.com",
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
    )


def read_inventory(s3, version):
    key = PREFIX + version + ".json"
    try:
        body = s3.get_object(Bucket=BUCKET, Key=key)["Body"]
        try:
            inventory = json.loads(body.read())
        finally:
            body.close()
    except Exception as exc:
        if getattr(exc, "response", {}).get("Error", {}).get("Code") in ("404", "NoSuchKey", "NotFound"):
            return None
        raise
    if inventory.get("version") != version or not isinstance(inventory.get("files"), dict):
        raise RuntimeError("INVENTORY_INVALID:" + version)
    return inventory


def inventory_from_legacy_full(s3, release):
    release_id = release["id"]
    key = "updates/stable/" + release_id + ".zip"
    with tempfile.TemporaryDirectory(prefix="linsumi-base-") as td:
        filepath = Path(td) / "full.zip"
        body = s3.get_object(Bucket=BUCKET, Key=key)
        expected = (body.get("Metadata") or {}).get("sha256")
        if not expected:
            raise RuntimeError("LEGACY_RELEASE_HASH_MISSING:" + release["version"])
        digest = hashlib.sha256()
        try:
            with filepath.open("wb") as target:
                for chunk in iter(lambda: body["Body"].read(8 * 1024 * 1024), b""):
                    digest.update(chunk)
                    target.write(chunk)
        finally:
            body["Body"].close()
        if digest.hexdigest() != expected:
            raise RuntimeError("LEGACY_RELEASE_HASH_MISMATCH:" + release["version"])
        with zipfile.ZipFile(filepath) as archive:
            patch = json.loads(archive.read("patch-manifest.json"))
            if patch.get("type") != "full" or patch.get("version") != release["version"]:
                raise RuntimeError("LEGACY_FULL_REQUIRED:" + release["version"])
            files = {}
            for filename in patch["files"]:
                hasher = hashlib.sha256()
                with archive.open(filename) as source:
                    for chunk in iter(lambda: source.read(8 * 1024 * 1024), b""):
                        hasher.update(chunk)
                files[filename] = hasher.hexdigest()
    return {"version": release["version"], "files": files}


def save_inventory(s3, inventory):
    key = PREFIX + inventory["version"] + ".json"
    data = json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()
    existing = read_inventory(s3, inventory["version"])
    if existing:
        if existing != inventory:
            raise RuntimeError("IMMUTABLE_INVENTORY_CONFLICT:" + inventory["version"])
        return
    s3.put_object(Bucket=BUCKET, Key=key, Body=data,
                  ContentType="application/json", CacheControl="private, max-age=3600")


def release_list():
    key = os.environ.get("MONITOR_RELEASE_ADMIN_KEY")
    url = os.environ.get("MONITOR_URL", "https://ai.linhsumi.io.vn").rstrip("/")
    if not key:
        raise RuntimeError("MONITOR_RELEASE_ADMIN_KEY_MISSING")
    req = Request(
        url + "/api/admin/releases",
        headers={
            "x-monitor-release-admin-key": key,
            "User-Agent": "Mozilla/5.0 (compatible; LinSuMiRelease/1.0; +https://ai.linhsumi.io.vn)",
            "Accept": "application/json",
        }
    )
    with urlopen(req, timeout=30) as response:
        if response.headers.get("x-linsumi-delta-protocol") != "signed-base-manual-v1":
            raise RuntimeError("PRODUCTION_WORKER_DELTA_PROTOCOL_NOT_DEPLOYED")
        return json.load(response)["releases"]


def prepare():
    output = Path(os.environ.get("UPDATE_DIST", "packaging/dist")) / "baselines"
    output.mkdir(parents=True, exist_ok=True)
    version = os.environ["LINSUMI_RELEASE_VERSION"]
    target = version_key(version)
    eligible = {}
    for release in release_list():
        try:
            base = version_key(release["version"])
        except (KeyError, RuntimeError):
            continue
        if release.get("channel") != "stable" or release.get("revoked_at") or not MIN_BASE <= base < target:
            continue
        # Prefer the newest release record for each version.
        eligible.setdefault(release["version"], release)
    versions = sorted(eligible, key=version_key)
    # Retain 4.0.20 as an upgrade anchor and the eight newest patch baselines.
    chosen = set(versions[-8:])
    if "4.0.20" in eligible:
        chosen.add("4.0.20")
    if not chosen:
        raise RuntimeError("NO_SUPPORTED_DELTA_BASELINE")
    s3 = s3_client()
    for base in sorted(chosen, key=version_key):
        inventory = read_inventory(s3, base)
        if inventory is None:
            release = eligible[base]
            if release.get("update_type") != "full":
                raise RuntimeError("MISSING_PATCH_BASELINE_INVENTORY:" + base)
            inventory = inventory_from_legacy_full(s3, release)
            save_inventory(s3, inventory)
        (output / (base + ".json")).write_text(json.dumps(inventory), encoding="utf-8")
        print("DELTA_BASELINE_READY:", base, "files:", len(inventory["files"]))


if __name__ == "__main__":
    prepare()
