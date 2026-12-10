(()=>{'use strict';const $=id=>document.getElementById(id),slug=new URLSearchParams(location.search).get('slug')||'',sb=window.supabase?.createClient('https://rwylhxrtggsicieuyjrm.supabase.co','sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA'),money=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(n),photo=p=>p?.startsWith('https://')?p:sb.storage.from('product-images').getPublicUrl(p).data.publicUrl;let product,detail,config,choice={pleat:null,sewing:null,lining:null},quote,version=0,timer,busy=false;const status=t=>$('tc-status').textContent=t||'';
function measure(t){const v=String(t||'').trim();return /^\d+$/.test(v)?Number(v):null}
function isFabricOnly(){return $('tc-fabric-only').checked && config?.fabric_only_enabled===true}
function liningRequested(){return !isFabricOnly() && !!config?.lining_enabled && document.querySelector('input[name="tc-lining-need"]:checked')?.value==='yes'}
function check(){if(detail?.stock_qty===0)return 'Ürün stokta bulunmuyor.';if(!product||!config||!detail)return 'Ürün bilgileri yükleniyor…';if(liningRequested()&&!['Beyaz','Krem'].includes(choice.lining))return 'Lütfen saten güneşlik rengini seçin.';if(isFabricOnly()){const metres=Number($('tc-fabric-metres').value);if(!Number.isInteger(metres)||metres<config.fabric_only_min_m||metres>config.fabric_only_max_m)return 'Satın almak istediğiniz kumaş metresini seçin.';return ''}const w=measure($('tc-width').value),h=measure($('tc-height').value);if(w===null||h===null)return 'En ve boy yalnızca tam sayı olabilir. 150,5 kabul edilmez.';const m=detail.measurement_options||{};if(w<(m.min_width??80)||w>(m.max_width??600)||h<(m.min_height??80)||h>(m.max_height??280))return 'En '+(m.min_width??80)+'–'+(m.max_width??600)+' cm, boy '+(m.min_height??80)+'–'+(m.max_height??280)+' cm olmalıdır.';return ''}
function params(){return {p_slug:product.slug,p_width_cm:isFabricOnly()?null:measure($('tc-width').value),p_height_cm:isFabricOnly()?null:measure($('tc-height').value),p_pleat:isFabricOnly()?null:choice.pleat,p_sewing:isFabricOnly()?null:choice.sewing,p_fabric_only:isFabricOnly(),p_fabric_m:isFabricOnly()?Number($('tc-fabric-metres').value):null,p_lining_color:liningRequested()?choice.lining:null}}
function update(){clearTimeout(timer);quote=null;const seq=++version;$('tc-add').disabled=true;$('tc-add').textContent='🛒 Sepete Ekle';$('tc-total').textContent='—';const issue=check();if(issue){$('tc-summary').textContent=issue;return}$('tc-summary').textContent='Fiyat hesaplanıyor…';timer=setTimeout(async()=>{try{const {data,error}=await sb.rpc('tul_quote_product',params());if(seq!==version)return;if(error||!data)throw error||Error('Fiyat alınamadı');quote=data;$('tc-total').textContent=money(data.unit_total);$('tc-add').textContent='🛒 Sepete Ekle · '+money(data.unit_total);$('tc-add').disabled=false;$('tc-summary').textContent=(data.fabric_only?'Dikimsiz kumaş · '+data.used_fabric_m+' metre · %'+data.discount_percent+' indirim uygulandı.':data.width_cm+' × '+data.height_cm+' cm · '+data.used_fabric_m+' metre kumaş üzerinden hesaplandı.'+(data.lining_color?' · '+data.lining_color+' Saten Güneşlik: '+money(data.lining_unit_total):''));status('')}catch(e){if(seq!==version)return;$('tc-summary').textContent='Fiyat hesaplanamadı';status(e.message)}},260)}
function configureLining(){
 const enabled=!!config?.lining_enabled;
 $('tc-lining-panel').hidden=!enabled;
 $('tc-lining-colors').hidden=true;
 const rate=money(Number(config?.lining_price_per_m??250))+' / metre';
 document.querySelectorAll('[data-lining-rate]').forEach(el=>el.textContent=rate);
 document.querySelectorAll('input[name="tc-lining-need"]').forEach(el=>{el.checked=el.value==='no'});
 choice.lining=null;
 syncLining();
}
function syncLining(){
 const fabric=isFabricOnly();
 const panel=$('tc-lining-panel');
 panel.hidden=fabric||!config?.lining_enabled;
 const wants=liningRequested();
 $('tc-lining-colors').hidden=!wants;
 document.querySelectorAll('.tc-lining-card').forEach(b=>b.setAttribute('aria-pressed',String(wants&&choice.lining===b.dataset.lining)));
 $('tc-lining-summary').textContent=wants?(choice.lining?'Seçilen: '+choice.lining+' Saten Güneşlik · Fiyat ölçünüze göre hesaplanır.':'Beyaz veya krem saten güneşlik seçiniz.'):'Saten güneşlik eklenmedi.';
 update();
}
function renderOptions(){for(const [id,k,kind]of[['tc-pleats','pleats','pleat'],['tc-sewings','sewings','sewing']]){const root=$(id);root.replaceChildren();(config[k]||[]).forEach((v,i)=>{const b=document.createElement('button');b.type='button';b.className='tc-choice';b.setAttribute('aria-pressed',String(choice[kind]===v));const title=document.createElement('strong');title.textContent=v;const sub=document.createElement('small');sub.textContent=kind==='pleat'?'Kumaş katsayısı: '+config.pleat_factors[i]:'Ürüne özel dikim';b.append(title,sub);b.onclick=()=>{choice[kind]=v;renderOptions();update()};root.append(b)})}}
function configureFabricOnly(){
 const enabled=!!config?.fabric_only_enabled;
 $('tc-fabric-box').hidden=!enabled;
 const dropdown=$('tc-fabric-metres');
 dropdown.replaceChildren();
 const empty=document.createElement('option');empty.value='';empty.textContent='En Seçiniz';dropdown.append(empty);
 if(!enabled)return;
 const min=Math.max(1,Number(config.fabric_only_min_m)||1);
 const max=Math.min(100,Number(config.fabric_only_max_m)||20);
 for(let m=min;m<=max;m++){
  const opt=document.createElement('option');opt.value=String(m);opt.textContent=m+' metre';dropdown.append(opt);
 }
 const pct=Number(config.fabric_only_discount_pct)||0;
 $('tc-fabric-discount').textContent='%'+pct+' indirim';
 $('tc-fabric-discount-copy').textContent='%'+pct+' indirim';
 toggleFabricOnly();
}
function toggleFabricOnly(){
 const active=isFabricOnly();
 $('tc-fabric-box').classList.toggle('tc-active',active);
 $('tc-fabric-metres').disabled=!active;
 for(const id of ['tc-width','tc-height'])$(id).disabled=active;
 for(const id of ['tc-pleats','tc-sewings']){
  const el=$(id);el.classList.toggle('tc-disabled-option',active);
  el.setAttribute('aria-disabled',String(active));
  el.querySelectorAll('button').forEach(b=>b.disabled=active);
 }
 if(active){choice.lining=null;document.querySelectorAll('input[name="tc-lining-need"]').forEach(el=>el.checked=el.value==='no');}
 $('tc-lining-panel').hidden=active||!config?.lining_enabled;
 if(!active)syncLining();
 if(active){$('tc-fabric-info').textContent='Dikilmemiş kumaş gönderilir. En-boy, pile ve dikim seçimleri uygulanmaz.';}
 else $('tc-fabric-info').textContent='Metre ile alım seçildiğinde pile ve dikim uygulanmaz.';
 update();
}
function gallery(paths){const root=$('tc-gallery'),main=$('tc-photo');root.replaceChildren();const a=(paths||[]).filter(Boolean);main.src=a.length?photo(a[0]):'tul-perde-placeholder.svg';main.alt=product.title;for(const [i,p]of a.entries()){const b=document.createElement('button');b.type='button';b.className='pp-gallery-thumb';b.setAttribute('aria-pressed',String(!i));const im=document.createElement('img');im.src=photo(p);im.alt=product.title+' '+(i+1)+'. görsel';im.loading='lazy';b.append(im);b.onclick=()=>{main.src=photo(p);root.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))};root.append(b)}}
async function detailPage(){try{const [a,b,c]=await Promise.all([sb.from('shop_products').select('slug,title,price_per_sqm,is_active,visibility').eq('slug',slug).eq('collection','tul').eq('visibility','published').eq('is_active',true).single(),sb.from('shop_product_details').select('image_paths,short_description,description_html,measurement_options,stock_qty,display_status').eq('slug',slug).eq('display_status','published').single(),sb.from('tul_product_config').select('*').eq('slug',slug).single()]);if(a.error||b.error||c.error)throw a.error||b.error||c.error;product=a.data;detail=b.data;config=c.data;if(detail.stock_qty===0)throw Error('Ürün stokta yok.');choice={pleat:config.pleats[0],sewing:config.sewings[0]};$('tc-title').textContent=product.title;$('tc-breadcrumb').textContent='› '+product.title;document.title=product.title+' | Perde Konağı';$('tc-short').textContent=detail.short_description||'Özel ölçü tül perde';$('tc-meter').textContent=money(product.price_per_sqm);const m=detail.measurement_options||{};$('tc-limits').textContent='En '+(m.min_width??80)+'–'+(m.max_width??600)+' cm · Boy '+(m.min_height??80)+'–'+(m.max_height??280)+' cm';const el=$('tc-description');if(detail.description_html&&window.PKDescriptionFormat?.sanitize)el.innerHTML=window.PKDescriptionFormat.sanitize(detail.description_html);else el.textContent='Bu ürün için henüz açıklama eklenmemiş.';gallery(detail.image_paths);renderOptions();configureFabricOnly();configureLining();update()}catch(e){status('Ürün yüklenemedi: '+e.message)}}
async function catalog(){try{const {data:products,error}=await sb.from('shop_products').select('slug,title,price_per_sqm').eq('collection','tul').eq('visibility','published').eq('is_active',true).order('title');if(error)throw error;const root=$('tc-cards');root.replaceChildren();if(!products.length){$('tc-list-status').textContent='Henüz satışa açık tül perde eklenmedi.';return}const {data:details,error:de}=await sb.from('shop_product_details').select('slug,image_paths,short_description').in('slug',products.map(x=>x.slug)).eq('display_status','published');if(de)throw de;const map=new Map((details||[]).map(d=>[d.slug,d]));for(const p of products){const d=map.get(p.slug);if(!d)continue;const a=document.createElement('a');a.href='tul-perde.html?slug='+encodeURIComponent(p.slug);a.className='pp-collection-card';const img=document.createElement('img');img.src=d.image_paths?.[0]?photo(d.image_paths[0]):'tul-perde-placeholder.svg';img.alt=p.title;img.loading='lazy';img.onerror=()=>{img.onerror=null;img.src='tul-perde-placeholder.svg'};const body=document.createElement('div');body.className='pp-card-body';const tag=document.createElement('div');tag.className='pp-card-eyebrow';tag.textContent='TÜL PERDE';const title=document.createElement('h3');title.textContent=p.title;const desc=document.createElement('p');desc.textContent=d.short_description||'Özel ölçü ve dikim';const link=document.createElement('strong');link.textContent='Ürünü İncele →';body.append(tag,title,desc,link);a.append(img,body);root.append(a)}$('tc-list-status').textContent=root.children.length?'':'Henüz yayında ürün bulunmuyor.'}catch(e){$('tc-list-status').textContent='Ürünler yüklenemedi: '+e.message}}
async function add() {
 if (busy || !product || check()) return;
 const options = params();
 const selectionVersion = version;
 const orderNote = $('tc-note').value.trim();
 busy = true;
 $('tc-add').disabled = true;
 try {
  const {data, error} = await sb.rpc('tul_quote_product', options);
  if (selectionVersion !== version) {
   status('Seçiminiz değişti. Güncel fiyatı kontrol edip ürünü yeniden ekleyin.');
   return;
  }
  if (error || !data) throw error || Error('Fiyat doğrulanamadı.');
  const key = 'perdeKonagiCartV1';
  const items = JSON.parse(localStorage.getItem(key) || '[]');
  if (!Array.isArray(items) || items.length >= 50) throw Error('Sepet dolu ya da erişilemiyor.');
  items.push({
   id: crypto.randomUUID(), type: 'tul', options, quote: data, quantity: 1,
   productImage: detail.image_paths?.[0] ? photo(detail.image_paths[0]) : 'tul-perde-placeholder.svg',
   orderNote, added_at: new Date().toISOString()
  });
  localStorage.setItem(key, JSON.stringify(items));
  $('tc-cart-count').textContent = String(items.reduce((total, line) => total + Number(line.quantity || 0), 0));
  status('✓ Ürün sepetinize eklendi.');
 } catch (error) {
  status('Sepete eklenemedi: ' + (error.message || 'Bağlantı hatası.'));
 } finally {
  busy = false;
  if (selectionVersion === version) update();
 }
}
$('tc-form').addEventListener('submit',e=>e.preventDefault());['tc-width','tc-height'].forEach(id=>$(id).addEventListener('input',update));$('tc-fabric-only').addEventListener('change',toggleFabricOnly);$('tc-fabric-metres').addEventListener('change',update);
document.querySelectorAll('input[name="tc-lining-need"]').forEach(el=>el.addEventListener('change',()=>{choice.lining=null;syncLining()}));
document.querySelectorAll('.tc-lining-card').forEach(b=>b.addEventListener('click',()=>{choice.lining=b.dataset.lining;syncLining()}));$('tc-add').addEventListener('click',add);try{const c=JSON.parse(localStorage.getItem('perdeKonagiCartV1')||'[]');$('tc-cart-count').textContent=String(c.reduce((n,x)=>n+Number(x.quantity||0),0))}catch(_){}
if(slug)detailPage();else catalog();
})();