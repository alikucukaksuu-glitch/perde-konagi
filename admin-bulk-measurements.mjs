const bounds={min_width:'Minimum en',max_width:'Maksimum en',min_height:'Minimum boy',max_height:'Maksimum boy'};
const rules={width_step:'En giriş adımı',height_step:'Boy giriş adımı',width_round:'En yuvarlama',height_round:'Boy yuvarlama',min_width:'Fiyatlandırma alt eni',min_height:'Fiyatlandırma alt boyu',min_area:'Asgari alan'};
export function mount(client){
 const el=id=>document.getElementById(id),field=el('bulk-field'),status=el('bulk-rule-status'),apply=el('bulk-rule-apply'),preview=el('bulk-rule-preview');
 let items=[],change=null,last=null,revision=0;
 for(const [prefix,map] of [['',bounds],['billing.',rules]])for(const [k,v] of Object.entries(map))field.add(new Option(v,prefix+k));
 function reset(){revision++;change=null;apply.disabled=true;preview.replaceChildren();}
 for(const id of ['bulk-field','bulk-value','bulk-reason'])el(id).addEventListener('input',reset);
 el('bulk-rule-check').onclick=async()=>{
  reset();const token=revision;const v=el('bulk-value').valueAsNumber,k=field.value,reason=el('bulk-reason').value.trim();
  if(!Number.isFinite(v)||v<0||!reason||!items.length){status.textContent='Değer, ürün ve açıklama gereklidir.';return;}
  const bill=k.startsWith('billing.'),name=k.split('.').pop();
  if(items.some(p=>bill&&!['zebra','mat-stor','plise','ahsap-jaluzi'].includes(p.collection)||!bill&&p.collection==='aksesuar')){status.textContent='Bu ayarı destekleyen bir kategori seçin.';return;}
  const {data,error}=await client.from('shop_product_details').select('slug,measurement_options').in('slug',items.map(p=>p.slug));
  if(token!==revision)return;
  if(error||data.length!==items.length){status.textContent=error?.message||'Bazı ürünlerin ölçü ayarları eksik.';return;}
  change=data.map(p=>{const old=p.measurement_options||{},next=structuredClone(old);
   if(bill)next.billing={...next.billing,[name]:v};else next[name]=v;
   const before=bill?old.billing?.[name]:old[name];const line=document.createElement('li');
   line.textContent=p.slug+' · '+(before??'Kategori varsayılanı')+' → '+v;preview.append(line);
   return {slug:p.slug,old,new:next};
  });
  apply.disabled=false;status.textContent=change.length+' ürün';
 };
 async function save(undo){
  const args={changes:undo?null:change,reason:undo?'Ölçü değişikliğini geri al':el('bulk-reason').value.trim(),undo_batch:undo?last:null};
  if(undo?!last:!change)return;el('bulk-measures').disabled=true;
  try{const {data,error}=await client.rpc('shop_update_measurements',args);if(error)throw error;
   last=undo?null:data;el('bulk-rule-undo').hidden=!last;status.textContent=undo?'Geri alındı.':'Ölçü ayarları kaydedildi.';reset();
  }catch(e){status.textContent=e.message;}finally{el('bulk-measures').disabled=false;}
 }
 apply.onclick=()=>save(false);el('bulk-rule-undo').onclick=()=>save(true);
 return {setProducts(next){items=next;reset();}};
}
