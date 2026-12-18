import {describeMeasurement, describeSelections} from './supabase/functions/perde-iyzico-live-start/item-details.mjs?v=package-checkout-20261218';
import {productionStage, orderStatusLabel, stages, stageLabels as labels} from './order-status.mjs';
(()=>{'use strict';
const sb=window.supabase?.createClient('https://rwylhxrtggsicieuyjrm.supabase.co','sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA');
const $=id=>document.getElementById(id);
let orders=[],items=[],progress=[],selected=null,query='',statusFilter='all',group='approved',loading=false,initialized=false;
const money=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(Number(n)||0);
const date=v=>v?new Date(v).toLocaleDateString('tr-TR'):'—';
const h=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=String(text);return e};
const prog=o=>progress.find(p=>p.order_id===o.id);
const step=o=>productionStage(o.status,prog(o)?.stage);
const own=o=>items.filter(i=>i.order_id===o.id);
const no=o=>'PK-'+o.id.slice(0,8).toUpperCase();
const allowed=o=>step(o)!==null;
const approvedStatuses=['paid','processing','shipped','completed'];
const groupNames={
 approved:'Ödemesi Onaylanan Siparişler',
 unconfirmed:'Ödemesi Onaylanmayan Siparişler',
 closed:'İptal ve İade Geçmişi'
};
function orderGroup(o){
 if(approvedStatuses.includes(o.status))return 'approved';
 if(o.status==='refunded' || (o.status==='cancelled' && Number(o.card_paid_amount)>0))return 'closed';
 return 'unconfirmed';
}
function changeGroup(next){
 group=next;statusFilter='all';selected=null;
 render();
}
function groupControls(pool){
 document.querySelectorAll('[data-order-group]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.orderGroup===group)));
 $('od-list-title').textContent=groupNames[group];
 const choices=group==='approved' ? stages : [...new Set(pool.map(o=>o.status))].sort();
 const select=$('od-status');
 select.replaceChildren(new Option('Tüm Durumlar','all'),...choices.map((value,i)=>
   new Option(group==='approved'?labels[i]:orderStatusLabel(value),value)));
 if(!choices.includes(statusFilter))statusFilter='all';
 select.value=statusFilter;
 $('od-print-all').hidden=group!=='approved';
}
const orderName=o=>own(o).map(i=>i.product_title).join(' • ')||'Ürün bilgisi bulunamadı';
function summary(){const target=$('od-summary');if(!target)return;target.replaceChildren();for(const [name,test] of [['Yeni Siparişler',o=>o.status==='paid'&&step(o)==='received'],['Üretimde',o=>['preparing','production'].includes(step(o))&&allowed(o)],['Kargoya Hazır',o=>step(o)==='ready'],['Teslim Edilen',o=>step(o)==='delivered']]){const c=h('div','od-stat');c.append(h('span','',name),h('strong','',orders.filter(test).length+' sipariş'));target.append(c)}}
function miniStep(o){const wrap=h('div','od-steps');stages.forEach((s,i)=>{const x=h('i','od-step '+(i<stages.indexOf(step(o))?'passed':i===stages.indexOf(step(o))?'current':''));x.title=labels[i];wrap.append(x)});return wrap}
function orderCard(o){
 const stage=step(o), b=h('button','od-order'+(selected===o.id?' selected':''));
 b.type='button';
 const top=h('div','od-order-top');
 top.append(h('strong','',no(o)),h('span','od-chip'+(stage==='delivered'?' done':''),labels[stages.indexOf(stage)] ?? orderStatusLabel(o.status)));
 b.append(top,h('div','od-sub',orderName(o)),h('div','od-sub',date(o.created_at)+' · '+money(o.total_amount)));
 if(stage)b.append(miniStep(o));
 b.onclick=()=>{if(!$('view-production').hidden){document.querySelector('[data-section="orders"]')?.click();changeGroup('approved')}selected=o.id;render()};
 return b;
}
function filtered(pool){return pool.filter(o=>(statusFilter==='all'||(step(o) ?? o.status)===statusFilter)&&(!query||[no(o),orderName(o),o.id].join(' ').toLocaleLowerCase('tr-TR').includes(query))).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))}
function timeline(o){const w=h('div','od-timeline'),index=stages.indexOf(step(o));labels.forEach((label,i)=>{const c=h('div',i<index?'passed':i===index?'current':'');c.append(h('i','',i<index?'✓':String(i+1)),h('span','',label));w.append(c)});return w}
function summaryField(title,lines){const div=h('div','od-field');div.append(h('b','',title));lines.forEach(t=>div.append(h('p','',t)));return div}
function measurement(item) {
 return describeMeasurement({...item.options, width_cm:item.width_cm, height_cm:item.height_cm}) || '—';
}
function detail(){const printButton=$('od-print-all');if(printButton)printButton.disabled=!orders.some(o=>o.id===selected&&allowed(o));const root=$('od-detail');if(!root)return;root.replaceChildren();const o=orders.find(z=>z.id===selected);if(!o){root.append(h('div','od-empty','Detaylarını görmek için listeden bir sipariş seçin.'));return}
const p=prog(o)||{},list=own(o);root.append(h('h3','',no(o)),h('p','od-sub','Sipariş: '+date(o.created_at)+' · '+money(o.total_amount)+' · '+orderStatusLabel(o.status)));
if(o.card_installments)root.append(h('p','od-sub',(o.card_installments===1?'Tek çekim':o.card_installments+' taksit')+' · Vade farkı: '+money(o.card_financing_fee)+' · Karttan tahsil edilen: '+money(o.card_paid_amount)));
const grid=h('div','od-detail-grid');grid.append(summaryField('Sipariş Sahibi',['Üye kimliği: '+o.customer_id,'Müşterinin hesabına bağlı sipariş']),summaryField('Ürünler',list.length?list.map(i=>i.product_title+' · '+i.quantity+' adet · '+measurement(i)):['Henüz ürün kalemi bulunmuyor']));root.append(grid);
for (const item of list) {
 const rows=[measurement(item)+' · '+item.quantity+' adet', describeSelections(item.options)].filter(Boolean);
 root.append(summaryField(item.product_title,rows));
}
if(o.customer_note)root.append(summaryField('Müşteri Notu',[o.customer_note]));
if(!allowed(o))return;
root.append(h('h3','', 'Üretim Aşaması'),timeline(o));
const field=(title,type,val)=>{const l=h('label','',title),e=h(type==='textarea'?'textarea':'input');if(type!=='textarea')e.type=type;e.value=val||'';l.append(e);return {l,e}};
const due=field('Termin tarihi','date',p.due_date);const note=field('Atölye notu','textarea',p.workshop_note);const tracking=field('Kargo takip numarası','text',p.tracking_no);root.append(due.l,note.l,tracking.l);
const bar=h('div','od-actions'),print=h('button','od-button primary','▣ A5 Yazdır (2 Sayfa)'),save=h('button','od-button','Bilgileri Kaydet'),advance=h('button','od-button primary','Sonraki Aşamaya Geç →');
for(const b of [print,save,advance])b.type='button';
print.onclick=()=>printOrder(o);save.onclick=()=>update(o,step(o),due.e.value,note.e.value,tracking.e.value);
advance.disabled=stages.indexOf(step(o))===6;advance.onclick=()=>{const ix=stages.indexOf(step(o));if(ix<6&&confirm(no(o)+' siparişi “'+labels[ix+1]+'” aşamasına ilerletilsin mi?'))update(o,stages[ix+1],due.e.value,note.e.value,tracking.e.value)};
bar.append(print,save,advance);root.append(bar,h('p','od-message','Müşteri bu aşamayı yalnızca kendi üyelik hesabında görebilir.'))
}
async function update(o,stage,due,note,tracking){const actions=$('od-detail').querySelectorAll('button');actions.forEach(b=>b.disabled=true);const {data,error}=await sb.rpc('shop_set_order_progress',{p_order_id:o.id,p_stage:stage,p_due_date:due||null,p_workshop_note:note,p_tracking_no:tracking});if(error){alert('Kaydedilemedi: '+error.message);actions.forEach(b=>b.disabled=false);return}progress=progress.filter(x=>x.order_id!==o.id).concat(data);await load(true)}
function printOrder(o){
 if(!allowed(o))return;
 const list=own(o),p=prog(o)||{};
 const packageOrder=list.some(i=>i.options?.apartment_package_id);
 const orderedList=packageOrder?[...list].sort((a,b)=>String(a.options?.apartment_room||'').localeCompare(String(b.options?.apartment_room||''),'tr')):list;
 const chunks=packageOrder?Array.from({length:Math.max(1,Math.ceil(orderedList.length/4))},(_,i)=>orderedList.slice(i*4,i*4+4)):[orderedList];
 const workshopPages=[],customerPages=[];
 let root=document.getElementById('od-print-sheet');
 if(!root){root=h('div','od-print');root.id='od-print-sheet';document.body.append(root)}
 root.replaceChildren();
 const line=(label,value,cls='')=>{const row=h('div','od-print-field '+cls);row.append(h('span','od-print-label',label),h('strong','od-print-value',value==null||value===''?'—':String(value)));return row};
 const section=(title)=>{const wrap=h('section','od-print-section');wrap.append(h('h3','',title));return wrap};
 const title=(caption,sub)=>{const head=h('header','od-print-header');const brand=h('div','od-print-brand','PERDE KONAĞI');const t=h('div','od-print-document');t.append(h('strong','',caption),h('small','',sub));head.append(brand,t);return head};
 const table=(customer,chunk)=>{const t=h('table','od-print-table');const thead=h('thead'),tr=h('tr');['Ürün','Ölçü veya metre','Adet',customer?'Ürün Seçenekleri':'Mekanizma / Seçenekler'].forEach(x=>tr.append(h('th','',x)));thead.append(tr);t.append(thead);const tbody=h('tbody');
  chunk.forEach(i=>{const row=h('tr');[i.product_title,measurement(i),i.quantity,describeSelections(i.options) || '—'].forEach(x=>row.append(h('td','',x)));tbody.append(row)});
  t.append(tbody);return t};
 const stageLabel=labels[stages.indexOf(step(o))]||'Sipariş Alındı';
 for(const [pageIndex,chunk] of chunks.entries()){
 // Internal workshop production sheet
 const workshop=h('article','od-print-page od-print-workshop');
 workshop.append(title('ÜRETİM FİŞİ','ATÖLYE KOPYASI · A5 YATAY'));
 const meta=h('div','od-print-meta');
 const orderBox=section('SİPARİŞ BİLGİLERİ');orderBox.append(line('Sipariş No',no(o)),line('Tarih',date(o.created_at)),line('Üretim Aşaması',stageLabel));
 const dueBox=section('ÜRETİM / TERMİN');dueBox.append(line('Termin',p.due_date?date(p.due_date):'—'),line('Sipariş Kalemi',list.length+' çeşit'),line('Toplam Adet',list.reduce((n,i)=>n+Number(i.quantity||0),0)));
 meta.append(orderBox,dueBox);workshop.append(meta);
 const products=section('ÜRETİLECEK ÜRÜNLER');products.append(table(false,chunk));workshop.append(products);
 const notes=section('ÜRETİM NOTLARI');notes.append(line('Müşteri Notu',o.customer_note||'—'),line('Atölye Notu',p.workshop_note||'—'));workshop.append(notes);
 const checks=section('ÜRETİM KONTROL LİSTESİ');const checkrow=h('div','od-print-checks');['Kesim','Dikim / Montaj','Kalite Kontrol','Paketleme'].forEach(label=>{const item=h('span','od-print-check');item.append(h('i',''),document.createTextNode(label));checkrow.append(item)});checks.append(checkrow);workshop.append(checks);
 const foot=h('div','od-print-signatures');foot.append(line('Hazırlayan','________________________'),line('Kontrol Eden','________________________'));workshop.append(foot);
 workshop.append(h('div','od-print-footer',(pageIndex+1)+' / '+(chunks.length*2)+' · ATÖLYEDE KALACAKTIR'));
 // Page 2: customer-facing packing information, without workshop internals or account identifiers
 const customer=h('article','od-print-page od-print-customer');
 customer.append(title('SİPARİŞ BİLGİ FİŞİ','PAKET İÇERİSİNE KONULACAK · A5 YATAY'));
 const greeting=h('section','od-print-greeting');greeting.append(h('h2','','Siparişiniz için teşekkür ederiz!'),h('p','','Perde Konağı olarak ürününüzü ölçülerinize özel hazırladık. Ürün bilgilerinizi aşağıda kontrol edebilirsiniz.'));customer.append(greeting);
 const cmeta=h('div','od-print-meta');
 const corder=section('SİPARİŞ BİLGİLERİ');corder.append(line('Sipariş No',no(o)),line('Sipariş Tarihi',date(o.created_at)));
 const cinfo=section('ÜRÜN BİLGİSİ');cinfo.append(line('Ürün Çeşidi',list.length),line('Toplam Ürün Adedi',list.reduce((n,i)=>n+Number(i.quantity||0),0)));
 cmeta.append(corder,cinfo);customer.append(cmeta);
 const ordered=section('PAKET İÇERİĞİ VE ÖLÇÜLER');ordered.append(table(true,chunk));customer.append(ordered);
 const guidance=section('ÜRÜNÜNÜZÜ TESLİM ALDIĞINIZDA');
 const instructions=h('div','od-print-instructions');
 ['Paketinizi ve ürününüzü teslim sırasında kontrol ediniz.','Montajdan önce ürün ölçülerini ve mekanizma seçeneklerini kontrol ediniz.','Destek için perdekonagi.com üzerinden bizimle iletişime geçebilirsiniz.'].forEach(x=>instructions.append(h('p','',x)));
 guidance.append(instructions);customer.append(guidance);
 customer.append(h('p','od-print-thanks','Güzel günlerde kullanmanız dileğiyle.  ·  PERDE KONAĞI'));
 customer.append(h('div','od-print-footer',(chunks.length+pageIndex+1)+' / '+(chunks.length*2)+' · MÜŞTERİ BİLGİLENDİRME FİŞİ'));
 workshopPages.push(workshop);customerPages.push(customer);
 }
 root.append(...workshopPages,...customerPages);
 window.print();
}
function render(){summary();const list=$('od-list');if(list){
 const pool=orders.filter(o=>orderGroup(o)===group);
 groupControls(pool);
 const data=filtered(pool);
 if(!data.some(o=>o.id===selected))selected=data[0]?.id||null;
 list.replaceChildren();
 if(!data.length)list.append(h('div','od-empty',pool.length?'Filtreye uygun sipariş yok.':'Bu bölümde sipariş yok.'));
 else data.forEach(o=>list.append(orderCard(o)));
}detail();const board=$('od-board');if(board){board.replaceChildren();[['Hazırlanıyor',['received','measure_approved','preparing']],['Üretimde',['production']],['Kargoya Hazır',['ready']],['Tamamlandı',['shipped','delivered']]].forEach(([name,s])=>{const col=h('div','od-column');const pool=orders.filter(o=>allowed(o)&&s.includes(step(o)));col.append(h('h3','',name+' · '+pool.length));pool.forEach(o=>col.append(orderCard(o)));board.append(col)})}}
async function load(silent=false){if(loading||!sb)return;loading=true;try{const {data:{user}}=await sb.auth.getUser();if(!user)return;const access=await sb.from('admin_access').select('role').eq('user_id',user.id).maybeSingle();if(!['owner','admin','staff'].includes(access.data?.role))return;
const orderQuery=()=>sb.from('shop_orders').select('id,customer_id,status,total_amount,card_installments,card_paid_amount,card_financing_fee,customer_note,created_at').order('created_at',{ascending:false}).limit(500);
const res=await Promise.all([orderQuery().in('status',approvedStatuses),orderQuery().not('status','in','('+approvedStatuses.join(',')+')'),sb.from('shop_order_items').select('order_id,product_title,width_cm,height_cm,quantity,options,unit_price,line_total').limit(1000),sb.from('shop_order_progress').select('*').limit(500)]);
for(const x of res)if(x.error)throw x.error;const [approved,other,lineItems,stagesByOrder]=res.map(x=>x.data||[]);const approvedIds=new Set(approved.map(o=>o.id));orders=[...approved,...other.filter(o=>!approvedIds.has(o.id))];items=lineItems;progress=stagesByOrder;render();}catch(e){if(!silent)alert('Sipariş verileri yüklenemedi: '+e.message)}finally{loading=false}}
function init(){if(initialized)return;initialized=true;document.querySelectorAll('[data-order-group]').forEach(button=>button.addEventListener('click',()=>changeGroup(button.dataset.orderGroup)));const q=$('od-search'),f=$('od-status');if(q)q.oninput=e=>{query=e.target.value.toLocaleLowerCase('tr-TR');render()};if(f)f.onchange=e=>{statusFilter=e.target.value;render()};$('od-refresh')?.addEventListener('click',()=>load());$('od-print-all')?.addEventListener('click',()=>{const o=orders.find(x=>x.id===selected);if(o)printOrder(o);else alert('Yazdırılacak bir sipariş seçin.')});load()}
document.addEventListener('click',e=>{if(e.target.closest('[data-section="orders"],[data-section="production"],[data-goto="orders"]'))setTimeout(()=>{init();load(true)},30)});
window.addEventListener('hashchange',()=>{if(['#orders','#production'].includes(location.hash)){init();load(true)}});
sb?.auth.onAuthStateChange((event,session)=>{if(session?.user&&['SIGNED_IN','INITIAL_SESSION'].includes(event))setTimeout(()=>{if(['#orders','#production'].includes(location.hash))init()},50)});
if(['#orders','#production'].includes(location.hash))setTimeout(init,350);
})();
