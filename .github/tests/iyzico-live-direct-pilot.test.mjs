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
