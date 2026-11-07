#!/usr/bin/env python3
"""Publish StudyTV's signed APK to an isolated prefix of the existing R2 download bucket.

This script intentionally never writes any LinSuMi installer/update object.
No GitHub Artifact, Release, or write-scoped GitHub token is required.
"""
import hashlib
import json
import os
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

BUCKET = "linsumi-downloads"
PREFIX = "studytv/"
RELEASE_BRANCH = "studytv-poc-native"
VERSION = "v1.0.10"
VERSION_CODE = 20
FILENAME = "StudyTV-PoC-v1.0.10.apk"
PUBLIC_BASE = "https://download.linhsumi.io.vn/"


def digest_file(file):
    h = hashlib.sha256()
    with file.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def current_head(token):
    req = Request(
        "https://api.github.com/repos/duongtuanvu/mcp/git/ref/heads/" + RELEASE_BRANCH,
        headers={
            "Authorization": "Bearer " + token,
            "Accept": "application/vnd.github+json",
            "User-Agent": "StudyTV-R2-Publisher",
        },
    )
    with urlopen(req, timeout=25) as response:
        return json.load(response)["object"]["sha"]


def validate_apk(file):
    if file.name != FILENAME or not file.is_file():
        raise RuntimeError("Expected APK not found: " + FILENAME)
    if file.stat().st_size < 20000 or file.stat().st_size > 50_000_000:
        raise RuntimeError("Unexpected APK size")
    if not zipfile.is_zipfile(file):
        raise RuntimeError("Not an Android APK (ZIP format)")
    with zipfile.ZipFile(file) as apk:
        files = set(apk.namelist())
        if "AndroidManifest.xml" not in files or "classes.dex" not in files:
            raise RuntimeError("AndroidManifest.xml or classes.dex missing")


def verify(s3, key, size, sha, commit):
    if not key.startswith(PREFIX):
        raise RuntimeError("R2 object outside StudyTV prefix")
    meta = s3.head_object(Bucket=BUCKET, Key=key)
    if (meta["ContentLength"] != size
            or meta.get("Metadata", {}).get("sha256") != sha
            or meta.get("Metadata", {}).get("commit") != commit):
        raise RuntimeError("R2 metadata mismatch for " + key)
    body = s3.get_object(Bucket=BUCKET, Key=key)["Body"]
    h = hashlib.sha256()
    try:
        for block in iter(lambda: body.read(1024 * 1024), b""):
            h.update(block)
    finally:
        body.close()
    if h.hexdigest() != sha:
        raise RuntimeError("R2 download checksum mismatch for " + key)


def put_apk(s3, file, key, sha, commit):
    if not key.startswith(PREFIX):
        raise RuntimeError("Refusing write outside StudyTV prefix")
    s3.upload_file(
        str(file), BUCKET, key,
        ExtraArgs={
            "ContentType": "application/vnd.android.package-archive",
            "ContentDisposition": 'attachment; filename="' + FILENAME + '"',
            "CacheControl": "no-store, max-age=0",
            "Metadata": {"sha256": sha, "commit": commit},
        },
    )
    verify(s3, key, file.stat().st_size, sha, commit)


def main():
    if (os.getenv("GITHUB_REPOSITORY") != "duongtuanvu/mcp"
            or os.getenv("GITHUB_REF") != "refs/heads/" + RELEASE_BRANCH):
        raise RuntimeError("Only the isolated StudyTV branch may publish")
    commit = os.environ["GITHUB_SHA"].lower()
    if len(commit) != 40 or any(char not in "0123456789abcdef" for char in commit):
        raise RuntimeError("Invalid commit SHA")
    file = Path(os.environ.get("STUDYTV_APK_PATH", "studytv-poc/" + FILENAME)).resolve()
    validate_apk(file)
    sha = digest_file(file)

    import boto3
    client = boto3.client(
        "s3", region_name="auto",
        endpoint_url="https://" + os.environ["R2_ACCOUNT_ID"] + ".r2.cloudflarestorage.com",
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
    )

    # Immutable per-commit object is uploaded first.
    versioned_key = PREFIX + "releases/" + commit + "/" + FILENAME
    try:
        verify(client, versioned_key, file.stat().st_size, sha, commit)
    except Exception as exc:
        code = getattr(exc, "response", {}).get("Error", {}).get("Code")
        if code not in ("404", "NoSuchKey", "NotFound"):
            raise
        put_apk(client, file, versioned_key, sha, commit)

    # A late/obsolete build must never replace the current download.
    if current_head(os.environ["GITHUB_TOKEN"]) != commit:
        print(json.dumps({"published": True, "promoted": False, "reason": "stale_commit",
                          "versionedUrl": PUBLIC_BASE + versioned_key}))
        return

    stable_key = PREFIX + FILENAME
    latest_apk_key = PREFIX + "StudyTV-latest.apk"
    for key in (stable_key, latest_apk_key):
        put_apk(client, file, key, sha, commit)

    manifest = {
        "version": VERSION,
        "versionCode": VERSION_CODE,
        "signingCertificateSha256": "cb6d2378d6057b66ebcb1f1d6afb265404ff36d2d96c67ba337f4fecf421ad1e",
        "filename": FILENAME,
        "sha256": sha,
        "size": file.stat().st_size,
        "commit": commit,
        "url": PUBLIC_BASE + stable_key,
        "latestUrl": PUBLIC_BASE + latest_apk_key,
        "versionedUrl": PUBLIC_BASE + versioned_key,
        "publishedAt": datetime.now(timezone.utc).isoformat(),
    }
    client.put_object(
        Bucket=BUCKET, Key=PREFIX + "latest.json",
        Body=(json.dumps(manifest, ensure_ascii=False) + "\n").encode("utf-8"),
        ContentType="application/json", CacheControl="no-store, max-age=0",
    )
    print(json.dumps({"published": True, "promoted": True, **manifest}))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("StudyTV R2 publication failed: " + str(error), file=sys.stderr)
        sys.exit(1)
