const db=window.supabase?.createClient('https://rwylhxrtggsicieuyjrm.supabase.co','sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA');
const status=document.getElementById('status'),root=document.getElementById('packages-admin');
const make=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e};
async function authorize(){
 if(!db)throw Error('Bağlantı kurulamadı.');
 const {data:{user},error}=await db.auth.getUser();if(error||!user)throw Error('Yönetici hesabınızla giriş yapın.');
 const role=await db.from('admin_access').select('role').eq('user_id',user.id).maybeSingle();
 if(role.error||!['owner','admin'].includes(role.data?.role))throw Error('Yönetici yetkisi gerekiyor.');
}
function render(p){
 const form=make('form');form.append(make('h2',p.layout+' · '+p.title),make('p',p.active?'Satışta':'Satışa kapalı'));
 const fields={};
 function field(key,label,type,min,max){const l=make('label',label),i=make('input');i.type=type;i.required=true;i.value=p[key];if(min!=null)i.min=min;if(max!=null)i.max=max;if(type==='number')i.step=key==='discount_percent'?'0.01':'1';if(key==='title')i.maxLength=100;fields[key]=i;l.append(i);form.append(l);}
 field('title','Paket adı','text');field('tulle_count','Tül adedi','number',0,50);field('shade_count','Güneşlik adedi','number',0,50);field('drape_count','Fon adedi','number',0,50);field('discount_percent','Paket indirimi (%)','number',0,99.99);
 const rec=make('label','Önerilen paket '),check=make('input');check.type='checkbox';check.checked=p.recommended;rec.append(check);form.append(rec);
 const save=make('button','Değişiklikleri Kaydet');save.type='submit';
 const preview=make('a','Yönetici önizlemesi');preview.href='daire-paketleri.html?onizleme=1&paket='+encodeURIComponent(p.id);form.append(save,preview);
 form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await authorize();const payload={title:fields.title.value.trim(),tulle_count:Number(fields.tulle_count.value),shade_count:Number(fields.shade_count.value),drape_count:Number(fields.drape_count.value),discount_percent:Number(fields.discount_percent.value),recommended:check.checked};
 const counts=[payload.tulle_count,payload.shade_count,payload.drape_count];if(!payload.title||counts.some(v=>!Number.isInteger(v)||v<0)||counts.reduce((a,b)=>a+b,0)<1||counts.reduce((a,b)=>a+b,0)>50||!Number.isFinite(payload.discount_percent)||payload.discount_percent<0||payload.discount_percent>=100)throw Error('Paket içeriğini kontrol edin.');
 const {error}=await db.from('shop_apartment_packages').update(payload).eq('id',p.id).select('id').single();if(error)throw Error('Paket kaydedilemedi.');status.textContent=p.layout+' paketi güncellendi.';form.querySelector('h2').textContent=p.layout+' · '+payload.title;
 }catch(e){status.textContent=e.message;}finally{save.disabled=false;}};
 root.append(form);
}
async function start(){await authorize();const {data,error}=await db.from('shop_apartment_packages').select('*').order('display_order');if(error)throw Error('Paketler yüklenemedi.');root.replaceChildren();data.forEach(render);status.textContent=data.length+' paket listelendi.';}
start().catch(e=>status.textContent=e.message);