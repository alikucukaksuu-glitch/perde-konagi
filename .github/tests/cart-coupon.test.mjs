import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteWithEligibleCoupon, couponWasApplied} from '../../supabase/functions/qnbpay-cart-quote/coupon-quote.mjs';
const invalid = () => Response.json({code:'22023', message:'Coupon invalid or expired'},{status:400});
test('product coupon: other lines retain regular price', async () => {
 const calls=[];
 const request=async args=>{calls.push(args);return args.p_coupon_code ? invalid() : Response.json({unit_total:750});};
 const response=await quoteWithEligibleCoupon(request,{p_slug:'stor',p_coupon_code:'TEST'},'TEST');
 assert.equal(response.ok,true);assert.equal((await response.json()).unit_total,750);
 assert.deepEqual(calls,[{p_slug:'stor',p_coupon_code:'TEST'},{p_slug:'stor',p_coupon_code:null}]);
});
test('eligible line keeps coupon', async () => {
 let calls=0;const response=await quoteWithEligibleCoupon(async()=>{calls++;return Response.json({unit_total:500,coupon_applied:'TEST'});},{p_coupon_code:'TEST'},'TEST');
 assert.equal(calls,1);assert.equal((await response.json()).coupon_applied,'TEST');
});
test('other failures never fall back',async()=>{
 let calls=0;const response=await quoteWithEligibleCoupon(async()=>{calls++;return Response.json({code:'22023',message:'Invalid dimensions'},{status:400});},{p_coupon_code:'TEST'},'TEST');
 assert.equal(calls,1);assert.equal(response.ok,false);
});
test('non-coupon categories are never retried',async()=>{
 let calls=0;const response=await quoteWithEligibleCoupon(async()=>{calls++;return invalid();},{p_slug:'tul'},'TEST');assert.equal(calls,1);assert.equal(response.ok,false);
});
test('coupon must be applied to at least one line',()=>{
 assert.equal(couponWasApplied('TEST',[{coupon_applied:null},{coupon_applied:'TEST'}]),true);
 assert.equal(couponWasApplied('TEST',[{coupon_applied:null}]),false);
 assert.equal(couponWasApplied('',[]),true);
 assert.equal(couponWasApplied('test',[{coupon_applied:'TEST'}]),true);
});
