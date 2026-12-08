import {checkoutSummary,preparePaymentScreen,sandboxReceipt} from './site-ici-odeme.mjs';

const publicKey = 'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
const authUrl = 'https://rwylhxrtggsicieuyjrm.supabase.co/auth/v1/token?grant_type=password';
document.querySelector('[data-tools]').insertAdjacentHTML('beforeend',"<button class=\"pk-link\" type=\"button\" data-sandbox-open>iyzico sandbox testini başlat</button>");
document.body.insertAdjacentHTML('beforeend',"<dialog id=\"test-signin\" aria-labelledby=\"test-title\" style=\"width:min(400px,90vw);border:1px solid #ddd3c7;border-radius:12px;padding:22px;font:15px/1.5 'Segoe UI',sans-serif;color:#473a30\"><form>\n<h2 id=\"test-title\" style=\"margin:0;font-size:20px\">Mağaza sahibi test girişi</h2>\n<p>150 × 200 cm Bambu Bej Zebra Perde ve kargo tutarı mağazadan sorgulanır. Ödeme iyzico test ortamında yapılır.</p>\n<label>E-posta<input name=\"email\" type=\"email\" required autocomplete=\"username\" style=\"width:100%;padding:9px;box-sizing:border-box\"></label>\n<label>Mağaza şifresi<input name=\"password\" type=\"password\" required autocomplete=\"current-password\" style=\"width:100%;padding:9px;box-sizing:border-box\"></label>\n<small>Giriş bilgileri doğrudan Perde Konağı’nın Supabase kimlik doğrulama servisine gönderilir.</small>\n<button class=\"pk-pay\" type=\"submit\">Test sepetini aç</button><button class=\"pk-link\" type=\"button\" data-cancel>Kapat</button><p role=\"status\" aria-live=\"polite\"></p></form></dialog>");
const dialog = document.querySelector('#test-signin');
const form = dialog.querySelector('form');
const status = dialog.querySelector('[role=status]');
const submit = form.querySelector('[type=submit]');
const sample = {type:'zebra',quantity:1,quote:{title:'Bambu Bej Zebra Perde'},productImage:'bambu-bej-1.webp',
  options:{p_slug:'bambu-bej-zebra-perde',p_width_cm:150,p_height_cm:200,p_kasa_tip:'acik',p_kasa_renk:'',
    p_zincir:'plastik',p_yon:'sol',p_boru:'standart',p_ayak:'plastik'}};
let token, expiresAt = 0, busy = false;
const signOut = document.createElement('button');
signOut.type='button'; signOut.className='pk-link'; signOut.textContent='Test oturumunu kapat'; signOut.hidden=true;
document.querySelector('[data-tools]').append(signOut);
function forgetSession() {
  token=undefined; expiresAt=0; signOut.hidden=true;
}
function showCredentials(show) {
  for (const field of [form.elements.email,form.elements.password]) {
    field.disabled=!show;
    field.closest('label').hidden=!show;
  }
}
signOut.addEventListener('click',forgetSession);
window.addEventListener('pagehide',forgetSession);
const messages = {owner_required:'Testi başlatmak için mağaza sahibi hesabını kullanın.',
  test_cart_quote_failed:'Test sepeti için fiyat veya kargo doğrulanamadı.',product_quote_failed:'Ürün fiyatı doğrulanamadı.',
  sandbox_credentials_missing:'iyzico sandbox anahtarları sunucuda tanımlı değil.'};

async function testRequest(action,body) {
  const r = await fetch('/api/sandbox?action='+action,{method:'POST',cache:'no-store',redirect:'error',
    headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(body),
    signal:AbortSignal.timeout(30000)});
  const data = await r.json();
  if (!r.ok) {
    if (r.status===401 || r.status===403) forgetSession();
    throw Error(messages[data.error] || 'Test servisi şu anda yanıt veremiyor.');
  }
  return data;
}
function showSignIn() {
  if (busy) return;
  if (Date.now() >= expiresAt) forgetSession();
  status.textContent=''; showCredentials(!token); dialog.showModal();
  if (token) form.requestSubmit();
}
document.querySelector('[data-sandbox-open]').addEventListener('click',showSignIn);
document.querySelector('[data-pay]').addEventListener('click',showSignIn);
dialog.querySelector('[data-cancel]').addEventListener('click',()=>dialog.close());
dialog.addEventListener('close',()=>form.reset());
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if (busy) return;
  busy=true; submit.disabled=true; status.textContent='Mağaza sahibi oturumu doğrulanıyor…';
  try {
    if (!token) {
      const email=form.elements.email.value.trim(), password=form.elements.password.value;
      form.elements.password.value='';
      const login=await fetch(authUrl,{method:'POST',cache:'no-store',redirect:'error',headers:{apikey:publicKey,'content-type':'application/json'},
        body:JSON.stringify({email,password}),signal:AbortSignal.timeout(15000)});
      if (!login.ok) throw Error('Mağaza hesabı doğrulanamadı. E-posta ve şifreyi kontrol edin.');
      const session=await login.json();
      if (!session.access_token) throw Error('Mağaza oturumu açılamadı.');
      token=session.access_token;
      expiresAt=Date.now()+Math.min(Number(session.expires_in) || 0,3600)*1000;
      signOut.hidden=false;
    }
    status.textContent='Ürün ve kargo tutarı mağazadan doğrulanıyor…';
    const cart={items:[{type:sample.type,quantity:1,options:sample.options}],coupon_code:''};
    const quote=await testRequest('quote',cart);
    const summary=checkoutSummary({result:quote,cart:[sample]});
    const open=await preparePaymentScreen(summary);
    if (!dialog.open) return;
    const checkout=await testRequest('initialize_cart',cart);
    if (!dialog.open) return;
    if (checkout.environment!=='sandbox' || !checkout.token || !checkout.conversationId ||
        Math.round(Number(checkout.paidPrice)*100)!==summary.total) throw Error('Test oturumu ile sepet tutarı eşleşmedi.');
    const reference={token:checkout.token,conversationId:checkout.conversationId};
    dialog.close();
    open({url:checkout.paymentPageUrl,sandbox:true,installments:checkout.installments,verify:async()=>{
      const receipt=await testRequest('retrieve',reference);
      return sandboxReceipt(receipt,summary.total);
    }});
  } catch(e) { showCredentials(!token); status.textContent=e.message || 'Test başlatılamadı.'; }
  finally {busy=false;submit.disabled=false;}
});