// Package metadata travels inside options, never as a trusted browser price.
export const hasPackage = line => !!line?.options && (Object.hasOwn(line.options,'apartment_package_id') || Object.hasOwn(line.options,'apartment_room'));
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const types=new Set(['tul','guneslik','fon']);
const cents=value=>{if(value===null||value===''||!['number','string'].includes(typeof value))throw Error('invalid_package_price');const n=Number(value);if(!Number.isFinite(n)||n<0||n>10000000||Math.abs(n*100-Math.round(n*100))>1e-5)throw Error('invalid_package_price');return Math.round(n*100);};
export function packageRequest(items){
 if(!Array.isArray(items)||items.length<1||items.length>50)throw Error('invalid_package_cart');
 const id=items[0]?.options?.apartment_package_id;
 if(typeof id!=='string'||!uuid.test(id))throw Error('invalid_package_id');
 const lines=items.map(item=>{
  const o=item?.options, room=o?.apartment_room;
  if(!o||o.apartment_package_id!==id||!types.has(item.type)||item.quantity!==1||typeof room!=='string'||!room.trim()||room.trim().length>100||typeof o.p_slug!=='string'||!/^[a-z0-9-]{1,160}$/.test(o.p_slug))throw Error('invalid_package_cart');
  const {apartment_package_id,apartment_room,...options}=o;
  return {room:room.trim(),quantity:1,options};
 });
 return {p_package:id,p_lines:lines,p_coupon:null};
}
export function verifiedPackage(items,q){
 const request=packageRequest(items);
 if(!q||q.currency!=='TRY'||q.eligible!==true||!Array.isArray(q.lines)||q.lines.length!==items.length)throw Error('package_incomplete');
 let gross=0,discount=0,total=0;
 const lines=q.lines.map((line,i)=>{
  const item=items[i], expected=request.p_lines[i];
  const base=cents(line.line_total),saving=cents(line.discount),pay=cents(line.payable);
  if(line.slug!==expected.options.p_slug||line.category!==item.type||line.room!==expected.room||line.quantity!==1||cents(line.unit_total)!==base||pay<=0||pay!==base-saving)throw Error('invalid_package_quote');
  gross+=base;discount+=saving;total+=pay;
  return {slug:line.slug,quantity:1,unit_amount:pay/100,line_amount:pay/100,original_unit_total:base/100,discount_amount:saving/100,coupon_applied:null};
 });
 if(gross!==cents(q.gross)||discount!==cents(q.discount)||total!==cents(q.items_total)||total!==gross-discount)throw Error('invalid_package_quote');
 const shipping=cents(q.shipping);
 if(total+shipping!==cents(q.grand_total))throw Error('invalid_package_quote');
 return {currency:'TRY',items:lines,items_total:total/100,shipping_amount:shipping/100,grand_total:(total+shipping)/100};
}
