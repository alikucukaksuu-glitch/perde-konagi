# Order document preview — staged only

The self-contained HTML renderer consumes the server-only order snapshot. It is not
an authorized replacement for the legacy A4 form and has no external dispatch
capability. Do not expose the snapshot or renderer as a public endpoint.

Validation performed with synthetic data: 11 isolated checks (escaping, amount,
Turkish text, dimensions, invalid inputs and 100 rows), Chromium PDF rendering
(one A4 page for 2 items; 6 A4 pages for a 100-row layout). Existing A4 form,
production notes and category-specific options still need a parity review.

A production renderer requires a sandboxed Chromium worker with network disabled,
bounded job size/time, ephemeral files, and server-only authentication. It must
read the snapshot itself; never trust a browser-supplied PDF or snapshot.
Bind the produced bytes to the verified snapshot and recheck its digest and
recipient before sending. Keep both media release locks closed. The 100-row
pagination sample is synthetic and does not demonstrate actual order totals.

The local Chromium test ran in an isolated test container. Do not disable the
browser sandbox in production. No customer data or outbound messages were used.

## Legacy A4 layout adaptation

The staged v2 renderer reuses the existing A4 category and totals markup from print.js and the exact source print.css. It deliberately omits remote logos, uses only customer-facing pile and wing metadata from the restricted v2 snapshot, rejects unsupported categories and quantities, and removes text clipping in the staged output. This is not yet pixel-identical to the production form. 22 in-memory assertions passed, including 100 items in HTML. The v2 SQL function was applied and checked: two matched snapshots returned valid digests, two were rejected; anon/authenticated execute denied. Browser PDF output of this legacy-layout version is NOT verified because the local test environment could not resolve GitHub. No production renderer or sending lock changes. Run `node --test supabase/staged/order-pdf-renderer/render-legacy-a4.test.mjs` from repo root to repeat the isolated tests. The earlier one-page/six-page PDF rendering tests concern the simpler preview only.

## Cloudflare connection smoke test — 2026-12-18

The corrected physical A4 test passed (GitHub Actions run 50126140682: 1 page for 2 items and 3 pages for 100 items, all markers verified). A temporary protected Supabase Edge Function used the configured CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_BROWSER_TOKEN to generate the synthetic legacy A4 sample through Browser Run. Provider HTTP 200, verified %PDF- header, 74015 bytes. No real customer data or WhatsApp dispatch. The temporary endpoint was subsequently closed (version 2 returns HTTP 410). Secret values and test nonce are not stored in this repository. Production owner-only order rendering endpoint, current-data recheck and verified dispatch integration are still pending. Both send locks remain disabled.
