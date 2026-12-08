import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {bankReturn, signedPayment} from '../../supabase/functions/perde-iyzico-sandbox/direct.mjs';

const key = 'local-test-only';
const sign = (key, text) => createHmac('sha256',key).update(text).digest('hex');
const signAsync = async (key, text) => sign(key,text);
const id = 'test-transaction', paymentId = '4242', basketId = 'test-order';

function callback(data, status='success', mdStatus='1') {
  const form = new FormData();
  for (const [name,value] of Object.entries({conversationId:id, paymentId, status, mdStatus})) form.set(name,value);
  if (data !== undefined) form.set('conversationData',data);
  form.set('signature',sign(key,[data || '',id,mdStatus,paymentId,status].join(':')));
  return form;
}

test('signed callback preserves optional bank data and verifies the payment reference',async()=>{
  for(const data of [undefined,'','bank-return-data']) {
    const form = callback(data);
    assert.deepEqual(await bankReturn(form,id,paymentId,key),{approved:true,conversationData:data || ''});
    assert.equal(await bankReturn(form,id,'4243',key),null);
  }
  assert.equal((await bankReturn(callback('', 'failure', '0'),id,paymentId,key)).approved,false);
});
test('a missing or ambiguous signature cannot advance the checkout',async()=>{
  const form=callback('');
  form.delete('signature');
  assert.equal(await bankReturn(form,id,paymentId,key),null);
  const duplicated=callback('');duplicated.append('mdStatus','1');
  assert.equal(await bankReturn(duplicated,id,paymentId,key),null);
});
test('bank rejection can omit its payment ID only with another matching signed reference',async()=>{
  const form=callback('', 'failure', '0');
  form.delete('paymentId');
  form.set('signature',sign(key,['',id,'0','','failure'].join(':')));
  assert.deepEqual(await bankReturn(form,id,paymentId,key),{approved:false,conversationData:''});
  assert.equal(await bankReturn(form,'other-attempt',paymentId,key),null);
});

const snap = {basketId,paymentId,paid:78555,base:70000,count:6};
const response = {status:'success',fraudStatus:1,currency:'TRY',basketId,conversationId:id,paymentId,
  installment:6,price:'700.00',paidPrice:'785.55',signature:sign(key,[paymentId,'TRY',basketId,id,785.55,700].join(':'))};
test('verified installment total belongs to the exact order and attempt',async()=>{
  assert.equal(await signedPayment(response,snap,id,signAsync,key),true);
  for(const changed of [{basketId:id},{conversationId:basketId},{paidPrice:'700.00'},{installment:1},{fraudStatus:0}]) {
    assert.equal(await signedPayment({...response,...changed},snap,id,signAsync,key),false);
  }
});
test('only a final successful detail response can reconcile an uncertain payment',async()=>{
  for(const paymentStatus of [undefined,'INIT_THREEDS','CALLBACK_THREEDS','FAILURE']) {
    assert.equal(await signedPayment({...response,paymentStatus},snap,id,signAsync,key,true),false);
  }
  assert.equal(await signedPayment({...response,paymentStatus:'SUCCESS'},snap,id,signAsync,key,true),true);
});
test('sandbox receipts created before separate basket IDs still match',async()=>{
  const old={...snap};delete old.basketId;
  const legacy={...response,basketId:id,signature:sign(key,[paymentId,'TRY',id,id,785.55,700].join(':'))};
  assert.equal(await signedPayment(legacy,old,id,signAsync,key),true);
});
