export const stages = ['received', 'measure_approved', 'preparing', 'production', 'ready', 'shipped', 'delivered'];
export const stageLabels = ['Sipariş Alındı', 'Ölçü Onayı', 'Hazırlanıyor', 'Üretimde', 'Kargoya Hazır', 'Kargoda', 'Teslim Edildi'];

const statusLabels = {
  draft: 'Taslak', pending_payment: 'Ödeme Bekleniyor', paid: 'Ödendi', processing: 'İşleniyor',
  shipped: 'Kargoda', completed: 'Teslim Edildi', cancelled: 'İptal Edildi', refunded: 'İade Edildi'
};

export function orderStatusLabel(status) {
  return Object.hasOwn(statusLabels, status) ? statusLabels[status] : 'Durum bilgisi bekleniyor';
}

export function productionStage(status, recordedStage) {
  if (status === 'completed') return 'delivered';
  if (status === 'shipped') return recordedStage === 'delivered' ? 'delivered' : 'shipped';
  if (status !== 'paid' && status !== 'processing') return null;
  if (stages.includes(recordedStage)) return recordedStage;
  return status === 'processing' ? 'production' : 'received';
}
