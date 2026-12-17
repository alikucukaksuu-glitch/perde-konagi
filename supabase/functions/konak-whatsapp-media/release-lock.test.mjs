// Run with: node --test supabase/functions/konak-whatsapp-media/release-lock.test.mjs
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const src=readFileSync(new URL('./index.js',import.meta.url),'utf8');
const org="00000000-0000-4000-8000-000000000001",user="00000000-0000-4000-8000-000000000002",order="00000000-0000-4000-8000-000000000003";
async function run({bucket="0850",orderId=null,method="GET",origin="https://perdekonagi.com",token="mock",gate={code:200,state:"ready"},generalUnlock=false}={}){
 let handler,providerCalls=0,bodyReads=0,reservations=0;
 class Res{constructor(body,{status=200,headers={}}={}){this.body=body;this.status=status;this.headers=headers}async json(){return JSON.parse(this.body)}}
 class Url{constructor(){this.searchParams={get:k=>({org,bucket,contact:"905000000000",order:orderId})[k]??null}}}
 const mockFetch=async(url)=>{if(url.includes("/auth/v1/user"))return {ok:true,json:async()=>({id:user})};if(url.includes("eligibility"))return {ok:true,json:async()=>gate};if(url.includes("reserve")){reservations++;throw Error("forbidden")};providerCalls++;throw Error("forbidden")};
 // Alter only the in-memory copy in the explicit simulated-unlock scenario.
 const code=src.replace(/^import .*;\n/,"").replace("const RELEASE_SEND_ENABLED=false;", "const RELEASE_SEND_ENABLED="+generalUnlock+";");
 new Function("Deno","Response","URL","fetch","AbortSignal","validateMedia",code)({env:{get:k=>k==="KONAK_NETGSM_MEDIA_ENABLED"?"true":"mock"},serve:f=>handler=f},Res,Url,mockFetch,{timeout:()=>null},()=>{throw Error("file check forbidden")});
 const response=await handler({url:"mock",method,headers:{get:k=>k==="origin"?origin:k==="authorization"?(token?"Bearer "+token:null):null},get body(){bodyReads++;throw Error("unexpected body read")}});
 return {status:response.status,data:response.body?await response.json():null,providerCalls,bodyReads,reservations};
}
const cases=[
 ["0850 release locked",{},200,"media_disabled"],
 ["0501 POST release locked",{bucket:"0501",method:"POST"},200,"media_disabled"],
 ["order locked",{orderId:order},200,"order_pdf_unverified"],
 ["order independently locked with simulated general unlock",{orderId:order,method:"POST",generalUnlock:true},200,"order_pdf_unverified"],
 ["tariff unverified",{gate:{code:200,state:"rate_unverified"}},200,"rate_unverified"],
 ["window closed",{gate:{code:200,state:"window_closed"}},200,"window_closed"],
 ["scope denied",{gate:{code:403}},403,"blocked"],
 ["order unavailable",{gate:{code:404},orderId:order},404,"blocked"],
 ["pending sender rejected",{bucket:"pending"},400,null],
 ["missing token",{token:null},401,null],
 ["foreign origin",{origin:"https://example.invalid"},403,null]
];
for(const [name,opts,status,state] of cases)test(name,async()=>{const r=await run(opts);assert.equal(r.status,status);if(state)assert.equal(r.data?.state,state);assert.equal(r.providerCalls,0);assert.equal(r.bodyReads,0);assert.equal(r.reservations,0)});
