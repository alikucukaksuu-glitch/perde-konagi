export const directPaymentLabels = Object.freeze({
  awaiting: 'Banka onayı bekleniyor',
  under_review: 'Ödeme doğrulanıyor',
  insufficient_funds: 'Kart bakiyesi veya limiti yetersiz',
  declined: 'Ödeme doğrulanmadı',
  expired_unconfirmed: 'Doğrulama süresi doldu',
  paid: 'Ödeme alındı',
  cancelled: 'Ödeme iptal edildi',
  refunded: 'Ödeme iade edildi'
});

export async function readDirectPayment(client, endpoint, key, orderId = '') {
  const {data:{session}} = await client.auth.getSession();
  if (!session) throw Error('Sipariş durumunu görmek için giriş yapın.');
  const response = await fetch(endpoint+'/functions/v1/perde-iyzico-live-start?direct_status=1'+
    (orderId?'&order='+encodeURIComponent(orderId):''),{
    cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{apikey:key,authorization:'Bearer '+session.access_token}
  });
  if (!response.ok) throw Error('Ödeme durumu şu anda kontrol edilemedi.');
  return (await response.json()).orders;
}
