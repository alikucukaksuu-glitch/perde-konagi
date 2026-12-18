import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const base = process.argv[2];
const routes = [
  ["/", "index.html"], ["/admin.html", "admin.html"],
  ...["admin-pricing-test.mjs","admin-bulk-measurements.mjs","shop-cart.js","product-studio.js","catalog-live.js","collection-storefront.mjs","tul-perde.js","fon-perde.html","guneslik-perde.html","aksesuar.html"].map(name=>["/"+name,name]),
  ...["daire-paketleri.html","daire-paketleri.mjs","daire-paketleri.css","apartment-line-validation.mjs","apartment-navigation.js","admin-apartment-packages.html","admin-apartment-packages.mjs","odeme-tek-form-test.html","odeme-tek-form-test.mjs","supabase/functions/qnbpay-cart-quote/apartment-quote.mjs"].map(name=>["/"+name,name]),
  ["/admin.js", "admin.js"], ["/admin-orders.js", "admin-orders.js"], ["/admin-orders.css", "admin-orders.css"],
  ["/erp/", "erp/index.html"], ["/magaza/", "magaza/index.html"],
  ["/sepet.html", "sepet.html"], ["/bambu-beyaz-zebra-perde.html", "bambu-beyaz-zebra-perde.html"],
  ["/checkout-iyzico.js", "checkout-iyzico.js"],
  ["/kart-canli.html", "kart-canli.html"], ["/kart-canli.mjs", "kart-canli.mjs"],
  ["/kart-canli-banka.js", "kart-canli-banka.js"],
  ["/site-ici-odeme.mjs", "site-ici-odeme.mjs"],
  ["/direct-payment-status.mjs", "direct-payment-status.mjs"],
  ["/kart-canli.css", "kart-canli.css"], ["/teslimat-odeme.css", "teslimat-odeme.css"],
  ["/kart-sonuc-arka-plan.webp", "kart-sonuc-arka-plan.webp"],
  ["/supabase/functions/perde-iyzico-live-start/item-details.mjs", "supabase/functions/perde-iyzico-live-start/item-details.mjs"],
  ["/supabase/functions/perde-iyzico-live-start/terms.js", "supabase/functions/perde-iyzico-live-start/terms.js"],
  ["/magaza/hub.html", "magaza/hub.html"], ["/magaza/hub.js", "magaza/hub.js"],
  ["/magaza/order-new.html", "magaza/order-new.html"],
  ["/magaza/order-new.js", "magaza/order-new.js"]
];

await Promise.all(routes.map(async ([route, asset]) => {
  const url = new URL(route, base);
  url.searchParams.set("cloudflare_release_check", process.env.WORKERS_CI_COMMIT_SHA || process.env.GITHUB_SHA || "local");
  const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(12000) });
  assert.equal(response.status, 200, route);
  const actual = Buffer.from(await response.arrayBuffer());
  const expected = await readFile(`.cloudflare-assets/${asset}`);
  assert.equal(actual.equals(expected), true, route);
  console.log(`Verified ${route}`);
}));

for (const path of ["/supabase/migrations/", "/supabase/functions/perde-iyzico-sandbox/package-preview.mjs", "/supabase/functions/qnbpay-cart-quote/index.ts", "/supabase/functions/perde-iyzico-live-start/index.js", "/admin/", "/admin/index.html"]) {
  const missing = await fetch(new URL(path, base), { signal: AbortSignal.timeout(12000) });
  assert.equal(missing.status, 404, path);
}
