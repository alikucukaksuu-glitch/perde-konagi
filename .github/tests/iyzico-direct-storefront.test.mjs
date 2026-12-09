import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import test from 'node:test';
import {termsVersion} from '../../supabase/functions/perde-iyzico-live-start/terms.js';

test('customer checkout quotes without writing and initializes only the accepted, server-priced installment', async t => {
  let handler, writes=0, initializations=0, maintenance=false;
  const secret='test-only-secret';
  const userId='550e8400-e29b-41d4-a716-446655440000';
  const orderId='550e8400-e29b-41d4-a716-446655440001';
  const transactionId='550e8400-e29b-41d4-a716-446655440002';
  const env = {PERDE_IYZICO_STOREFRONT_DIRECT_ENABLED:'true',PERDE_IYZICO_LIVE_START_ENABLED:'true',
    PERDE_IYZICO_LIVE_CALLBACK_ENABLED:'true',PERDE_IYZICO_LIVE_API_KEY:'test',PERDE_IYZICO_LIVE_SECRET_KEY:secret,
    SUPABASE_SERVICE_ROLE_KEY:'mock-service',SUPABASE_ANON_KEY:'mock-anon'};
  const previousDeno=globalThis.Deno;
  globalThis.Deno={env:{get:k=>env[k]},serve:fn=>{handler=fn;}};
  t.after(()=>{globalThis.Deno=previousDeno;});
  await import('../../supabase/functions/perde-iyzico-live-start/index.js');

  const paymentCard={cardHolderName:'Sandbox Example',cardNumber:'4111111111111111',expireMonth:'12',expireYear:'99',cvc:'123'};
  const body={acknowledged:true,termsVersion,expectedCents:125000,requestId:transactionId,identityNumber:'10000000146',
    items:[{quantity:1,options:{p_slug:'sample',p_width_cm:120,p_height_cm:180}}],
    delivery:{name:'Test',surname:'Alıcı',phone:'+905555555555',city:'İstanbul',district:'Fatih',address:'Deneme adresi'}};
  t.mock.method(globalThis,'fetch',async (input,options={})=>{
    const pathname=new URL(input).pathname;
    if (pathname.endsWith('/shop_checkout_config')) return Response.json([{checkout_enabled:true}]);
    if (pathname.endsWith('/site_maintenance')) return Response.json([{enabled:maintenance}]);
    if (pathname==='/auth/v1/user') return Response.json({id:userId,email:'owner@example.test',email_confirmed_at:'2026-01-01'});
    const data=options.body ? JSON.parse(options.body) : {};
    if (pathname.endsWith('/qnbpay-cart-quote')) {
      assert.equal(data.paymentCard,undefined);
      return Response.json({currency:'TRY',items_total:1050,shipping_amount:200,grand_total:1250,
        items:[{slug:'sample',unit_amount:1050,quantity:1,line_amount:1050}]});
    }
    if (pathname==='/payment/iyzipos/installment') {
      assert.equal(data.binNumber,'41111111');
      assert.equal(data.paymentCard,undefined);
      return Response.json({status:'success',installmentDetails:[{force3ds:1,cardFamilyName:'test',
        installmentPrices:[{installmentNumber:1,totalPrice:1250},{installmentNumber:6,totalPrice:1300}]}]});
    }
    if (pathname==='/payment/3dsecure/initialize') {
      initializations++;
      assert.equal(data.price,'1250.00');
      assert.equal(data.paidPrice,'1300.00');
      assert.equal(data.installment,6);
      assert.equal(data.paymentCard.registerCard,0);
      const paymentId='20001';
      return Response.json({status:'success',paymentId,conversationId:transactionId,threeDSHtmlContent:'dGVzdA==',
        signature:createHmac('sha256',secret).update(paymentId+':'+transactionId).digest('hex')});
    }
    assert.equal(JSON.stringify(data).includes(paymentCard.cardNumber),false);
    writes++;
    if (pathname.endsWith('/rpc/shop_place_verified_iyzico_order')) return Response.json({status:'created',amount:1250,order_id:orderId,transaction_id:transactionId});
    if (pathname.endsWith('/shop_iyzico_checkout_sessions')) assert.deepEqual(data.installment_totals_cents,{'6':130000});
    if (pathname.endsWith('/shop_iyzico_direct_pilot_sessions') && options.method==='POST') assert.equal(data.paid_cents,130000);
    return Response.json([{}]);
  });
  function call(data,quoteOnly=false) {
    return handler(new Request('https://example.test/start?direct_checkout=1'+(quoteOnly?'&quote_only=1':''),{
      method:'POST',headers:{origin:'https://www.perdekonagi.com',authorization:'Bearer mock-user','content-type':'application/json'},
      body:JSON.stringify(data)
    }));
  }
  assert.deepEqual(await (await call({...body,cardBin:'41111111'},true)).json(),{currency:'TRY',baseCents:125000,plans:{1:125000,6:130000}});
  assert.equal(writes,0);
  assert.equal((await call({...body,paymentCard,installments:6,expectedPaidCents:129999})).status,409);
  assert.equal(writes,0);
  const result=await (await call({...body,paymentCard,installments:6,expectedPaidCents:130000})).json();
  assert.equal(result.amountCents,130000);
  assert.equal(result.installments,6);
  assert.equal(initializations,1);
  maintenance=true;
  assert.equal((await call({...body,paymentCard,installments:6,expectedPaidCents:130000})).status,503);
  assert.equal(initializations,1);
});
