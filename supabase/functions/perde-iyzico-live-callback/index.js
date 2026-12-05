const project = 'https://rwylhxrtggsicieuyjrm.supabase.co';
const endpoint = '/payment/iyzipos/checkoutform/auth/ecom/detail';
const encoder = new TextEncoder();
const plain = (status, body) => new Response(body, {
  status, headers: {'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store'}
});
const hex = buffer => Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join('');

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']);
  return {key, signature: hex(await crypto.subtle.sign('HMAC', key, encoder.encode(data)))};
}

function cents(value) {
  if (!['string', 'number'].includes(typeof value) || !/^\d{1,10}(?:\.\d{1,2}0*)?$/.test(String(value))) return null;
  return Math.round(Number(value) * 100);
}

async function verifiedPayment(result, session, token, secret) {
  const paid = cents(result.paidPrice);
  const price = cents(result.price);
  const expectedPaid = cents(session.amount);
  const shipping = cents(session.order.checkout_shipping_amount);
  if (result.status !== 'success' || result.paymentStatus !== 'SUCCESS' || result.fraudStatus !== 1 ||
      result.conversationId !== session.id || result.basketId !== session.order_id ||
      result.token !== token || result.currency !== 'TRY' || session.currency !== 'TRY' ||
      paid === null || paid <= 0 || shipping === null || paid !== expectedPaid ||
      paid !== cents(session.order.total_amount) || price !== paid - shipping ||
      !/^[0-9]{1,40}$/.test(String(result.paymentId)) || !/^[a-f0-9]{64}$/i.test(result.signature || '')) return false;
  const data = [result.paymentStatus, result.paymentId, result.currency, result.basketId,
    result.conversationId, String(paid / 100), String(price / 100), result.token].join(':');
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['verify']);
  const signature = Uint8Array.from(result.signature.match(/../g), part => parseInt(part, 16));
  return crypto.subtle.verify('HMAC', key, signature, encoder.encode(data));
}

async function storage(key, path, body) {
  const response = await fetch(project + '/rest/v1/' + path, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(8000),
    headers: {apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json'},
    body: body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) throw Error('storage_request_failed');
  return response.json();
}

Deno.serve(async request => {
  if (request.method !== 'POST') return plain(405, 'Desteklenmeyen istek.');
  const apiKey = Deno.env.get('PERDE_IYZICO_LIVE_API_KEY');
  const secret = Deno.env.get('PERDE_IYZICO_LIVE_SECRET_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (Deno.env.get('PERDE_IYZICO_LIVE_CALLBACK_ENABLED') !== 'true' || !apiKey || !secret || !serviceKey)
    return plain(503, 'Ödeme doğrulaması şu anda kullanılamıyor.');
  if (!request.headers.get('content-type')?.includes('application/x-www-form-urlencoded') ||
      Number(request.headers.get('content-length')) > 4096) return plain(400, 'Geçersiz ödeme bildirimi.');
  try {
    const body = await request.text();
    if (body.length > 4096) return plain(400, 'Geçersiz ödeme bildirimi.');
    const tokens = new URLSearchParams(body).getAll('token');
    if (tokens.length !== 1 || !/^[A-Za-z0-9_-]{1,256}$/.test(tokens[0])) return plain(400, 'Geçersiz ödeme bildirimi.');
    const token = tokens[0];
    const hash = hex(await crypto.subtle.digest('SHA-256', encoder.encode(token)));
    const [binding] = await storage(serviceKey,
      'shop_iyzico_checkout_sessions?select=transaction_id&token_hash=eq.' + hash);
    if (!binding) return plain(404, 'Ödeme kaydı bulunamadı.');
    const [session] = await storage(serviceKey,
      'shop_payment_transactions?select=id,order_id,amount,currency,order:shop_orders(total_amount,checkout_shipping_amount)' +
      '&provider=eq.iyzico&id=eq.' + encodeURIComponent(binding.transaction_id));
    if (!session?.order) return plain(404, 'Ödeme kaydı bulunamadı.');

    const payload = JSON.stringify({locale: 'tr', conversationId: session.id, token});
    const nonce = crypto.randomUUID();
    const {signature} = await hmac(secret, nonce + endpoint + payload);
    const authorization = 'IYZWSv2 ' + btoa('apiKey:' + apiKey + '&randomKey:' + nonce + '&signature:' + signature);
    const provider = await fetch('https://api.iyzipay.com' + endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: {authorization, 'x-iyzi-rnd': nonce, 'content-type': 'application/json'}, body: payload
    });
    if (!provider.ok) return plain(502, 'Ödeme sonucu henüz alınamadı.');
    const result = await provider.json();
    if (!await verifiedPayment(result, session, token, secret))
      return plain(200, 'Ödeme henüz doğrulanmadı. Sipariş durumunu Hesabım bölümünden takip edebilirsiniz.');
    const status = await storage(serviceKey, 'rpc/shop_settle_verified_iyzico_payment', {
      p_transaction_id: session.id, p_order_id: session.order_id, p_provider_payment_id: String(result.paymentId),
      p_paid_cents: cents(result.paidPrice), p_currency: 'TRY'
    });
    if (!['paid', 'already_paid'].includes(status)) return plain(409, 'Ödeme kaydı inceleniyor. Lütfen tekrar ödeme yapmayın.');
    return Response.redirect('https://www.perdekonagi.com/hesabim.html#my-orders', 303);
  } catch {
    return plain(502, 'Ödeme sonucu henüz alınamadı.');
  }
});
