// PDF preview only. No WhatsApp send operation and no client-supplied HTML.
export function createPdfHandler({verifyUser,rpc,readJson,renderLegacyA4,renderCloudflarePreview,css,config}){
 const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 const origins=new Set(["https://perdekonagi.com","https://www.perdekonagi.com"]);
 const baseHeaders={"Cache-Control":"no-store, private","Pragma":"no-cache","X-Content-Type-Options":"nosniff","Vary":"Origin"};
 return async req=>{
  const origin=req.headers.get("origin");
  const cors=origin&&origins.has(origin)?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Headers":"authorization,content-type,apikey,x-client-info","Access-Control-Expose-Headers":"Content-Disposition, X-KONAK-Snapshot"}:{};
  const headers={...baseHeaders,...cors};
  const json=(state,status=200)=>Response.json({state},{status,headers});
  if(origin&&!origins.has(origin))return json("forbidden",403);
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return json("method_not_allowed",405);
  try{
   const token=req.headers.get("authorization")?.match(/^Bearer ([\w.-]{1,8192})$/i)?.[1];
   if(!token)return json("unauthenticated",401);
   const user=await verifyUser(token);
   const body=await readJson(req,2048);
   if(Object.keys(body).length!==4||!["org","bucket","contact","order"].every(k=>typeof body[k]==="string")||
      !uuid.test(body.org)||!uuid.test(body.order)||!["0850","0501"].includes(body.bucket)||!/^90[0-9]{10}$/.test(body.contact))return json("invalid_request",400);
   const args={p_org:body.org,p_user:user,p_bucket:body.bucket,p_contact:body.contact,p_order:body.order};
   const get=()=>rpc("konak_wa_order_pdf_snapshot_v2",args);
   const first=await get();
   const sameScope=d=>d?.code===200&&d.state==="snapshot_ready"&&/^[a-f0-9]{64}$/.test(d.snapshot_sha256||"")&&
      d.snapshot?.schema_version===2&&d.snapshot.organization_id===body.org&&d.snapshot.order_id===body.order&&d.snapshot.bucket===body.bucket&&d.snapshot.contact===body.contact&&/^\d{1,20}$/.test(d.snapshot.order_number);
   if(!sameScope(first))return json("order_not_verified",[400,403,404,409].includes(first?.code)?first.code:409);
   const {accountId,token:cfToken}=config();
   if(!/^[a-f0-9]{32}$/i.test(accountId||"")||!cfToken?.trim())return json("renderer_unavailable",503);
   let html;
   try{html=renderLegacyA4(first.snapshot,css)}catch{return json("unsupported_order",409)}
   const quota=await rpc("konak_wa_pdf_preview_quota_v1",{p_org:body.org,p_user:user});
   if(quota?.code!==200)return json(quota?.code===429?"rate_limited":"forbidden",quota?.code===429?429:403);
   let pdf;
   try{pdf=await renderCloudflarePreview({html,accountId,token:cfToken,enabled:true})}catch{return json("renderer_unavailable",503)}
   if(!(pdf instanceof Uint8Array)||pdf.length<8||pdf.length>16_000_000||String.fromCharCode(...pdf.slice(0,5))!=="%PDF-")return json("renderer_unavailable",503);
   if(await verifyUser(token)!==user)return json("unauthenticated",401);
   const fresh=await get();
   if(!sameScope(fresh)||fresh.snapshot_sha256!==first.snapshot_sha256)return json("order_changed",409);
   return new Response(pdf,{status:200,headers:{...headers,"Content-Type":"application/pdf","X-KONAK-Snapshot":first.snapshot_sha256,"Content-Disposition":'attachment; filename="KONAK_Onizleme_'+first.snapshot.order_number+'.pdf"'}});
  }catch(e){const status=[400,401,403,413,415].includes(e?.status)?e.status:503;return json(status===401?"unauthenticated":status===503?"unavailable":"invalid_request",status)}
 };
}
