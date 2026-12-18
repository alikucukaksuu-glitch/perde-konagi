// This dispatch path accepts only ERP identifiers and a reviewed snapshot hash.
// All bytes are generated on the server; no uploaded document is accepted.
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const HASH=/^[a-f0-9]{64}$/;
const lines={"0850":"908508403881","0501":"905019415045"};
export function createOrderDispatch({verifyUser,rpc,readJson,renderFinal,submitPdf,digest,config,releaseEnabled=false,layoutApproved=false}){
 const origins=new Set(["https://perdekonagi.com","https://www.perdekonagi.com"]);
 return async (req,action)=>{
  const origin=req.headers.get("origin");
  const headers={"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff","Vary":"Origin",...(origin&&origins.has(origin)?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Headers":"authorization,content-type,apikey,x-client-info"}:{})};
  const json=(state,status=200,extra={})=>Response.json({state,...extra},{status,headers});
  if(origin&&!origins.has(origin))return json("forbidden",403);
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return json("method_not_allowed",405);
  if(!["status","send"].includes(action))return json("invalid_request",400);
  try{
   const token=req.headers.get("authorization")?.match(/^Bearer ([\w.-]{1,8192})$/i)?.[1];
   if(!token)return json("unauthenticated",401);
   const user=await verifyUser(token),body=await readJson(req,2048);
   const keys=action==="send"?["org","bucket","contact","order","snapshot_digest"]:["org","bucket","contact","order"];
   if(Object.keys(body).length!==keys.length||!keys.every(k=>typeof body[k]==="string")||
     !UUID.test(body.org)||!UUID.test(body.order)||!Object.hasOwn(lines,body.bucket)||!/^90\d{10}$/.test(body.contact)||
     (action==="send"&&!HASH.test(body.snapshot_digest)))return json("invalid_request",400);
   const scope={p_org:body.org,p_user:user,p_bucket:body.bucket,p_contact:body.contact,p_order:body.order};
   const first=await rpc("konak_wa_order_pdf_snapshot_v2",scope);
   const matches=d=>d?.code===200&&d.state==="snapshot_ready"&&HASH.test(d.snapshot_sha256||"")&&
      d.snapshot?.schema_version===2&&d.snapshot.organization_id===body.org&&d.snapshot.order_id===body.order&&
      d.snapshot.bucket===body.bucket&&d.snapshot.contact===body.contact&&/^\d{1,20}$/.test(d.snapshot.order_number);
   if(!matches(first))return json("order_not_verified",[400,403,404,409].includes(first?.code)?first.code:409);
   if(first.send_state!=="ready")return json(["rate_unverified","window_closed"].includes(first.send_state)?first.send_state:"not_ready");
   if(!releaseEnabled||!layoutApproved)return json("release_locked");
   const conf=config();
   if(!conf.enabled||!conf.username||!conf.password||!conf.accountId||!conf.cfToken)return json("configuration_missing");
   if(action==="status")return json("ready",200,{snapshot_digest:first.snapshot_sha256});
   if(first.snapshot_sha256!==body.snapshot_digest)return json("order_changed",409);
   const quota=await rpc("konak_wa_pdf_preview_quota_v1",{p_org:body.org,p_user:user});
   if(quota?.code!==200)return json(quota?.code===429?"rate_limited":"forbidden",quota?.code===429?429:403);
   let pdf;
   try{pdf=await renderFinal(first.snapshot,conf)}catch{return json("renderer_unavailable",503)}
   if(!(pdf instanceof Uint8Array)||pdf.length<8||pdf.length>16_000_000||String.fromCharCode(...pdf.slice(0,5))!=="%PDF-")return json("renderer_unavailable",503);
   if(await verifyUser(token)!==user)return json("unauthenticated",401);
   const pdfDigest=await digest(pdf);
   const reserved=await rpc("konak_wa_order_pdf_reserve_v1",{...scope,p_snapshot_digest:first.snapshot_sha256,p_pdf_digest:pdfDigest});
   if(reserved?.code!==200||reserved.state!=="reserved"||!UUID.test(reserved.id||"")){
     return json(reserved?.state==="already_recorded"?"already_recorded":reserved?.state==="order_changed"?"order_changed":reserved?.state==="window_closed"?"window_closed":reserved?.state==="rate_unverified"?"rate_unverified":"reservation_blocked",reserved?.code===403?403:reserved?.code===409?409:200);
   }
   let state="unknown",providerId=null;
   try{
    const result=await submitPdf({pdf,from:lines[body.bucket],to:body.contact,filename:"KONAK_Siparis_"+first.snapshot.order_number+".pdf",username:conf.username,password:conf.password});
    if(result?.state==="accepted"&&typeof result.providerId==="string"&&result.providerId.length>0&&result.providerId.length<=512){state="accepted";providerId=result.providerId}
    else if(result?.state==="rejected")state="rejected";
   }catch{/* No retry on uncertainty. Reservation persists. */}
   try{
    const done=await rpc("konak_wa_media_finish_v1",{p_id:reserved.id,p_org:body.org,p_user:user,p_bucket:body.bucket,p_contact:body.contact,p_state:state,p_provider_id:providerId});
    if(done?.code!==200)return json("unknown");
   }catch{return json("unknown")}
   return json(state);
  }catch(e){const status=[400,401,403,413,415].includes(e?.status)?e.status:503;return json(status===401?"unauthenticated":status===503?"unavailable":"invalid_request",status)}
 };
}
export async function submitNetgsmPdf({pdf,from,to,filename,username,password},fetchImpl=fetch){
 const data=new FormData();
 data.set("from",from);data.set("to",to);data.set("type","file");
 data.set("file",new Blob([pdf],{type:"application/pdf"}),filename);
 const basic=btoa(String.fromCharCode(...new TextEncoder().encode(username+":"+password)));
 const r=await fetchImpl("https://whatsappapi.netgsm.com.tr/v1/netgsm/whatsapp/messages/document",{
  method:"POST",headers:{Authorization:"Basic "+basic},body:data,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(30000)
 });
 const result=await r.json(),digits=x=>String(x||"").replace(/\D/g,"");
 if(r.ok&&result.status===true&&typeof result.data?.id==="string"&&result.data.id.length<=512&&result.data.id.length>0&&digits(result.data.from)===from&&digits(result.data.to)===to)return {state:"accepted",providerId:result.data.id};
 if(r.status>=400&&r.status<500&&result.status===false)return {state:"rejected"};
 return {state:"unknown"};
}
