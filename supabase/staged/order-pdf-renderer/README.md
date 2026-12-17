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
