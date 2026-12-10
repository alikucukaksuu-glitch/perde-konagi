const ORIGINS=new Set(["https://perdekonagi.com","https://www.perdekonagi.com"]);
const BASE=Deno.env.get("SUPABASE_URL")||"https://rwylhxrtggsicieuyjrm.supabase.co";
const APIKEY=Deno.env.get("SUPABASE_ANON_KEY")||"";
const allowedTypes=new Set(["tul","wood-blind","plise","zebra","stor","guneslik","fon","aksesuar"]);
const cents=(n:unknown)=>{const v=Number(n);if(!Number.isFinite(v)||v<0||v>10000000)throw Error("invalid_price");return Math.round(v*100)};
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"";
 const h:Record<string,string>={"content-type":"application/json","cache-control":"no-store","vary":"Origin"};
 if(ORIGINS.has(origin)){h["access-control-allow-origin"]=origin;h["access-control-allow-headers"]="authorization,apikey,content-type,x-client-info";h["access-control-allow-methods"]="POST,OPTIONS"}
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:h});
 if(origin&&!ORIGINS.has(origin))return reply(403,{error:"origin_not_allowed"});
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});
 if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
 if(!APIKEY)return reply(503,{error:"service_configuration_missing"});
 const bearer=req.headers.get("authorization")||"";
 if(!bearer.startsWith("Bearer "))return reply(401,{error:"authentication_required"});
 try{
  const user=await fetch(BASE+"/auth/v1/user",{headers:{authorization:bearer,apikey:APIKEY}});
  if(!user.ok)return reply(401,{error:"invalid_session"});
  const body=await req.json();
  if(!Array.isArray(body?.items)||!body.items.length||body.items.length>50)return reply(400,{error:"invalid_items"});
  const coupon=body.coupon_code;
  if(coupon!==undefined&&(typeof coupon!=="string"||coupon.length>24||!/^[A-Za-z0-9_-]*$/.test(coupon)))return reply(400,{error:"invalid_coupon"});
  const headers={authorization:bearer,apikey:APIKEY,"content-type":"application/json"};
  const configRes=await fetch(BASE+"/rest/v1/shop_checkout_config?select=free_shipping_threshold,shipping_fee_under_threshold,shipping_provider,checkout_enabled&id=eq.1",{headers});
  if(!configRes.ok)return reply(503,{error:"shipping_configuration_unavailable"});
  const config=(await configRes.json())[0];
  if(!config)return reply(503,{error:"shipping_configuration_missing"});
  const groups=new Map<string,{id:string,positions:number[],lines:unknown[]}>();
  const packagePrices=new Map<number,{slug:string,payable:number,discount:number}>();
  for(const [index,item] of body.items.entries()){
   const o=item?.options;
   if(!o || typeof o!=="object" || !Object.hasOwn(o,"package_group"))continue;
   if(typeof o.package_group!=="string"||!/^[-0-9a-f]{36}$/i.test(o.package_group)||typeof o.package_id!=="string"||!/^[-0-9a-f]{36}$/i.test(o.package_id)||item.quantity!==1)return reply(400,{error:"invalid_package"});
   const group=groups.get(o.package_group)??{id:o.package_id,positions:[],lines:[]};
   if(group.id!==o.package_id)return reply(400,{error:"inconsistent_package"});
   group.positions.push(index);group.lines.push({room:o.room,quantity:1,options:o});groups.set(o.package_group,group);
  }
  for(const group of groups.values()){
   const response=await fetch(BASE+"/rest/v1/rpc/shop_apartment_quote",{method:"POST",headers,body:JSON.stringify({p_package:group.id,p_lines:group.lines,p_coupon:coupon||null})});
   if(!response.ok)return reply(422,{error:"package_quote_failed"});
   const result=await response.json();
   if(result.lines?.length!==group.lines.length)return reply(422,{error:"package_quote_failed"});
   group.positions.forEach((pos,i)=>packagePrices.set(pos,result.lines[i]));
  }
  let total=0;const lines=[];
  for(const [position,item] of body.items.entries()){
   if(!item||typeof item!=="object"||!allowedTypes.has(item.type)||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>20||!item.options||typeof item.options!=="object"||Array.isArray(item.options))return reply(400,{error:"invalid_item"});
   const o=item.options;const slug=o.p_slug;
   if(typeof slug!=="string"||slug.length>160||!/^[a-z0-9-]+$/.test(slug))return reply(400,{error:"invalid_product"});
   const packagePrice=packagePrices.get(position);
   if(packagePrice){
    if(packagePrice.slug!==slug)return reply(422,{error:"package_quote_failed"});
    const unit=cents(packagePrice.payable);total+=unit;if(total>1000000000)return reply(422,{error:"total_exceeded"});
    lines.push({slug,quantity:1,unit_amount:unit/100,line_amount:unit/100,package_discount:packagePrice.discount});continue;
   }
   let method:string,args:Record<string,unknown>;
   if(["guneslik","fon","aksesuar"].includes(item.type)){method="shop_collection_quote";args={p_slug:slug,p_collection:item.type,p_quantity:item.quantity,p_options:o}}
   else if(item.type==="tul"){method="tul_quote_product";args={p_slug:slug,p_width_cm:o.p_width_cm,p_height_cm:o.p_height_cm,p_pleat:o.p_pleat,p_sewing:o.p_sewing,p_fabric_only:o.p_fabric_only===true,p_fabric_m:o.p_fabric_only===true?o.p_fabric_m:null,p_lining_color:o.p_lining_color||null}}
   else if(item.type==="wood-blind"){method="wood_blind_quote_product";args={p_slug:slug,p_width_cm:o.p_width_cm,p_height_cm:o.p_height_cm,p_color:o.p_color,p_system:o.p_system,p_surface:o.p_surface}}
   else if(item.type==="plise"){method="plise_quote_product";args={p_slug:slug,p_width_cm:o.p_width_cm,p_height_cm:o.p_height_cm,p_fabric:o.p_fabric,p_profile:o.p_profile,p_surface:o.p_surface,p_mounting:o.p_mounting}}
   else {method="shop_quote_with_promo";args={p_slug:slug,p_width_cm:o.p_width_cm,p_height_cm:o.p_height_cm,p_kasa_tip:o.p_kasa_tip,p_kasa_renk:o.p_kasa_renk,p_zincir:o.p_zincir,p_yon:o.p_yon,p_boru:o.p_boru,p_ayak:o.p_ayak,p_coupon_code:coupon||null}}
   const trimKeys=["p_etek_dilim","p_etek_isleme","p_boncuk"];
   if(trimKeys.some(k=>Object.hasOwn(o,k))){
    if(item.type!=="zebra"||trimKeys.some(k=>typeof o[k]!=="string"))return reply(400,{error:"invalid_zebra_trim"});
    method="shop_quote_zebra_with_promo";
    for(const k of trimKeys)args[k]=o[k];
   }
   const quoted=await fetch(BASE+"/rest/v1/rpc/"+method,{method:"POST",headers,body:JSON.stringify(args)});
   if(!quoted.ok)return reply(422,{error:"product_quote_failed",slug});
   const data=await quoted.json();const q=Array.isArray(data)?data[0]:data;
   if(!q||q.unit_total===undefined)return reply(422,{error:"invalid_quote",slug});
   const unit=cents(q.unit_total);const line=unit*item.quantity;
   total+=line;if(total>1000000000)return reply(422,{error:"total_exceeded"});
   lines.push({slug,quantity:item.quantity,unit_amount:unit/100,line_amount:line/100,coupon_applied:q.coupon_applied||null});
  }
  const threshold=cents(config.free_shipping_threshold);
  const shipping=total>=threshold?0:config.shipping_fee_under_threshold===null?null:cents(config.shipping_fee_under_threshold);
  return reply(200,{currency:"TRY",items:lines,items_total:total/100,shipping_amount:shipping===null?null:shipping/100,grand_total:shipping===null?null:(total+shipping)/100,shipping_provider:config.shipping_provider,free_shipping_threshold:threshold/100,checkout_enabled:false,payment_allowed:false,reason:"payment_flow_not_verified"});
 }catch{return reply(400,{error:"invalid_request"})}
});