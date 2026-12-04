# SEO P0 — Monster Math

Initial SEO implementation commit: `13558275077c6d71eeb6141698125c71ea5cfec2`. Target branch: `feature/monster-math-camera-web`. Market: Vietnam.

## Implemented

- Build-time SEO registry validation against the generated sitemap and HTML output: title, description, H1, canonical, Open Graph, language, duplicate metadata, noindex rules, URL uniqueness and route coverage.
- Build-time JSON-LD: WebSite, WebPage and BreadcrumbList. No invented publisher credentials, author claims, ratings or review markup.
- Visible breadcrumbs and crawlable links between grade landing pages.
- Build revision metadata for production/source traceability.
- Read-only production verification script: HTTP status/content type, robots, sitemap, canonical, noindex, schema presence, 404 and revision.
- Question-bank triage script; it does not edit content or clear `needsReview`. CI runs it after bank generation and uploads its JSON report as a separate artifact. Initial run audited 60 banks / 62,412 questions: no structural failures, missing explanations or explicit `needsReview`; 8 wording flags were found in multi-step box questions. The generator now requires at least two equal boxes for these tasks, bank version is v8 to invalidate stale cache, and regression tests guard this invariant. Re-audit on v8: 60 banks / 62,412 questions, 0 invalid banks, 0 missing explanations, 0 explicit `needsReview`, 0 wording flags. The audit remains non-blocking because it is structural/heuristic triage, not teacher certification.
- Existing Vite MPA and Cloudflare Workers + D1 architecture retained. No D1 migration or runtime SEO database request.

## Production verification — 2026-12-04

Production serves bank v8. Build-time revision metadata is now checked against the expected GitHub SHA by the CI production verifier.

- Sitemap: 28 URLs; robots.txt exposes sitemap and blocks `/api/` and `/admin`.
- Browser smoke checks: home, practice grade 3, exam lookup TIMO and game route render. A non-existent path renders the designed not-found page; the new CI production verifier checks the exact HTTP 404 status and all sitemap routes.
- Schema.org Validator: homepage, grade 3 practice, exam creation and TIMO detail each parsed with 0 errors and 0 warnings.
- Lighthouse / PageSpeed lab runs (single-run measurements; not field CWV):
  - Home mobile latest run: Performance 90, FCP 1.7s, LCP 3.2s, TBT 0ms, CLS 0.000. Image-delivery opportunity 88 KiB and render-blocking opportunity 150ms. Mobile LCP remains above the 2.5s target.
  - Home desktop: Performance 100, FCP 0.4s, LCP 0.8s, TBT 0ms, CLS 0.002.
  - Grade 3 practice mobile: Performance 100, FCP 1.5s, LCP 1.5s, TBT 0ms, CLS 0.014.
  - Grade 3 practice desktop: Performance 100, FCP 0.4s, LCP 0.4s, TBT 0ms, CLS 0.005.
- PageSpeed reports show no CrUX field data. Do not treat Lighthouse lab scores as real-user Core Web Vitals.
- Google Search Console (2026-12-04): verified owner confirmed, sitemap submitted with Success and 28 discovered URLs. Homepage and /kho-bai-tap/ were unknown to Google; indexing requests for both were accepted. Page indexing and crawl stats were still processing. No claim that these pages are already indexed.

## Remaining P0 gates

1. Review the v8 audit artifact and teacher-review flagged content before publishing topic-level landing pages. The current heuristic audit reports 0 flags but is not a substitute for pedagogical review.
2. CI now runs the read-only production verifier after the Cloudflare auto-deploy, waiting for the expected revision; it checks HTTP 200 for all sitemap URLs, HTTP 404 for a nonexistent URL, game noindex, robots, schema and revision consistency.
3. Search Console onboarding completed; review indexing coverage and crawl data when Google has processed them.
4. Improve and re-measure homepage mobile LCP (current 3.2s lab result) before calling performance target met.
5. Field CWV remain unmeasurable until CrUX has enough real-user traffic.

No topic/subject page expansion until question content has been editorially reviewed. Keep camera/game routes noindex. Do not collect children's personal data in analytics.

## Deployment and safety

The target branch triggers Cloudflare Workers Builds. Branch updates therefore deploy production. No D1 migrations, secrets, Cloudflare settings or runtime APIs were changed by the SEO implementation.

## Follow-up — 2026-12-04

- Latest app baseline `1f93a78`: six camera adventure maps; 146/146 tests passed and Workers Builds: hoc succeeded. Initial production verifier timed out before deploy, so re-verification is required.
- Latest pre-optimization homepage mobile lab: performance 94, LCP 3.0s, FCP 1.5s, TBT 0ms, CLS 0.011. Homepage font stylesheet deferred only in the built homepage, preserving the shared HTML template for generated exam/practice pages. Responsive WebP candidates: 480px 13,104 bytes and 800px 26,580 bytes (original 1200px 105,292 bytes retained for large/high-DPR displays). Responsive preload and image candidate lists match; fixed dimensions and accessible alt are preserved. Post-deployment remeasurement is required.

- CI production check is skipped for pull requests, runs after artifacts are uploaded, retries deployment revision mismatch up to 60 attempts, and reports failure instead of masking an unsuccessful verification. No runtime, D1, game logic or bank changes in this optimization.
