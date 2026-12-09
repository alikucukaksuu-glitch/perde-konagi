const origin = 'https://api.iyzipay.com';
const initializePath = '/payment/3dsecure/initialize';
const authorizePath = '/payment/v2/3dsecure/auth';
const detailPath = '/payment/detail';
const encoder = new TextEncoder();
const validReference = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const validPaymentId = value => /^\d{1,20}$/.test(String(value));
const amount = value => /^\d{1,10}(?:\.\d{1,2})?$/.test(String(value)) ? Math.round(Number(value) * 100) : null;
const hex = buffer => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');

const allowedInstallments = new Set([1, 2, 3, 6, 9, 12]);
const money = cents => (cents / 100).toFixed(2);
const validCents = cents => Number.isSafeInteger(cents) && cents > 0 && cents <= 999999999999;

function checkAttempt(attempt, mode) {
  if (!validReference(attempt?.conversationId) || !validReference(attempt?.basketId) ||
      attempt.currency !== 'TRY' || !validCents(attempt.baseCents) || !validCents(attempt.paidCents) ||
      !allowedInstallments.has(attempt.installments) ||
      (attempt.installments <= 3 ? attempt.paidCents !== attempt.baseCents : attempt.paidCents <= attempt.baseCents))
    throw new Error(mode === 'pilot' ? 'invalid_direct_pilot_quote' : 'invalid_direct_order_quote');
  if (mode === 'pilot' && (attempt.baseCents !== 2000 || attempt.paidCents !== 2000 || attempt.installments !== 1))
    throw new Error('invalid_direct_pilot_quote');
}

const attemptKey = attempt => JSON.stringify([
  attempt.conversationId, attempt.basketId, attempt.currency,
  attempt.baseCents, attempt.paidCents, attempt.installments
]);

export function createDirect3dsClient({apiKey, secret, fetcher = fetch, mode = 'pilot'}) {
  if (mode !== 'pilot' && mode !== 'storefront') throw new Error('invalid_direct_checkout_mode');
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

  async function matchesPayment(result, attempt, paymentId) {
    const {conversationId, currency, basketId, paidPrice, price} = result;
    if (currency !== attempt.currency || conversationId !== attempt.conversationId || basketId !== attempt.basketId ||
        String(result.paymentId) !== paymentId || result.installment !== attempt.installments ||
        amount(paidPrice) !== attempt.paidCents || amount(price) !== attempt.baseCents ||
        !await verified(result.signature, [paymentId, currency, basketId, conversationId, Number(paidPrice), Number(price)])) return null;
    return true;
  }

  async function paymentResult(result, attempt, paymentId) {
    if (result.status !== 'success' || result.fraudStatus !== 1 || result.paymentStatus === 'FAILURE' ||
        !await matchesPayment(result,attempt,paymentId)) return null;
    return {paymentId,basketId:attempt.basketId,paidCents:attempt.paidCents,currency:attempt.currency,installments:attempt.installments};
  }

  function insufficientFunds(result, attempt, paymentId) {
    // Error envelopes from the authenticated API may omit a response signature.
    return (result.status==='failure' || result.paymentStatus==='FAILURE') &&
      (String(result.errorCode)==='10051' || result.errorGroup==='NOT_SUFFICIENT_FUNDS') &&
      result.conversationId===attempt.conversationId &&
      (result.paymentId==null || String(result.paymentId)===paymentId) &&
      (result.basketId==null || result.basketId===attempt.basketId);
  }

  return {
    async initialize(attempt, checkout, paymentCard) {
      checkAttempt(attempt, mode);
      const result = await post(initializePath, {
        ...checkout, locale: 'tr', conversationId: attempt.conversationId, basketId: attempt.basketId,
        currency: attempt.currency, price: money(attempt.baseCents), paidPrice: money(attempt.paidCents),
        installment: attempt.installments, paymentCard
      });
      if (result.status !== 'success' || result.conversationId !== attempt.conversationId ||
          !validPaymentId(result.paymentId) || typeof result.threeDSHtmlContent !== 'string' ||
          !result.threeDSHtmlContent || result.threeDSHtmlContent.length > 262144 ||
          !await verified(result.signature, [result.paymentId, result.conversationId])) return null;
      return {paymentId: String(result.paymentId), challenge: result.threeDSHtmlContent};
    },
    async verifyCallback(form, attempt, paymentId) {
      checkAttempt(attempt, mode);
      const fields = ['conversationData', 'conversationId', 'mdStatus', 'paymentId', 'status', 'signature'];
      if (fields.some(field => form.getAll(field).length > 1)) return null;
      const conversationData = form.get('conversationData') ?? '';
      const result = [conversationData, form.get('conversationId'), form.get('mdStatus'), form.get('paymentId'), form.get('status')];
      if (!validPaymentId(paymentId) || conversationData.length > 4096 ||
          result[1] !== attempt.conversationId || result[2] !== '1' || result[3] !== paymentId ||
          result[4] !== 'success' || !await verified(form.get('signature'), result)) return null;
      const callback = Object.freeze({paymentId, conversationData});
      approvedCallbacks.set(callback, attemptKey(attempt));
      return callback;
    },
    async verifyDecline(form, attempt, paymentId) {
      checkAttempt(attempt, mode);
      const fields = ['conversationData','conversationId','mdStatus','paymentId','status','signature'];
      if (fields.some(k=>form.getAll(k).length>1)) return false;
      const data=form.get('conversationData')||'', conversation=form.get('conversationId')||'';
      const md=form.get('mdStatus')||'', ref=form.get('paymentId')||'', status=form.get('status');
      return data.length<=4096 && status==='failure' && /^(?:-1|[02-8])$/.test(md) &&
        !!(conversation||ref) && (!conversation||conversation===attempt.conversationId) &&
        (!ref||ref===paymentId) && await verified(form.get('signature'),[data,conversation,md,ref,status]);
    },
    async inspect(attempt,paymentId) {
      checkAttempt(attempt,mode);
      if (!validPaymentId(paymentId)) return {status:'pending'};
      const result=await post(detailPath,{locale:'tr',conversationId:attempt.conversationId,paymentId});
      if (result.paymentStatus==='SUCCESS') {
        const payment=await paymentResult(result,attempt,paymentId);
        if (payment) return {status:'paid',payment};
      }
      if (insufficientFunds(result,attempt,paymentId)) return {status:'insufficient_funds'};
      if (result.paymentStatus==='FAILURE' && await matchesPayment(result,attempt,paymentId))
        return {status:'declined'};
      return {status:'pending'};
    },
    async authorize(attempt, callback) {
      checkAttempt(attempt, mode);
      if (approvedCallbacks.get(callback) !== attemptKey(attempt)) throw new Error('unsigned_direct_callback');
      approvedCallbacks.delete(callback);
      const result = await post(authorizePath, {
        locale: 'tr', conversationId: attempt.conversationId, basketId: attempt.basketId, currency: attempt.currency,
        paidPrice: money(attempt.paidCents), paymentId: callback.paymentId,
        ...(callback.conversationData ? {conversationData: callback.conversationData} : {})
      });
      if (insufficientFunds(result,attempt,callback.paymentId)) return {status:'insufficient_funds'};
      return paymentResult(result, attempt, callback.paymentId);
    },
    async reconcile(attempt, paymentId) {
      checkAttempt(attempt, mode);
      if (!validPaymentId(paymentId)) throw new Error('invalid_direct_payment_reference');
      const result = await post(detailPath, {locale: 'tr', conversationId: attempt.conversationId, paymentId});
      if (result.paymentStatus !== 'SUCCESS') return null;
      return paymentResult(result, attempt, paymentId);
    }
  };
}
