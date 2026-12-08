import test from 'node:test';
import assert from 'node:assert/strict';
import {checkoutSummary,providerUrl,sandboxReceipt} from '../../site-ici-odeme.mjs';
const cart = [{options:{p_slug:'bambu',p_width_cm:150,p_height_cm:200},quote:{title:'Bambu'},quantity:2}];
const result = {currency:'TRY',items_total:1350,shipping_amount:200,grand_total:1550,
  items:[{slug:'bambu',quantity:2,line_amount:1350}]};
test('verified rows, measurements and shipping use the same cart snapshot',()=>{
  const s=checkoutSummary({cart,result});
  assert.equal(s.total,155000); assert.equal(s.shipping,20000);
  assert.equal(s.products[0].size,'150 × 200 cm');assert.equal(s.products[0].quantity,2);
  assert.equal(checkoutSummary({cart,result:{...result,shipping_amount:0,grand_total:1350}}).shipping,0);
});
test('an unmatched amount, row, quantity, currency or unresolved shipping blocks payment',()=>{
  for (const change of [{currency:'EUR'},{grand_total:1600},{shipping_amount:null},{items:[]},
      {items:[{...result.items[0],slug:'başka'}]},{items:[{...result.items[0],quantity:1}]},
      {items:[{...result.items[0],line_amount:1250}]}]) {
    assert.throws(()=>checkoutSummary({cart,result:{...result,...change}}));
  }
});
test('sandbox checkout embeds only its own host and preserves the provider session',()=>{
  const url=providerUrl('https://sandbox-cpp.iyzipay.com/?token=test&lang=tr',true);
  assert.equal(url.searchParams.get('token'),'test');assert.equal(url.searchParams.get('iframe'),'true');
  assert.throws(()=>providerUrl('https://cpp.iyzipay.com/?token=test',true));
  assert.throws(()=>providerUrl('https://sandbox-cpp.iyzipay.com/?token=test',false));
  assert.throws(()=>providerUrl('https://example.org',false));
  assert.throws(()=>providerUrl('http://cpp.iyzipay.com',false));
});
test('the verified installment receipt uses the financed total and matches the original basket',()=>{
  const receipt={status:'paid_sandbox',environment:'sandbox',baseCents:155000,paidCents:172800};
  assert.equal(sandboxReceipt(receipt,155000).paidCents,172800);
  assert.ok(!sandboxReceipt({...receipt,baseCents:150000},155000).settled);
  assert.ok(!sandboxReceipt({...receipt,status:'pending'},155000).settled);
});