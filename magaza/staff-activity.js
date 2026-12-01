(()=>{'use strict';
const API='https://rwylhxrtggsicieuyjrm.supabase.co',KEY='sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA',sb=window.supabase?.createClient(API,KEY),$=id=>document.getElementById(id);
const labels={order_number:'Sipariş No',quote_number:'Teklif No',customer_name:'Müşteri',status:'Durum',total_amount:'Toplam Tutar',paid_amount:'Ödenen',subtotal_amount:'Ara Toplam',discount_percent:'İskonto %',discount_amount:'İskonto Tutarı',payment_method:'Ödeme Yöntemi',method:'Ödeme Yöntemi',amount:'Tutar',direction:'Yön',description:'Açıklama',counterparty:'İlgili Kişi',product_name:'Ürün',category:'Kategori',unit_price:'Birim Fiyat',quantity:'Adet',width_cm:'En',height_cm:'Boy',order_id:'Sipariş Referansı',branch_id:'Şube Referansı',printed_at:'Etiket Yazdırma',arrived_at:'Mağazaya Geliş',barcode_printed_at:'Barkod Baskısı',rejection_reason:'Ret Nedeni',cancellation_reason:'İptal Nedeni',appointment_type:'Randevu Türü',appointment_date:'Randevu Tarihi',appointment_time:'Randevu Saati',active:'Aktif',deleted_at:'Arşivlenme',menu_key:'Menü',can_view:'Görme Yetkisi',can_edit:'Düzenleme Yetkisi',name:'Ürün Adı'};
let org='',all=[],offset=0,loading=false,exhausted=false;
const dateText=v=>new Date(v).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'});
const csvValue=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
Object.assign(labels,{note:'Not',production_note:'Üretim Notu',customer_note:'Müşteri Notu',delivery_date:'Teslim Tarihi',order_type:'Sipariş Türü',waiting_reason:'Bekleme Nedeni',barcode:'Barkod',customer_phone:'Telefon',phone:'Telefon',address:'Adres',role:'Yetki',valid_until:'Geçerlilik Tarihi',cash_type:'Kasa Türü',created_at:'Oluşturulma Tarihi',updated_at:'Güncellenme Tarihi'});
const translations={status:{new:'Yeni',processing:'İşlemde',waiting:'Beklemede',workshop:'Atölyede',ready:'Mağazada Teslime Hazır',partial_ready:'Kısmi Hazır',delivered:'Teslim Edildi',cancelled:'İptal Edildi',voided:'İptal Edildi',draft:'Taslak',approved:'Onaylandı',rejected:'Onaylanmadı',pending:'Onay Bekliyor',completed:'Tamamlandı',scheduled:'Planlandı',archived:'Arşivlendi',active:'Aktif'},payment_method:{cash:'Nakit',card:'Kredi Kartı',credit_card:'Kredi Kartı',bank:'Banka Transferi',transfer:'Havale / EFT',bank_transfer:'Havale / EFT',eft:'Havale / EFT',other:'Diğer',mixed:'Karma',pos:'POS'},direction:{income:'Gelir',expense:'Harcama',in:'Giriş',out:'Çıkış',credit:'Alacak',debit:'Borç'},role:{owner:'İşletme Sahibi',manager:'Yönetici',staff:'Personel'},order_type:{new:'Yeni Sipariş',repair:'Tamir',service:'Servis'},appointment_type:{installation:'Montaj',measurement:'Ölçü',repair:'Tamir'}};
translations.method=translations.payment_method;
const fieldLabel=k=>labels[k]||'Diğer kayıt bilgisi ('+k+')';
const fmt=(v,k)=>{if(v==null||v==='')return '—';if(typeof v==='boolean')return v?'Evet':'Hayır';if(translations[k]&&Object.prototype.hasOwnProperty.call(translations[k],v))return translations[k][v];if(k==='width_cm'||k==='height_cm')return String(v)+' cm';if(/_date$|^valid_until$/.test(k)&&/^\d{4}-\d{2}-\d{2}$/.test(String(v)))return String(v).split('-').reverse().join('.');if(/_at$/.test(k)&&!isNaN(Date.parse(v)))return dateText(v);if(k==='appointment_time')return String(v).slice(0,5);if(/amount|price/.test(k)&&Number.isFinite(Number(v)))return new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(Number(v));return typeof v==='object'?JSON.stringify(v):String(v)};
const make=(tag,text,cls)=>{const el=document.createElement(tag);el.textContent=text==null?'—':String(text);if(cls)el.className=cls;return el};
function status(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error)}
function filters(){const f=$('from').value,t=$('to').value,s=$('search').value.trim().toLocaleLowerCase('tr-TR');return all.filter(row=>(!$('branch').value||row.branch_id===$('branch').value)&&(!$('actor').value||row.actor_id===$('actor').value)&&(!$('kind').value||row.source_table===$('kind'))&&(!f||row.created_at.slice(0,10)>=f)&&(!t||row.created_at.slice(0,10)<=t)&&(!s||[row.title,row.actor_name,row.branch_name,JSON.stringify(row.details)].join(' ').toLocaleLowerCase('tr-TR').includes(s)))}
function selectItems(id,list,getValue,getLabel){const el=$(id),prev=el.value;el.replaceChildren(new Option(id==='branch'?'Tüm şubeler':'Tüm personel',''));for(const row of list)el.append(new Option(getLabel(row),getValue(row)));el.value=[...el.options].some(x=>x.value===prev)?prev:''}
function render(){
 const branches=[...new Map(all.filter(x=>x.branch_id).map(x=>[x.branch_id,x])).values()];
 const actors=[...new Map(all.filter(x=>x.actor_id).map(x=>[x.actor_id,x])).values()];
 selectItems('branch',branches,x=>x.branch_id,x=>x.branch_name);selectItems('actor',actors,x=>x.actor_id,x=>x.actor_name);
 const rows=filters();$('rows').replaceChildren();
 for(const row of rows){
  const tr=document.createElement('tr');tr.append(make('td',dateText(row.created_at)),make('td',row.actor_name),make('td',row.branch_name));
  const tag=make('span',row.title,'tag '+(row.action==='delete'?'delete':row.action==='update'?'update':'')),td=document.createElement('td');td.append(tag);tr.append(td);
  const entries=Object.entries(row.details||{}).filter(([k])=>!['order_id','branch_id'].includes(k));
  const info=entries.map(([key,val])=>{const change=val&&typeof val==='object'&&('old' in val||'new' in val);return {key,old:change?fmt(val.old,key):'—',next:change?fmt(val.new,key):fmt(val,key),change}});
  const main=info.find(x=>x.key==='status')||info.find(x=>x.key==='amount'||x.key==='paid_amount')||info[0];
  const summary=main?fieldLabel(main.key)+': '+(main.change?main.old+' → ':'')+main.next+(info.length>1?' · +'+(info.length-1)+' bilgi':''):'Kayıt ayrıntısı bulunmuyor.';
  tr.append(make('td',summary,'summary-text'));
  const record=info.find(x=>x.key==='order_number'||x.key==='quote_number');tr.append(make('td',record?record.next:'—'));
  const cell=document.createElement('td'),toggle=make('button','⌄','expand');toggle.type='button';toggle.setAttribute('aria-label','İşlem detayını göster');toggle.setAttribute('aria-expanded','false');cell.append(toggle);tr.append(cell);
  if(row.source_table==='erp_appointments')tag.classList.add('appointment');
  const detail=document.createElement('tr');detail.className='detail-row';detail.hidden=true;const dc=document.createElement('td');dc.colSpan=7;const card=make('div','','detail-card');card.append(make('h3','Durum Detayı · '+row.title));const grid=make('div','','detail-grid');for(const title of ['Değişen Bilgi','Önceki Bilgi','Güncel Bilgi'])grid.append(make('strong',title,'head'));for(const item of info){grid.append(make('div',fieldLabel(item.key)),make('div',item.old,'old'),make('div',item.next,'new'))}if(info.length)card.append(grid);else card.append(make('p','Bu işlem için ek ayrıntı kaydedilmemiş.'));dc.append(card);detail.append(dc);
  toggle.onclick=()=>{detail.hidden=!detail.hidden;toggle.textContent=detail.hidden?'⌄':'⌃';toggle.setAttribute('aria-expanded',String(!detail.hidden));toggle.setAttribute('aria-label',detail.hidden?'İşlem detayını göster':'İşlem detayını gizle')};$('rows').append(tr,detail);
 }
 $('total').textContent=rows.length;$('kinds').textContent=new Set(rows.map(x=>x.source_table)).size;$('actors').textContent=new Set(rows.map(x=>x.actor_id).filter(Boolean)).size;
 if(!rows.length)$('rows').append(make('tr',''));if(!rows.length){const td=make('td','Bu filtrelerle eşleşen hareket bulunamadı.','muted');td.colSpan=7;$('rows').lastChild.append(td)}
 $('today').textContent=rows.filter(x=>new Date(x.created_at).toLocaleDateString('sv-SE',{timeZone:'Europe/Istanbul'})===new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Istanbul'})).length;
 $('more').disabled=loading||exhausted;
}
async function load(more=false){
 if(loading)return;loading=true;$('more').disabled=true;
 if(!more){all=[];offset=0;exhausted=false}
 status('Hareket kayıtları yükleniyor…');
 const {data,error}=await sb.rpc('erp_staff_activity_list',{p_org:org,p_limit:300,p_offset:offset});
 loading=false;if(error){status('Kayıtlar açılamadı: '+error.message,true);render();return}
 const chunk=data||[];all=all.concat(chunk);offset+=chunk.length;exhausted=chunk.length<300;
 status(all.length+' kayıt yüklendi'+(exhausted?'':'. Daha eski kayıtları getirebilirsiniz.'));
 render();
}
async function init(){
 if(!sb){status('Bağlantı kurulamadı.',true);return}
 const {data:{session},error}=await sb.auth.getSession();if(error||!session){status('Giriş yapmanız gerekiyor.',true);return}
 const {data:members,error:memberError}=await sb.from('erp_members').select('organization_id,role').eq('user_id',session.user.id);
 if(memberError){status('Yetkiler okunamadı.',true);return}
 const requested=new URLSearchParams(location.search).get('org');
 const membership=(members||[]).find(x=>x.organization_id===requested)||(members||[])[0];
 if(!membership||!['owner','manager'].includes(membership.role)){status('Bu bölüm yalnızca yönetici hesabına açıktır.',true);$('refresh').disabled=true;return}
 org=membership.organization_id;
 await load();
}
for(const id of ['branch','actor','kind','from','to','search'])$(id).addEventListener('input',render);
$('clear').addEventListener('click',()=>{for(const id of ['branch','actor','kind','from','to','search'])$(id).value='';render()});
$('refresh').addEventListener('click',()=>load());
$('more').addEventListener('click',()=>load(true));
$('export').addEventListener('click',()=>{const records=filters(),matrix=[['Tarih','Personel','Şube','İşlem','Detaylar'],...records.map(x=>[dateText(x.created_at),x.actor_name,x.branch_name,x.title,Object.entries(x.details||{}).map(([k,v])=>fieldLabel(k)+': '+(v&&typeof v==='object'&&('old' in v||'new' in v)?fmt(v.old,k)+' → '+fmt(v.new,k):fmt(v,k))).join(' | ')])];const blob=new Blob(['\ufeff'+matrix.map(r=>r.map(csvValue).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='konak-erp-personel-hareketleri.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),500)});
init();
})();