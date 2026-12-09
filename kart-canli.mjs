import {directPaymentLabels, readDirectPayment} from './direct-payment-status.mjs?v=2';

import {thumbnail} from './site-ici-odeme.mjs?v=card-summary-1';

const field = id => document.getElementById(id);
const form = field('payment');
const status = field('status');
const plans = field('plans');
const submit = field('submit');
const endpoint = 'https://rwylhxrtggsicieuyjrm.supabase.co';
const key = 'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
const storageKey = 'pkDirectCheckout';
const activeKey = 'pkDirectActivePayment';
const orderPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const client = window.supabase.createClient(endpoint,key);
const refresh = field('refresh-payment');
const resultPanel = field('payment-result');
const failedReasons = {
  insufficient_funds: 'Kart bakiyesi veya limiti yetersiz.',
  declined: 'Banka doğrulaması tamamlanamadı.',
  cancelled: 'Ödeme işlemi iptal edildi.'
};
let active, timer, checking = false, refreshQueued = false;

function showPaymentStatus(attempt) {
  active=attempt;
  field('account-order').href='hesabim.html#siparis-'+attempt.orderId;
  field('back-delivery').hidden=true;
  refresh.hidden=false;
  clearInterval(timer);
  timer=setInterval(()=>{if (!document.hidden) void checkPayment();},12000);
  void checkPayment();
}

async function checkPayment(manual=false) {
  if (!active || checking) return;
  checking=true;
  refresh.disabled=true;
  try {
    const {data:{session}}=await client.auth.getSession();
    if (session?.user.id!==active.userId) throw Error('Sipariş durumunu görmek için giriş yapın.');
    const states=await readDirectPayment(client,endpoint,key,active.orderId);
    const state=states?.[active.orderId];
    if (!Object.hasOwn(directPaymentLabels,state)) throw Error('Ödeme durumu henüz alınamadı.');
    if (state==='awaiting') {
      status.textContent=field('challenge').hidden ? 'Bankadan doğrulama sonucu bekleniyor.' :
        'Bankanızın ekranında doğrulamayı tamamlayın. Sonuç burada otomatik güncellenir.';
      return;
    }
    status.dataset.result=state;
    if (Object.hasOwn(failedReasons,state)) {
      clearInterval(timer);
      const challenge=field('challenge');
      challenge.hidden=true;
      challenge.removeAttribute('srcdoc');
      field('payment-result-reason').textContent=failedReasons[state];
      field('payment-result-orders').href=field('account-order').href;
      resultPanel.hidden=false;
      status.textContent='Ödeme alınamadı. '+failedReasons[state];
      document.body.classList.add('pk-payment-failed');
      field('payment-result-title').focus({preventScroll:true});
      return;
    }
    if (state==='under_review') {
      field('challenge').hidden=true;
      status.textContent='Ödeme sonucu doğrulanıyor. Bu sırada yeni bir ödeme başlatmayın.';
      return;
    }
    clearInterval(timer);
    const challenge=field('challenge');
    challenge.hidden=true;
    challenge.removeAttribute('srcdoc');
    status.textContent=state==='expired_unconfirmed' ?
      'Doğrulama süresi doldu. Tahsilat henüz doğrulanmadı. Tekrar ödeme yapmadan önce sipariş durumunu kontrol edin.' :
      directPaymentLabels[state]+'.';
    if (state==='paid') {
      field('account-order').textContent='Sipariş onayını görüntüle';
      field('account-order').href='siparis-onayi.html?siparis='+active.orderId;
    }
  } catch(error) {
    if (manual || field('challenge').hidden) status.textContent=error.message;
  } finally {
    checking=false;
    refresh.disabled=false;
    if (refreshQueued) {
      refreshQueued=false;
      if (resultPanel.hidden) void checkPayment();
    }
  }
}
refresh.addEventListener('click',()=>void checkPayment(true));
window.addEventListener('message',event=>{
  const challenge=field('challenge');
  if (!active || challenge.hidden || event.source!==challenge.contentWindow ||
      event.origin!=='null' || event.data!=='pk-direct-result-ready') return;
  challenge.hidden=true;
  status.textContent='Ödeme sonucu alınıyor…';
  if (checking) refreshQueued=true;
  else void checkPayment();
});
document.addEventListener('visibilitychange',()=>{if (!document.hidden && active && resultPanel.hidden) void checkPayment();});
const money = cents => new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(cents/100);
const cartFingerprint = () => JSON.stringify([localStorage.getItem('perdeKonagiCartV1'),localStorage.getItem('pkCouponCode')]);
const counts = [1,2,3,6,9,12];

function bankDocument(encoded) {
  const html = new TextDecoder().decode(Uint8Array.from(atob(encoded), c=>c.charCodeAt(0)));
  const provider = new DOMParser().parseFromString(html,'text/html');
  const original = provider.querySelector('form');
  if (!original || original.method.toLowerCase() !== 'post') throw Error('Bankanın doğrulama formu tanınmadı.');
  const target = new URL(original.getAttribute('action'));
  if (target.protocol !== 'https:' || target.username || target.password) throw Error('Banka doğrulama adresi geçersiz.');
  const safe = document.implementation.createHTMLDocument('Banka doğrulaması');
  const post = safe.createElement('form');
  post.id='bank-post';
  post.action=target.href;
  post.method='post';
  for (const source of original.querySelectorAll('input[type="hidden"][name]')) {
    const input=safe.createElement('input');
    input.type='hidden';
    input.name=source.name;
    input.setAttribute('value',source.value);
    post.append(input);
  }
  if (!post.children.length) throw Error('Banka doğrulama bilgileri eksik.');
  const script=safe.createElement('script');
  script.src=new URL('kart-canli-banka.js',location.href).href;
  safe.body.append(post,script);
  return '<!doctype html>'+safe.documentElement.outerHTML;
}

async function initialize() {
  const state = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
  if (!state) {
    const attempt=JSON.parse(sessionStorage.getItem(activeKey)||'null');
    if (attempt && orderPattern.test(attempt.orderId)) {
      showPaymentStatus(attempt);
      return;
    }
  }
  if (!state || Date.now() - state.createdAt > 15 * 60 * 1000 || state.cartFingerprint !== cartFingerprint() ||
      !Number.isSafeInteger(state.totalCents) || state.totalCents <= 0)
    throw Error('Sepeti ve teslimat bilgilerini yeniden doğrulayın.');

  async function call(params, data) {
    const {data:{session}} = await client.auth.getSession();
    if (session?.user.id !== state.userId) throw Error('Ödeme için doğrulanmış hesabınıza giriş yapın.');
    if (state.cartFingerprint !== cartFingerprint()) throw Error('Sepet değişti. Sepeti yeniden doğrulayın.');
    const result = await fetch(endpoint+'/functions/v1/perde-iyzico-live-start?direct_checkout=1'+params,{
      method:data ? 'POST' : 'GET', redirect:'error', cache:'no-store', signal:AbortSignal.timeout(30000),
      headers:{apikey:key,authorization:'Bearer '+session.access_token,'content-type':'application/json'},
      body:data ? JSON.stringify(data) : undefined
    });
    const reply = await result.json();
    if (!result.ok) throw Error(reply.error==='quote_changed' ? 'Sepet tutarı değişti. Teslimat adımına dönüp tutarı doğrulayın.' :
      'Ödeme bilgisi doğrulanamadı. Tekrar ödeme yapmadan sipariş durumunu kontrol edin.');
    return reply;
  }

  const readiness=await call('');
  if (!readiness.enabled || !readiness.directCheckout) throw Error('Sade kartlı ödeme şu anda kullanılamıyor.');
  field('base').textContent=money(state.totalCents);
  if (Number.isSafeInteger(state.summary?.subtotal)) field('subtotal').textContent=money(state.summary.subtotal);
  if (Number.isSafeInteger(state.summary?.shipping)) field('shipping').textContent=money(state.summary.shipping);
  for (const product of state.summary?.products || []) {
    const row=document.createElement('li');
    row.className='pk-product';
    const src=thumbnail(product);
    if (src) {
      const image=document.createElement('img');
      image.className='pk-thumb';
      image.alt='';
      image.src=src;
      image.addEventListener('error',()=>image.remove(),{once:true});
      row.append(image);
    }
    const description=document.createElement('div');
    const name=document.createElement('strong');
    name.textContent=product.name+' × '+product.quantity;
    const detail=document.createElement('small');
    detail.textContent=[product.size,money(product.amount)].filter(Boolean).join(' · ');
    description.append(name,detail);
    row.append(description);
    field('products').append(row);
  }
  form.hidden=false;
  status.textContent='Taksit seçeneklerini görmek için kart numarasını girin.';
  let activeBin='', approved=Object.create(null), sequence=0, busy=false;
  const digits=()=>field('number').value.replace(/\D/g,'');
  function updateCardPreview() {
    const number=digits();
    const expiry=field('expiry').value;
    field('card-preview-holder').textContent=field('holder').value.trim() || 'AD SOYAD';
    field('card-preview-number').textContent='•••• •••• •••• '+(number.length>=13?number.slice(-4):'••••');
    field('card-preview-expiry').textContent=expiry || 'AA/YY';
  }
  function formatExpiry() {
    const expiry=field('expiry');
    const autofilled=expiry.value.match(/^(\d{1,2})\s*\/\s*(\d{4})$/);
    const value=autofilled ? autofilled[1].padStart(2,'0')+autofilled[2].slice(-2) :
      expiry.value.replace(/\D/g,'').slice(0,4);
    expiry.value=value.length>2?value.slice(0,2)+'/'+value.slice(2):value;
    updateCardPreview();
  }
  const selectedPlan=()=>Number(plans.querySelector('input:checked')?.value);
  function addPlan(count,amount) {
    const row=document.createElement('label');
    row.className='pk-plan-row';
    const choice=document.createElement('input');
    choice.type='radio';
    choice.name='payment-plan';
    choice.value=count;
    choice.checked=count===1;
    const name=document.createElement('strong');
    name.textContent=count===1?'Tek çekim':count+' taksit';
    const amounts=document.createElement('span');
    amounts.className='pk-plan-amounts';
    const monthly=document.createElement('strong');
    monthly.textContent=count===1?money(amount):
      (amount%count===0?'Ayda ':'Ayda yaklaşık ')+money(Math.round(amount/count));
    amounts.append(monthly);
    if (count>1) {
      const total=document.createElement('small');
      total.textContent='Toplam '+money(amount);
      amounts.append(total);
    }
    row.append(choice,name,amounts);
    field('plan-list').append(row);
  }
  const update=()=>{
    const amount=approved[selectedPlan()];
    field('total').textContent=Number.isSafeInteger(amount) ? money(amount) : '—';
    submit.disabled=busy || !Number.isSafeInteger(amount);
  };
  async function quote() {
    const bin=digits().slice(0,8);
    if (bin===activeBin || busy) return;
    activeBin=bin;
    approved=Object.create(null);
    field('plan-list').replaceChildren();
    plans.disabled=true;
    update();
    const request=++sequence;
    if (bin.length!==8) {
      status.textContent='Taksit seçeneklerini görmek için kart numarasını girin.';
      return;
    }
    status.textContent='Kartınıza uygun ödeme seçenekleri alınıyor…';
    try {
      const details=await call('&quote_only=1',{...state.body,cardBin:bin});
      if (request!==sequence) return;
      if (details.currency!=='TRY' || details.baseCents!==state.totalCents || details.plans?.[1]!==state.totalCents)
        throw Error('Sepet tutarı ve ödeme seçenekleri eşleşmedi.');
      for (const count of counts) {
        const amount=details.plans[count];
        if (!Number.isSafeInteger(amount)) continue;
        approved[count]=amount;
        addPlan(count,amount);
      }
      plans.disabled=false;
      status.textContent='Ödenecek toplamı kontrol edip banka doğrulamasına geçin.';
      update();
    } catch(error) {
      if (request!==sequence) return;
      activeBin='';
      status.textContent=error.message;
    }
  }
  function updateNumber() {
    field('number').value=(digits().slice(0,19).match(/.{1,4}/g)||[]).join(' ');
    updateCardPreview();
    void quote();
  }
  for (const event of ['input','change']) {
    field('holder').addEventListener(event,updateCardPreview);
    field('expiry').addEventListener(event,formatExpiry);
    field('number').addEventListener(event,updateNumber);
  }
  formatExpiry();
  updateNumber();
  plans.addEventListener('change',update);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (busy || digits().length<13 || digits().slice(0,8)!==activeBin) return;
    const count=selectedPlan(), paid=approved[count];
    if (!Number.isSafeInteger(paid)) return;
    busy=true;
    update();
    status.textContent='Banka doğrulaması hazırlanıyor…';
    const [expireMonth,expireYear]=field('expiry').value.split('/');
    const card={cardHolderName:field('holder').value.trim(),cardNumber:digits(),
      expireMonth,expireYear,cvc:field('security').value};
    try {
      const result=await call('',{...state.body,installments:count,expectedPaidCents:paid,paymentCard:card});
      if (result.currency!=='TRY' || result.installments!==count || result.amountCents!==paid ||
          typeof result.challenge!=='string' || result.challenge.length>262144)
        throw Error('Bankaya gönderilecek ödeme tutarı doğrulanamadı.');
      const challenge=field('challenge');
      if (!orderPattern.test(result.orderId)) throw Error('Sipariş numarası alınamadı.');
      const attempt={orderId:result.orderId,userId:state.userId};
      sessionStorage.setItem(activeKey,JSON.stringify(attempt));
      sessionStorage.removeItem(storageKey);
      form.hidden=true;
      showPaymentStatus(attempt);
      const html=bankDocument(result.challenge);
      // An isolated frame prevents the provider challenge from reading the merchant's session.
      challenge.srcdoc=html;
      challenge.hidden=false;
      status.textContent='Bankanızın 3D Secure ekranında doğrulamayı tamamlayın.';
    } catch(error) {
      status.textContent=error.message;
    } finally {
      for (const id of ['holder','number','expiry','security']) field(id).value='';
      updateCardPreview();
    }
  });
}

initialize().catch(error=>{status.textContent=error.message;});
