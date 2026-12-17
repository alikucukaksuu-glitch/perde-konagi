import { validateMedia } from "./validate-media.js";
// Explicit release lock. No external message transmission in this deployment.
const RELEASE_SEND_ENABLED=false;
// Client-generated A4 bytes do not prove order provenance. Independent fail-closed gate.
const ORDER_PDF_SEND_ENABLED=false;
const MAX_REQUEST=17_000_000;
const origins=new Set(["https://perdekonagi.com","https://www.perdekonagi.com"]);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const lines={"0850":"908508403881","0501":"905019415045"};
const endpoint="https://whatsappapi.netgsm.com.tr/v1/netgsm/whatsapp/messages/";
const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store",...headers}});
class HttpError extends Error{constructor(status){super("Request rejected");this.status=status}}
async function boundedForm(req){
  const type=req.headers.get("content-type")||"";
  if(!/^multipart\/form-data\s*;/i.test(type))throw new HttpError(415);
  if(!req.body||Number(req.headers.get("content-length"))>MAX_REQUEST)throw new HttpError(413);
  const reader=req.body.getReader();const chunks=[];let total=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_REQUEST){await reader.cancel();throw new HttpError(413)}chunks.push(value)}}finally{reader.releaseLock()}
  try{return await new Response(new Blob(chunks),{headers:{"content-type":type}}).formData()}catch{throw new HttpError(400)}
}
const base=Deno.env.get("SUPABASE_URL");
const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
async function rpc(name,body){
 const r=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new HttpError(503);return await r.json()
}
async function verifyUser(token){
 const r=await fetch(base+"/auth/v1/user",{headers:{apikey:service,Authorization:"Bearer "+token},signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new HttpError(r.status===401||r.status===403?401:503);
 const u=await r.json();if(!UUID.test(u.id||""))throw new HttpError(401);return u.id;
}
async function digest(file){
 const bytes=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
 return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
}
Deno.serve(async req=>{
 const origin=req.headers.get("origin");
 if(origin&&!origins.has(origin))return json({error:"forbidden"},403);
 const cors=origin?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"authorization,content-type","Vary":"Origin"}:{};
 const respond=(data,status=200)=>json(data,status,cors);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 try{
  if(!["GET","POST"].includes(req.method))throw new HttpError(405);
  const q=new URL(req.url).searchParams,org=q.get("org")||"",bucket=q.get("bucket")||"",contact=q.get("contact")||"",order=q.get("order");
  if(!UUID.test(org)||(order!==null&&!UUID.test(order))||!Object.hasOwn(lines,bucket)||!/^[0-9]{8,15}$/.test(contact))throw new HttpError(400);
  const token=req.headers.get("authorization")?.match(/^Bearer ([\w.-]{1,8192})$/i)?.[1];if(!token)throw new HttpError(401);
  const user=await verifyUser(token);
  const scope={p_org:org,p_user:user,p_bucket:bucket,p_contact:contact};
  const gate=await rpc("konak_wa_media_eligibility_v1",{...scope,p_order:order});
  if(gate.code!==200)return respond({state:"blocked"},[400,403,404,409].includes(gate.code)?gate.code:503);
  if(gate.state!=="ready")return respond({state:gate.state});
  if(order!==null&&!ORDER_PDF_SEND_ENABLED)return respond({state:"order_pdf_unverified"});
  const username=Deno.env.get("KONAK_NETGSM_USERNAME"),password=Deno.env.get("KONAK_NETGSM_PASSWORD");
  if(!RELEASE_SEND_ENABLED||Deno.env.get("KONAK_NETGSM_MEDIA_ENABLED")!=="true"||!username||!password)return respond({state:"media_disabled"});
  if(req.method==="GET")return respond({state:"ready"});
  const form=await boundedForm(req);
  const id=form.get("id"),file=form.get("file");
  if(typeof id!=="string"||!UUID.test(id)||!(file instanceof File)||form.getAll("file").length!==1||form.getAll("id").length!==1)throw new HttpError(400);
  const validated=await validateMedia(file);if(!validated.ok)return respond({state:"invalid_file",error:validated.error},400);
  if(order!==null&&validated.kind!=="document")throw new HttpError(400);
  const hash=await digest(file);
  const reserved=await rpc("konak_wa_media_reserve_v1",{...scope,p_id:id,p_digest:hash,p_kind:validated.kind,p_order:order});
  if(reserved.code!==200)return respond({state:"blocked"},reserved.code===409?409:reserved.code===403?403:503);
  if(reserved.state!=="reserved")return respond({state:reserved.state,provider_id:reserved.provider_id||null});
  let state="unknown",providerId=null;
  try{
    const data=new FormData();data.set("from",lines[bucket]);data.set("to",contact);data.set("type","file");data.set("file",file,validated.name);
    const credentials=btoa(String.fromCharCode(...new TextEncoder().encode(username+":"+password)));
    const r=await fetch(endpoint+validated.kind,{method:"POST",headers:{Authorization:"Basic "+credentials},body:data,redirect:"error",signal:AbortSignal.timeout(30000)});
    const result=await r.json();
    if(r.ok&&result.status===true&&typeof result.data?.id==="string"&&result.data.id.length<=512&&result.data.id.length>0&&String(result.data.from||"").replace(/\D/g,"")===lines[bucket]&&String(result.data.to||"").replace(/\D/g,"")===contact){state="accepted";providerId=result.data.id}
    else if(r.status>=400&&r.status<500&&result.status===false)state="rejected";
  }catch{/* ambiguous outcome must not be automatically retried */}
  const done=await rpc("konak_wa_media_finish_v1",{...scope,p_id:id,p_state:state,p_provider_id:providerId});
  if(done.code!==200)return respond({state:"unknown"});
  return respond({state,provider_id:providerId});
 }catch(error){return respond({error:"request_failed"},error instanceof HttpError?error.status:503)}
});
