# Free learning and optional manual ads
All learning features are free. Login remains for private profiles and sync. Legacy entitlement/audit tables are read-only. Mutation endpoint returns 410.

Before activation:
1. Apply additive migration 0008_site_ad_settings.sql separately. No remote DB writes are included in this change.
2. Obtain AdSense approval and manual responsive display unit IDs. In Google settings configure child treatment, disable personalization, Auto ads, anchors, vignette, rewarded ads and inappropriate categories. Local configuration cannot verify external settings.
3. Review applicable consent/privacy rules and the shared-origin third-party script trust boundary. Initial rollout: VN only, public non-form pages, signed-out browsers without app storage, optional per-page parent consent. These checks reduce risks but are not proof of parental identity or isolation from changes in other tabs. Consider separating public portal and game origins before broadening delivery.
4. Open /admin/ via Cloudflare Access, enter publisher ID, one or two slot IDs, and page groups. /ads.txt publishes the configured publisher record even when ads are off. Default OFF. Do not enable before privacy and policy review.
5. Verify using approved test methods, never click own ads. No auto-refresh. Failed config stays OFF. Toggle applies to new requests, not already-loaded scripts.
Official guidance: https://support.google.com/adsense/answer/3248194 and https://support.google.com/adsense/answer/9042142 .
