import {verifyUser,rpc,readJson} from "./common.ts";
import {renderLegacyA4,renderOrderDispatchHtml} from "./render-legacy-a4.mjs";
import {renderCloudflarePreview} from "./cloudflare-preview.mjs";
import css from "./legacy-print-css.mjs";
import {createPdfHandler} from "./handler.mjs";
import {createOrderDispatch,submitNetgsmPdf} from "./dispatch.mjs";
// Explicit release gates: both remain false pending final form, pricing and authorized line tests.
const SEND_RELEASE_ENABLED=false;
const FINAL_LAYOUT_APPROVED=false;
const cloudConfig=()=>({accountId:Deno.env.get("CLOUDFLARE_ACCOUNT_ID")||"",token:Deno.env.get("CLOUDFLARE_BROWSER_TOKEN")||""});
const preview=createPdfHandler({verifyUser,rpc,readJson,renderLegacyA4,renderCloudflarePreview,css,config:cloudConfig});
const dispatch=createOrderDispatch({verifyUser,rpc,readJson,releaseEnabled:SEND_RELEASE_ENABLED,layoutApproved:FINAL_LAYOUT_APPROVED,
 config:()=>{const c=cloudConfig();return {accountId:c.accountId,cfToken:c.token,enabled:Deno.env.get("KONAK_NETGSM_MEDIA_ENABLED")==="true",username:Deno.env.get("KONAK_NETGSM_USERNAME")||"",password:Deno.env.get("KONAK_NETGSM_PASSWORD")||""}},
 renderFinal:(snapshot,c)=>renderCloudflarePreview({html:renderOrderDispatchHtml(snapshot,css),accountId:c.accountId,token:c.cfToken,enabled:true,purpose:"order_dispatch"}),
 submitPdf:submitNetgsmPdf,
 digest:async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("")
});
Deno.serve(req=>{
 const path=new URL(req.url).pathname.replace(/\/$/,"");
 if(path.endsWith("/send-status"))return dispatch(req,"status");
 if(path.endsWith("/send"))return dispatch(req,"send");
 if(path.endsWith("/konak-whatsapp-order-pdf"))return preview(req);
 return new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
});
