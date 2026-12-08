(()=>{'use strict';
const $=id=>document.getElementById(id);
const message=$('server-quote-status'),button=$('server-quote-refresh');
if(!message||!button||!window.supabase)return;
const endpoint='https://rwylhxrtggsicieuyjrm.supabase.co/functions/v1/qnbpay-cart-quote';
const key='sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
const sb=window.supabase.createClient('https://rwylhxrtggsicieuyjrm.supabase.co',key);
const money=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(n);
const pilotCart=window.pkOwnerPilotCart;
const couponCode=()=>pilotCart?'':localStorage.getItem('pkCouponCode')||'';
const safeCart=()=>{if(pilotCart)return pilotCart;try{const data=JSON.parse(localStorage.getItem('perdeKonagiCartV1')||'[]');return Array.isArray(data)?data:[]}catch{return[]}};
let generation=0;
async function verifyQuote(){
 const run=++generation;
 window.dispatchEvent(new Event('pk-quote-invalidated'));
 button.disabled=true;message.textContent='Sunucu üzerinden güncel ürün ve kargo tutarları kontrol ediliyor…';
 try{
  const {data:{session},error}=await sb.auth.getSession();
  const signIn=$('checkout-sign-in');
  if(signIn)signIn.hidden=Boolean(session?.access_token);
  if(error||!session?.access_token)throw Error('Kartlı ödeme için e-postası doğrulanmış müşteri hesabınıza giriş yapın.');
  const cart=safeCart();
  if(!cart.length||cart.length>50)throw Error('Sepetinizde doğrulanabilir ürün bulunamadı.');
  const items=cart.map(x=>({type:x.type||'zebra',quantity:x.quantity,options:x.options}));
  const coupon=couponCode();
  const response=await fetch(endpoint,{method:'POST',signal:AbortSignal.timeout(15000),headers:{authorization:'Bearer '+session.access_token,apikey:key,'content-type':'application/json'},body:JSON.stringify({items,coupon_code:coupon})});
  const result=await response.json();
  if(!response.ok)throw Error(result.error==='product_quote_failed'?'Ürün fiyatlarından biri doğrulanamadı. Sepete dönüp ürünleri güncelleyin.':result.error==='invalid_item'?'Sepet ürün seçenekleri eksik. Sepete dönüp fiyatları yenileyin.':'Sunucu fiyat doğrulaması başarısız ('+(result.error||response.status)+').');
  const cartAfter=safeCart();
  if(run!==generation)return;
  if(JSON.stringify(cart)!==JSON.stringify(cartAfter)||coupon!==couponCode())throw Error('Sepet değişti. Güncel tutarı yeniden kontrol edin.');
  if(pilotCart&&(result.currency!=='TRY'||result.items_total!==240||result.shipping_amount!==200||result.grand_total!==440))throw Error('Canlı pilot için onaylanan 440 TL tutar doğrulanamadı.');
 $('total').textContent=money(result.items_total);
  $('shipping').textContent=result.shipping_amount===null?'Hesaplanacak':result.shipping_amount===0?'Ücretsiz':money(result.shipping_amount);
  $('shipping-note').textContent=result.shipping_amount===null?'Kargo ücreti henüz kesinleşmedi.':result.shipping_provider+' · '+money(result.free_shipping_threshold)+' ve üzeri ücretsiz kargo.';
  $('grand-row').hidden=result.grand_total===null;
  if(result.grand_total!==null)$('grand-total').textContent=money(result.grand_total);
  window.dispatchEvent(new CustomEvent('pk-quote-verified',{detail:{result,cart,coupon}}));
  message.textContent=result.grand_total===null
    ? 'Ürün fiyatları doğrulandı. Kargo bedeli henüz belirlenmedi.'
    : 'Kargo dahil toplam '+money(result.grand_total)+' olarak doğrulandı.';
 }catch(e){if(run!==generation)return;$('grand-row').hidden=true;message.textContent=e.name==='TimeoutError'?'Fiyat sorgusu zaman aşımına uğradı. Güncel fiyatı tekrar kontrol edin.':e.message||'Fiyat kontrolü yapılamadı.'}
 finally{if(run===generation)button.disabled=false}
}
window.addEventListener('pk-checkout-cart-changed',()=>{
 generation++;button.disabled=false;$('grand-row').hidden=true;
 message.textContent='Sepet değişti. Güncel tutarı kontrol edin.';
});
button.addEventListener('click',verifyQuote);
window.addEventListener('load',verifyQuote,{once:true});
})();
