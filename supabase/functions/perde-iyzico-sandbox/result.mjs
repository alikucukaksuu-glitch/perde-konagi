export function inCents(value) {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(String(value))) return null;
  return Math.round(Number(value) * 100);
}

export function classify(result, conversationId, expected) {
  if (result.conversationId && result.conversationId !== conversationId) return 'mismatch';
  if (result.basketId && result.basketId !== expected.basketId) return 'mismatch';
  if (result.status === 'failure') {
    if (result.paymentStatus === 'FAILURE' || String(result.errorCode) === '10051' ||
        result.errorGroup === 'NOT_SUFFICIENT_FUNDS') return 'failed';
    return 'unverified';
  }
  if (result.status !== 'success') return 'unverified';
  if (result.conversationId !== conversationId || result.basketId !== expected.basketId ||
      result.currency !== expected.currency || inCents(result.price) !== inCents(expected.price) ||
      inCents(result.paidPrice) !== inCents(expected.paidPrice)) return 'mismatch';
  if (result.paymentStatus === 'FAILURE' || result.fraudStatus === -1) return 'failed';
  if (result.paymentStatus !== 'SUCCESS' || result.fraudStatus !== 1 || !result.paymentId) return 'pending';
  return 'paid_sandbox';
}
