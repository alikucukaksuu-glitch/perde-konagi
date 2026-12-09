const field = id => document.getElementById(id);
const form = field('payment');
const status = field('status');
const plans = field('plans');
const submit = field('submit');
const endpoint = 'https://rwylhxrtggsicieuyjrm.supabase.co';
const key = 'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
const storageKey = 'pkDirectCheckout';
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

try {
  const state = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
  if (!state || Date.now() - state.createdAt > 15 * 60 * 1000 || state.cartFingerprint !== cartFingerprint() ||
      !Number.isSafeInteger(state.totalCents) || state.totalCents <= 0)
    throw Error('Sepeti ve teslimat bilgilerini yeniden doğrulayın.');
  const client = window.supabase.createClient(endpoint,key);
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
  form.hidden=false;
  status.textContent='Taksit seçeneklerini görmek için kart numarasını girin.';
  let activeBin='', approved=Object.create(null), sequence=0, busy=false;
  const digits=()=>field('number').value.replace(/\D/g,'');
  const update=()=>{
    const amount=approved[plans.value];
    field('total').textContent=Number.isSafeInteger(amount) ? money(amount) : '—';
    submit.disabled=busy || !Number.isSafeInteger(amount);
  };
  async function quote() {
    const bin=digits().slice(0,8);
    if (bin===activeBin || busy) return;
    activeBin=bin;
    approved=Object.create(null);
    plans.replaceChildren();
    plans.disabled=true;
    update();
    const request=++sequence;
    if (bin.length!==8) return;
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
        plans.add(new Option((count===1?'Tek çekim':count+' taksit')+' · '+money(amount),count));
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
  field('number').addEventListener('input',()=>{
    field('number').value=(digits().slice(0,19).match(/.{1,4}/g)||[]).join(' ');
    void quote();
  });
  plans.addEventListener('change',update);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (busy || digits().length<13 || digits().slice(0,8)!==activeBin) return;
    const count=Number(plans.value), paid=approved[count];
    if (!Number.isSafeInteger(paid)) return;
    busy=true;
    update();
    status.textContent='Banka doğrulaması hazırlanıyor…';
    const card={cardHolderName:field('holder').value.trim(),cardNumber:digits(),
      expireMonth:field('month').value,expireYear:field('year').value,cvc:field('security').value};
    try {
      const result=await call('',{...state.body,installments:count,expectedPaidCents:paid,paymentCard:card});
      if (result.currency!=='TRY' || result.installments!==count || result.amountCents!==paid ||
          typeof result.challenge!=='string' || result.challenge.length>262144)
        throw Error('Bankaya gönderilecek ödeme tutarı doğrulanamadı.');
      const challenge=field('challenge');
      const html=bankDocument(result.challenge);
      sessionStorage.removeItem(storageKey);
      form.hidden=true;
      // An isolated frame prevents the provider challenge from reading the merchant's session.
      challenge.srcdoc=html;
      challenge.hidden=false;
      status.textContent='Bankanızın 3D Secure ekranında doğrulamayı tamamlayın.';
    } catch(error) {
      status.textContent=error.message;
    } finally {
      for (const id of ['holder','number','month','year','security']) field(id).value='';
    }
  });
} catch(error) {
  status.textContent=error.message;
}
