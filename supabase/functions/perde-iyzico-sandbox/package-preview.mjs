import {packageRequest,verifiedPackage} from '../qnbpay-cart-quote/apartment-quote.mjs';
// Inactive package quotation exists only in the sandbox route. Never enable a package or call a live payment endpoint.
export async function ownerPackagePreview({request,payload,project,key,isOwner,fetcher=fetch}){
 try{
  if(!key||payload?.package_preview!==true||payload.coupon_code||!await isOwner(request))return null;
  const args=packageRequest(payload.items);
  const response=await fetcher(project+'/rest/v1/rpc/shop_apartment_preview_quote',{
   method:'POST',signal:AbortSignal.timeout(10000),
   headers:{apikey:key,authorization:request.headers.get('authorization'),'content-type':'application/json'},
   body:JSON.stringify(args)
  });
  if(!response.ok)return null;
  return verifiedPackage(payload.items,await response.json());
 }catch{return null}
}
