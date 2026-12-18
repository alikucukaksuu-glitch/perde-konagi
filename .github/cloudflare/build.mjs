import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, lstatSync } from "node:fs";
import { dirname, extname, join } from "node:path";

const destination = ".cloudflare-assets";
const publicDirectories = new Set(["admin", "erp", "magaza", "yonetici"]);
// Shared browser modules used by checkout; keep all other backend sources out.
const checkoutModules = new Set([
  "supabase/functions/perde-iyzico-live-start/item-details.mjs",
  "supabase/functions/perde-iyzico-live-start/terms.js",
  "supabase/functions/qnbpay-cart-quote/apartment-quote.mjs"
]);
const publicExtensions = new Set([
  ".html", ".css", ".js", ".mjs", ".png", ".jpg", ".jpeg", ".webp",
  ".svg", ".gif", ".ico", ".woff", ".woff2", ".txt", ".xml", ".avif"
]);
const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0");
const assets = tracked.filter(path => {
  // The live admin entry point is /admin.html. Keep the Pages-only alias off Workers.
  if (path === "admin/index.html") return false;
  const parts = path.split("/");
  return parts.every(part => !part.startsWith(".")) &&
    (parts.length === 1 || publicDirectories.has(parts[0]) || checkoutModules.has(path)) &&
    publicExtensions.has(extname(path).toLowerCase());
});

rmSync(destination, { recursive: true, force: true });
for (const path of assets) {
  if (!lstatSync(path).isFile()) throw new Error(`Unsupported public asset: ${path}`);
  const target = join(destination, path);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(path, target);
}
for (const path of ["index.html", "admin.html", "sepet.html", "erp/index.html", "magaza/index.html", "magaza/order-new.html", "magaza/order-new.js", "daire-paketleri.html", "daire-paketleri.mjs", "apartment-line-validation.mjs", "supabase/functions/qnbpay-cart-quote/apartment-quote.mjs", "admin-apartment-packages.html", "odeme-tek-form-test.mjs"]) {
  if (!assets.includes(path)) throw new Error(`Required public asset missing: ${path}`);
}
console.log(`Prepared ${assets.length} public files.`);
