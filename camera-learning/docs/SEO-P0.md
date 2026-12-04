# SEO P0 — Monster Math

Base implementation: `13558275077c6d71eeb6141698125c71ea5cfec2`. Target branch: `feature/monster-math-camera-web`. Market: Vietnam.

## Implemented

- Build-time SEO registry validation against the generated sitemap and HTML output: title, description, H1, canonical, Open Graph, language, duplicate metadata, noindex rules, URL uniqueness and route coverage.
- Build-time JSON-LD: WebSite, WebPage and BreadcrumbList. No invented publisher credentials, author claims, ratings or review markup.
- Visible breadcrumbs and crawlable links between grade landing pages.
- Build revision metadata for production/source traceability.
- Read-only production verification script: HTTP status/content type, robots, sitemap, canonical, noindex, schema presence, 404 and revision.
- Question-bank triage script; it does not edit content or clear `needsReview`. CI runs it after bank generation and uploads its JSON report as a separate artifact. Initial run audited 60 banks / 62,412 questions: no structural failures, missing explanations or explicit `needsReview`; 8 wording flags were found in multi-step box questions. The generator now requires at least two equal boxes for these tasks, bank version is bumped to v8 to invalidate stale cache, and a regression test guards this invariant. The audit remains non-blocking because flagged content requires editorial review, not an automatic production build failure.
- Existing Vite MPA and Cloudflare Workers + D1 architecture retained. No D1 migration or runtime SEO database request.

## Production verification — 2026-12-04

Production revision confirmed from HTML: `13558275077c6d71eeb6141698125c71ea5cfec2`.

- Sitemap: 28 URLs; robots.txt exposes sitemap and blocks `/api/` and `/admin`.
- Browser smoke checks: home, practice grade 3, exam lookup TIMO and game route render. A non-existent path renders the designed not-found page; exact HTTP status still needs the automated `seo:verify` run.
- Schema.org Validator: homepage, grade 3 practice, exam creation and TIMO detail each parsed with 0 errors and 0 warnings.
- Lighthouse / PageSpeed lab runs (single-run measurements; not field CWV):
  - Home mobile: Performance 93, FCP 1.5s, LCP 3.2s, TBT 0ms, CLS 0.011. Image-delivery opportunity 88 KiB and render-blocking opportunity 720ms.
  - Home desktop: Performance 100, FCP 0.4s, LCP 0.8s, TBT 0ms, CLS 0.002.
  - Grade 3 practice mobile: Performance 100, FCP 1.5s, LCP 1.5s, TBT 0ms, CLS 0.014.
  - Grade 3 practice desktop: Performance 100, FCP 0.4s, LCP 0.4s, TBT 0ms, CLS 0.005.
- PageSpeed reports show no CrUX field data. Do not treat Lighthouse lab scores as real-user Core Web Vitals.
- Google Search Console is not authenticated in the connected browser. Property ownership, sitemap submission, URL inspection and index coverage remain pending owner access.

## Remaining P0 gates

1. Run `npm run seo:content:audit` in CI and review its uploaded artifact; triage flags require teacher/editor review before content is eligible for new indexable pages.
2. Run `npm run seo:verify` against production after deploy to confirm exact HTTP 200/404 statuses and one consistent revision.
3. Sign in to the Google account that owns Search Console; verify the domain property, submit `https://hoc.linhsumi.io.vn/sitemap.xml`, inspect representative URLs and review indexing exclusions.
4. Improve and re-measure homepage mobile LCP (current 3.2s lab result) before calling performance target met.
5. Field CWV remain unmeasurable until CrUX has enough real-user traffic.

No topic/subject page expansion until question content has been editorially reviewed. Keep camera/game routes noindex. Do not collect children's personal data in analytics.

## Deployment and safety

The target branch triggers Cloudflare Workers Builds. Branch updates therefore deploy production. No D1 migrations, secrets, Cloudflare settings or runtime APIs were changed by the SEO implementation.
