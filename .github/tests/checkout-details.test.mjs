import assert from 'node:assert/strict';
import {test} from 'node:test';
import {checkoutLine, describeOptions} from '../../supabase/functions/perde-iyzico-live-start/item-details.mjs';

for (const [category, options, wanted] of [
  ['zebra', {p_kasa_tip:'klasik',p_kasa_renk:'Krem',p_yon:'sag'}, ['Kasa: Kapalı klasik','Kasa rengi: Krem','Zincir yönü: Sağ']],
  ['stor', {p_kasa_tip:'acik',p_zincir:'metal',p_boru:'jumbo',p_ayak:'plastik'}, ['Kasa: Açık','Zincir: Metal','Boru: Jumbo','Yan ayak: Plastik']],
  ['plise', {p_fabric:'Beyaz',p_profile:'Krem',p_surface:'Pimapen',p_mounting:'Vidalı'}, ['Kumaş rengi: Beyaz','Profil rengi: Krem','Montaj yeri: Pimapen','Montaj şekli: Vidalı']],
  ['wood-blind', {p_color:'Meşe',p_system:'İpli',p_surface:'Duvar'}, ['Ahşap rengi: Meşe','Sistem: İpli','Montaj yeri: Duvar']],
  ['tul', {p_pleat:'Düz Dikim',p_sewing:'Düğmeli',p_lining_color:'Beyaz'}, ['Pile: Düz Dikim','Dikim: Düğmeli','Saten güneşlik: Beyaz']]
]) {
  test(category + ' seçimleri sipariş belgesine ulaşır', () => {
    const line = checkoutLine({type:category,quantity:1,options:{p_slug:'test',p_width_cm:100,p_height_cm:200,...options}});
    const description = describeOptions(line.options);
    for (const part of ['100 × 200 cm', ...wanted]) assert.ok(description.includes(part), part);
  });
}
test('dikimsiz tül santimetre yerine metreyle gösterilir', () => {
  assert.equal(describeOptions({p_fabric_only:true,p_fabric_m:3,p_width_cm:null,p_height_cm:null}), 'Dikimsiz kumaş · 3 metre');
});
test('varyant ve sipariş notu ayrı kalır, fiyat isteğinin özgün seçenekleri korunur', () => {
  const original = {p_slug:'ornek',p_width_cm:100.5,p_height_cm:200};
  const line = checkoutLine({quantity:2,options:original,variantSelections:{Desen:{label:'Çizgili'},Etek:'Düz'},orderNote:'  Sol kanat  '});
  assert.deepEqual(Object.keys(original),['p_slug','p_width_cm','p_height_cm']);
  assert.equal(line.type,'zebra');
  assert.equal(line.quantity,2);
  assert.equal(describeOptions(line.options),'100.5 × 200 cm · Desen: Çizgili · Etek: Düz · Sipariş notu: Sol kanat');
  assert.deepEqual(checkoutLine({options:original,quantity:1}).options, original);
});

test('sunucu farklı fiyat döndürürse özetin her satırı ve toplamı güncellenir', async () => {
  const {readFile} = await import('node:fs/promises');
  const {runInNewContext} = await import('node:vm');
  const script = await readFile(new URL('../../odeme-hazirlik.js',import.meta.url),'utf8');
  const fields = new Map(), listeners = new Map();
  function element() {
    return {
      children: [], value: '', addEventListener() {},
      replaceChildren() {this.children = [];}, append(...items) {this.children.push(...items);}
    };
  }
  function field(id) {
    if (!fields.has(id)) fields.set(id, element());
    return fields.get(id);
  }
  const cart = [{options:{p_slug:'bambu-tul-perde'},quote:{title:'Bambu Tül',unit_total:10},quantity:2}];
  runInNewContext(script, {
    window:{addEventListener:(name,cb)=>listeners.set(name,cb)},
    document:{getElementById:field,createElement:element},
    localStorage:{getItem:key=>key==='perdeKonagiCartV1'?JSON.stringify(cart):null}
  });
  const current = {items:[{slug:'bambu-tul-perde',quantity:2,line_amount:500}],items_total:500};
  listeners.get('pk-quote-verified')({detail:{result:current}});
  const formatted = new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(500);
  assert.equal(field('summary').children[0].children[1].textContent,formatted);
  assert.equal(field('total').textContent,formatted);
});
