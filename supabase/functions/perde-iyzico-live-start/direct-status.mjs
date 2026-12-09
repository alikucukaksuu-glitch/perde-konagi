import {createDirect3dsClient} from './direct-3ds.mjs';
import {directAttempt,directSessionTable} from './direct-pilot.mjs';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const verificationWindow=15*60*1000;

export async function directStatus({backend,reply,user,orderId,apiKey,secret}) {
  if (orderId && !uuid.test(orderId)) return reply(400,{error:'invalid_order'});
  async function read(path) {
    const response=await backend(path);
    if (!response.ok) throw Error('payment_status_unavailable');
    return response.json();
  }
  const orders=await read('shop_orders?select=id,status&customer_id=eq.'+encodeURIComponent(user.id)+
    (orderId?'&id=eq.'+encodeURIComponent(orderId):'&order=created_at.desc&limit=100'));
  if (orderId && !orders.length) return reply(404,{error:'order_not_found'});
  const ids=orders.map(o=>o.id);
  if (!ids.length) return reply(200,{orders:{}});
  const transactions=await read('shop_payment_transactions?select=id,order_id,status&provider=eq.iyzico&order_id=in.('+ids.join(',')+')&order=created_at.desc');
  if (!transactions.length) return reply(200,{orders:{}});
  const sessions=await read(directSessionTable+'?select=transaction_id,provider_payment_id,state,created_at,checkout_mode,base_cents,paid_cents,installment_count&transaction_id=in.('+transactions.map(t=>t.id).join(',')+')');
  const statuses={};
  const byTransaction=new Map(sessions.map(s=>[s.transaction_id,s]));
  const byOrder=new Map(orders.map(o=>[o.id,o]));
  for(const transaction of transactions) {
    const id=transaction.order_id, order=byOrder.get(id), direct=byTransaction.get(transaction.id);
    if (!direct || !order || Object.hasOwn(statuses,id)) continue;
    if (['paid','processing','shipped','completed'].includes(order.status) || transaction.status==='paid') {
      statuses[id]='paid'; continue;
    }
    if (order.status==='cancelled' || transaction.status==='cancelled') {statuses[id]='cancelled'; continue;}
    if (order.status==='refunded' || transaction.status==='refunded') {statuses[id]='refunded'; continue;}
    let state=direct.state;
    if (orderId && direct.provider_payment_id && ['awaiting','authorizing'].includes(state)) {
      const storefront=direct.checkout_mode==='storefront';
      const attempt={...directAttempt(transaction.id,id),...(storefront?{
        baseCents:direct.base_cents,paidCents:direct.paid_cents,installments:direct.installment_count
      }:{})};
      const iyzico=createDirect3dsClient({apiKey,secret,mode:storefront?'storefront':'pilot'});
      try {
        const observed=await iyzico.inspect(attempt,direct.provider_payment_id);
        const path=directSessionTable+'?transaction_id=eq.'+encodeURIComponent(transaction.id);
        async function mark(from,to) {
          const res=await backend(path+'&state=eq.'+from,{method:'PATCH',headers:{Prefer:'return=representation'},
            body:JSON.stringify({state:to})});
          return res.ok && (await res.json()).length===1;
        }
        if (['declined','insufficient_funds'].includes(observed.status) && await mark(state,observed.status)) state=observed.status;
        if (observed.status==='paid' && (state==='authorizing' || await mark('awaiting','authorizing'))) {
          const result=observed.payment;
          const res=await backend('rpc/shop_settle_iyzico_card_plan',{method:'POST',body:JSON.stringify({
            p_transaction_id:transaction.id,p_order_id:id,p_provider_payment_id:result.paymentId,
            p_paid_cents:result.paidCents,p_currency:result.currency,p_installments:result.installments
          })});
          if (res.ok && ['paid','already_paid'].includes(await res.json())) {
            state='paid';
            await mark('authorizing','paid');
          }
        }
      } catch { /* An unavailable provider result leaves the payment open for reconciliation. */ }
    }
    statuses[id]=['paid','insufficient_funds'].includes(state) ? state : state==='declined' || transaction.status==='failed' ? 'declined' :
      Date.now()-Date.parse(direct.created_at) >= verificationWindow ? 'expired_unconfirmed' :
      state==='authorizing' ? 'under_review' : 'awaiting';
  }
  return reply(200,{orders:statuses});
}
