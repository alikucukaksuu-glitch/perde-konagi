import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {installmentTotals} from '../../supabase/functions/perde-iyzico-live-start/installments.mjs';
import {verifiedPayment, receiptText} from '../../supabase/functions/perde-iyzico-live-callback/verified-payment.mjs';

const base = 600000;
const expected = {1:base,2:base,3:base,6:687292,9:736508,12:792243};
const details = Object.entries(expected).map(([n,cents]) => ({installmentNumber:Number(n),totalPrice:cents/100}));
const group = (plans=details) => ({installmentPrices:plans,force3ds:0});
const session = {id:'transaction', order_id:'order', amount:'6000.00', currency:'TRY',
  order:{total_amount:'6000.00',checkout_shipping_amount:'200.00'}};
const token='checkout-test', secret='local-fixture';
function result(n,paid,price=6000) {
  const response={status:'success',paymentStatus:'SUCCESS',fraudStatus:1,paymentId:'123',
    currency:'TRY',basketId:session.order_id,conversationId:session.id,paidPrice:paid/100,price,token,installment:n};
  response.signature=createHmac('sha256',secret).update(['SUCCESS','123','TRY','order','transaction',paid/100,price,token].join(':')).digest('hex');
  return response;
}
test('only uniform and policy-compliant provider quotes are offered',()=>{
  assert.deepEqual(installmentTotals([group(),group()],base),expected);
  const other=details.map(p=>p.installmentNumber===2?{...p,totalPrice:6317.46}:p);
  const {2:unused,...safe}=expected;
  assert.deepEqual(installmentTotals([group(),group(other)],base),safe);
  assert.deepEqual(installmentTotals([group(),group([])],base),{});
  assert.deepEqual(installmentTotals([group([{installmentNumber:1,totalPrice:5999}])],base),{});
  assert.deepEqual(installmentTotals([group([...details,{installmentNumber:4,totalPrice:6000}])],base),expected);
});
for (const [key,paid] of Object.entries(expected)) {
  const n=Number(key);
  test(n+' installments match signed totals including shipping and email receipt',async()=>{
    assert.equal(await verifiedPayment(result(n,paid),session,token,secret,expected),true);
    assert.equal(await verifiedPayment(result(n,paid+1),session,token,secret,expected),false);
    const text=receiptText({count:n,base,paid});
    assert.ok(text.includes(n===1?'Tek çekim':n+' taksit'));
    for(const value of [base,paid-base,paid])assert.ok(text.includes((value/100).toLocaleString('tr-TR',{style:'currency',currency:'TRY'})));
  });
}
test('reject invalid signatures, unsupported terms, changed basket, fraud and unbound prices',async()=>{
  const original=result(6,687292);
  for(const partial of [{signature:'0'.repeat(64)},{basketId:'changed'},{fraudStatus:0},{installment:5},{installment:undefined},{currency:'EUR'}]){
    assert.equal(await verifiedPayment({...original,...partial},session,token,secret,expected),false);
  }
  assert.equal(await verifiedPayment(result(3,644242),session,token,secret,{3:644242}),false);
  assert.equal(await verifiedPayment(result(6,base),session,token,secret,{6:base}),false);
  assert.equal(await verifiedPayment(result(1,base,5800),session,token,secret,expected),false);
});
test('existing single-payment sessions preserve the old shipping convention',async()=>{
  assert.equal(await verifiedPayment(result(1,base,5800),session,token,secret,null),true);
  assert.equal(await verifiedPayment(result(undefined,base,5800),session,token,secret,null),true);
  assert.equal(await verifiedPayment(result(3,base,5800),session,token,secret,null),false);
});

test('checkout freezes provider prices, includes delivery, and completes one financed order with its email', async t => {
  let handler;
  const secrets={PERDE_IYZICO_LIVE_API_KEY:'mock',PERDE_IYZICO_LIVE_SECRET_KEY:secret,
    SUPABASE_SERVICE_ROLE_KEY:'mock',SUPABASE_ANON_KEY:'mock',PERDE_IYZICO_LIVE_START_ENABLED:'true',
    PERDE_IYZICO_LIVE_CALLBACK_ENABLED:'true',PERDE_IYZICO_ORDER_EMAIL_ENABLED:'true',RESEND_API_KEY:'mock'};
  const originalDeno=globalThis.Deno, originalFetch=globalThis.fetch;
  t.after(()=>{globalThis.fetch=originalFetch;globalThis.Deno=originalDeno});
  globalThis.Deno={env:{get:k=>secrets[k]},serve:fn=>{handler=fn}};
  await import('../../supabase/functions/perde-iyzico-live-start/index.js');
  const start=handler;
  await import('../../supabase/functions/perde-iyzico-live-callback/index.js');
  const callback=handler;
  const {termsVersion}=await import('../../supabase/functions/perde-iyzico-live-start/terms.js');
  let maintenance=true, frozen, checkout, settled, email, sent=false;
  const json=x=>Response.json(x);
  globalThis.fetch=async (url,opts={})=>{
    const u=new URL(url),p=u.pathname,b=opts.body?JSON.parse(opts.body):null;
    if(p.endsWith('/shop_checkout_config'))return json([{checkout_enabled:true,iyzico_owner_pilot:false}]);
    if(p.endsWith('/site_maintenance'))return json([{enabled:maintenance}]);
    if(p.endsWith('/auth/v1/user'))return json({id:'test-buyer',email:'test@example.invalid',email_confirmed_at:'2026-01-01'});
    if(p.endsWith('/qnbpay-cart-quote'))return json({items:[{slug:'fixture',quantity:1,unit_amount:4000,line_amount:4000},{slug:'second',quantity:1,unit_amount:1800,line_amount:1800}],items_total:5800,shipping_amount:200,grand_total:6000,currency:'TRY'});
    if(p.endsWith('/shop_products')){assert.equal(u.searchParams.get('slug'),'in.("fixture","second")');return json([{slug:'fixture',iyzico_installment_limit:null},{slug:'second',iyzico_installment_limit:6}])}
    if(p.endsWith('/installment')){assert.equal(b.price,6000);return json({status:'success',installmentDetails:[group()]})}
    if(p.endsWith('/shop_place_verified_iyzico_order'))return json({status:'created',transaction_id:session.id,order_id:session.order_id,amount:6000});
    if(p.endsWith('/shop_iyzico_checkout_sessions')){
      if(opts.method==='POST'){frozen=b.installment_totals_cents;return json([b])}
      if(opts.method==='PATCH')return json([b]);
      return json([{transaction_id:session.id,owner_pilot:false,installment_totals_cents:frozen}]);
    }
    if(p.endsWith('/initialize/auth/ecom')){
      checkout=b;
      return json({status:'success',conversationId:session.id,token,
        signature:createHmac('sha256',secret).update(session.id+':'+token).digest('hex'),
        paymentPageUrl:'https://cpp.iyzipay.com/checkout-fixture'});
    }
    if(p.endsWith('/shop_payment_transactions'))return json([session]);
    if(p.endsWith('/auth/ecom/detail'))return json(result(6,687292));
    if(p.endsWith('/shop_settle_iyzico_card_plan')){settled=b;return json('paid')}
    if(p.endsWith('/shop_checkout_document_delivery_queue')){
      if(opts.method==='PATCH'){if(b.sent_at)sent=true;return json([b])}
      return json([{sent_at:null,first_attempt_at:null}]);
    }
    if(p.endsWith('/shop_checkout_documents'))return json([{delivery:{email:'test@example.invalid'},disclosure:'disclosure',agreement:'agreement'}]);
    if(u.hostname==='api.resend.com'){email=b;return json({id:'fixture'})}
    throw Error('Unexpected fixture endpoint '+p);
  };
  const url='https://example.invalid/functions/v1/perde-iyzico-live-start';
  const body={acknowledged:true,termsVersion,requestId:'12345678-1234-1234-1234-123456789abc',identityNumber:'00000000000',
    expectedCents:base,items:[{quantity:1,options:{p_slug:'fixture'}},{quantity:1,options:{p_slug:'second'}}],
    delivery:{name:'Test',surname:'Fixture',phone:'+900000000000',city:'Test',district:'Test',address:'Test',postal:'00000'}};
  const req=()=>new Request(url,{method:'POST',headers:{origin:'https://www.perdekonagi.com',authorization:'Bearer fixture'},body:JSON.stringify(body)});
  assert.equal((await start(req())).status,503);
  assert.equal(checkout,undefined);
  maintenance=false;
  assert.equal((await start(req())).status,200);
  assert.deepEqual(frozen,{1:base,2:base,3:base,6:687292});
  assert.deepEqual(checkout.enabledInstallments,[1,2,3,6]);
  assert.deepEqual(checkout.basketItems.map(x=>x.price),['4000.00','1800.00','200.00']);
  assert.equal(checkout.price,checkout.paidPrice);
  const cb=await callback(new Request(url,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:'token='+token}));
  assert.equal(cb.status,303);
  assert.equal(settled.p_paid_cents,687292);
  assert.equal(settled.p_installments,6);
  assert.match(email.text,/6 taksit/);
  assert.match(email.text,/6.872,92/);
  assert.equal(email.attachments.length,2);
  assert.ok(sent);
});

test('long terms reconcile the exact price for the card family when tariffs differ',async()=>{
  const other=details.map(p=>p.installmentNumber===6?{...p,totalPrice:7000}:p);
  const tariffs=installmentTotals([{...group(),cardFamilyName:'World'},{...group(other),cardFamilyName:'Paraf'}],base);
  assert.deepEqual(tariffs[6],{world:687292,paraf:700000});
  assert.equal(await verifiedPayment({...result(6,700000),cardFamily:'PARAF'},session,token,secret,tariffs),true);
  assert.equal(await verifiedPayment({...result(6,700000),cardFamily:'World'},session,token,secret,tariffs),false);
  assert.equal(await verifiedPayment(result(6,700000),session,token,secret,tariffs),false);
});
