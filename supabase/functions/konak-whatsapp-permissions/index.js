import {failure,json,readJson,RequestError,rpc,sendResult,uuid,verifyUser} from "./common.ts";
const origins=new Set(["https://perdekonagi.com","https://www.perdekonagi.com"]);
Deno.serve(async req=>{
 const origin=req.headers.get("origin");
 if(origin&&!origins.has(origin))return json({error:"forbidden"},403);
 const cors=origin?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET,PUT,OPTIONS","Access-Control-Allow-Headers":"authorization,content-type","Vary":"Origin"}:{};
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 let result;
 try{
  if(!["GET","PUT"].includes(req.method))throw new RequestError(405);
  const q=new URL(req.url).searchParams,org=q.get("org")||"",member=q.get("member")||"";
  if(!uuid.test(org)||!uuid.test(member))throw new RequestError(400);
  const token=req.headers.get("authorization")?.match(/^Bearer ([\w.-]{1,8192})$/)?.[1];if(!token)throw new RequestError(401);
  const actor=await verifyUser(token);
  let read=null,text0850=null,text0501=null;
  if(req.method==="PUT"){
   const body=await readJson(req,1024);
   if(!["can_read","can_text_0850","can_text_0501"].every(k=>typeof body[k]==="boolean"))throw new RequestError(400);
   read=body.can_read;text0850=body.can_text_0850;text0501=body.can_text_0501;
  }
  result=sendResult(await rpc("konak_wa_erp_staff_permissions_v2",{p_org:org,p_actor:actor,p_target:member,p_read:read,p_text_0850:text0850,p_text_0501:text0501}));
 }catch(e){result=failure(e)}
 result.headers.set("Cache-Control","no-store");
 for(const [k,v] of Object.entries(cors))result.headers.set(k,v);
 return result;
});
