import {completeDirectPilot} from './direct-pilot.mjs';
import {cents, verifiedPayment, receiptText} from './verified-payment.mjs';
const project = 'https://rwylhxrtggsicieuyjrm.supabase.co';
const endpoint = '/payment/iyzipos/checkoutform/auth/ecom/detail';
const encoder = new TextEncoder();
const plain = (status, body) => new Response(body, {
  status, headers: {'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store'}
});
const checkoutOrigin = 'https://www.perdekonagi.com';
function directReturn(status) {
  const nonce = crypto.randomUUID();
  return new Response(`<!doctype html><html lang="tr"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Ödeme sonucu</title>
    <style>body{font:16px system-ui,sans-serif;text-align:center;margin:2rem;color:#493126}</style>
    <p>Ödeme sonucu alınıyor…</p>
    <script nonce="${nonce}">
      for (const origin of ['${checkoutOrigin}','https://perdekonagi.com']) {
        parent.postMessage('pk-direct-result-ready', origin);
      }
    </script></html>`, {
    status,
    headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store',
      'content-security-policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-ancestors ${checkoutOrigin} https://perdekonagi.com`}
  });
}
const hex = buffer => Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join('');

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']);
  return {key, signature: hex(await crypto.subtle.sign('HMAC', key, encoder.encode(data)))};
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

async function sendOrderDocuments(key, orderId, ownerPilot, terms) {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey || (!ownerPilot && Deno.env.get('PERDE_IYZICO_ORDER_EMAIL_ENABLED') !== 'true')) return;
  const queuePath = 'shop_checkout_document_delivery_queue?order_id=eq.' + encodeURIComponent(orderId);
  const [job] = await storage(key, queuePath + '&select=sent_at,first_attempt_at');
  if (!job || job.sent_at) return;

  const patch = (filter, body) => fetch(project + '/rest/v1/' + queuePath + filter, {
    method: 'PATCH', signal: AbortSignal.timeout(5000),
    headers: {apikey:key, authorization:'Bearer '+key, 'content-type':'application/json', Prefer:'return=representation'},
    body: JSON.stringify(body)
  });
  if (!job.first_attempt_at) {
    const attempted = new Date().toISOString();
    const claim = await patch('&first_attempt_at=is.null&sent_at=is.null',{first_attempt_at:attempted});
    if (!claim.ok || (await claim.json()).length !== 1) return;
    job.first_attempt_at = attempted;
  }
  // Automated replays must stay inside the provider's idempotency window.
  const age = Date.now() - Date.parse(job.first_attempt_at);
  if (!Number.isFinite(age) || age >= 23 * 60 * 60 * 1000) return;
  const [docs] = await storage(key,'shop_checkout_documents?select=delivery,disclosure,agreement&order_id=eq.'+encodeURIComponent(orderId));
  const email = docs?.delivery?.email;
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
  const attachment = (filename, text) => {
    const data = encoder.encode('\uFEFF' + text);
    let binary = '';
    for (const byte of data) binary += String.fromCharCode(byte);
    return {filename,content:btoa(binary)};
  };
  const receipt = receiptText(terms);
  const response = await fetch('https://api.resend.com/emails',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
    headers:{authorization:'Bearer '+apiKey,'content-type':'application/json','idempotency-key':'perde-order-docs/'+orderId},
    body:JSON.stringify({from:'Perde Konağı <info@perdekonagi.com>',to:[email],
      subject:'Perde Konağı | Sipariş belgeleriniz',
      text:'Ödemeniz doğrulandı. Ön bilgilendirme formu ve mesafeli satış sözleşmesi ektedir. Sipariş numaranız: '+orderId+'\n\n'+receipt,
      attachments:[attachment('On-Bilgilendirme-Formu.txt',docs.disclosure),attachment('Mesafeli-Satis-Sozlesmesi.txt',docs.agreement)]})
  });
  if (!response.ok) return;
  const result = await response.json();
  if (typeof result.id !== 'string' || !result.id) return;
  await patch('&sent_at=is.null',{sent_at:new Date().toISOString(),provider_message_id:result.id});
}

Deno.serve(async request => {
  if (request.method !== 'POST') return plain(405, 'Desteklenmeyen istek.');
  const apiKey = Deno.env.get('PERDE_IYZICO_LIVE_API_KEY');
  const secret = Deno.env.get('PERDE_IYZICO_LIVE_SECRET_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const productionEnabled = Deno.env.get('PERDE_IYZICO_LIVE_CALLBACK_ENABLED') === 'true';
  if (!apiKey || !secret || !serviceKey)
    return plain(503, 'Ödeme doğrulaması şu anda kullanılamıyor.');
  if (!request.headers.get('content-type')?.includes('application/x-www-form-urlencoded') ||
      Number(request.headers.get('content-length')) > 4096) return plain(400, 'Geçersiz ödeme bildirimi.');
  try {
    const body = await request.text();
    if (body.length > 4096) return plain(400, 'Geçersiz ödeme bildirimi.');
    if (new URL(request.url).searchParams.get('direct_pilot') === '1') {
      const patch = async (path, data) => {
        const response = await fetch(project + '/rest/v1/' + path, {
          method:'PATCH',redirect:'error',signal:AbortSignal.timeout(8000),
          headers:{apikey:serviceKey,authorization:'Bearer '+serviceKey,
            'content-type':'application/json',Prefer:'return=representation'},
          body:JSON.stringify(data)
        });
        if (!response.ok) throw Error('direct_state_write_failed');
        return (await response.json()).length === 1;
      };
      return await completeDirectPilot({body,reference:new URL(request.url).searchParams.get('ref'),apiKey,secret,plain,frame:directReturn,patch,storage:(path,data)=>storage(serviceKey,path,data)});
    }
    const tokens = new URLSearchParams(body).getAll('token');
    if (tokens.length !== 1 || !/^[A-Za-z0-9_-]{1,256}$/.test(tokens[0])) return plain(400, 'Geçersiz ödeme bildirimi.');
    const token = tokens[0];
    const hash = hex(await crypto.subtle.digest('SHA-256', encoder.encode(token)));
    const [binding] = await storage(serviceKey,
      'shop_iyzico_checkout_sessions?select=transaction_id,owner_pilot,installment_totals_cents&token_hash=eq.' + hash);
    if (!binding) return plain(404, 'Ödeme kaydı bulunamadı.');
    if (!productionEnabled && binding.owner_pilot !== true) return plain(503, 'Ödeme doğrulaması şu anda kullanılamıyor.');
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
    if (!await verifiedPayment(result, session, token, secret, binding.installment_totals_cents))
      return plain(200, 'Ödeme henüz doğrulanmadı. Sipariş durumunu Hesabım bölümünden takip edebilirsiniz.');
    const count = result.installment ?? 1;
    const status = await storage(serviceKey, 'rpc/shop_settle_iyzico_card_plan', {
      p_transaction_id: session.id, p_order_id: session.order_id, p_provider_payment_id: String(result.paymentId),
      p_paid_cents: cents(result.paidPrice), p_currency: 'TRY', p_installments: count
    });
    if (!['paid', 'already_paid'].includes(status)) return plain(409, 'Ödeme kaydı inceleniyor. Lütfen tekrar ödeme yapmayın.');
    const delivery = sendOrderDocuments(serviceKey, session.order_id, binding.owner_pilot === true, {
      count, base:cents(session.amount), paid:cents(result.paidPrice)
    }).catch(() => {});
    if (globalThis.EdgeRuntime?.waitUntil) globalThis.EdgeRuntime.waitUntil(delivery);
    else await delivery;
    return Response.redirect('https://www.perdekonagi.com/hesabim.html#my-orders', 303);
  } catch {
    return plain(502, 'Ödeme sonucu henüz alınamadı.');
  }
});
