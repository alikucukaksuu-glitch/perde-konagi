import assert from 'node:assert/strict';
import test from 'node:test';
import {preview,saveRow} from '../../admin-product-import.mjs';

const item={title:'Örnek Perde',price_per_sqm:450,visibility:'published',is_active:true,detail:{stock_qty:12}};
const catalog=new Map([['ornek-perde',item]]);
function sheetRow(oldValue,newValue) {
  return {line:2,values:['ornek-perde',item.title,oldValue,newValue]};
}
function price(oldValue,newValue,source=catalog) {
  return preview('price',[sheetRow(oldValue,newValue)],source)[0];
}

test('boş yeni fiyat atlanır, virgüllü fiyat kuruşa kadar okunur',()=>{
  assert.equal(price(450,'').action,false);
  assert.equal(price(450,'520,25').next,520.25);
});
test('dosya hazırlanırken değişen fiyat ve geçersiz tutarlar engellenir',()=>{
  for (const v of [0,-1,'3.495,00','11,123',100001]) assert.equal(price(450,v).error,true);
  assert.equal(price(449,525).error,true);
});
test('yeniden önizlemede kaydedilen değer zaten güncel olarak tanınır',()=>{
  assert.equal(price(420,450).status,'Zaten güncel');
});
test('mükerrer kod, bilinmeyen kod veya karışan başlık geçersizdir',()=>{
  assert.equal(preview('price',[sheetRow(450,500),sheetRow(450,501)],catalog)[1].error,true);
  assert.equal(price(450,500,new Map()).error,true);
  assert.equal(preview('price',[{line:2,values:['ornek-perde','Başka ürün',450,500]}],catalog)[0].error,true);
});
test('takipsiz stok desteklenir ve aktif satışa sıfır stok aktarılmaz',()=>{
  const stock=v=>preview('stock',[sheetRow(12,v)],catalog)[0];
  assert.equal(stock('Takipsiz').next,null);
  assert.equal(stock(0).error,true);
  assert.equal(stock('1.3').error,true);
  assert.equal(stock(10).action,true);
});
test('taslak satırı mevcut ürünü ezmez ve satışı kapalı oluşturulur',()=>{
  const row={line:2,values:['yeni-perde','Yeni Perde','zebra',500]};
  assert.equal(preview('draft',[{line:3,values:['aday','İncelenecek ürün','','']}],catalog)[0].status,'Atlandı');
  const planned=preview('draft',[row],catalog)[0];
  assert.equal(planned.record.is_active,false);
  assert.equal(planned.record.visibility,'draft');
  assert.equal(preview('draft',[row],new Map([['yeni-perde',planned.record]]))[0].action,false);
  assert.equal(preview('draft',[{...row,values:['ornek-perde','Yeni Perde','zebra',500]}],catalog)[0].error,true);
});
test('fiyatı yalnız önizlenen eski değer hâlâ geçerliyse kaydeder',async()=>{
  const calls=[];
  const query={
    update(v){calls.push(v);return this;},eq(k,v){calls.push([k,v]);return this;},
    select(){return this;},async maybeSingle(){return {data:null};}
  };
  const client={from:t=>{assert.equal(t,'shop_products');return query;}};
  await assert.rejects(saveRow(client,'price',price(450,500)),/yeniden önizleyin/);
  assert.deepEqual(calls,[{price_per_sqm:500},['slug','ornek-perde'],['price_per_sqm',450]]);
});
