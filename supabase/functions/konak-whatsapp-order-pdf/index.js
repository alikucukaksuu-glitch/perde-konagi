import {verifyUser,rpc,readJson} from "./common.ts";
import {renderLegacyA4} from "./render-legacy-a4.mjs";
import {renderCloudflarePreview} from "./cloudflare-preview.mjs";
import css from "./legacy-print-css.mjs";
import {createPdfHandler} from "./handler.mjs";
Deno.serve(createPdfHandler({verifyUser,rpc,readJson,renderLegacyA4,renderCloudflarePreview,css,
 config:()=>({accountId:Deno.env.get("CLOUDFLARE_ACCOUNT_ID")||"",token:Deno.env.get("CLOUDFLARE_BROWSER_TOKEN")||""})}));
