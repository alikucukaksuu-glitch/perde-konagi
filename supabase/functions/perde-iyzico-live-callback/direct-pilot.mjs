import {createDirect3dsClient} from '../perde-iyzico-live-start/direct-3ds.mjs';
import {directAttempt, directSessionTable} from '../perde-iyzico-live-start/direct-pilot.mjs';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function completeDirectPilot({body, reference, apiKey, secret, storage, patch, plain, frame = plain, fetcher}) {
  const form = new URLSearchParams(body);
  const id = form.get('conversationId') || reference;
  if (!uuid.test(id || '')) return plain(400,'Geçersiz ödeme bildirimi.');
  const path = directSessionTable+'?transaction_id=eq.'+encodeURIComponent(id);
  const [direct] = await storage(path+'&select=provider_payment_id,state,checkout_mode,base_cents,paid_cents,installment_count');
  if (!direct?.provider_payment_id) return plain(404,'Ödeme kaydı bulunamadı.');
  const [transaction] = await storage('shop_payment_transactions?select=order_id,amount,currency&provider=eq.iyzico&id=eq.'+encodeURIComponent(id));
  const storefront = direct.checkout_mode === 'storefront';
  const present = storefront ? frame : plain;
  const baseCents = storefront ? direct.base_cents : 2000;
  if (!transaction?.order_id || Number(transaction.amount) !== baseCents / 100 || transaction.currency !== 'TRY')
    return present(409,'Ödeme tutarı doğrulanamadı.');
  const attempt = {...directAttempt(id,transaction.order_id), ...(storefront ? {
    baseCents,paidCents:direct.paid_cents,installments:direct.installment_count
  } : {})};
  const iyzico = createDirect3dsClient({apiKey,secret,fetcher,mode:storefront ? 'storefront' : 'pilot'});
  const callback = await iyzico.verifyCallback(form,attempt,direct.provider_payment_id);
  if (!callback) {
    if (direct.state==='awaiting' && await iyzico.verifyDecline(form,attempt,direct.provider_payment_id)) {
      await patch(path+'&state=eq.awaiting',{state:'declined'});
      return present(200,'Banka doğrulaması tamamlanmadı. Ödeme alınmadı.');
    }
    return present(400,'Banka doğrulaması tamamlanmadı. Sipariş durumunu kontrol edin.');
  }
  if (direct.state === 'paid') return present(200,'Ödemeniz doğrulandı.');
  if (direct.state === 'insufficient_funds') return present(200,'Kart bakiyesi veya limiti yetersiz. Ödeme alınmadı.');
  if (direct.state === 'declined') return present(409,'Bu ödeme denemesi sona erdi.');
  const claimed = direct.state === 'awaiting' &&
    await patch(path+'&state=eq.awaiting',{state:'authorizing'});
  const result = claimed ? await iyzico.authorize(attempt,callback) :
    await iyzico.reconcile(attempt,direct.provider_payment_id);
  if (result?.status==='insufficient_funds') {
    if (await patch(path+'&state=eq.authorizing',{state:'insufficient_funds'}))
      return present(200,'Kart bakiyesi veya limiti yetersiz. Ödeme alınmadı.');
    return present(202,'Sipariş durumunu kontrol edin.');
  }
  if (!result) return present(202,'Ödeme sonucu henüz kesinleşmedi. Yeniden ödeme yapmadan sipariş durumunu kontrol edin.');
  const outcome = await storage('rpc/shop_settle_iyzico_card_plan',{
    p_transaction_id:id, p_order_id:transaction.order_id, p_provider_payment_id:result.paymentId,
    p_paid_cents:result.paidCents, p_currency:result.currency, p_installments:result.installments
  });
  if (!['paid','already_paid'].includes(outcome)) return present(409,'Ödeme inceleniyor. Yeniden ödeme yapmayın.');
  await patch(path+'&state=eq.authorizing',{state:'paid'});
  return present(200,'Ödemeniz doğrulandı.');
}
