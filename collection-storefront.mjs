const root=document.querySelector('main[data-collection]');
const category=root.dataset.collection;
const sb=window.supabase.createClient('https://rwylhxrtggsicieuyjrm.supabase.co','sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA');
const slug=new URLSearchParams(location.search).get('slug');
const status=root.querySelector('[role=status]');
const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text||'';return el};
async function load(){
 const {data:products,error}=await sb.from('shop_products').select('slug,title,price_per_sqm').eq('collection',category).eq('visibility','published').eq('is_active',true).order('title');
 if(error)throw error;
 if(!products.length){status.textContent='Bu kategoride henüz satışa açık ürün bulunmuyor.';return;}
 const details=await sb.from('shop_product_details').select('slug,short_description,measurement_options,image_paths,stock_qty').in('slug',products.map(p=>p.slug)).eq('display_status','published');
 if(details.error)throw details.error;
 const records=new Map(details.data.map(row=>[row.slug,row]));
 const available=products.filter(p=>records.has(p.slug));
 if(!slug){
  const search=node('input');search.type='search';search.placeholder='Ürün ara';search.setAttribute('aria-label','Ürün ara');root.append(search);
  let group=null;
  if(category==='aksesuar'){
   group=node('select');group.setAttribute('aria-label','Aksesuar grubu');group.add(new Option('Tüm aksesuar grupları',''));
   for(const label of new Set(available.map(p=>records.get(p.slug)?.measurement_options?.collection_pricing?.subcategory).filter(Boolean)))group.add(new Option(label,label));
   root.append(group);
  }
  const cards=node('div');cards.className='pp-collection-cards';
  for(const p of available){
   const link=node('a');link.className='pp-collection-card';link.href='?slug='+encodeURIComponent(p.slug);
   const d=records.get(p.slug);link.dataset.group=d.measurement_options?.collection_pricing?.subcategory||'';
   if(d.image_paths?.[0]){const img=node('img');img.src=sb.storage.from('product-images').getPublicUrl(d.image_paths[0]).data.publicUrl;img.alt=p.title;img.loading='lazy';link.append(img);}
   link.append(node('h2',p.title),node('p',d.short_description));cards.append(link);
  }
  status.textContent=available.length?'':'Bu kategoride henüz satışa açık ürün bulunmuyor.';root.append(cards);
  function filter(){let n=0;for(const card of cards.children){const visible=card.textContent.toLocaleLowerCase('tr').includes(search.value.toLocaleLowerCase('tr'))&&(!group?.value||card.dataset.group===group.value);card.hidden=!visible;if(visible)n++;}status.textContent=n?'':'Eşleşen ürün bulunamadı.';}
  search.oninput=filter;if(group)group.onchange=filter;return;
 }
 const p=available.find(p=>p.slug===slug);if(!p)throw Error('Ürün satışa kapalı.');
 const d=records.get(slug),limits=d.measurement_options||{},cfg=limits.collection_pricing;
 root.querySelector('h1').textContent=p.title;
 if(!cfg||d.stock_qty===0||(category==='fon'&&cfg.method!=='wide'))throw Error('Bu ürün şu anda siparişe kapalı.');
 const form=node('form');form.className='collection-options';root.append(form);
 const unit=node('div');unit.className='pk-unit-price';
 const saleUnit=category==='aksesuar'?(cfg.unit||'adet'):'metre';
 unit.append(node('strong',window.PKPrice.money(p.price_per_sqm)),node('small',' / '+saleUnit));
 form.append(unit);
 form.insertAdjacentHTML('beforeend','<div class="pk-price-card" aria-live="polite" aria-atomic="true"><div><span class="pk-price-label">Toplam Tutar</span><small id="pk-entered-size"></small></div><strong id="pk-total" data-pk-amount>—</strong></div>');
 function field(label,key,control){
  const wrap=node('label',label);control.name=key;wrap.append(control);form.append(wrap);return control;
 }
 function number(label,key,min,max,step,required=true){
  const input=node('input');input.type='number';input.required=required;input.min=min;input.max=max;input.step=step;if(required)input.value=min;
  return field(label,key,input);
 }
 function select(label,key,values){const input=node('select');for(const v of values)input.add(new Option(v,v));return field(label,key,input);}
 if(category==='aksesuar'){
  if(cfg.unit==='metre')number('Uzunluk (cm)','p_length_cm',cfg.min_length,cfg.max_length,cfg.length_step);
 }else{
  number('En (cm)','p_width_cm',limits.min_width,limits.max_width,1);
  if(category==='fon'&&cfg.double_panel)number('İkinci kanat eni (isteğe bağlı, cm)','p_second_width_cm',limits.min_width,limits.max_width,1,false);
  number('Boy (cm)','p_height_cm',limits.min_height,limits.max_height,1);
  select('Pile katsayısı','p_pleat',cfg.pleats);
 }
 const selections=[];
 for(const [label,choices] of Object.entries(cfg.choices||{}))selections.push([label,select(label,'selection'+selections.length,Object.keys(choices))]);
 const quantity=number('Adet','quantity',cfg.min_qty||1,Math.min(d.stock_qty??20,20),1);
 const add=node('button','Sepete Ekle');add.dataset.pkAdd=add.textContent;add.disabled=true;
 const purchaseRow=node('div');
 purchaseRow.className='pk-purchase-row';
 const quantityLabel=quantity.closest('label');
 quantityLabel.classList.add('pk-quantity');
 purchaseRow.append(quantityLabel,add);
 form.append(purchaseRow);
 let generation=0,latest;
 async function update(){
  const seq=++generation;latest=null;add.disabled=true;window.PKPrice.show({},null,0);status.textContent='';
  if(!form.checkValidity()){const invalid=Array.from(form.elements).find(input=>input.validity&&!input.validity.valid);
   status.style.color='#9d2525';status.textContent=invalid?invalid.closest('label').firstChild.textContent.trim()+' · '+invalid.min+'–'+invalid.max+' aralığında, '+invalid.step+' adımla girin.':'Ölçü veya adet geçersiz.';return;}
  const opts={p_slug:slug,p_selections:Object.fromEntries(selections.map(([k,v])=>[k,v.value]))};
  for(const [k,v] of new FormData(form))if(k.startsWith('p_')&&v!=='')opts[k]=Number(v);
  const count=quantity.valueAsNumber;
  try{
   const {data,error}=await sb.rpc('shop_collection_quote',{p_slug:slug,p_collection:category,p_options:opts,p_quantity:count});
   if(seq!==generation)return;if(error)throw error;
   latest={id:crypto.randomUUID(),type:category,options:opts,quantity:count,quote:data};
   window.PKPrice.show(opts,data.unit_total,count);add.disabled=false;
  }catch(e){if(seq===generation)status.textContent=e.message;}
 }
 form.addEventListener('input',update);
 form.addEventListener('submit',event=>{
  event.preventDefault();if(!latest)return;
  try{
   const cart=JSON.parse(localStorage.getItem('perdeKonagiCartV1')||'[]');
   if(!Array.isArray(cart)||cart.length>=50)throw Error('Sepete ürün eklenemiyor.');
   cart.push(latest);localStorage.setItem('perdeKonagiCartV1',JSON.stringify(cart));location.assign('sepet.html');
  }catch(e){status.textContent=e.message;}
 });
 await update();
}
load().catch(error=>status.textContent=error.message);
