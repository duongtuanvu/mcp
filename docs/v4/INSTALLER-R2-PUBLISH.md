# LinSuMi installer: R2 latest publication

Bucket: linsumi-downloads. Public domain: download.linhsumi.io.vn. Stable Home URL: https://ai.linhsumi.io.vn/download.

Branch policy: v4 is development/test only. The product branch is created from v4 and is the **only** public installer release source. Every push to product (including a merge from v4) triggers Windows installer regression/build and, after success, publish-r2. This trigger intentionally has no paths filter. Protect product with a PR/merge rule to avoid accidental direct-push releases. GitHub Actions manual Run workflow requires the workflow on the repository default branch; merging to product does not require that button.

After Windows CI success, publish-r2 uploads releases/<commit>/LinSuMi-Setup.exe, verifies SHA-256, checks current product branch HEAD, then promotes the stable LinSuMi-Setup.exe object and latest.json. The stable public EXE name stays identical and the latest object is overwritten; releases/<commit>/ keeps the per-commit copy.

GitHub Settings > Secrets and variables > Actions: add Secrets LINSUMI_R2_ACCESS_KEY_ID and LINSUMI_R2_SECRET_ACCESS_KEY from an R2 S3 token restricted to bucket linsumi-downloads, Object Read & Write; set variable LINSUMI_R2_PUBLISH_ENABLED to true when ready. Never store credentials in the repository. Without the variable, build works but R2 publish is skipped.

The R2 custom domain must be active and must not override Cache-Control: no-store for latest EXE. No 3-day lifecycle rule on installer bucket. The Worker actually hosting ai.linhsumi.io.vn must be deployed with /download worker-first asset routing. No D1 migration. This flow is distinct from the PC Agent signed auto-update system.
