import {installmentTotals} from '../perde-iyzico-live-start/installments.mjs';
import {inCents} from './result.mjs';

// Only published iyzico sandbox fixtures are accepted. The browser sends their names.
const fixtures = new Map([['bonus','5400360000000003'],['axess','5526080000000006'],['limit','4111111111111129']]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const money = cents => (cents / 100).toFixed(2);
const collection = 'shop_iyzico_sandbox_receipts';
const project = 'https://rwylhxrtggsicieuyjrm.supabase.co';
const returnPage = 'https://www.perdekonagi.com/odeme-tek-form-test.html';

async function update(id, previous, snapshot) {
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const params = new URLSearchParams({conversation_id:'eq.'+id,'order_snapshot->>stage':'eq.'+previous});
  const response = await fetch(project+'/rest/v1/'+collection+'?'+params,{
    method:'PATCH',redirect:'error',signal:AbortSignal.timeout(7000),
    headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json',Prefer:'return=representation'},
    body:JSON.stringify({order_snapshot:snapshot})
  });
  if (!response.ok) throw Error('receipt_update_failed');
  return (await response.json()).length === 1;
}

export async function bankReturn(form, id, paymentId, secret) {
  const fields = ['conversationData','conversationId','mdStatus','paymentId','status','signature'];
  if (fields.some(name => form.getAll(name).length > 1)) return null;
  const data = form.get('conversationData') ?? '';
  const mdStatus = form.get('mdStatus'), status = form.get('status'), signature = form.get('signature');
  const conversation = form.get('conversationId') ?? '', payment = form.get('paymentId') ?? '';
  const approved = mdStatus === '1' && status === 'success';
  // Some banks omit one reference on a rejected challenge. At least one signed identifier must still match this attempt.
  if (typeof data !== 'string' || (!conversation && !payment) || (conversation && conversation !== id) ||
      (payment && payment !== paymentId) || (approved && (!conversation || !payment)) ||
      !['success','failure'].includes(status) || !/^[0-8]$/.test(mdStatus ?? '') || !/^[a-f0-9]{64}$/i.test(signature ?? '')) return null;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC',hash:'SHA-256'}, false, ['verify']);
  const bytes = Uint8Array.from(signature.match(/../g), pair => parseInt(pair,16));
  const valid = await crypto.subtle.verify('HMAC', key, bytes, encoder.encode([data,conversation,mdStatus,payment,status].join(':')));
  return valid ? {approved, conversationData:data} : null;
}

export function signedPayment(result, snapshot, id, sign, secret, fromDetail = false) {
  const paid = inCents(result.paidPrice), base = inCents(result.price);
  const basketId = snapshot.basketId ?? id;
  if (result.status !== 'success' || result.fraudStatus !== 1 || result.currency !== 'TRY' ||
      ((fromDetail || result.paymentStatus != null) && result.paymentStatus !== 'SUCCESS') ||
      result.conversationId !== id || result.basketId !== basketId || String(result.paymentId) !== snapshot.paymentId ||
      paid !== snapshot.paid || base !== snapshot.base || Number(result.installment) !== snapshot.count ||
      !/^[a-f0-9]{64}$/i.test(result.signature || '')) return false;
  return sign(secret,[snapshot.paymentId,'TRY',basketId,id,paid/100,base/100].join(':')).then(value=>value===result.signature);
}

export async function directSandbox({request,action,reply,sign,callIyzico,sandboxStorage,sandboxRequest,quoteTestCart}) {
  const apiKey = Deno.env.get('PERDE_IYZICO_SANDBOX_API_KEY'), secret = Deno.env.get('PERDE_IYZICO_SANDBOX_SECRET_KEY');
  if (!apiKey || !secret) return reply(503,{error:'sandbox_credentials_missing'});
  const invoke = (path,body)=>callIyzico(path,body,apiKey,secret);
  async function receipt(id) {
    const rows = await sandboxStorage(collection+'?select=order_snapshot&conversation_id=eq.'+id);
    return rows[0]?.order_snapshot?.flow === 'direct-test' ? rows[0].order_snapshot : null;
  }
  async function confirm(result,snap,id,fromDetail = false) {
    if (!await signedPayment(result,snap,id,sign,secret,fromDetail)) return false;
    const hash = await sign(secret,'direct-test:'+id);
    const done = await sandboxStorage('rpc/shop_confirm_iyzico_sandbox_receipt',{
      p_conversation:id,p_token_hash:hash,p_payment:snap.paymentId,p_paid_cents:snap.paid});
    if (done !== true) return false;
    await update(id,'confirming',{...snap,stage:'paid'});
    return true;
  }
  if (action === 'direct_callback') {
    const url = new URL(request.url), id = url.searchParams.get('attempt');
    if (!uuid.test(id || '') || await sign(secret,'bank-return:'+id) !== url.searchParams.get('proof')) return reply(400,{error:'invalid_reference'});
    const form = await request.formData(), snap = await receipt(id);
    if (!snap) return reply(400,{error:'invalid_reference'});
    const back = (incomplete=false)=>new Response(null,{status:303,headers:{
      location:incomplete ? 'https://www.perdekonagi.com/siparis-onayi.html?test='+id+'&donus=eksik' : returnPage+'?sonuc='+id,
      'cache-control':'no-store','referrer-policy':'no-referrer'}});
    const returned = await bankReturn(form,id,snap.paymentId,secret);
    if (!returned) return back(true);
    if (snap.stage !== 'awaiting') return back();
    if (!returned.approved) {
      await update(id,'awaiting',{...snap,stage:'failed',code:'bank_declined'});
      return back();
    }
    if (!await update(id,'awaiting',{...snap,stage:'confirming'})) return back();
    try {
      const result = await invoke('/payment/v2/3dsecure/auth',{locale:'tr',conversationId:id,paymentId:snap.paymentId,
        currency:'TRY',basketId:snap.basketId ?? id,paidPrice:money(snap.paid),
        ...(returned.conversationData ? {conversationData:returned.conversationData} : {})});
      if (result.status === 'failure') await update(id,'confirming',{...snap,stage:'failed',code:String(result.errorCode || '')});
      else await confirm(result,snap,id);
    } catch { /* A signed detail query can reconcile an uncertain bank completion. */ }
    return back();
  }
  const data = await request.clone().json();
  const id = data.attempt;
  if (action === 'direct_result') {
    if (!uuid.test(id || '')) return reply(400,{error:'invalid_reference'});
    const snap = await receipt(id);
    if (!snap) return reply(404,{error:'no_attempt'});
    let stage = snap.stage;
    if (stage === 'confirming') {
      const result = await invoke('/payment/detail',{locale:'tr',conversationId:id,paymentId:snap.paymentId});
      if (await confirm(result,snap,id,true)) stage='paid';
    }
    return reply(200,{stage,paid:snap.paid,count:snap.count,code:snap.code});
  }
  if (!['direct_plans','direct_start'].includes(action)) return reply(404,{error:'unknown_action'});
  const number = fixtures.get(data.fixture);
  if (!number || (action==='direct_start' && !uuid.test(id || ''))) return reply(400,{error:'invalid_fixture'});
  const quote = await quoteTestCart(request,id || crypto.randomUUID());
  if (!quote) return reply(422,{error:'test_cart_quote_failed'});
  const base = inCents(quote.paidPrice);
  let plans = {1:base};
  if (data.fixture !== 'limit') {
    const tariff = await invoke('/payment/iyzipos/installment',{locale:'tr',conversationId:crypto.randomUUID(),price:money(base),binNumber:number.slice(0,8)});
    plans = installmentTotals(tariff.installmentDetails,base);
    if (tariff.status!=='success' || plans[1]!==base) return reply(422,{error:'plans_unavailable'});
  }
  if (action==='direct_plans') return reply(200,{base,shipping:quote.shipping_cents,lines:quote.lines,plans});
  const paid = plans[data.count];
  if (!Number.isInteger(data.count) || !Number.isSafeInteger(paid) || paid !== data.expected || base !== data.base) return reply(409,{error:'quote_changed'});
  const old = await receipt(id);
  if (old) return reply(409,{error:'attempt_exists'});
  const snap = {flow:'direct-test',stage:'starting',basketId:crypto.randomUUID(),count:data.count,base,paid};
  await sandboxStorage(collection,{conversation_id:id,token_hash:await sign(secret,'direct-test:'+id),paid_cents:paid,order_snapshot:snap});
  const payment = sandboxRequest(id);
  delete payment.enabledInstallments; delete payment.forceThreeDS;
  payment.basketItems = quote.lines.map((line,i)=>({id:String(i+1),name:line.slug,category1:'Perde',itemType:'PHYSICAL',price:money(line.cents)}));
  if (quote.shipping_cents) payment.basketItems.push({id:'shipping',name:'Kargo',category1:'Teslimat',itemType:'VIRTUAL',price:money(quote.shipping_cents)});
  const result = await invoke('/payment/3dsecure/initialize',{...payment,price:money(base),paidPrice:money(paid),installment:data.count,basketId:snap.basketId,
    callbackUrl:project+'/functions/v1/perde-iyzico-sandbox?action=direct_callback&attempt='+id+'&proof='+await sign(secret,'bank-return:'+id),
    paymentCard:{cardHolderName:'Sandbox Tester',cardNumber:number,expireMonth:'12',expireYear:String(new Date().getUTCFullYear()+4),cvc:'123',registerCard:0}});
  if (result.status==='failure') {
    const code=String(result.errorCode || '');
    await update(id,'starting',{...snap,stage:'failed',code});
    return reply(422,{error:'bank_declined',code});
  }
  const paymentId=String(result.paymentId || '');
  if (result.status!=='success' || !/^\d+$/.test(paymentId) || result.conversationId!==id ||
      result.signature!==await sign(secret,paymentId+':'+id) || typeof result.threeDSHtmlContent!=='string') return reply(502,{error:'unverified_response'});
  if (!await update(id,'starting',{...snap,stage:'awaiting',paymentId})) return reply(409,{error:'attempt_exists'});
  return reply(200,{challenge:result.threeDSHtmlContent});
}
