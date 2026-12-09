import assert from 'node:assert/strict';
import test from 'node:test';

const source = '../../supabase/functions/perde-iyzico-live-start/index.js';
const endpoint = 'https://example.test/live-start?owner_pickup=1&direct_pilot=1';
const origin = 'https://www.perdekonagi.com';

test('direct endpoint rejects a non-owner and requires a separate enabled 20 TL offer', async t => {
  let handler;
  const env = new Map([['PERDE_IYZICO_LIVE_API_KEY','sandbox-test-key'],
    ['PERDE_IYZICO_LIVE_SECRET_KEY','sandbox-test-secret'],['SUPABASE_SERVICE_ROLE_KEY','mock-service'],
    ['SUPABASE_ANON_KEY','mock-anon']]);
  const previousDeno = globalThis.Deno;
  globalThis.Deno = {env:{get:key=>env.get(key)},serve:fn=>{handler=fn;}};
  t.after(()=>{globalThis.Deno=previousDeno;});
  await import(source);

  let calls = 0;
  const ownerId = '550e8400-e29b-41d4-a716-446655440000';
  let isOwner = false;
  let hasOffer = false;
  t.mock.method(globalThis,'fetch',async (input, options={}) => {
    assert.ok(!options.method || options.method === 'GET','the readiness endpoint must be read-only');
    calls++;
    const url = new URL(input);
    assert.equal(url.hostname,'rwylhxrtggsicieuyjrm.supabase.co');
    if (url.pathname.endsWith('/shop_checkout_config')) return Response.json([{checkout_enabled:true}]);
    if (url.pathname.endsWith('/site_maintenance')) return Response.json([{enabled:true}]);
    if (url.pathname === '/auth/v1/user') return Response.json({id:ownerId,email:'owner@example.test',email_confirmed_at:'2026-01-01'});
    if (url.pathname.endsWith('/admin_access')) return Response.json(isOwner ? [{role:'owner'}] : []);
    if (url.pathname.endsWith('/shop_owner_pickup_offers')) {
      assert.equal(url.searchParams.get('direct_pilot'),'eq.true');
      return Response.json(hasOffer ? [{request_id:ownerId,
        title:'Numune',product_slug:'sample',unit_cents:2000,pickup_address:'Test mağazası'}] : []);
    }
    if (url.pathname.endsWith('/shop_payment_transactions')) return Response.json([]);
    assert.fail('Unexpected network call');
  });

  const request = () => new Request(endpoint,{headers:{origin,authorization:'Bearer mock-user'}});
  const nonOwner = await handler(request());
  assert.deepEqual(await nonOwner.json(),{enabled:false});
  assert.equal(calls,4);

  isOwner = true;
  const disabled = await handler(request());
  assert.equal(disabled.status,403);
  hasOffer = true;
  const prepared = await handler(request());
  assert.equal(prepared.status,200);
  const offer = await prepared.json();
  assert.equal(offer.directPilot,true);
  assert.equal(offer.quote.currency,'TRY');
  assert.equal(offer.quote.shipping_amount,0);
  assert.equal(offer.quote.grand_total,20);

  const wrongOrigin = await handler(new Request(endpoint,{headers:{origin:'https://other.example'}}));
  assert.equal(wrongOrigin.status,403);
});
