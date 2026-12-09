import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import test from 'node:test';
import {createDirect3dsClient} from '../../supabase/functions/perde-iyzico-live-start/direct-3ds.mjs';

const secret = 'test-only-secret';
const attempt = {conversationId:'attempt-1', basketId:'basket-1', currency:'TRY', baseCents:2000, paidCents:2000, installments:1};
const paymentId = '123';
const sign = fields => createHmac('sha256', secret).update(fields.join(':')).digest('hex');

function bankForm() {
  return new URLSearchParams({conversationData:'bank-data', conversationId:attempt.conversationId,
    mdStatus:'1', paymentId, status:'success', signature:sign(['bank-data', attempt.conversationId, '1', paymentId, 'success'])});
}

test('the pilot initializes and authorizes a signed 20 TL single-payment response', async () => {
  const paths = [];
  const client = createDirect3dsClient({apiKey:'test-key', secret, fetcher:async (url, options) => {
    const {origin,pathname} = new URL(url);
    assert.equal(origin, 'https://api.iyzipay.com');
    assert.equal(options.redirect, 'error');
    assert.equal(JSON.parse(options.body).paidPrice, '20.00');
    paths.push(pathname);
    if (paths.length === 1) return Response.json({status:'success', paymentId, conversationId:attempt.conversationId,
      threeDSHtmlContent:'dGVzdA==', signature:sign([paymentId,attempt.conversationId])});
    return Response.json({status:'success', fraudStatus:1, paymentId, currency:'TRY', basketId:attempt.basketId,
      conversationId:attempt.conversationId, paidPrice:20, price:20, installment:1,
      signature:sign([paymentId,'TRY',attempt.basketId,attempt.conversationId,20,20])});
  }});
  assert.equal((await client.initialize(attempt, {}, {})).paymentId, paymentId);
  const callback = await client.verifyCallback(bankForm(),attempt,paymentId);
  assert.equal((await client.authorize(attempt,callback)).paidCents, 2000);
  await assert.rejects(client.authorize(attempt,callback), /unsigned_direct_callback/);
  assert.deepEqual(paths,['/payment/3dsecure/initialize','/payment/v2/3dsecure/auth']);
});

test('wrong pilot total, duplicate callback fields, and forged bank results cannot advance payment', async () => {
  const client = createDirect3dsClient({apiKey:'test-key', secret, fetcher:async () => assert.fail('Unexpected network call')});
  await assert.rejects(client.initialize({...attempt,paidCents:2001},{},{}), /invalid_direct_pilot_quote/);
  const forged = bankForm();
  forged.set('signature','a'.repeat(64));
  assert.equal(await client.verifyCallback(forged,attempt,paymentId), null);
  const duplicate = bankForm();
  duplicate.append('paymentId',paymentId);
  assert.equal(await client.verifyCallback(duplicate,attempt,paymentId), null);
  await assert.rejects(client.authorize(attempt,{paymentId,conversationData:'bank-data'}), /unsigned_direct_callback/);
});

test('a signed provider result for the wrong amount is rejected', async () => {
  const client = createDirect3dsClient({apiKey:'test-key',secret,fetcher:async () => Response.json({
    status:'success', paymentStatus:'SUCCESS', fraudStatus:1, paymentId, currency:'TRY', basketId:attempt.basketId,
    conversationId:attempt.conversationId, paidPrice:21, price:20, installment:1,
    signature:sign([paymentId,'TRY',attempt.basketId,attempt.conversationId,21,20])
  })});
  assert.equal(await client.reconcile(attempt,paymentId),null);
});

import {completeDirectPilot} from '../../supabase/functions/perde-iyzico-live-callback/direct-pilot.mjs';
import {directCard} from '../../supabase/functions/perde-iyzico-live-start/direct-pilot.mjs';

test('direct pilot callback settles the original order once and never sends card data to storage', async () => {
  const id = '42e10600-8053-464e-829c-91ddcaafb321';
  const orderId = '23e15f12-dcaf-4b82-94a2-82be1aec75a7';
  const signed = new URLSearchParams({conversationId:id,paymentId,mdStatus:'1',status:'success',
    signature:sign(['',id,'1',paymentId,'success'])});
  let state = 'awaiting', authorizations = 0, settlements = 0;
  const options = {
    body:signed.toString(), apiKey:'test-key', secret, plain:(status,body)=>new Response(body,{status}),
    patch:async (path,patch)=>{
      if (!path.endsWith('state=eq.'+state)) return false;
      state=patch.state;
      return true;
    },
    storage:async (path,data)=>{
      if (path.startsWith('shop_iyzico_direct_pilot_sessions')) return [{provider_payment_id:paymentId,state}];
      if (path.startsWith('shop_payment_transactions')) return [{order_id:orderId,amount:'20.00',currency:'TRY'}];
      assert.equal(path,'rpc/shop_settle_iyzico_card_plan');
      assert.deepEqual(data,{p_transaction_id:id,p_order_id:orderId,p_provider_payment_id:paymentId,
        p_paid_cents:2000,p_currency:'TRY',p_installments:1});
      settlements++;
      return 'paid';
    },
    fetcher:async (url)=>{
      assert.ok(url.endsWith('/payment/v2/3dsecure/auth'));
      authorizations++;
      return Response.json({status:'success',fraudStatus:1,paymentId,currency:'TRY',basketId:orderId,
        conversationId:id,paidPrice:20,price:20,installment:1,signature:sign([paymentId,'TRY',orderId,id,20,20])});
    }
  };
  const forged = await completeDirectPilot({...options,body:signed.toString().replace('mdStatus=1','mdStatus=0')});
  assert.equal(forged.status,400);
  assert.equal((await completeDirectPilot(options)).status,200);
  assert.equal((await completeDirectPilot(options)).status,200);
  assert.equal(state,'paid');
  assert.equal(authorizations,1);
  assert.equal(settlements,1);
});

test('direct card validation drops extraneous fields and disallows expired cards', () => {
  const card={cardHolderName:'Sandbox Example',cardNumber:'4111111111111111',expireMonth:'12',expireYear:'99',cvc:'123',unexpected:true};
  assert.equal(directCard(card).registerCard,0);
  assert.equal(Object.hasOwn(directCard(card),'unexpected'),false);
  assert.equal(directCard({...card,expireYear:'00'}),null);
});
