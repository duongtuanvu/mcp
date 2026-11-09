# LinSuMi installer: R2 latest publication

Bucket: linsumi-downloads. Public domain: download.linhsumi.io.vn. Stable Home URL: https://ai.linhsumi.io.vn/download.

Branch policy: v4 is development/test only. The product branch is created from v4 and is the **only** public installer release source. Every push to product (including a merge from v4) triggers Windows installer regression/build and, after success, publish-r2. This trigger intentionally has no paths filter. Protect product with a PR/merge rule to avoid accidental direct-push releases. GitHub Actions manual Run workflow requires the workflow on the repository default branch; merging to product does not require that button.

After Windows CI success, publish-r2 uploads releases/<commit>/LinSuMi-Setup.exe, verifies SHA-256, checks current product branch HEAD, then promotes the stable LinSuMi-Setup.exe object and latest.json. The stable public EXE name stays identical and the latest object is overwritten; releases/<commit>/ keeps the per-commit copy.

GitHub Settings > Secrets and variables > Actions: add Secrets LINSUMI_R2_ACCESS_KEY_ID and LINSUMI_R2_SECRET_ACCESS_KEY from an R2 S3 token restricted to bucket linsumi-downloads, Object Read & Write; set variable LINSUMI_R2_PUBLISH_ENABLED to true when ready. Never store credentials in the repository. Without the variable, build works but R2 publish is skipped.

The R2 custom domain must be active and must not override Cache-Control: no-store for latest EXE. No 3-day lifecycle rule on installer bucket. The Worker actually hosting ai.linhsumi.io.vn must be deployed with /download worker-first asset routing. No D1 migration. This flow is distinct from the PC Agent signed auto-update system.


## Safe rerun after a failed R2 publish

The public download keys and latest.json schema remain unchanged. The immutable
releases/<commit>/<filename> key is reused only if size, SHA256 metadata, commit
metadata, and a full-body remote SHA256 all match. If the same commit is rebuilt
with different bytes, the new object is stored at
releases/<commit>/sha256-<artifact-sha256>/<filename>; the old object is never
overwritten. The actual immutable key is recorded in latest.json.

Streaming GET verification uses bounded retries and a checked Content-Range to
resume from the last hashed byte after a read timeout. Unexpected metadata,
incorrect ranges, truncated responses after retries, or checksum corruption
still fail the publication. GitHub job logs record the key, offset and retry.
