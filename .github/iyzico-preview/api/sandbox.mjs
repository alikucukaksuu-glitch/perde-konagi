const project = 'https://rwylhxrtggsicieuyjrm.supabase.co';
const publishable = 'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
const paths = new Map([
  ['quote','/functions/v1/qnbpay-cart-quote'],
  ['initialize_cart','/functions/v1/perde-iyzico-sandbox?action=initialize_cart_embedded'],
  ['retrieve','/functions/v1/perde-iyzico-sandbox?action=retrieve']
]);
export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST') return res.status(405).json({error:'method_not_allowed'});
  const path=paths.get(req.query.action);
  if(!path) return res.status(404).json({error:'unknown_action'});
  const bearer=req.headers.authorization;
  if(typeof bearer!=='string' || !/^Bearer [A-Za-z0-9._-]{20,8192}$/.test(bearer)) return res.status(401).json({error:'owner_required'});
  const body=JSON.stringify(req.body);
  if(!body || body.length>32000) return res.status(400).json({error:'invalid_request'});
  try {
    const response=await fetch(project+path,{method:'POST',redirect:'error',signal:AbortSignal.timeout(22000),
      headers:{apikey:publishable,authorization:bearer,'content-type':'application/json'},body});
    return res.status(response.status).json(await response.json());
  } catch { return res.status(502).json({error:'sandbox_unavailable'}); }
}