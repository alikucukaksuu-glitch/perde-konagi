import assert from 'node:assert/strict';
import {test} from 'node:test';
import {productionStage, orderStatusLabel} from '../../order-status.mjs';

for (const [state, label] of Object.entries({
  draft:'Taslak', pending_payment:'Ödeme Bekleniyor', cancelled:'İptal Edildi', refunded:'İade Edildi'
})) {
  test(label + ' durumunda eski bir üretim kaydı siparişi yeniden etkinleştirmez', () => {
    assert.equal(productionStage(state, 'ready'), null);
    assert.equal(productionStage(state), null);
    assert.equal(orderStatusLabel(state), label);
  });
}
test('üretim kaydı olan ve olmayan ödenmiş siparişler', () => {
  assert.equal(productionStage('paid'), 'received');
  assert.equal(productionStage('processing', 'preparing'), 'preparing');
  assert.equal(productionStage('processing', 'unknown'), 'production');
});
test('gönderim ve teslim bilgisinin önceki aşamaya dönmesi engellenir', () => {
  assert.equal(productionStage('shipped', 'ready'), 'shipped');
  assert.equal(productionStage('shipped', 'delivered'), 'delivered');
  assert.equal(productionStage('completed', 'production'), 'delivered');
});
test('tanınmayan sipariş durumu üretime girmez', () => {
  assert.equal(productionStage('other', 'production'), null);
  assert.equal(orderStatusLabel('other'), 'Durum bilgisi bekleniyor');
});
