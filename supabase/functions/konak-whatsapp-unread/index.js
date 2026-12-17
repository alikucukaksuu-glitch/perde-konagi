import {failure,json,readJson,RequestError,rpc,sendResult,uuid,verifyUser} from "./common.ts";
const origins=new Set(["https://perdekonagi.com","https://www.perdekonagi.com"]);
Deno.serve(async req=>{
 const origin=req.headers.get("origin");
 if(origin&&!origins.has(origin))return json({error:"forbidden"},403);
 const cors=origin?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"authorization,content-type","Vary":"Origin"}:{};
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 let result;
 try{
  if(!["GET","POST"].includes(req.method))throw new RequestError(405);
  const q=new URL(req.url).searchParams,org=q.get("org")||"",bucket=q.get("bucket")||"";
  if(!uuid.test(org)||!["0850","0501","pending"].includes(bucket))throw new RequestError(400);
  const token=req.headers.get("authorization")?.match(/^Bearer ([\w.-]{1,8192})$/)?.[1];if(!token)throw new RequestError(401);
  const user=await verifyUser(token);
  let contact=null,sequences=null;
  if(req.method==="POST"){
   const body=await readJson(req,4096);contact=body.contact;sequences=body.sequences;
   if(typeof contact!=="string"||!/^[A-Za-z0-9._-]{1,128}$/.test(contact)||!Array.isArray(sequences)||sequences.length<1||sequences.length>50||
      !sequences.every(s=>typeof s==="string"&&/^[0-9]{1,19}$/.test(s)&&BigInt(s)>0n&&BigInt(s)<=9223372036854775807n))throw new RequestError(400);
  }
  result=sendResult(await rpc("konak_wa_erp_unread_v1",{p_org:org,p_user:user,p_bucket:bucket,p_contact:contact,p_sequences:sequences}));
 }catch(e){result=failure(e)}
 result.headers.set("Cache-Control","no-store");
 for(const [k,v] of Object.entries(cors))result.headers.set(k,v);
 return result;
});
