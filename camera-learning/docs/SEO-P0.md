# SEO P0 — Monster Math (draft)

Base: c67f447a219a03982408be6e8e80d9a3303f8313. This change preserves the existing exam/sitemap generator, Vite MPA, Cloudflare Workers + D1, game camera and bank versions. No migrations or runtime database requests.

- Build validates the existing generated sitemap against dist HTML, checks canonical/title/description/H1/OG and noindex, adds WebSite/WebPage/BreadcrumbList and visible breadcrumbs, links sibling grade pages, adds commit revision metadata when available. No claims of teacher review or invented organization/rating data.
- `npm test` includes SEO unit tests; `npm run build` includes the build gate. `npm run seo:content:audit` after bank generation reports structural/wording issues without editing question banks or clearing review flags. It is not pedagogical certification.
- `npm run seo:verify` is a read-only production check for status, canonical, noindex, schema, sitemap, 404 and revision. Expected to fail on production until the changes are deployed.
- Pending: actual full test/build and mobile regression, Search Console ownership + sitemap submission, URL Inspection and coverage, mobile/desktop PageSpeed and field CWV, teacher review and privacy-safe analytics design. Do not publish subject/topic pages before content review. Organization markup deferred until publisher identity is verified.
- Deployment safety: branch is connected to Cloudflare Workers Builds. Do not update branch or deploy without permission. This draft has no changes to Cloudflare settings.
