import {ownerPackagePreview} from './package-preview.mjs';
import {installmentTotals} from '../perde-iyzico-live-start/installments.mjs';
import {directSandbox} from './direct.mjs';
import {verifiedPayment, cents as verifiedCents} from '../perde-iyzico-live-callback/verified-payment.mjs';
import {classify, inCents} from './result.mjs';
const sandbox = 'https://sandbox-api.iyzipay.com';
const initialize = '/payment/iyzipos/checkoutform/initialize/auth/ecom';
const retrieve = '/payment/iyzipos/checkoutform/auth/ecom/detail';
const project = 'https://rwylhxrtggsicieuyjrm.supabase.co';
const fixture = {basketId: 'perde-konagi-sandbox', price: '450.00', paidPrice: '650.00', currency: 'TRY'};
const json = (status, body) => Response.json(body, {status, headers: {'cache-control': 'no-store'}});
const bytes = value => new TextEncoder().encode(value);

async function sign(secret, payload) {
  const key = await crypto.subtle.importKey('raw', bytes(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  const hash = new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes(payload)));
  return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
}

async function callIyzico(path, data, apiKey, secret, apiOrigin = sandbox) {
  const body = JSON.stringify(data);
  const nonce = crypto.randomUUID();
  const signature = await sign(secret, nonce + path + body);
  const credentials = btoa('apiKey:' + apiKey + '&randomKey:' + nonce + '&signature:' + signature);
  const response = await fetch(apiOrigin + path, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: {'content-type': 'application/json', authorization: 'IYZWSv2 ' + credentials, 'x-iyzi-rnd': nonce},
    body
  });
  if (!response.ok) throw Error('sandbox_request_failed');
  return response.json();
}

async function sandboxStorage(path, data) {
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) throw Error('missing_sandbox_storage_key');
  const response = await fetch(project + '/rest/v1/' + path, {
    method: data ? 'POST' : 'GET',
    headers: {authorization: 'Bearer ' + key, apikey: key, 'content-type': 'application/json'},
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(6000)
  });
  if (!response.ok) throw Error('sandbox_storage_failed');
  const body = await response.text();
  return body ? JSON.parse(body) : null;
}

async function isOwner(request) {
  const token = request.headers.get('authorization') || '';
  const key = Deno.env.get('SUPABASE_ANON_KEY');
  if (!token.startsWith('Bearer ') || !key) return false;
  const headers = {authorization: token, apikey: key};
  const identity = await fetch(project + '/auth/v1/user', {headers, signal: AbortSignal.timeout(5000)});
  if (!identity.ok) return false;
  const user = await identity.json();
  const roles = await fetch(project + '/rest/v1/admin_access?select=role&user_id=eq.' + encodeURIComponent(user.id), {
    headers, signal: AbortSignal.timeout(5000)
  });
  return roles.ok && (await roles.json()).some(row => row.role === 'owner');
}

function sandboxRequest(conversationId) {
  const address = {contactName: 'Sandbox Tester', city: 'Istanbul', country: 'Turkey', address: 'Test adresi', zipCode: '34000'};
  return {
    locale: 'tr', conversationId, ...fixture, paymentGroup: 'PRODUCT', enabledInstallments: [1], forceThreeDS: 1,
    callbackUrl: project + '/functions/v1/perde-iyzico-sandbox?action=callback',
    buyer: {
      id: 'sandbox-buyer', name: 'Sandbox', surname: 'Tester', identityNumber: '74300864791',
      email: 'sandbox@example.com', gsmNumber: '+905350000000', ip: '85.34.78.112',
      registrationAddress: address.address, city: address.city, country: address.country, zipCode: address.zipCode
    },
    shippingAddress: address, billingAddress: address,
    basketItems: [{id: 'sandbox-perde', name: 'Test perdesi', category1: 'Perde', itemType: 'PHYSICAL', price: fixture.price}]
  };
}

async function quoteTestCart(request, conversationId) {
  const key = Deno.env.get('SUPABASE_ANON_KEY');
  const payload = await request.json();
  if (!Array.isArray(payload.items) || !payload.items.length || payload.items.length > 50) return null;
  let quote;
  if (payload.package_preview === true) {
    // Only reached after the outer owner check; repeat the check inside the preview helper.
    quote = await ownerPackagePreview({request,payload,project,key,isOwner});
    if (!quote) return null;
  } else {
    const response = await fetch(project + '/functions/v1/qnbpay-cart-quote', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: {apikey: key, authorization: request.headers.get('authorization'), 'content-type': 'application/json'},
      body: JSON.stringify({items: payload.items, coupon_code: payload.coupon_code})
    });
    if (!response.ok) return null;
    quote = await response.json();
  }
  const subtotal = inCents(quote.items_total), shipping = inCents(quote.shipping_amount), total = inCents(quote.grand_total);
  if (subtotal === null || subtotal < 1 || shipping === null || total !== subtotal + shipping ||
      quote.currency !== 'TRY' || !Array.isArray(quote.items) || quote.items.length !== payload.items.length) return null;
  const lines = quote.items.map((line, i) => ({
    slug: line.slug, quantity: line.quantity, cents: inCents(line.line_amount), options: payload.items[i].options
  }));
  if (lines.some(line => line.cents === null || line.cents < 1) ||
      lines.reduce((sum, line) => sum + line.cents, 0) !== subtotal) return null;
  const money = cents => (cents / 100).toFixed(2);
  return {basketId: conversationId, price: money(subtotal), paidPrice: money(total),
    currency: 'TRY', shipping_cents: shipping, lines};
}

Deno.serve(async request => {
  const origin = request.headers.get('origin');
  const cors = new Headers({'vary': 'Origin'});
  if (['https://www.perdekonagi.com', 'https://perdekonagi.com'].includes(origin)) {
    cors.set('access-control-allow-origin', origin);
    cors.set('access-control-allow-methods', 'POST, OPTIONS');
    cors.set('access-control-allow-headers', 'authorization, apikey, content-type');
  }
  if (request.method === 'OPTIONS') return new Response(null, {status: cors.has('access-control-allow-origin') ? 204 : 403, headers: cors});
  const reply = (status, body) => {
    const response = json(status, body);
    cors.forEach((value, key) => response.headers.set(key, value));
    return response;
  };
  const action = new URL(request.url).searchParams.get('action');
  if (request.method !== 'POST') return reply(405, {error: 'method_not_allowed'});
  // The provider callback is an acknowledgement only. The owner reads the result through a signed server-side query.
  if (action === 'callback') return new Response('Test dönüşü alındı. Sonucu yönetici doğrulaması belirler.', {
    headers: {'content-type': 'text/plain;charset=utf-8', 'cache-control': 'no-store'}
  });
  try {
    if (action !== 'direct_callback' && !await isOwner(request)) return reply(403, {error: 'owner_required'});
    if(action==='package_preview_quote') {
      const payload=await request.json();
      const quote=await ownerPackagePreview({request,payload,project,key:Deno.env.get('SUPABASE_ANON_KEY'),isOwner});
      return quote?reply(200,quote):reply(422,{error:'test_cart_quote_failed'});
    }
    if (action?.startsWith('direct_')) return await directSandbox({request,action,reply,sign,callIyzico,sandboxStorage,sandboxRequest,quoteTestCart});
    if (action === 'live_connection_check' || action === 'live_card_installments') {
      let price = 6000;
      let binNumber;
      if (action === 'live_card_installments') {
        const input = await request.json().catch(() => null);
        if (typeof input?.binNumber !== 'string' || !/^\d{8}$/.test(input.binNumber) ||
            typeof input.price !== 'number' || !/^\d{1,8}(?:\.\d{1,2})?$/.test(String(input.price)) || input.price <= 0)
          return reply(400, {error: 'invalid_installment_lookup'});
        price = input.price;
        binNumber = input.binNumber;
      }
      const liveApiKey = Deno.env.get('PERDE_IYZICO_LIVE_API_KEY')?.trim();
      const liveSecret = Deno.env.get('PERDE_IYZICO_LIVE_SECRET_KEY')?.trim();
      if (!liveApiKey || !liveSecret) return reply(503, {error: 'live_credentials_missing'});
      if (liveApiKey.startsWith('sandbox-')) return reply(422, {error: 'sandbox_key_in_live_slot'});
      const check = await callIyzico('/payment/iyzipos/installment',
        {locale:'tr', conversationId:crypto.randomUUID(), price, binNumber},
        liveApiKey, liveSecret, 'https://api.iyzipay.com');
      if (check.status !== 'success')
        return reply(422, {error: 'live_connection_rejected', providerCode: String(check.errorCode || '').slice(0, 24)});
      const details = check.installmentDetails;
      const rows = Array.isArray(details) ? details : [];
      if (action === 'live_card_installments') {
        return reply(200, {price, cards: rows.map(row => ({
          family: row.cardFamilyName, bank: row.bankName, type: row.cardType,
          plans: (row.installmentPrices || []).map(plan => ({count: plan.installmentNumber, total: plan.totalPrice}))
        }))});
      }
      const required = rows.filter(row => row?.force3ds === 1).length;
      const optional = rows.filter(row => row?.force3ds === 0).length;
      return reply(200, {
        environment: 'live', connectionVerified: true, referenceAmount: 6000,
        installmentQuotes: rows.map(row => ({family:row.cardFamilyName, plans:(row.installmentPrices || []).map(plan => ({
          count:plan.installmentNumber, total:plan.totalPrice
        }))})),
        threeDsRequired: rows.length > 0 && required === rows.length,
        installmentRows: rows.length, required, optional, unconfirmed: rows.length - required - optional
      });
    }

    const apiKey = Deno.env.get('PERDE_IYZICO_SANDBOX_API_KEY');
    const secret = Deno.env.get('PERDE_IYZICO_SANDBOX_SECRET_KEY');
    if (!apiKey || !secret) return reply(503, {error: 'sandbox_credentials_missing'});
    const embedded = action === 'initialize_cart_embedded';
    if (action === 'initialize' || action === 'initialize_cart' || embedded) {
      const conversationId = crypto.randomUUID();
      const snapshot = action !== 'initialize' ? await quoteTestCart(request, conversationId) : null;
      if (action !== 'initialize' && !snapshot) return reply(422, {error: 'test_cart_quote_failed'});
      const payment = sandboxRequest(conversationId);
      if (snapshot) {
        payment.basketId = snapshot.basketId;
        payment.price = snapshot.price;
        payment.paidPrice = snapshot.paidPrice;
        payment.basketItems = snapshot.lines.map((line, index) => ({
          id: String(index + 1), name: line.slug, category1: 'Perde', itemType: 'PHYSICAL',
          price: (line.cents / 100).toFixed(2)
        }));
      }
      if (embedded) {
        const response = await callIyzico('/payment/iyzipos/installment',{locale:'tr',conversationId,price:payment.paidPrice},apiKey,secret);
        const baseCents = inCents(payment.paidPrice);
        const plans = response.status === 'success' ? installmentTotals(response.installmentDetails,baseCents) : {};
        if (plans[1] !== baseCents) return reply(422,{error:'installment_quote_unavailable'});
        snapshot.installmentPlans = plans;
        snapshot.price = payment.price = payment.paidPrice;
        payment.enabledInstallments = Object.keys(plans).map(Number);
        if (snapshot.shipping_cents) payment.basketItems.push({id:'shipping',name:'Kargo',category1:'Teslimat',itemType:'VIRTUAL',
          price:(snapshot.shipping_cents/100).toFixed(2)});
      }
      const result = await callIyzico(initialize, payment, apiKey, secret);
      if (result.status !== 'success' || result.conversationId !== conversationId ||
          typeof result.token !== 'string' || !result.token || !result.paymentPageUrl) {
        return reply(422, {error: 'sandbox_initialize_rejected', providerCode: String(result.errorCode || '').slice(0, 24)});
      }
      const url = new URL(result.paymentPageUrl);
      if (url.protocol !== 'https:' || !url.hostname.endsWith('.iyzipay.com') || (embedded && url.origin !== 'https://sandbox-cpp.iyzipay.com') || url.username || url.password) {
        return reply(502, {error: 'invalid_sandbox_payment_url'});
      }
      await sandboxStorage('shop_iyzico_sandbox_receipts', {
        conversation_id: conversationId, token_hash: await sign(secret, result.token),
        paid_cents: inCents(payment.paidPrice), order_snapshot: snapshot
      });
      return reply(200, {environment: 'sandbox', conversationId, token: result.token, paidPrice: payment.paidPrice, paymentPageUrl: url.href, installments:payment.enabledInstallments});
    }
    if (action === 'retrieve') {
      const {token, conversationId} = await request.json();
      if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(token) ||
          typeof conversationId !== 'string' || !/^[0-9a-f-]{36}$/.test(conversationId)) {
        return reply(400, {error: 'invalid_test_reference'});
      }
      const tokenHash = await sign(secret, token);
      const receipts = await sandboxStorage('shop_iyzico_sandbox_receipts?select=provider_payment_id,order_snapshot,paid_cents' +
        '&conversation_id=eq.' + encodeURIComponent(conversationId) + '&token_hash=eq.' + tokenHash);
      if (!receipts.length) return reply(404, {error: 'unknown_test_session'});
      const snapshot = receipts[0].order_snapshot;
      if (receipts[0].provider_payment_id && !snapshot?.installmentPlans) return reply(200, {environment: 'sandbox', status: 'paid_sandbox', paidCents: receipts[0].paid_cents});
      const result = await callIyzico(retrieve, {locale: 'tr', token, conversationId}, apiKey, secret);
      let status = classify(result, conversationId, snapshot ?? fixture);
      if (snapshot?.installmentPlans && result.status === 'success' && result.paymentStatus === 'SUCCESS') {
        const session = {id:conversationId, order_id:snapshot.basketId, currency:'TRY', amount:snapshot.paidPrice,
          order:{total_amount:snapshot.paidPrice,checkout_shipping_amount:snapshot.shipping_cents/100}};
        status = await verifiedPayment(result,session,token,secret,snapshot.installmentPlans) ? 'paid_sandbox' : 'mismatch';
      }
      if (status === 'paid_sandbox') {
        const saved = await sandboxStorage('rpc/shop_confirm_iyzico_sandbox_receipt', {
          p_conversation: conversationId, p_token_hash: tokenHash, p_payment: String(result.paymentId),
          p_paid_cents: snapshot?.installmentPlans ? receipts[0].paid_cents : inCents(result.paidPrice)
        });
        if (saved !== true) return reply(200, {environment: 'sandbox', status: 'mismatch'});
      }
      const providerCode = /^\d{1,8}$/.test(String(result.errorCode)) ? String(result.errorCode) : undefined;
      return reply(200, {environment: 'sandbox', status, baseCents:receipts[0].paid_cents, paidCents:status === 'paid_sandbox' ? verifiedCents(result.paidPrice) : receipts[0].paid_cents, providerCode});
    }
    return reply(404, {error: 'unknown_action'});
  } catch {
    return reply(502, {error: 'sandbox_request_failed'});
  }
});
