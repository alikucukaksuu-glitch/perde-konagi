(()=>{
"use strict";
const SUPA_URL='https://rwylhxrtggsicieuyjrm.supabase.co';
const SUPA_KEY='sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
const CART_KEY='perdeKonagiCartV1';
const client=()=>window.supabase?.createClient(SUPA_URL,SUPA_KEY);
const pageSlug=location.pathname.split('/').pop().replace(/\.html$/,'');
const slug=pageSlug==='urun'?(new URLSearchParams(location.search).get('slug')||''):pageSlug;
const money=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(n);
function getSelected(name){return document.querySelector('input[name="'+name+'"]:checked')?.value||''}
function parameters(){
 const kasa=getSelected('Kasa Seçeneği');
 return {p_slug:slug,p_width_cm:Number(document.getElementById('en')?.value),p_height_cm:Number(document.getElementById('boy')?.value),
 p_kasa_tip:kasa,p_kasa_renk:kasa==='acik'?'':document.querySelector('#kasa-swatches button[aria-pressed="true"]')?.title||'',
 p_zincir:getSelected('Mekanizma Zincir Tipi'),p_yon:getSelected('Mekanizma Zincir Yönü'),
 p_boru:getSelected('Mekanizma Borusu'),p_ayak:getSelected('Mekanizma Yan Ayak')};
}
function safeCart(){try{let parsed=JSON.parse(localStorage.getItem(CART_KEY)||'[]');return Array.isArray(parsed)?parsed.filter(p=>p?.quote?.slug&&p?.options):[]}catch{return[]}}
let generation=0, pending, verified=null, saving=false;
const sb=client();
function selection(){
 const p=parameters(), trims=window.pkZebraTrimSelection?.()||{};
 if(Object.values(trims).some(Boolean))Object.assign(p,trims);
 return p;
}
function quote(p){
 const method='p_etek_dilim' in p?'shop_quote_zebra_with_promo':'shop_quote_with_promo';
 return sb.rpc(method,p);
}
function reference(p){return JSON.stringify([p,window.pkVariantSelections||{}]);}
function redraw(){
 const btn=document.getElementById('add-cart'),box=document.getElementById('breakdown'),msg=document.getElementById('measure-message');
 const seq=++generation,p=selection(),bounds=window.pkMeasureBounds||{};
 clearTimeout(pending);verified=null;btn.disabled=true;box.hidden=true;
 for(const id of ['pipe-warning','foot-warning'])document.getElementById(id).hidden=true;
 if(!window.pkCatalogValidated){btn.textContent=window.pkCatalogActive===false?'Satışa kapalı':'Fiyat bilgisi yükleniyor…';return;}
 const issues=[];
 for(const [name,value,min,max] of [['En',p.p_width_cm,bounds.min_width??50,bounds.max_width??280],['Boy',p.p_height_cm,bounds.min_height??50,bounds.max_height??280]]){
  if(!Number.isInteger(value)||value<min||value>max)issues.push(name+' '+min+'–'+max+' cm arasında tam sayı olmalıdır.');
 }
 msg.className='measure-message'+(issues.length?' invalid':'');msg.textContent=issues.join(' ');
 btn.textContent=issues.length?'Ölçü giriniz':'Fiyat doğrulanıyor…';if(issues.length)return;
 pending=setTimeout(async()=>{
  try{
   const {data:q,error}=await quote(p);if(seq!==generation)return;
   if(error||!q)throw Error(error?.message||'Fiyat alınamadı.');
   box.replaceChildren();
   function row(label,value,total=false){
    const div=document.createElement('div');div.className=total?'break-total':'break-row';
    const k=document.createElement(total?'b':'span'),v=k.cloneNode();k.textContent=label;v.textContent=value;div.append(k,v);box.append(div);
   }
   row('Üretim ölçüsü',p.p_width_cm+' × '+p.p_height_cm+' cm');
   row('Fiyatlandırma ölçüsü',q.billed_width_cm+' × '+q.billed_height_cm+' cm');
   row(Number(q.sqm).toLocaleString('tr-TR')+' m² perde',money(q.base));
   for(const [key,name] of [['chain_fee','Zincir'],['pipe_fee','Boru'],['cassette_fee','Kasa'],['etek_dilim_fee','Etek dilim'],['etek_isleme_fee','Etek işleme'],['boncuk_fee','Boncuk']]){
    if(Number(q[key]))row(name,money(q[key]));
   }
   if(Number(q.discount_amount)>0)row('Kampanya indirimi','−'+money(q.discount_amount));
   row('Toplam fiyat',money(q.unit_total),true);box.hidden=false;verified=reference(p);
   const large=p.p_width_cm*p.p_height_cm>40000;
   document.getElementById('pipe-warning').hidden=!large||p.p_boru==='jumbo';
   document.getElementById('foot-warning').hidden=!large||p.p_ayak==='metal';
   btn.textContent=money(q.unit_total)+' — Sepete Ekle';btn.disabled=saving;
  }catch(e){if(seq===generation){msg.className='measure-message invalid';msg.textContent=e.message;btn.textContent='Fiyat doğrulanamadı';}}
 },150);
}
window.addCart=async function(){
 const btn=document.getElementById('add-cart'),msg=document.getElementById('cart-message'),p=selection(),ref=reference(p);
 if(saving||verified!==ref)return;
 const seq=generation;saving=true;btn.disabled=true;
 try{
  const {data,error}=await quote(p);
  if(seq!==generation||reference(selection())!==ref)return;
  if(error||!data)throw Error(error?.message||'Fiyat alınamadı');
  const cart=safeCart();if(cart.length>=50)throw Error('Sepet dolu.');
  cart.push({id:crypto.randomUUID(),options:p,quote:data,quantity:1,variantSelections:{...window.pkVariantSelections},productImage:window.pkProductImage||null,added_at:new Date().toISOString()});
  localStorage.setItem(CART_KEY,JSON.stringify(cart));msg.textContent=money(data.unit_total)+' tutarında ürün sepete eklendi. ';
  const a=document.createElement('a');a.href='sepet.html';a.textContent='Sepetime git';msg.append(a);
 }catch(e){msg.textContent='Ürün sepete eklenemedi: '+e.message}
 finally{saving=false;btn.disabled=!verified;}
};
const btn=document.getElementById('add-cart');
if(btn){window.calc=redraw;redraw();btn.removeAttribute('onclick');btn.addEventListener('click',()=>window.addCart());
const link=document.createElement('a');link.href='sepet.html';link.textContent='🛒 Sepetim';link.style.cssText='display:inline-flex;margin:12px 0;color:#8c6427;font-size:14px;font-weight:600;text-decoration:underline';btn.insertAdjacentElement('afterend',link);
const note=document.querySelector('.cart-disclaimer');if(note)note.textContent='Seçtiğiniz ürünün güncel fiyatını sepetinizde kontrol edebilirsiniz.';
}
})();