const encoder = new TextEncoder();

export function cents(value) {
  if (!['string', 'number'].includes(typeof value) || !/^\d{1,10}(?:\.\d{1,2}0*)?$/.test(String(value))) return null;
  return Math.round(Number(value) * 100);
}

export async function verifiedPayment(result, session, token, secret, plans) {
  const paid = cents(result.paidPrice);
  const price = cents(result.price);
  const expectedPaid = cents(session.amount);
  const shipping = cents(session.order.checkout_shipping_amount);
  const count = result.installment ?? (plans == null ? 1 : null);
  const tariff = plans?.[String(count)];
  const family = String(result.cardFamily || '').trim().toLowerCase();
  const expectedCardTotal = tariff && typeof tariff === 'object' && Object.hasOwn(tariff,family) ? tariff[family] : tariff;
  const allowed = plans == null ? (count === 1 && paid === expectedPaid) :
    (Number.isInteger(count) && [1,2,3,6,9,12].includes(count) && expectedCardTotal === paid &&
      (count <= 3 ? paid === expectedPaid : paid > expectedPaid));
  if (result.status !== 'success' || result.paymentStatus !== 'SUCCESS' || result.fraudStatus !== 1 ||
      result.conversationId !== session.id || result.basketId !== session.order_id ||
      result.token !== token || result.currency !== 'TRY' || session.currency !== 'TRY' ||
      paid === null || paid <= 0 || shipping === null || !allowed || expectedPaid === null ||
      expectedPaid !== cents(session.order.total_amount) || price !== (plans == null ? expectedPaid - shipping : expectedPaid) ||
      !/^[0-9]{1,40}$/.test(String(result.paymentId)) || !/^[a-f0-9]{64}$/i.test(result.signature || '')) return false;
  const data = [result.paymentStatus, result.paymentId, result.currency, result.basketId,
    result.conversationId, String(paid / 100), String(price / 100), result.token].join(':');
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['verify']);
  const signature = Uint8Array.from(result.signature.match(/../g), part => parseInt(part, 16));
  return crypto.subtle.verify('HMAC', key, signature, encoder.encode(data));
}

export function receiptText(terms) {
  const format = value => (value / 100).toLocaleString('tr-TR', {style:'currency',currency:'TRY'});
  return [
    'Sipariş bedeli (kargo dahil): ' + format(terms.base),
    'Ödeme şekli: ' + (terms.count === 1 ? 'Tek çekim' : terms.count + ' taksit'),
    'Vade farkı: ' + format(terms.paid - terms.base),
    'Karttan tahsil edilen toplam: ' + format(terms.paid)
  ].join('\n');
}
