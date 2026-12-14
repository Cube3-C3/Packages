# Projection content policy

The standalone HTML loads `content-policy.json` from the same GitHub ref as the eleven knowledge and presentation catalogs. Missing or invalid policy blocks the first load and preserves the previous snapshot on refresh.

- school: profile bounds, visibility horizon, relative relevance weights.
- law_forms: selection order of registered physical law forms, retaining the vector-grade eligibility check.
- feed: fallback ordering priorities; catalog record priority still wins.
- labels: fallback family, role, representation and unit labels; bilingual related-law headings. Registered usage and unit names still win.
- numbers: numeric display thresholds and legacy constant exceptions. Stored values are unchanged.
- customary_metric_reference: comparison scale IDs from the existing unit catalog.
- collections: titles and relation/operation wheel order for derived posts; members remain derived from registered rules and law metadata.
- legacy_algebra_families: compatibility classification.

No changes to the knowledge catalogs, transformation or dimension engines, CSS, or user state. UI gesture thresholds, navigation and pagination remain in HTML. Composition and ranking algorithms remain the interpreters.

To preview, use the updated HTML with `?ref=projection/content-policy`. The default ref stays dev.

Tests: `node --test tests/projection/*.test.cjs`. Browser test: `node tests/projection/navigation-browser.cjs` (requires Playwright/Chromium).
