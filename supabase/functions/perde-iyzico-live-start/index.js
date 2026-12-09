import {directStatus} from './direct-status.mjs';
import {directCard, initializeDirectPayment} from './direct-pilot.mjs';
import {installmentTotals} from './installments.mjs';
import {describeOptions} from './item-details.mjs';
import {termsVersion, disclosure, agreement} from './terms.js';
import {sampleQuote, sampleTerms, sampleTermsVersion} from './pickup-sample.mjs';

const project = 'https://rwylhxrtggsicieuyjrm.supabase.co';
const storefront = 'https://www.perdekonagi.com';
const endpoint = '/payment/iyzipos/checkoutform/initialize/auth/ecom';
const paymentHosts = new Set(['cpp.iyzipay.com']);
const encode = value => new TextEncoder().encode(value);
const hex = data => Array.from(new Uint8Array(data), n => n.toString(16).padStart(2, '0')).join('');
const cents = value => typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 100) : null;
const money = n => (n / 100).toFixed(2);
const clean = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

async function signature(secret, payload) {
  const key = await crypto.subtle.importKey('raw', encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign','verify']);
  return {key, hash:hex(await crypto.subtle.sign('HMAC', key, encode(payload)))};
}

function readDelivery(data) {
  const {name, surname, phone, city, district, address, postal} = Object.fromEntries(
    Object.entries({name:80,surname:80,phone:25,city:80,district:80,address:400,postal:10})
      .map(([key,length]) => [key, clean(data?.[key], length)])
  );
  if (!name || !surname || !city || !district || !address || !/^\+90\d{10}$/.test(phone)) return null;
  return {name: name + ' ' + surname, first_name:name, surname, phone, city, district, address, postal};
}

function providerAddress(delivery) {
  return {contactName: delivery.name, city:delivery.city, country:'Turkey',
    address:delivery.address + ', ' + delivery.district, ...(delivery.postal ? {zipCode: delivery.postal} : {})};
}

function documents(delivery, items, subtotal, shipping, total, offer) {
  const receipt = [
    'Satıcı: Erkam Çantal · Perde Konağı',
    'Alıcı: ' + delivery.name + ' · ' + delivery.email,
    offer ? 'Mağazadan teslim: ' + offer.pickup_address : 'Teslimat: ' + delivery.address + ', ' + delivery.district + ', ' + delivery.city,
    ...items.map(line => [offer?.title || line.slug, describeOptions(line.options)].filter(Boolean).join(' · ') + ' · ' +
      line.quantity + ' adet · birim ' + money(line.unit_cents) + ' TL'),
    'Ürünler: ' + money(subtotal) + ' TL · Kargo: ' + money(shipping) + ' TL · Toplam: ' + money(total) + ' TL',
    'Ödeme yöntemi: iyzico kartlı ödeme',
    ...(offer ? [] : ['Sipariş bedeline kargo dahildir. Kartınıza sunulan 2 ve 3 taksit peşin fiyatınadır. Uzun vadede toplam ve taksit tutarı ödeme onayından önce iyzico ekranında gösterilir.'])
  ].join('\n');
  const terms = offer ? sampleTerms(offer) : {disclosure, agreement};
  return {p_disclosure:receipt + '\n\n' + terms.disclosure, p_agreement:receipt + '\n\n' + terms.agreement};
}

Deno.serve(async request => {
  const origin = request.headers.get('origin');
  const cors = {'cache-control':'no-store','vary':'Origin'};
  if ([storefront,'https://perdekonagi.com'].includes(origin)) {
    cors['access-control-allow-origin'] = origin;
    cors['access-control-allow-methods'] = 'GET, POST, OPTIONS';
    cors['access-control-allow-headers'] = 'authorization, apikey, content-type';
  }
  const reply = (status, data) => Response.json(data,{status,headers:cors});
  if (request.method === 'OPTIONS') return new Response(null,{status:cors['access-control-allow-origin'] ? 204 : 403,headers:cors});
  if (!['GET','POST'].includes(request.method)) return reply(405,{error:'method_not_allowed'});
  const apiKey = Deno.env.get('PERDE_IYZICO_LIVE_API_KEY');
  const secret = Deno.env.get('PERDE_IYZICO_LIVE_SECRET_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  const productionEnabled = Deno.env.get('PERDE_IYZICO_LIVE_START_ENABLED') === 'true' &&
    Deno.env.get('PERDE_IYZICO_LIVE_CALLBACK_ENABLED') === 'true';
  const params = new URL(request.url).searchParams;
  const pickupRequested = params.get('owner_pickup') === '1';
  const directRequested = params.get('direct_pilot') === '1';
  const storefrontDirect = params.get('direct_checkout') === '1';
  const storefrontQuoteOnly = storefrontDirect && params.get('quote_only') === '1';
  if (storefrontDirect && (directRequested || pickupRequested || params.has('owner_pilot')))
    return reply(503,{error:'direct_checkout_disabled'});
  const statusRequested = params.get('direct_status') === '1';
  if (statusRequested && request.method !== 'GET') return reply(405,{error:'method_not_allowed'});
  const readinessRequested = params.get('direct_readiness') === '1';
  if (readinessRequested && request.method !== 'GET') return reply(405,{error:'method_not_allowed'});
  if (directRequested && !pickupRequested)
    return reply(503,{error:'direct_pilot_disabled'});
  const pilotRequested = readinessRequested || pickupRequested || params.get('owner_pilot') === '1';
  if ((!productionEnabled && !pilotRequested && !statusRequested) || !apiKey || !secret || !serviceKey || !anon)
    return request.method === 'GET' ? reply(200,{enabled:false}) : reply(503,{error:'checkout_disabled'});
  const backend = (path, options={}) => fetch(project + '/rest/v1/' + path,{
    ...options,signal:AbortSignal.timeout(7000),headers:{apikey:serviceKey,authorization:'Bearer '+serviceKey,
      'content-type':'application/json',...options.headers}
  });
  try {
    const configResponse = await backend('shop_checkout_config?select=checkout_enabled,iyzico_owner_pilot,iyzico_direct_checkout_enabled&id=eq.1');
    const config = configResponse.ok ? (await configResponse.json())[0] : null;
    const directEnabled = config?.iyzico_direct_checkout_enabled === true;
    if (storefrontDirect && !directEnabled) return reply(503,{error:'direct_checkout_disabled'});
    const maintenance = await backend('site_maintenance?id=eq.1&select=enabled');
    const maintenanceRows = maintenance.ok ? await maintenance.json() : [];
    const customerCheckout = productionEnabled && config?.checkout_enabled === true && maintenanceRows[0]?.enabled === false;
    const pilot = pilotRequested && config?.iyzico_owner_pilot === true;
    if (storefrontDirect && !customerCheckout || (!customerCheckout && !pilot && !pickupRequested && !readinessRequested && !statusRequested)) return request.method === 'GET'
      ? reply(200,{enabled:false}) : reply(503,{error:'checkout_disabled'});
    if (request.method === 'GET' && !pilotRequested && !statusRequested) return reply(200,{enabled:customerCheckout,termsVersion,directCheckout:directEnabled && customerCheckout});
    if (!corsGuard(cors)) return reply(403,{error:'origin_not_allowed'});
    const auth = request.headers.get('authorization') || '';
    if (!auth.startsWith('Bearer ')) return request.method === 'GET'
      ? reply(200,{enabled:false}) : reply(401,{error:'login_required'});
    const identity = await fetch(project + '/auth/v1/user',{
      headers:{authorization:auth,apikey:anon},signal:AbortSignal.timeout(6000)
    });
    if (!identity.ok) return reply(401,{error:'login_required'});
    const user = await identity.json();
    if (!user.id || !user.email || !user.email_confirmed_at) return reply(403,{error:'confirmed_email_required'});
    if (statusRequested) return await directStatus({backend,reply,user,orderId:params.get('order'),apiKey,secret});
    if (pilotRequested) {
      if (!pilot && !pickupRequested && !readinessRequested) return reply(503,{error:'checkout_disabled'});
      const roles = await backend('admin_access?select=role&role=eq.owner&user_id=eq.' + encodeURIComponent(user.id));
      if (!roles.ok || !(await roles.json()).length) return request.method === 'GET'
        ? reply(200,{enabled:false}) : reply(403,{error:'owner_required'});
    }
    if (readinessRequested) {
      const path = '/payment/iyzipos/installment';
      const nonce = crypto.randomUUID();
      const body = JSON.stringify({locale:'tr',conversationId:nonce,price:20});
      const {hash} = await signature(secret,nonce+path+body);
      const response = await fetch('https://api.iyzipay.com'+path,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),body,
        headers:{'content-type':'application/json','x-iyzi-rnd':nonce,
          authorization:'IYZWSv2 '+btoa('apiKey:'+apiKey+'&randomKey:'+nonce+'&signature:'+hash)}
      });
      const result = response.ok ? await response.json() : null;
      const reachable = result?.status === 'success' && result.conversationId === nonce &&
        Array.isArray(result.installmentDetails) && result.installmentDetails.length > 0;
      const testOffer = await backend('shop_owner_pickup_offers?select=unit_cents&enabled=eq.true&direct_pilot=eq.true' +
        '&owner_id=eq.' + encodeURIComponent(user.id));
      const offers = testOffer.ok ? await testOffer.json() : [];
      return reply(reachable ? 200 : 502,{
        liveProviderReachable:reachable,
        directPilotEnabled:offers.length === 1 && offers[0].unit_cents === 2000,
        directPaymentVerified:false
      });
    }
    let offer;
    if (pickupRequested) {
      if (!config) return reply(503,{error:'offer_unavailable'});
      const offerResponse = await backend('shop_owner_pickup_offers?select=request_id,product_slug,title,unit_cents,pickup_address' +
        '&enabled=eq.true&direct_pilot=eq.' + directRequested + '&owner_id=eq.' + encodeURIComponent(user.id));
      if (!offerResponse.ok) return reply(503,{error:'offer_unavailable'});
      [offer] = await offerResponse.json();
      if (!offer || offer.unit_cents !== 2000) return reply(403,{error:'offer_unavailable'});
      const invoice = 'iyzico-' + user.id + '-' + offer.request_id;
      const prior = await backend('shop_payment_transactions?select=id,status&provider=eq.iyzico&invoice_id=eq.' + encodeURIComponent(invoice));
      if (!prior.ok) return reply(503,{error:'offer_unavailable'});
      const [payment] = await prior.json();
      if (payment && !['created','pending_3ds','pending_confirmation'].includes(payment.status))
        return reply(409,{error:'offer_already_used'});
      if (request.method === 'GET') {
        if (directRequested && payment) return reply(409,{error:'payment_initialization_pending'});
        let paymentPageUrl;
        if (payment) {
          const sessions = await backend('shop_iyzico_checkout_sessions?select=payment_page_url&owner_pilot=eq.true&transaction_id=eq.' + encodeURIComponent(payment.id));
          if (!sessions.ok) return reply(503,{error:'offer_unavailable'});
          const [session] = await sessions.json();
          paymentPageUrl = session?.payment_page_url || undefined;
        }
        return reply(200,{enabled:true,termsVersion:sampleTermsVersion,terms:sampleTerms(offer),quote:sampleQuote(offer),
          title:offer.title,pickupAddress:offer.pickup_address,email:user.email,paymentPageUrl,directPilot:directRequested});
      }
    }
    if (request.method === 'GET') return reply(200,{enabled:true,termsVersion,pilot});
    const body = await request.text();
    if (body.length > 50000) return reply(413,{error:'request_too_large'});
    const data = JSON.parse(body);
    const card = directRequested || (storefrontDirect && !storefrontQuoteOnly) ? directCard(data.paymentCard) : null;
    if ((directRequested || (storefrontDirect && !storefrontQuoteOnly)) && !card) return reply(400,{error:'invalid_card'});
    const bin = storefrontQuoteOnly ? data.cardBin : card?.cardNumber.slice(0,8);
    if (storefrontDirect && (typeof bin !== 'string' || !/^\d{8}$/.test(bin))) return reply(400,{error:'invalid_card'});
    const delivery = readDelivery(data.delivery);
    const idNumber = clean(data.identityNumber,20);
    if (!delivery || !/^\d{11}$/.test(idNumber)) return reply(400,{error:'invalid_delivery'});
    const documentVersion = offer ? sampleTermsVersion : termsVersion;
    if (data.acknowledged !== true || data.termsVersion !== documentVersion) return reply(409,{error:'terms_confirmation_required'});
    if (offer) {
      data.requestId = offer.request_id;
      data.items = [{quantity:1,options:{p_slug:offer.product_slug,p_width_cm:10,p_height_cm:10,store_pickup_sample:true}}];
    }
    if (!/^[0-9a-f-]{36}$/.test(data.requestId || '') || !Array.isArray(data.items) ||
        data.items.length < 1 || data.items.length > 50) return reply(400,{error:'invalid_cart'});
    delivery.email = user.email;
    let quote;
    if (offer) {
      quote = sampleQuote(offer);
    } else {
      const quoteResponse = await fetch(project + '/functions/v1/qnbpay-cart-quote',{
        method:'POST',signal:AbortSignal.timeout(12000),
        headers:{apikey:anon,authorization:auth,'content-type':'application/json'},
        body:JSON.stringify({items:data.items,coupon_code:data.couponCode})
      });
      if (!quoteResponse.ok) return reply(422,{error:'quote_failed'});
      quote = await quoteResponse.json();
    }
    if (!Array.isArray(quote.items) || quote.items.length !== data.items.length || quote.currency !== 'TRY')
      return reply(422,{error:'quote_failed'});
    const subtotal = cents(quote.items_total), shipping = cents(quote.shipping_amount), total = cents(quote.grand_total);
    if (!subtotal || shipping === null || total !== subtotal + shipping || total !== data.expectedCents)
      return reply(409,{error:'quote_changed'});
    const items = quote.items.map((item,index) => ({
      slug:item.slug, quantity:item.quantity, unit_cents:cents(item.unit_amount),
      width_cm:data.items[index].options?.p_width_cm, height_cm:data.items[index].options?.p_height_cm,
      options:data.items[index].options
    }));
    if (items.some((item,i) => item.slug !== data.items[i].options?.p_slug || item.quantity !== data.items[i].quantity ||
        !item.unit_cents || item.unit_cents * item.quantity !== cents(quote.items[i].line_amount)) ||
        items.reduce((n,item)=>n+item.unit_cents*item.quantity,0) !== subtotal) return reply(422,{error:'quote_failed'});
    const installmentPath = '/payment/iyzipos/installment';
    const installmentBody = JSON.stringify({locale:'tr', conversationId:crypto.randomUUID(), price:total / 100, ...(storefrontDirect ? {binNumber:bin} : {})});
    const installmentNonce = crypto.randomUUID();
    const {hash: installmentHash} = await signature(secret, installmentNonce + installmentPath + installmentBody);
    const installmentResponse = await fetch('https://api.iyzipay.com' + installmentPath, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(8000),
      headers:{'content-type':'application/json', 'x-iyzi-rnd':installmentNonce,
        authorization:'IYZWSv2 '+btoa('apiKey:'+apiKey+'&randomKey:'+installmentNonce+'&signature:'+installmentHash)},
      body:installmentBody
    });
    const installments = installmentResponse.ok ? await installmentResponse.json() : null;
    const details = installments?.installmentDetails;
    if (installments?.status !== 'success' || !Array.isArray(details) || !details.length ||
        !details.every(detail => [0, 1].includes(detail?.force3ds))) return reply(503,{error:'three_ds_policy_unavailable'});

    const plans = offer ? {1:total} : installmentTotals(details, total);
    if (plans[1] !== total) return reply(503,{error:'installment_quote_unavailable'});
    if (storefrontQuoteOnly) {
      const offeredPlans = Object.fromEntries(Object.entries(plans).filter(([, value]) => Number.isSafeInteger(value)));
      return reply(200,{currency:'TRY',baseCents:total,plans:offeredPlans});
    }
    let storefrontQuote;
    if (storefrontDirect) {
      const count = data.installments;
      const expected = plans[count];
      if (!Number.isSafeInteger(count) || !Number.isSafeInteger(expected) || expected !== data.expectedPaidCents)
        return reply(409,{error:'installment_quote_unavailable'});
      storefrontQuote = {baseCents:total,paidCents:expected,installments:count};
    }
    const orderDelivery = offer ? {...delivery,fulfillment:'store_pickup',billing_address:providerAddress(delivery),
      address:offer.pickup_address,city:'İstanbul',district:'Gaziosmanpaşa',postal:''} : delivery;
    const orderResponse = await backend('rpc/shop_place_verified_iyzico_order',{
      method:'POST',body:JSON.stringify({p_customer_id:user.id,p_request_id:data.requestId,
        p_items:items,p_delivery:orderDelivery,p_terms_version:documentVersion,...documents(orderDelivery,items,subtotal,shipping,total,offer)})
    });
    if (!orderResponse.ok) return reply(502,{error:'order_creation_failed'});
    const order = await orderResponse.json();
    if (!['created','existing'].includes(order.status)) return reply(409,{error:order.status});
    if (cents(Number(order.amount)) !== total) return reply(409,{error:'quote_changed'});

    const address = providerAddress(delivery);
    const checkout = {
      locale:'tr',conversationId:order.transaction_id,basketId:order.order_id,currency:'TRY',price:money(total),
      paidPrice:money(total),paymentGroup:'PRODUCT',enabledInstallments:Object.keys(plans).map(Number),
      callbackUrl:project+'/functions/v1/perde-iyzico-live-callback',
      buyer:{id:user.id,name:delivery.first_name,surname:delivery.surname,identityNumber:idNumber,
        gsmNumber:delivery.phone,email:user.email,registrationAddress:address.address,city:delivery.city,country:'Turkey'},
      shippingAddress:offer ? {contactName:delivery.name,city:'İstanbul',country:'Turkey',address:offer.pickup_address} : address,billingAddress:address,
      basketItems:items.map((item,i)=>({id:String(i+1),name:offer?.title || item.slug,category1:'Perde',
        itemType:'PHYSICAL',price:money(item.unit_cents*item.quantity)})).concat(shipping > 0 ? [{
        id:'shipping',name:'Kargo',category1:'Teslimat',itemType:'VIRTUAL',price:money(shipping)
      }] : [])
    };
    if (directRequested || storefrontDirect)
      return await initializeDirectPayment({apiKey,secret,backend,reply,order,payload:checkout,card,project,storefrontQuote});
    const claim = await backend('shop_iyzico_checkout_sessions?on_conflict=transaction_id',{
      method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},
      body:JSON.stringify({transaction_id:order.transaction_id,owner_pilot:pilot || pickupRequested,installment_totals_cents:plans})
    });
    if (!claim.ok) return reply(502,{error:'payment_session_failed'});
    if (!(await claim.json()).length) {
      const previous = await backend('shop_iyzico_checkout_sessions?select=payment_page_url,installment_totals_cents&transaction_id=eq.'+encodeURIComponent(order.transaction_id));
      if (!previous.ok) return reply(502,{error:'payment_session_failed'});
      const session = (await previous.json())[0];
      return session?.payment_page_url ? reply(200,{paymentPageUrl:session.payment_page_url,orderId:order.order_id,
        installments:Object.keys(session.installment_totals_cents || {}).map(Number)}) : reply(409,{error:'payment_initialization_pending'});
    }
    const payload = JSON.stringify(checkout);
    const nonce = crypto.randomUUID();
    const {key,hash} = await signature(secret,nonce+endpoint+payload);
    const provider = await fetch('https://api.iyzipay.com'+endpoint,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
      headers:{'content-type':'application/json','x-iyzi-rnd':nonce,
        authorization:'IYZWSv2 '+btoa('apiKey:'+apiKey+'&randomKey:'+nonce+'&signature:'+hash)},body:payload
    });
    if (!provider.ok) return reply(502,{error:'payment_session_failed'});
    const result = await provider.json();
    if (result.status !== 'success' || result.conversationId !== order.transaction_id ||
        !/^[A-Za-z0-9_-]{1,256}$/.test(result.token || '') || !/^[a-f0-9]{64}$/i.test(result.signature || ''))
      return reply(502,{error:'payment_session_failed'});
    const signatureBytes = Uint8Array.from(result.signature.match(/../g),part=>parseInt(part,16));
    if (!await crypto.subtle.verify('HMAC',key,signatureBytes,encode(result.conversationId+':'+result.token)))
      return reply(502,{error:'payment_session_failed'});
    const url = new URL(result.paymentPageUrl);
    if (url.protocol !== 'https:' || !paymentHosts.has(url.hostname) || url.username || url.password)
      return reply(502,{error:'payment_session_failed'});
    const hashToken = hex(await crypto.subtle.digest('SHA-256',encode(result.token)));
    const write = await backend('shop_iyzico_checkout_sessions?transaction_id=eq.'+encodeURIComponent(order.transaction_id),{
      method:'PATCH',headers:{Prefer:'return=representation'},
      body:JSON.stringify({token_hash:hashToken,payment_page_url:url.href})
    });
    if (!write.ok || (await write.json()).length !== 1) return reply(502,{error:'payment_session_failed'});
    return reply(200,{paymentPageUrl:url.href,orderId:order.order_id,installments:Object.keys(plans).map(Number)});
  } catch {
    return reply(502,{error:'payment_session_failed'});
  }
});
function corsGuard(headers) {
  return Boolean(headers['access-control-allow-origin']);
}
