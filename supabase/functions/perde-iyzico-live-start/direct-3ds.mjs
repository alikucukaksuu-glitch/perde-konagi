const origin = 'https://api.iyzipay.com';
const initializePath = '/payment/3dsecure/initialize';
const authorizePath = '/payment/v2/3dsecure/auth';
const detailPath = '/payment/detail';
const encoder = new TextEncoder();
const validReference = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const validPaymentId = value => /^\d{1,20}$/.test(String(value));
const amount = value => /^\d{1,10}(?:\.\d{1,2})?$/.test(String(value)) ? Math.round(Number(value) * 100) : null;
const hex = buffer => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');

function checkPilot(attempt) {
  if (!validReference(attempt?.conversationId) || !validReference(attempt?.basketId) ||
      attempt.currency !== 'TRY' || attempt.baseCents !== 2000 || attempt.paidCents !== 2000 ||
      attempt.installments !== 1) throw new Error('invalid_direct_pilot_quote');
}

export function createDirect3dsClient({apiKey, secret, fetcher = fetch}) {
  if (!apiKey || !secret) throw new Error('missing_iyzico_credentials');
  const approvedCallbacks = new WeakMap();
  const signingKey = crypto.subtle.importKey('raw', encoder.encode(secret),
    {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']);

  async function verified(signature, fields) {
    if (typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
    const bytes = Uint8Array.from(signature.match(/../g), pair => parseInt(pair, 16));
    return crypto.subtle.verify('HMAC', await signingKey, bytes, encoder.encode(fields.join(':')));
  }

  async function post(path, payload) {
    const body = JSON.stringify(payload);
    const nonce = crypto.randomUUID();
    const signature = hex(await crypto.subtle.sign('HMAC', await signingKey, encoder.encode(nonce + path + body)));
    const response = await fetcher(origin + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: {
        'content-type': 'application/json',
        'x-iyzi-rnd': nonce,
        authorization: 'IYZWSv2 ' + btoa('apiKey:' + apiKey + '&randomKey:' + nonce + '&signature:' + signature)
      },
      body
    });
    if (!response.ok) throw new Error('iyzico_direct_request_failed');
    return response.json();
  }

  async function paymentResult(result, attempt, paymentId) {
    const {conversationId, currency, basketId, paidPrice, price} = result;
    if (result.status !== 'success' || result.fraudStatus !== 1 || result.paymentStatus === 'FAILURE' ||
        currency !== attempt.currency || conversationId !== attempt.conversationId || basketId !== attempt.basketId ||
        String(result.paymentId) !== paymentId || result.installment !== 1 ||
        amount(paidPrice) !== attempt.paidCents || amount(price) !== attempt.baseCents ||
        !await verified(result.signature, [paymentId, currency, basketId, conversationId, Number(paidPrice), Number(price)])) return null;
    return {paymentId, basketId, paidCents: attempt.paidCents, currency, installments: 1};
  }

  return {
    async initialize(attempt, checkout, paymentCard) {
      checkPilot(attempt);
      const result = await post(initializePath, {
        ...checkout, locale: 'tr', conversationId: attempt.conversationId, basketId: attempt.basketId,
        currency: 'TRY', price: '20.00', paidPrice: '20.00', installment: 1, paymentCard
      });
      if (result.status !== 'success' || result.conversationId !== attempt.conversationId ||
          !validPaymentId(result.paymentId) || typeof result.threeDSHtmlContent !== 'string' ||
          !result.threeDSHtmlContent || result.threeDSHtmlContent.length > 262144 ||
          !await verified(result.signature, [result.paymentId, result.conversationId])) return null;
      return {paymentId: String(result.paymentId), challenge: result.threeDSHtmlContent};
    },
    async verifyCallback(form, attempt, paymentId) {
      checkPilot(attempt);
      const fields = ['conversationData', 'conversationId', 'mdStatus', 'paymentId', 'status', 'signature'];
      if (fields.some(field => form.getAll(field).length > 1)) return null;
      const conversationData = form.get('conversationData') ?? '';
      const result = [conversationData, form.get('conversationId'), form.get('mdStatus'), form.get('paymentId'), form.get('status')];
      if (!validPaymentId(paymentId) || conversationData.length > 4096 ||
          result[1] !== attempt.conversationId || result[2] !== '1' || result[3] !== paymentId ||
          result[4] !== 'success' || !await verified(form.get('signature'), result)) return null;
      const callback = Object.freeze({paymentId, conversationData});
      approvedCallbacks.set(callback, attempt.conversationId);
      return callback;
    },
    async authorize(attempt, callback) {
      checkPilot(attempt);
      if (approvedCallbacks.get(callback) !== attempt.conversationId) throw new Error('unsigned_direct_callback');
      approvedCallbacks.delete(callback);
      const result = await post(authorizePath, {
        locale: 'tr', conversationId: attempt.conversationId, basketId: attempt.basketId, currency: 'TRY',
        paidPrice: '20.00', paymentId: callback.paymentId,
        ...(callback.conversationData ? {conversationData: callback.conversationData} : {})
      });
      return paymentResult(result, attempt, callback.paymentId);
    },
    async reconcile(attempt, paymentId) {
      checkPilot(attempt);
      if (!validPaymentId(paymentId)) throw new Error('invalid_direct_payment_reference');
      const result = await post(detailPath, {locale: 'tr', conversationId: attempt.conversationId, paymentId});
      if (result.paymentStatus !== 'SUCCESS') return null;
      return paymentResult(result, attempt, paymentId);
    }
  };
}
