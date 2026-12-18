import {packageRequest,verifiedPackage} from './supabase/functions/qnbpay-cart-quote/apartment-quote.mjs';
import {lineReady} from './apartment-line-validation.mjs';
const base='https://rwylhxrtggsicieuyjrm.supabase.co/rest/v1/';
const key='sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
const preview=new URLSearchParams(location.search).has('onizleme');
let accessToken,ownerPreview=false;
const apiHeaders=()=>accessToken?{apikey:key,Authorization:'Bearer '+accessToken}:{apikey:key};
const $=id=>document.getElementById(id);
const money=new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'});
async function rpc(name,args){
 const response=await fetch(base+'rpc/'+name,{method:'POST',headers:{...apiHeaders(),'Content-Type':'application/json'},body:JSON.stringify(args)});
 if(!response.ok)throw Error('Fiyat doğrulanamadı.');
 return response.json();
}
let roomFilter='';
const rooms=['Salon','Yatak Odası','Çocuk Odası','Misafir Odası','Oturma Odası','Mutfak','Çalışma Odası','Diğer'];
const groups=[['tul','Tül','tulle_count'],['guneslik','Güneşlik','shade_count'],['fon','Fon','drape_count']];
const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
let lastVerified=null,cloudDraft=null,oldPrice=null;let active,lines=[],catalogDetails=new Map(),tulleDetails=new Map(),revision=0,timer;
const kindLabel={tul:'Tül',guneslik:'Güneşlik',fon:'Fon'};
function optionsFor(item){
 const d=catalogDetails.get(item.slug);
 const cfg=d?.measurement_options?.collection_pricing;
 const tc=tulleDetails.get(item.slug);
 const options={p_slug:item.slug,p_width_cm:Number(item.width),p_height_cm:Number(item.height)};
 if(item.category==='tul'){
   options.p_pleat=item.pleat||tc?.pleats?.[0];options.p_sewing=item.sewing||tc?.sewings?.[0];
 }else{
   options.p_pleat=Number(item.pleat||cfg?.pleats?.[0]);
   options.p_selections=item.selections||{};
   if(item.secondWidth)options.p_second_width_cm=Number(item.secondWidth);
 }
 return options;
}
function quoteSummary(){
 const run=++revision;lastVerified=null;clearTimeout(timer);$('add-package').disabled=true;$('add-package').hidden=preview||!active?.active;$('sandbox-package').hidden=!ownerPreview;$('sandbox-package').disabled=true;
 const completed=lines.filter(x=>lineReady(x,catalogDetails.get(x.slug)));
 for(const output of document.querySelectorAll('[id^="line-price-"]'))output.textContent='';
 const summary=$('amounts');summary.replaceChildren();
 if(!completed.length){summary.textContent='Model, oda ve geçerli ölçü girerek başlayın.';return;}
 summary.textContent='Fiyatlar hesaplanıyor…';
 timer=setTimeout(async()=>{
  try{
   const result=await rpc(preview?'shop_apartment_preview_quote':'shop_apartment_quote',{p_package:active.id,p_lines:completed.map(x=>({room:x.room,quantity:1,options:optionsFor(x)}))});
   if(run!==revision)return;
   lastVerified=completed.length===lines.length?result:null;
   $('add-package').disabled=!(lastVerified?.eligible===true&&!preview&&active?.active);$('sandbox-package').disabled=!(ownerPreview&&lastVerified?.eligible===true);
   summary.replaceChildren();if(oldPrice!=null&&Number(oldPrice)!==Number(result.items_total))summary.append(el("p","Kaydedilen paketinizin fiyatı değişti."));
   for(const [key,val] of Object.entries(result.categories))summary.append(el('p',(kindLabel[key]||key)+' · '+money.format(val)));
   for(const [label,val] of [['Ürün toplamı',result.gross],['Paket indirimi',-result.discount],['Kargo',result.shipping],['Genel toplam',result.grand_total]])summary.append(el('p',label+' · '+(val===null?'Hesaplanacak':money.format(val))));
   if(completed.length!==lines.length)summary.append(el('small','Geçici hesaplama: tüm ürünlerin model, oda ve ölçülerini tamamlayın.'));
   if(!result.eligible)summary.append(el('small','Paket indirimi için gerekli perdeleri tamamlayın.'));
   completed.forEach((item,index)=>{const out=document.getElementById('line-price-'+lines.indexOf(item));if(out)out.textContent=money.format(result.lines[index].line_total)});
  }catch{if(run===revision)summary.textContent='Ölçüleri ve ürün seçeneklerini kontrol edin. Fiyat doğrulanamadı.'}
 },250);
}
function customize(f,item){
 const data=catalogDetails.get(item.slug),cfg=data?.measurement_options?.collection_pricing,tc=tulleDetails.get(item.slug);
 if(!data)return;
 if(data.image_paths?.[0]){
  const img=el('img');img.src='https://rwylhxrtggsicieuyjrm.supabase.co/storage/v1/object/public/product-images/'+data.image_paths[0].split('/').map(encodeURIComponent).join('/');img.alt='Seçilen perde';img.loading='lazy';img.width=85;f.append(img);
 }
 function selector(label,values,current,save){
   if(!values?.length)return;
   const control=field(f,label,select(values.map(v=>[String(v),String(v)]),String(current??values[0])));
   control.onchange=()=>{save(control.value);persist();refresh()};
 }
 selector('Pile',tc?.pleats||cfg?.pleats,item.pleat,v=>item.pleat=v);
 selector('Dikim',tc?.sewings,item.sewing,v=>item.sewing=v);
 for(const [title,all] of Object.entries(cfg?.choices||{})){
  const choices=Object.keys(all).filter(v=>all[v].stock==null||all[v].stock>0);
  item.selections??={};if(!choices.includes(item.selections[title]))item.selections[title]=choices[0];
  selector(title,choices,item.selections[title],v=>item.selections[title]=v);
 }
 if(item.category==='fon'&&cfg?.double_panel){
  const input=field(f,'İkinci kanat eni (isteğe bağlı)',el('input'));input.type='number';input.value=item.secondWidth||'';input.oninput=()=>{item.secondWidth=input.value;persist();refresh()};
 }
 const out=el('output');out.id='line-price-'+lines.indexOf(item);f.append(out);
}
function persist(){localStorage.setItem('pk-apartment-draft-'+active.id,JSON.stringify(lines))}
function refresh(){quoteSummary();const count=lines.filter(l=>lineReady(l,catalogDetails.get(l.slug))).length;$('progress').textContent=count+' / '+lines.length+' ürün için model ve ölçü girildi';$('bar').value=count;$('bar').max=lines.length||1}
async function read(path){const r=await fetch(base+path,{headers:apiHeaders()});if(!r.ok)throw Error();return r.json()}
function field(parent,title,input){const l=el('label',title);l.append(input);parent.append(l);return input}
function select(options,value){const s=el('select');for(const [id,name] of options)s.add(new Option(name,id));s.value=value;return s}
function edit(p,products){if(active?.id!==p.id)roomFilter='';active=p;document.querySelectorAll('.card').forEach(card=>card.classList.toggle('selected',card.dataset.id===p.id));let saved;try{saved=JSON.parse(localStorage.getItem('pk-apartment-draft-'+p.id))}catch{}lines=Array.isArray(saved)?saved:groups.flatMap(([category,,key])=>Array.from({length:p[key]},(_,i)=>({category,room:rooms[i%rooms.length],slug:'',width:'',height:''})));$('editor').hidden=false;$('summary').textContent=p.layout+' '+p.title+' · %'+p.discount_percent;$('rooms').replaceChildren();
 const filters=$('filters');filters.replaceChildren();
 if(!lines.some(l=>l.room===roomFilter))roomFilter='';
 for(const name of ['',...new Set(lines.map(l=>l.room).filter(Boolean))]){
 const button=el('button',name||'Tüm odalar');button.type='button';button.setAttribute('aria-pressed',String(name===roomFilter));button.onclick=()=>{roomFilter=name;edit(p,products)};filters.append(button)}
 $('composition').textContent=p.tulle_count+' tül  ·  '+p.shade_count+' güneşlik  ·  '+p.drape_count+' fon';
for(const [category,title] of groups){const group=el('section');group.className='product-group';const head=el('div');head.className='group-head';head.append(el('h3',category==='guneslik'?'Güneşlikler':title+' perdeler'));group.append(head);const grid=el('div');grid.className='product-grid';group.append(grid);for(const item of lines.filter(l=>l.category===category&&(!roomFilter||l.room===roomFilter))){const f=el('fieldset');const room=field(f,'Oda / pencere',el('input'));room.value=item.room;room.setAttribute('list','room-options');const model=field(f,'Model',select([['','Model seçin'],...products.filter(x=>x.collection===category&&(!p.allowed_slugs.length||p.allowed_slugs.includes(x.slug))).map(x=>[x.slug,x.title])],item.slug));item.slug=model.value;
 const thumb=el('button');thumb.type='button';thumb.className='model-pick';
 const chosen=products.find(x=>x.slug===item.slug);
 thumb.append(el('span',chosen?.title||title+' modeli seç'),el('b','›'));
 model.parentElement.hidden=true;f.append(thumb);
 thumb.onclick=()=>pickModel(title,products.filter(x=>x.collection===category&&(!p.allowed_slugs.length||p.allowed_slugs.includes(x.slug))),slug=>{model.value=slug;model.onchange()});
 for(const [prop,name] of [['width','En (cm)'],['height','Boy (cm)']]){const input=field(f,name,el('input'));input.type='number';input.placeholder=prop==='width'?'Örn. 200':'Örn. 250';const limits=catalogDetails.get(item.slug)?.measurement_options||{};input.min=String(limits['min_'+prop]??1);if(limits['max_'+prop]!=null)input.max=String(limits['max_'+prop]);input.step='1';input.value=item[prop];input.oninput=()=>{item[prop]=input.value;persist();refresh()}}
room.oninput=()=>{item.room=room.value;persist();refresh()};room.onchange=()=>{if(roomFilter)roomFilter=item.room;edit(p,products)};model.onchange=()=>{item.slug=model.value;delete item.pleat;delete item.sewing;delete item.selections;delete item.secondWidth;persist();edit(p,products)};customize(f,item);const remove=el('button','Kaldır');remove.onclick=()=>{lines.splice(lines.indexOf(item),1);persist();edit(p,products)};remove.className='remove';f.append(remove);grid.append(f)}const copy=el('button',category==='guneslik'?'Tül ölçülerini kullan':'İlk perdenin ölçüsünü hepsine uygula');copy.onclick=()=>{const first=lines.find(x=>x.category===category);for(const l of lines.filter(x=>x.category===category)){const other=category==='guneslik'?lines.find(x=>x.category==='tul'&&x.room===l.room):first;if(other?.width&&other?.height){l.width=other.width;l.height=other.height}}persist();edit(p,products)};group.append(copy);
const add=el('button','+ '+title+' ekle');add.onclick=()=>{if(lines.length>=50){$('status').textContent='Bir pakete en fazla 50 ürün eklenebilir.';return;}lines.push({category,room:roomFilter||'Salon',width:'',height:'',slug:''});persist();edit(p,products)};head.append(add);$('rooms').append(group)}refresh()}
async function start(){
 if(preview){
  const client=window.supabase.createClient('https://rwylhxrtggsicieuyjrm.supabase.co',key);
  const {data:{session}}=await client.auth.getSession();
  if(!session){$('status').textContent='Önizleme için yönetim hesabınıza giriş yapın.';return}
  const {data}=await client.from('admin_access').select('role').eq('user_id',session.user.id).maybeSingle();
  if(!['owner','admin'].includes(data?.role)){$('status').textContent='Bu önizleme için yönetici yetkisi gerekiyor.';return}
  ownerPreview=data.role==='owner';accessToken=session.access_token;$('status').textContent='Yönetici önizlemesi · Sipariş alımı kapalı';
 }
 const [packs,products,details,tulles]=await Promise.all([read('shop_apartment_packages?'+(preview?'':'active=eq.true&')+'select=*&order=display_order'),read('shop_products?is_active=eq.true&visibility=eq.published&select=slug,title,collection'),read('shop_product_details?display_status=eq.published&select=slug,stock_qty,image_paths,measurement_options'),read('tul_product_config?select=slug,pleats,sewings')]);catalogDetails=new Map(details.map(x=>[x.slug,x]));tulleDetails=new Map(tulles.map(x=>[x.slug,x]));const sale=new Set(details.filter(d=>d.stock_qty===null||d.stock_qty>0).map(d=>d.slug));const list=el('datalist');list.id='room-options';rooms.forEach(x=>list.append(new Option(x,x)));document.body.append(list);for(const p of packs){const c=el('article');c.dataset.id=p.id;c.className='card'+(p.recommended?' recommended':'');if(p.recommended){const badge=el('span','Önerilen Paket');badge.className='badge';c.append(badge)}c.append(el('strong',p.layout),el('h2',p.title),el('p',p.tulle_count+' tül · '+p.shade_count+' güneşlik · '+p.drape_count+' fon'),el('p','%'+p.discount_percent+' paket indirimi'));const starting=el('p','Başlangıç fiyatı hesaplanıyor…');
 starting.className='starting';c.append(starting);
 const button=el('button','Paketi Oluştur');
 button.disabled=true;
 rpc('shop_apartment_starting_quote',{p_package:p.id}).then(quote=>{
  if(!quote){starting.textContent='Bu içerik için uygun model bulunamadı.';return}
  starting.replaceChildren(el('small','Başlangıç fiyatı'),el('b',money.format(quote.total)));
  button.disabled=false;
 }).catch(()=>{starting.textContent='Başlangıç fiyatı doğrulanamadı.'});
 button.onclick=()=>{cloudDraft=null;oldPrice=null;edit(p,products.filter(x=>sale.has(x.slug)));$('editor').scrollIntoView({block:'start'})};c.append(button);$('packages').append(c)}const query=new URLSearchParams(location.search),draftId=query.get('taslak');
 if(draftId){const db=window.supabase.createClient('https://rwylhxrtggsicieuyjrm.supabase.co',key);const {data,error}=await db.from('shop_apartment_drafts').select('id,package_id,selections').eq('id',draftId).single();if(error)throw error;const target=packs.find(p=>p.id===data.package_id);if(!target)throw Error('Paket satışa kapalı');cloudDraft=data.id;oldPrice=data.selections[0]?.savedPackageTotal;localStorage.setItem('pk-apartment-draft-'+target.id,JSON.stringify(data.selections));edit(target,products.filter(x=>sale.has(x.slug)))}
 else if(query.get('paket')){const target=packs.find(p=>p.id===query.get('paket'));if(target)edit(target,products.filter(x=>sale.has(x.slug)))}
 if(!draftId&&!query.get('paket')&&packs.length){const first=packs.find(p=>p.recommended)||packs[0];edit(first,products.filter(x=>sale.has(x.slug)))}
 if(!packs.length)$('status').textContent='Şu anda satışa açık daire paketi bulunmuyor.'}
$('add-package').onclick=async()=>{
 const button=$('add-package'),msg=$('package-cart-status');if(preview||!active?.active||!lastVerified?.eligible||button.disabled)return;
 const run=revision,pack=active.id;
 button.disabled=true;
 try{
  const items=lines.map(x=>({id:crypto.randomUUID(),type:x.category,quantity:1,options:{...optionsFor(x),apartment_package_id:pack,apartment_room:x.room.trim()},added_at:new Date().toISOString()}));
  const result=await rpc('shop_apartment_quote',packageRequest(items));
  const verified=verifiedPackage(items,result);
  if(run!==revision||active?.id!==pack)return;
  if(verified.items_total!==Number(lastVerified.items_total)||verified.grand_total!==Number(lastVerified.grand_total)){refresh();throw Error('Paket fiyatı değişti. Güncel toplamı kontrol edin.');}
  const stored=JSON.parse(localStorage.getItem('perdeKonagiCartV1')||'[]');
  if(!Array.isArray(stored)||stored.length)throw Error('Paket siparişi için sepetiniz boş olmalıdır. Mevcut ürünlerinizi silmeden önce kontrol edin.');
  const records=items.map((item,i)=>({...item,quote:{slug:result.lines[i].slug,title:result.lines[i].slug,unit_total:verified.items[i].unit_amount,discount_amount:verified.items[i].discount_amount,original_unit_total:verified.items[i].original_unit_total}}));
  localStorage.setItem('perdeKonagiCartV1',JSON.stringify(records));localStorage.removeItem('pkCouponCode');location.href='sepet.html';
 }catch(e){msg.textContent=e.message||'Paket sepete eklenemedi.';if(run===revision)button.disabled=false;}
};
$('sandbox-package').onclick=async()=>{
 if(!ownerPreview||!lastVerified?.eligible||$('sandbox-package').disabled)return;
 const run=revision,pack=active.id;const button=$('sandbox-package');button.disabled=true;
 try{
  const items=lines.map(x=>({id:crypto.randomUUID(),type:x.category,quantity:1,options:{...optionsFor(x),apartment_package_id:pack,apartment_room:x.room.trim()},quote:{title:x.slug}}));
  const result=verifiedPackage(items,await rpc('shop_apartment_preview_quote',packageRequest(items)));
  if(run!==revision||active?.id!==pack)return;
  if(result.items_total!==Number(lastVerified.items_total)||result.grand_total!==Number(lastVerified.grand_total)){refresh();throw Error('Paket fiyatı değişti.');}
  sessionStorage.setItem('pkApartmentSandboxCart',JSON.stringify(items));location.href='odeme-tek-form-test.html?paket-test=1&yeni=1';
 }catch(e){$('package-cart-status').textContent=e.message||'Test sepeti hazırlanamadı.';if(run===revision)button.disabled=false;}
};
$('save').onclick=async()=>{if(!active)return;persist();const msg=$('status'),savedPackage=active.id,savedDraft=cloudDraft,savedLines=lines.map((l,i)=>i===0?{...l,savedPackageTotal:lastVerified?.eligible?lastVerified.items_total:null}:{...l});msg.textContent='Paket taslağınız bu cihazda kaydedildi.';
 try{const db=window.supabase.createClient('https://rwylhxrtggsicieuyjrm.supabase.co',key);const {data:{user}}=await db.auth.getUser();if(!user)return;
 const payload={package_id:savedPackage,selections:savedLines,saved_at:new Date().toISOString()};const table=db.from('shop_apartment_drafts');const {data,error}=await(savedDraft?table.update(payload).eq('id',savedDraft).eq('package_id',savedPackage):table.insert(payload)).select('id').single();if(error)throw error;if(active?.id===savedPackage){cloudDraft=data.id;msg.textContent='Taslağınız hesabınıza kaydedildi.'}}catch{msg.textContent='Bu cihazdaki taslak kaydedildi. Hesaba kaydetmek için tekrar deneyin.'}};start().catch(()=>{$('status').textContent='Paket bilgileri yüklenemedi. Lütfen tekrar deneyin.'});
function pickModel(title,models,choose){
 const dialog=el('dialog');dialog.className='picker';
 const top=el('div');top.className='group-head';top.append(el('h2',title+' modeli seç'));
 const close=el('button','Kapat');close.onclick=()=>dialog.close();top.append(close);dialog.append(top);
 const search=el('input');search.type='search';search.placeholder='Model ara';search.setAttribute('aria-label','Model ara');dialog.append(search);
 const list=el('div');list.className='model-list';dialog.append(list);
 function draw(){list.replaceChildren();for(const m of models.filter(x=>x.title.toLocaleLowerCase('tr').includes(search.value.toLocaleLowerCase('tr')))){
 const b=el('button');const path=catalogDetails.get(m.slug)?.image_paths?.[0];if(path){const img=el('img');img.src='https://rwylhxrtggsicieuyjrm.supabase.co/storage/v1/object/public/product-images/'+path.split('/').map(encodeURIComponent).join('/');img.alt='';b.append(img)}b.append(el('strong',m.title));b.onclick=()=>{dialog.close();choose(m.slug)};list.append(b)}if(!list.children.length)list.append(el('p','Eşleşen model bulunamadı.'))}
 search.oninput=draw;draw();document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
}