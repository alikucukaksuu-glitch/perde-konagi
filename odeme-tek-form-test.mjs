import {checkoutSummary} from './site-ici-odeme.mjs';
import {maintenanceCheckoutMode} from './checkout-maintenance.mjs';

const base='https://rwylhxrtggsicieuyjrm.supabase.co';
const apiKey='sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
const sandbox=base+'/functions/v1/perde-iyzico-sandbox?action=direct_';
const fixtures={bonus:'5400360000000003',axess:'5526080000000006',limit:'4111111111111129'};
const year=String(new Date().getFullYear()+4).slice(-2);
const money=cents=>new Intl.NumberFormat('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2}).format(cents/100)+' TL';
const sample={type:'zebra',quantity:1,quote:{title:'Bambu Bej Zebra Perde'},productImage:'bambu-bej-1.webp',
  options:{p_slug:'bambu-bej-zebra-perde',p_width_cm:150,p_height_cm:200,p_kasa_tip:'acik',p_kasa_renk:'',p_zincir:'plastik',p_yon:'sol',p_boru:'standart',p_ayak:'plastik'}};
const attemptKey='pkDirectSandboxAttempt';
const entryKey='pkDirectSandboxStorefrontAttempt';
const storefront=document.body.hasAttribute('data-store-checkout');
const $=id=>document.getElementById(id);
const part=name=>document.querySelector('[data-'+name+']');
const clone=id=>$(id).content.cloneNode(true);
const messages={owner_required:'Test işlemi için mağaza sahibi hesabıyla giriş yapın.',test_cart_quote_failed:'Ürün ve kargo tutarı doğrulanamadı.',
  plans_unavailable:'Bu test kartının taksitleri şu anda alınamadı.',quote_changed:'Fiyat değişti. Sayfayı yenileyip yeni tutarı kontrol edin.',
  attempt_exists:'Bu test başlatıldı. Ödeme sonucunu kontrol edin.',unverified_response:'Banka yanıtı doğrulanamadı.',
  bank_declined:'Banka test ödemesini reddetti.'};
const limitMessage='Test ödemesi reddedildi. Kart limiti yetersiz.';
let auth,cart,coupon,summary,prices,version=0,working=false;
function readCart() {
  try {
    const lines=JSON.parse(localStorage.getItem('perdeKonagiCartV1') || '[]');
    if (Array.isArray(lines) && lines.length) return lines;
  } catch { /* An empty test basket uses the example product. */ }
  return storefront ? [] : [sample];
}
function cartBody() {return {items:cart.map(({type,quantity,options})=>({type,quantity,options})),coupon_code:coupon};}
async function request(url,payload) {
  const session=auth && (await auth.auth.getSession()).data.session;
  if (!session) throw Error(messages.owner_required);
  const response=await fetch(url,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(25000),
    headers:{apikey:apiKey,authorization:'Bearer '+session.access_token,'content-type':'application/json'},body:JSON.stringify(payload)});
  const data=await response.json();
  if (!response.ok) {
    const error=Error(data.code==='10051' ? limitMessage : messages[data.error] || 'Test servisine ulaşılamadı.');
    error.reason=data.error;
    throw error;
  }
  return data;
}
function feedback(message) {
  const status=part('status');
  status.textContent=message;
  if (message===messages.owner_required) {
    const link=document.createElement('a');link.href='hesabim.html';link.textContent='Hesabıma giriş yap';status.append(' ',link);
  }
}
function safeImage(raw) {
  if (!raw) return;
  const u=new URL(raw,location.href);
  if (u.origin===location.origin || u.origin==='https://www.perdekonagi.com' ||
     (u.origin===base && u.pathname.startsWith('/storage/v1/object/public/'))) return u.href;
}
function showSummary(view) {
  const list=part('products'),prototype=list.firstElementChild.cloneNode(true);
  const rows=view.products.map(p=>{
    const row=prototype.cloneNode(true),image=row.querySelector('img');
    row.querySelector('strong').textContent=p.name;row.querySelector('small').textContent=[p.size,p.quantity>1?p.quantity+' adet':''].filter(Boolean).join(' · ');
    row.querySelector('span').textContent=money(p.amount);
    const src=safeImage(p.image);if (src && image) image.src=src;else image?.remove();
    return row;
  });
  list.replaceChildren(...rows);
  part('subtotal').textContent=money(view.subtotal);part('shipping').textContent=view.shipping?money(view.shipping):'Ücretsiz';
  part('total').textContent=money(view.total);
}
function fixtureId() {const raw=$('number').value.replace(/\s/g,'');return Object.keys(fixtures).find(k=>fixtures[k]===raw);}
function reflectCard() {
  const number=$('number').value.replace(/\D/g,'');
  document.querySelector('.pk-dots').textContent='•••• •••• •••• '+(number.length===16?number.slice(-4):'••••');
  const owner=document.querySelector('.pk-card-last span');
  owner.lastChild.textContent=$('holder').value.trim().toLocaleUpperCase('tr-TR') || 'AD SOYAD';
  document.querySelector('.pk-card-last > span:last-child').textContent=$('expiry').value || 'AA/YY';
}
function cancelPlans() {
  version++;prices=undefined;$('plans').replaceChildren();$('plans-label').hidden=true;
  if (summary) part('total').textContent=money(summary.total);
  part('offer').textContent='Kartınıza özel taksit seçenekleri';part('plans').textContent='Taksit tutarları kart seçildiğinde görünür.';
}
async function loadPlans() {
  cancelPlans();const run=version,fixture=fixtureId();
  if (!fixture || !summary) return;
  feedback('Kartınıza uygun taksitler alınıyor…');
  try {
    const data=await request(sandbox+'plans',{...cartBody(),fixture});
    if (run!==version) return;
    if (data.base!==summary.total || data.plans?.[1]!==summary.total) throw Error(messages.quote_changed);
    prices=data.plans;
    for (const [count,total] of Object.entries(prices)) {
      const option=new Option((count==='1'?'Tek çekim':count+' taksit')+' · '+money(total),count);
      $('plans').append(option);
    }
    $('plans-label').hidden=$('plans').length<=1;
    const max=Math.max(...Object.keys(prices).map(Number));
    part('offer').textContent=max>1?max+' taksite varan fırsat':'Tek çekim';
    updateTotal();feedback('');
  } catch(e) {if(run===version) feedback(e.message);}
}
function updateTotal() {
  const total=prices?.[$('plans').value];if (!total) return;
  part('total').textContent=money(total);
  part('plans').textContent=total>summary.total?'Vade farkı '+money(total-summary.total):'Vade farkı yok.';
}
function fill(id) {
  $('holder').value='SANDBOX TEST';$('number').value=fixtures[id].match(/.{4}/g).join(' ');
  $('expiry').value='12 / '+year;$('cvv').value='123';
  $('number').setCustomValidity('');$('expiry').setCustomValidity('');$('cvv').setCustomValidity('');$('holder').setCustomValidity('');
  reflectCard();void loadPlans();
}
function validate() {
  $('number').setCustomValidity(fixtureId()?'':'Bu testte “Test kartını doldur” seçeneğini kullanın.');
  $('holder').setCustomValidity($('holder').value.trim().length>1?'':'Kart üzerindeki ismi girin.');
  $('expiry').setCustomValidity($('expiry').value.replace(/\D/g,'')==='12'+year?'':'Örnek kartın son kullanma tarihi 12 / '+year+'.');
  $('cvv').setCustomValidity($('cvv').value==='123'?'':'Örnek kartın CVV değeri 123.');
  return $('card-form').reportValidity();
}
function openBank(encoded) {
  // Submit only the provider's documented sandbox challenge fields at its own origin.
  const doc=new DOMParser().parseFromString(atob(encoded),'text/html');
  const source=doc.querySelector('form'),target=new URL(source?.getAttribute('action') || 'about:blank');
  if (target.origin!=='https://sandbox-api.iyzipay.com' || target.pathname!=='/payment/mock/init3ds' ||
      source.method.toLowerCase()!=='post') throw Error('Test bankasının doğrulama adresi tanınmadı.');
  const form=document.createElement('form');form.method='post';form.action=target.href;
  for(const input of source.querySelectorAll('input[type="hidden"][name]')){
    const field=document.createElement('input');field.type='hidden';field.name=input.name;field.value=input.value;form.append(field);
  }
  document.body.append(form);form.submit();
}
async function submit(event) {
  event.preventDefault();
  if (working || !validate()) return;
  if (!summary) {feedback(messages.owner_required);return;}
  if (!prices) await loadPlans();
  if (!prices || working) return;
  const count=Number($('plans').value),expected=prices[count],fixture=fixtureId();
  working=true;part('pay').disabled=true;feedback('3D Secure doğrulaması açılıyor…');
  const id=crypto.randomUUID();
  sessionStorage.setItem(attemptKey,id);
  if (storefront) sessionStorage.setItem(entryKey,id);
  try {
    const data=await request(sandbox+'start',{...cartBody(),fixture,attempt:id,count,base:summary.total,expected});
    $('cvv').value='';$('number').value='';reflectCard();openBank(data.challenge);
  } catch(e) {
    if(e.reason==='bank_declined') {sessionStorage.removeItem(attemptKey);feedback(e.message);working=false;part('pay').disabled=false;return;}
    if(['quote_changed','invalid_fixture','plans_unavailable','owner_required','test_cart_quote_failed'].includes(e.reason)){
      sessionStorage.removeItem(attemptKey);working=false;part('pay').disabled=false;
    } else {showResultLink(id);}
    feedback(e.message);
  }
}
function showResultLink(id) {
  const link=document.createElement('a');link.href='?sonuc='+id;link.textContent='Test sonucunu kontrol et';link.className='pk-link';
  part('tools').replaceChildren(link);
}
async function resultPage(id) {
  const box=document.createElement('section');box.className='pk-receipt';box.setAttribute('role','status');
  const title=document.createElement('h2'),message=document.createElement('p'),link=document.createElement('a');
  title.textContent='Test sonucu kontrol ediliyor…';box.append(title,message,link);
  document.querySelector('.pk-grid').replaceWith(box);part('tools').replaceChildren();document.querySelector('.pk-test-note').remove();
  try {
    const r=await request(sandbox+'result',{attempt:id});
    const done=['failed','paid'].includes(r.stage);
    if (done) {sessionStorage.removeItem(attemptKey);sessionStorage.removeItem(entryKey);}
    title.textContent=r.stage==='paid'?'Test ödemesi onaylandı':r.stage==='failed'?'Test ödemesi reddedildi':'Test ödemesi beklemede';
    message.textContent=r.stage==='paid'?money(r.paid)+' · '+(r.count===1?'Tek çekim':r.count+' taksit'):
      r.stage==='failed'?(r.code==='10051'?limitMessage:'Banka test işlemini onaylamadı.'):'Bankadan kesin sonuç bekleniyor.';
    link.href=done?location.pathname:'?sonuc='+id;link.textContent=done?'Ödeme ekranına dön':'Sonucu yeniden kontrol et';
    if(!done){const back=document.createElement('a');back.href=location.pathname+'?yeni=1';back.textContent='Yeni bir test başlat';box.append(document.createElement('br'),back);}
  } catch(e) {
    title.textContent='Test sonucu alınamadı';message.textContent=e.message;link.href=location.pathname+'?yeni=1';link.textContent='Ödeme ekranına dön';
  }
}
async function init() {
  auth=window.supabase?.createClient(base,apiKey);
  const params=new URL(location.href).searchParams;
  const returned=params.get('sonuc');
  if (!storefront && returned && returned===sessionStorage.getItem(entryKey)) {
    location.replace('kart-ile-odeme.html?sonuc='+encodeURIComponent(returned));return;
  }
  if (storefront) {
    const mode=await maintenanceCheckoutMode(auth);
    if (mode!=='owner') {location.replace(mode==='open'?'odeme-hazirlik.html':'bakim.html');return;}
  }
  const r=await fetch(storefront?'./odeme-tek-form-test.html':'./kart-ile-odeme.html',{cache:'no-store'});if(!r.ok) throw Error();
  const doc=new DOMParser().parseFromString(await r.text(),'text/html');
  if (storefront) {
    document.head.append(doc.querySelector('#single-style'));
    document.body.append(...doc.querySelectorAll('template'));
  } else {
    document.head.insertBefore(doc.querySelector('#checkout-style'),$('single-style'));
    $('mount').replaceChildren(doc.querySelector('.pk-screen'));
  }
  const test=clone('test-note');document.querySelector('.pk-steps').after(test);
  const front=document.querySelector('.pk-card');
  const preview=clone('card-preview').firstElementChild;
  front.replaceWith(preview);
  preview.querySelector('.pk-card-faces').prepend(front);
  part('fields').replaceWith(clone('card-fields'));part('tools').replaceChildren();
  const pay=part('pay');pay.type='submit';pay.setAttribute('form','card-form');
  if(params.has('yeni')) {sessionStorage.removeItem(attemptKey);sessionStorage.removeItem(entryKey);}
  const pending=params.get('sonuc') || sessionStorage.getItem(attemptKey);
  if(pending && /^[0-9a-f-]{36}$/i.test(pending)){await resultPage(pending);return true;}
  cart=readCart();coupon=cart[0]===sample?'':localStorage.getItem('pkCouponCode') || '';
  if (storefront) {
    if (!cart.length) {location.replace('sepet.html');return;}
    const controls=document.querySelector('.pk-test-note');
    controls.firstChild.textContent='Bakım önizlemesi · Sadece test kartı kullanılır. ';
    const back=document.createElement('a');back.className='pk-link';back.href='odeme-hazirlik.html';back.textContent='Teslimata dön';
    part('tools').append(back);
  }
  for(const button of document.querySelectorAll('[data-fixture]')) button.addEventListener('click',()=>fill(button.dataset.fixture));
  $('card-form').addEventListener('submit',submit);
  $('card-form').addEventListener('input',reflectCard);
  $('number').addEventListener('input',event=>{const input=event.target;input.setCustomValidity('');input.value=(input.value.replace(/\D/g,'').slice(0,16).match(/.{1,4}/g)||[]).join(' ');void loadPlans();});
  $('expiry').addEventListener('input',event=>{const input=event.target;input.setCustomValidity('');input.value=input.value.replace(/\D/g,'').slice(0,4).replace(/^(\d{2})(\d+)/,'$1 / $2');});
  for(const id of ['cvv','holder']) $(id).addEventListener('input',e=>e.target.setCustomValidity(''));
  $('plans').addEventListener('change',updateTotal);
  cancelPlans();
  try {
    const quote=await request(base+'/functions/v1/qnbpay-cart-quote',cartBody());
    summary=checkoutSummary({result:quote,cart});showSummary(summary);
    if(fixtureId()) await loadPlans();
  } catch(e){
    if (storefront) throw e;
    part('total-label').textContent='Örnek sepet toplamı';feedback(e.message);
  }
  return true;
}
init().catch(()=>{
  $('mount').textContent='Ödeme ekranı yüklenemedi. Sepete dönüp yeniden deneyin. ';
  const link=document.createElement('a');link.href='sepet.html';link.textContent='Sepete dön';$('mount').append(link);
  return true;
}).then(ready=>{if(ready){$('checkout-loading')?.remove();$('mount').hidden=false;}});
