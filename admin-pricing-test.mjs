import {estimate} from './admin-product-costs.mjs';
const currency=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(n);
const configTables={tul:'tul_product_config',plise:'plise_product_config','ahsap-jaluzi':'wood_blind_product_config'};
const configs={
 tul:[['p_pleat','Pile','pleats'],['p_sewing','Dikim','sewings']],
 plise:[['p_fabric','Kumaş','fabrics'],['p_profile','Profil','profiles'],['p_surface','Yüzey','surfaces'],['p_mounting','Montaj','mountings']],
 'ahsap-jaluzi':[['p_color','Renk','colors'],['p_system','Sistem','systems'],['p_surface','Yüzey','surfaces']]
};
export function mount(client){
 const el=id=>document.getElementById(id),picker=el('price-test-product'),form=el('price-test-form'),fields=el('price-test-inputs'),result=el('price-test-result'),status=el('price-test-status');
 let rows=[],sequence=0,product=null,ready=false,key='';
 function field(name,title,choices,initial){
  const label=document.createElement('label'),input=document.createElement(choices?'select':'input');
  input.name=name;if(choices){for(const value of choices)input.add(new Option(value,value));}
  else{input.type='number';input.step='any';input.value=initial??'';}
  label.append(title+' ',input);fields.append(label);return input;
 }
 async function prepare(){
  const id=++sequence;ready=false;fields.replaceChildren();result.replaceChildren();status.textContent='';
  product=rows.find(p=>p.slug===picker.value);if(!product)return;
  const c=product.collection;
  try{
   const [detail,conf]=await Promise.all([client.from('shop_product_details').select('measurement_options').eq('slug',product.slug).maybeSingle(),
    configTables[c]?client.from(configTables[c]).select('*').eq('slug',product.slug).maybeSingle():Promise.resolve({})]);
   if(id!==sequence)return;if(detail.error||conf.error)throw detail.error||conf.error;
   const limits=detail.data?.measurement_options||{},opt=limits.collection_pricing||{};
   if(c!=='aksesuar'){field('p_width_cm','En (cm)',null,limits.min_width??100);field('p_height_cm','Boy (cm)',null,limits.min_height??200);}
   if(configs[c])for(const [name,title,source] of configs[c])field(name,title,conf.data?.[source]||[]);
   if(c==='tul'&&conf.data?.lining_enabled)field('p_lining_color','Saten güneşlik',['','Beyaz','Krem']);
   if(c==='tul'&&conf.data?.fabric_only_enabled)field('p_fabric_m','Dikimsiz kumaş metresi (isteğe bağlı)');
   if(c==='fon'||c==='guneslik')field('p_pleat','Pile',opt.pleats||[]);
   if(c==='fon'&&opt.double_panel)field('p_second_width_cm','İkinci kanat eni (isteğe bağlı)');
   if(c==='aksesuar'&&opt.unit==='metre')field('p_length_cm','Uzunluk (cm)',null,opt.min_length);
   for(const [label,values] of Object.entries(opt.choices||{}))field('choice:'+label,label,Object.keys(values));
   if(c==='zebra'||c==='mat-stor'){
    field('p_kasa_tip','Kasa',['acik','klasik','renkli']);field('p_kasa_renk','Kasa rengi',['','Beyaz','Krem','Gri','Antrasit','Kahve']);
    field('p_zincir','Zincir',['plastik','metal']);field('p_boru','Boru',['standart','jumbo']);field('p_yon','Yön',['sol','sag']);field('p_ayak','Ayak',['plastik','metal']);
   }
   if(c==='zebra'){
    field('p_etek_dilim','Etek dilim',['',...Array.from({length:12},(_,i)=>'Model '+(i+1))]);
    field('p_etek_isleme','Nakış',['','01 Anatolia','02 Saphire','03 Safranbolu','04 Buket','05 Avşa','06 Aspendos','07 Zambak','08 Topkapı','09 Bahar','10 Morgül','11 Antique','12 Paradise','13 Yaren','14 Mine','15 Sultan','16 Perge','17 Hanımeli','18 Didim','19 Damla','19 Gardenia']);
    field('p_boncuk','Boncuk',['','İnci Beyaz Boncuk','İnci Krem Boncuk']);
   }
   field('quantity','Adet',null,opt.min_qty||1);ready=true;
  }catch(e){if(id===sequence)status.textContent=e.message;}
 }
 picker.onchange=prepare;
 form.oninput=()=>{if(ready)sequence++;result.replaceChildren();status.textContent='';};
 form.onsubmit=async event=>{
  event.preventDefault();if(!ready||!product)return;
  const sample=new FormData(form),quantity=Number(sample.get('quantity')),c=product.collection;
  const seq=++sequence;
  result.replaceChildren();if(!Number.isInteger(quantity)||quantity<1||quantity>20){status.textContent='Adet 1–20 arasında olmalıdır.';return;}
  const p={p_slug:product.slug}, selections={};
  for(const [k,v] of sample){if(k.startsWith('choice:'))selections[k.slice(7)]=v;else if(k.startsWith('p_')&&!(k==='p_second_width_cm'&&v===''))p[k]=k.endsWith('_cm')?Number(v):v;}
  let rpc={plise:'plise_quote_product',tul:'tul_quote_product','ahsap-jaluzi':'wood_blind_quote_product'}[c]||'shop_quote_with_promo',args=p;
  if(['guneslik','fon','aksesuar'].includes(c)){rpc='shop_collection_quote';args={p_slug:p.p_slug,p_options:{...p,p_selections:selections},p_quantity:quantity,p_collection:c};}
  if(c==='zebra')rpc='shop_quote_zebra_with_promo';
  if(c==='tul'){p.p_fabric_only=Number(p.p_fabric_m)>0;p.p_fabric_m=p.p_fabric_only?Number(p.p_fabric_m):null;p.p_lining_color=p.p_lining_color||null;
   if(p.p_fabric_only)Object.assign(p,{p_width_cm:null,p_height_cm:null,p_pleat:null,p_sewing:null,p_lining_color:null});}
  try{
   const [{data:q,error},cost]=await Promise.all([client.rpc(rpc,args),client.rpc('shop_product_costs',{p_slug:p.p_slug})]);
   if(seq!==sequence)return;if(error)throw error;
   const total=Number(q.unit_total)*quantity;
   const costs=cost.data?.costs;
   const factor=Number(q.billed_sqm??q.sqm??q.used_fabric_m??(q.length_cm?q.length_cm/100:1))*quantity;
   const margin=costs&&factor>0?estimate(total/factor,costs):null;
   const measurements=q.width_cm!=null?q.width_cm+' × '+q.height_cm+' cm':q.length_cm?q.length_cm+' cm':null;
   for(const [label,value] of [['Üretim ölçüsü',measurements],['İkinci kanat eni (cm)',q.widths_cm?.[1]],['Fiyatlandırma ölçüsü',q.billed_width_cm!=null?q.billed_width_cm+' × '+q.billed_height_cm+' cm':null],['Üretim alanı (m²)',q.sqm!=null && q.width_cm!=null && q.height_cm!=null ? Number((q.width_cm*q.height_cm/10000).toFixed(6)) : null],['Faturalandırılan alan (m²)',q.billed_sqm??q.sqm],['Kumaş (m)',q.used_fabric_m],['Temel fiyat',currency(q.base)],['Ek ücretler',currency(Number(q.unit_total)+Number(q.discount_amount||0)-Number(q.base))],['Kampanya indirimi',currency(q.discount_amount||0)],['Adet',quantity],['Toplam satış',currency(total)],['Tahmini maliyet',margin?currency(margin.cost*factor):'Eksik maliyet verisi'],['Tahmini kâr',margin?currency(margin.profit*factor):'—']]){
    if(value==null)continue;
    const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value;result.append(dt,dd);
   }
   status.textContent='Hesaplama tamamlandı.';
  }catch(e){if(seq===sequence)status.textContent=e.message;}
 };
 return {setProducts(next){
  rows=next;const nextKey=JSON.stringify(next.map(p=>[p.slug,p.title]));if(nextKey===key)return;key=nextKey;
  const old=picker.value;picker.replaceChildren(...rows.map(p=>new Option(p.title,p.slug)));
  if(rows.some(p=>p.slug===old))picker.value=old;void prepare();
 }};
}
