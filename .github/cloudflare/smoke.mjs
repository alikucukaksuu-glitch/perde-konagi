import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const base = process.argv[2];
const routes = [
  ["/", "index.html"], ["/admin.html", "admin.html"],
  ["/erp/", "erp/index.html"], ["/magaza/", "magaza/index.html"],
  ["/sepet.html", "sepet.html"], ["/bambu-beyaz-zebra-perde.html", "bambu-beyaz-zebra-perde.html"],
  ["/checkout-iyzico.js", "checkout-iyzico.js"],
  ["/magaza/order-new.html", "magaza/order-new.html"],
  ["/magaza/order-new.js", "magaza/order-new.js"]
];

await Promise.all(routes.map(async ([route, asset]) => {
  const url = new URL(route, base);
  url.searchParams.set("cloudflare_release_check", process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA || "local");
  const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(12000) });
  assert.equal(response.status, 200, route);
  const actual = Buffer.from(await response.arrayBuffer());
  const expected = await readFile(`.cloudflare-assets/${asset}`);
  assert.equal(actual.equals(expected), true, route);
  console.log(`Verified ${route}`);
}));

const missing = await fetch(new URL("/supabase/migrations/", base), { signal: AbortSignal.timeout(12000) });
assert.equal(missing.status, 404);
