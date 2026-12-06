import assert from 'node:assert/strict';
import {test} from 'node:test';
import {classify} from '../../supabase/functions/perde-iyzico-sandbox/result.mjs';

const expected = {basketId:'test-sepet',currency:'TRY',price:'250.00',paidPrice:'450.00'};
const ok = {...expected,conversationId:'test-istek',status:'success',paymentStatus:'SUCCESS',paymentId:'test-tahsilat',fraudStatus:1};
for (const [name, response, status] of [
  ['onaylı ödeme',ok,'paid_sandbox'],
  ['kısmi tutarla gelen başarı',{...ok,paidPrice:'250.00'},'mismatch'],
  ['yanlış sepetten gelen red',{status:'failure',basketId:'başka',errorCode:10051},'mismatch'],
  ['yanlış istekten gelen red',{status:'failure',conversationId:'başka',errorCode:10051},'mismatch'],
  ['dokümante edilmiş banka red kodu',{status:'failure',errorCode:'10051'},'failed'],
  ['banka red grubu',{status:'failure',errorGroup:'NOT_SUFFICIENT_FUNDS'},'failed'],
  ['sağlayıcının ödeme reddi',{status:'failure',paymentStatus:'FAILURE'},'failed'],
  ['sorgu hatası',{status:'failure',errorCode:'11'},'unverified'],
  ['eksik başarı bilgisi',{status:'success',conversationId:'test-istek'},'mismatch']
]) {
  test('Sandbox · '+name,()=>assert.equal(classify(response,'test-istek',expected),status));
}
