(()=>{'use strict';
const api='https://rwylhxrtggsicieuyjrm.supabase.co',key='sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA',sb=window.supabase?.createClient(api,key);
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','"':'&quot;'}[c]));
let role='',org=''; 
let currentFilter='pending',cachedRequests=[],openRequests=new Set();
const statusNames={pending:'Onay Bekliyor',approved:'Onaylandı',rejected:'Reddedildi'};
const methodNames={cash:'Nakit',card:'Kart',transfer:'Havale / EFT',bank_transfer:'Havale / EFT',credit_card:'Kredi Kartı'};
const directionNames={income:'Tahsilat',expense:'Harcama'};
const money=n=>n==null||n===''?'—':new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(Number(n));
const dateLabel=d=>d?new Date(d).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'}):'—';
const display=v=>v==null||v===''?'—':String(v);
const htmlEsc=v=>display(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function make(tag,txt,cls){const el=document.createElement(tag);if(txt!=null)el.textContent=txt;if(cls)el.className=cls;return el}
function renderRequests(requests){
 cachedRequests=requests;
 const root=$('cash-approval-list');root.replaceChildren();
 const summary=make('div',null,'review-metrics');
 for(const [key,title] of [['pending','Bekleyen Onay'],['approved','Onaylanan'],['rejected','Reddedilen'],['all','Toplam Talep']]){
  const count=key==='all'?requests.length:requests.filter(x=>x.status===key).length;
  const b=make('button',null,'review-metric '+key);b.type='button';b.setAttribute('aria-pressed',String(currentFilter===key));b.append(make('span',title),make('strong',count+' İşlem'));b.onclick=()=>{currentFilter=key;renderRequests(cachedRequests)};summary.append(b);
 }
 root.append(summary);
 const list=make('div',null,'review-list');root.append(list);
 const header=make('div',null,'review-row review-header');for(const label of ['Tarih / Saat','Personel','İşlem Türü','Tutar','Açıklama','Durum','Detay'])header.append(make('div',label));list.append(header);
 const visible=requests.filter(x=>currentFilter==='all'||x.status===currentFilter).sort((a,b)=>(a.status==='pending'?0:1)-(b.status==='pending'?0:1)||String(b.created_at).localeCompare(String(a.created_at)));
 if(!visible.length)list.append(make('p','Bu grupta kayıt bulunmuyor.','review-empty'));
 for(const x of visible){
  const old=x.before_data||{},now=x.proposed_data||{},amount=x.source==='initial'?old.paid_amount:old.amount;
  const type=x.source==='cash'?(directionNames[now.direction||old.direction]||'Kasa Hareketi'):x.source==='initial'?'Başlangıç Tahsilatı':'Tahsilat';
  const fields=[['Tutar',money(amount),money(now.amount)],['Ödeme Yöntemi',methodNames[old.method||old.payment_method]||display(old.method||old.payment_method),methodNames[now.method]||display(now.method)]];
  if(x.source==='cash')fields.push(['İşlem Türü',directionNames[old.direction]||display(old.direction),directionNames[now.direction]||display(now.direction)]);
  fields.push(['Açıklama',display(old.description||old.note),display(now.description)]);
  if(old.movement_at||now.movement_at)fields.push(['İşlem Tarihi',dateLabel(old.movement_at),dateLabel(now.movement_at)]);
  if(old.counterparty||now.counterparty)fields.push(['Firma / Kişi',display(old.counterparty),display(now.counterparty)]);
  const article=make('article',null,'review-entry'),row=make('div',null,'review-row');
  for(const value of [dateLabel(x.created_at),display(x.created_by),type,money(amount)+(money(amount)===money(now.amount)?'':' → '+money(now.amount)),display(now.description)])row.append(make('div',value));
  const stat=make('div');stat.append(make('span',statusNames[x.status]||'Bilinmiyor','review-status '+x.status));row.append(stat);
  const toggle=make('button',openRequests.has(x.id)?'⌃':'⌄','review-toggle');toggle.type='button';toggle.setAttribute('aria-label','Talep detayını aç veya kapat');toggle.setAttribute('aria-expanded',String(openRequests.has(x.id)));row.append(toggle);article.append(row);
  const details=make('div',null,'review-detail');details.hidden=!openRequests.has(x.id);
  const compare=make('div',null,'review-compare');compare.append(make('h3','Değişiklik Detayı'));const grid=make('div',null,'review-compare-grid');for(const title of ['Alan','Önceki Değer','Yeni Değer'])grid.append(make('strong',title,'review-grid-head'));
  for(const [label,before,after] of fields){grid.append(make('div',label),make('div',before,before!==after?'review-old':''),make('div',after,before!==after?'review-new':''))}compare.append(grid);details.append(compare);
  const meta=make('div',null,'review-meta');meta.append(make('h3','İşlem Bilgileri'),make('p','Talep Tarihi: '+dateLabel(x.created_at)),make('p','Talep Eden: '+display(x.created_by)),make('p','Durum: '+(statusNames[x.status]||'Bilinmiyor')));
  if(x.review_note)meta.append(make('p','Yönetici Notu: '+x.review_note));
  if(x.status==='pending'&&['owner','manager'].includes(role)){const controls=make('div',null,'review-controls');const yes=make('button','✓ Onayla','primary'),no=make('button','✕ Reddet','review-reject');yes.type=no.type='button';yes.dataset.cashApprove=x.id;no.dataset.cashReject=x.id;controls.append(yes,no);meta.append(controls)}
  details.append(meta);article.append(details);list.append(article);
  toggle.onclick=()=>{details.hidden=!details.hidden;if(details.hidden)openRequests.delete(x.id);else openRequests.add(x.id);toggle.textContent=details.hidden?'⌄':'⌃';toggle.setAttribute('aria-expanded',String(!details.hidden))};
 }
}

window.loadApprovalRequests=async function(){
 const nextOrg=$('org').value;if(org!==nextOrg){openRequests.clear();currentFilter='pending';}org=nextOrg;
 const user=(await sb.auth.getUser()).data.user;
 if(!user)return [];
 const {data:member,error:memberError}=await sb.from('erp_members').select('role').eq('user_id',user.id).eq('organization_id',org).maybeSingle();
 if(memberError)throw memberError;
 role=member?.role||'staff';
 const {data,error}=await sb.rpc('erp_list_cash_edit_requests',{p_org:org});
 if(error)throw error;
 const requests=Array.isArray(data)?data:[];
 const pending=requests.filter(x=>x.status==='pending');
 $('cash-approval-count').textContent=pending.length;
 $('cash-approvals').hidden=!['owner','manager'].includes(role);
 renderRequests(requests);
 return requests;
};
$('cash-approval-list')?.addEventListener('click',async e=>{
 const yes=e.target.closest('[data-cash-approve]'),no=e.target.closest('[data-cash-reject]');
 if(!yes&&!no||!['owner','manager'].includes(role))return;
 const approve=!!yes,id=(yes||no).dataset[approve?'cashApprove':'cashReject'];
 const note=prompt(approve?'Onay notu (isteğe bağlı)':'Reddetme gerekçesi','');
 if(note===null||!approve&&!note.trim())return;
 if(!confirm(approve?'Bu talep onaylanınca kasa kaydı değişecek. Onaylıyor musunuz?':'Bu değişiklik talebini reddetmek istiyor musunuz?'))return;
 const {error}=await sb.rpc('erp_review_cash_edit_request',{p_org:org,p_request:id,p_approve:approve,p_note:note.trim()});
 if(error){alert('İşlem başarısız: '+error.message);return;}
 location.reload();
});
$('reload-approvals')?.addEventListener('click',()=>window.loadApprovalRequests().catch(e=>alert(e.message)));
})();