import {createDirect3dsClient} from './direct-3ds.mjs';

export const directSessionTable = 'shop_iyzico_direct_pilot_sessions';
export const directAttempt = (conversationId, basketId) => ({
  conversationId, basketId, currency:'TRY', baseCents:2000, paidCents:2000, installments:1
});
export function directCard(value) {
  const {cardHolderName, cardNumber, expireMonth, expireYear, cvc} = value || {};
  if (typeof cardHolderName !== 'string' || cardHolderName.trim().length < 2 ||
      cardHolderName.length > 100 || /[\x00-\x1f\x7f]/.test(cardHolderName) ||
      typeof cardNumber !== 'string' || !/^\d{13,19}$/.test(cardNumber) ||
      typeof expireMonth !== 'string' || !/^(0[1-9]|1[0-2])$/.test(expireMonth) ||
      typeof expireYear !== 'string' || !/^\d{2}$/.test(expireYear) ||
      typeof cvc !== 'string' || !/^\d{3,4}$/.test(cvc)) return null;
  const now = new Date();
  if ((2000 + Number(expireYear)) * 12 + Number(expireMonth) < now.getUTCFullYear() * 12 + now.getUTCMonth() + 1) return null;
  return {cardHolderName:cardHolderName.trim(), cardNumber, expireMonth, expireYear, cvc, registerCard:0};
}

export async function initializeDirectPayment({apiKey, secret, backend, reply, order, payload, card, project, storefrontQuote}) {
  const id = order.transaction_id;
  const mode = storefrontQuote ? 'storefront' : 'pilot';
  const attempt = {...directAttempt(id, order.order_id), ...storefrontQuote};
  const claim = await backend(directSessionTable + '?on_conflict=transaction_id', {
    method:'POST', headers:{Prefer:'resolution=ignore-duplicates,return=representation'},
    body:JSON.stringify({transaction_id:id,
      ...(storefrontQuote ? {checkout_mode:mode,base_cents:attempt.baseCents,paid_cents:attempt.paidCents,
        installment_count:attempt.installments} : {})})
  });
  if (!claim.ok) return reply(502,{error:'payment_session_failed'});
  if ((await claim.json()).length !== 1) return reply(409,{error:'payment_initialization_pending'});
  if (storefrontQuote) {
    const plan = await backend('shop_iyzico_checkout_sessions?on_conflict=transaction_id',{
      method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=representation'},
      body:JSON.stringify({transaction_id:id,installment_totals_cents:{[attempt.installments]:attempt.paidCents}})
    });
    if (!plan.ok || (await plan.json()).length !== 1) return reply(409,{error:'payment_initialization_pending'});
  }
  const iyzico = createDirect3dsClient({apiKey,secret,mode});
  const checkout = {...payload, paymentChannel:'WEB', callbackUrl:project+'/functions/v1/perde-iyzico-live-callback?direct_pilot=1&ref='+encodeURIComponent(id)};
  delete checkout.enabledInstallments;
  const payment = await iyzico.initialize(attempt, checkout, card);
  if (!payment) return reply(502,{error:'payment_session_failed'});
  const write = await backend(directSessionTable+'?transaction_id=eq.'+encodeURIComponent(id)+'&state=eq.initializing',{
    method:'PATCH',headers:{Prefer:'return=representation'},
    body:JSON.stringify({state:'awaiting',provider_payment_id:payment.paymentId})
  });
  if (!write.ok || (await write.json()).length !== 1) return reply(502,{error:'payment_session_failed'});
  return reply(200,{challenge:payment.challenge,orderId:order.order_id,amountCents:attempt.paidCents,currency:'TRY',installments:attempt.installments});
}
