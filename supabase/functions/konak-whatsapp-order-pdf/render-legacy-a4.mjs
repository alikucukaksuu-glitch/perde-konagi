// Legacy A4 source blob: f4d5fc5d6df89ec36b60b31a5265d87a20401c6b; CSS source blob: d0f8bb439355e72807ce076e32c621343bcf8159
// Staged legacy-layout renderer; no network, filesystem, credentials or sending.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const categories=new Set(['TÜL PERDE','FON PERDE','GÜNEŞLİK','STOR PERDE','PLİSE PERDE','AHŞAP JALUZİ','AKSESUAR']);
const fmt=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(Number(n)||0);
const date=s=>s?new Intl.DateTimeFormat('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'numeric',year:'numeric'}).format(new Date(s.length===10?s+'T12:00:00+03:00':s)):'—';
class Node {
 constructor(tag,cls='',value){this.tag=tag;this.cls=cls;this.value=value;this.children=[];this.style={};}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;this.value=undefined;}
 html(){const style=this.style.gridTemplateColumns?' style="grid-template-columns:'+esc(this.style.gridTemplateColumns)+'"':'';return '<'+this.tag+(this.cls?' class="'+esc(this.cls)+'"':'')+style+'>'+esc(this.value)+this.children.map(n=>n.html()).join('')+'</'+this.tag+'>';}
}
const el=(tag,cls,text)=>new Node(tag,cls,text);
const txt=(parent,tag,cls,text)=>{const n=el(tag,cls,text);parent.append(n);return n};
const pair=(parent,key,val)=>{txt(parent,'dt','',key);txt(parent,'dd','',val||'—')};
// Only explicit customer-facing fields, not raw production notes.
function parseProductionInfo(meta){const m=meta||{};return {pile:m.pile||'',field:label=>({'Kanat Tipi':m.wing_type,'Kanat Ölçüsü':m.wing_size}[label]||'')}}
function validate(s){
 if(s?.schema_version!==2||!s.company?.name||!s.branch?.id||!Array.isArray(s.branches)||s.branches.length<1||s.branches.length>20||s.branches.filter(b=>b.id===s.branch.id).length!==1||!s.customer_name||!/^90\d{10}$/.test(s.contact)||!/^\d+$/.test(s.order_number)||!Array.isArray(s.items)||s.items.length<1||s.items.length>500)throw Error('Invalid A4 snapshot');
 for(const key of ['subtotal','discount_percent','total','paid','remaining'])if(!/^[-+]?\d+(?:\.\d+)?$/.test(String(s.amounts?.[key]))||!Number.isFinite(Number(s.amounts[key]))||Math.abs(Number(s.amounts[key]))>1e12)throw Error('Invalid amount');
 for(const i of s.items){if(!categories.has(i.category)||i.quantity!==1||!i.name||!/^[-+]?\d+(?:\.\d+)?$/.test(String(i.unit_price))||!Number.isFinite(Number(i.unit_price))||Math.abs(Number(i.unit_price))>1e12)throw Error('Unsupported item; review rather than silently omit');}
}
export function renderLegacyA4(s,css){
 validate(s);
 if(typeof css!=='string'||css.length>100000||/(url\s*\(|@import|<\/style)/i.test(css))throw Error('Invalid trusted CSS');
 const page=new Node('div','page');
 const $=id=>{if(id!=='page')throw Error('Unexpected DOM target');return page};
 const document={body:{classList:{add:()=>{}}}};
 const order={order_number:s.order_number,customer_name:s.customer_name,customer_phone:s.contact,delivery_date:s.delivery_date,created_at:s.order_date,branch_id:s.branch.id,customer_note:s.customer_note,subtotal_amount:s.amounts.subtotal,total_amount:s.amounts.total,discount_percent:s.amounts.discount_percent,paid_amount:s.amounts.paid};
 // Remote logos are deliberately excluded until an approved local logo asset is configured.
 const company={name:s.company.name,email:s.company.email,instagram:s.company.instagram};
 const allBranches=s.branches;
 const items=s.items.map(i=>({category:i.category,product_name:i.name,width_cm:i.width_cm,height_cm:i.height_cm,unit_price:i.unit_price,production_note:{pile:i.pile,wing_type:i.wing_type,wing_size:i.wing_size}}));
function a4OrderItem(card,item,index){
 const product=el('article','a4-product'+(item?' is-filled':' is-empty'));
 if(!item)return product;
 const details=parseProductionInfo(item.production_note);
 txt(product,'strong','a4-product-name',(index+1)+'. '+item.product_name);
 const size=(item.width_cm??'—')+' × '+(item.height_cm??'—')+' cm';
 const specs=[
  ['Ölçü',size],['Adet','1'],...(item.category==='STOR PERDE'||item.category==='PLİSE PERDE'||item.category==='AHŞAP JALUZİ'?[]:[['Pile',details.pile||'—']]),...(item.category==='FON PERDE'?([['Kanat Tipi',details.field('Kanat Tipi')||'—'],['Kanat Ölçüsü',details.field('Kanat Ölçüsü')||'—']]):[]),['Tutar',fmt(item.unit_price)]
 ];
 for(const [key,value] of specs){
  const row=el('div','a4-product-detail');
  txt(row,'span','',key);
  txt(row,'b','',value);
  product.append(row);
 }
 card.append(product);
 return product;
}
function a4Category(page,category,limit){
 const all=items.filter(x=>x.category===category&&x.status!=='cancelled');
 const section=el('section','a4-category');
 const heading=el('div','a4-category-heading');
 txt(heading,'h2','',category);
 if(all.length)txt(heading,'span','',all.length+' ürün');
 section.append(heading);
 if(['STOR PERDE','PLİSE PERDE','AHŞAP JALUZİ','AKSESUAR'].includes(category)){
  const grid=el('div','a4-entry-lines');
  const count=Math.max(6,all.length);
  for(let i=0;i<count;i++){
   const line=el('div','a4-entry-line');
   const item=all[i];
   txt(line,'span','',(i+1)+'.');
   txt(line,'span','',item?item.product_name+' · '+(item.width_cm??'—')+' × '+(item.height_cm??'—')+' cm · '+fmt(item.unit_price):'');
   grid.append(line);
  }
  section.append(grid);
 }else{
  const grid=el('div','a4-product-grid');
  const cells=Math.max(limit,all.length);
  for(let i=0;i<cells;i++)a4OrderItem(grid,all[i],i);
  section.append(grid);
 }
 page.append(section);
}
function addA4(){
 const page=$('page');page.replaceChildren();
 document.body.classList.add('a4-mode');
 const header=el('header','a4-new-head');
 const brand=el('div','a4-new-brand');
 txt(brand,'h1','a4-brand-title',company.name);
 const branchCards=el('div','a4-branch-cards');
 const sorted=[...allBranches].sort((a,b)=>{const rank=x=>/GAZİOSMANPAŞA/i.test(x.name)?0:/SULTANGAZİ/i.test(x.name)?1:2;return rank(a)-rank(b)||a.name.localeCompare(b.name,'tr')});
 for(let i=0;i<sorted.length;i++){
  const item=sorted[i],selected=item.id===order.branch_id;
  const card=el('div','a4-branch'+(selected?' a4-branch-selected':''));
  txt(card,'strong','',(i+1)+'. ŞUBE · '+item.name);
  if(selected)txt(card,'span','a4-sale-tag','SATIŞ YAPILAN ŞUBE');
  if(item.address)txt(card,'p','',item.address);
  if(item.phone)txt(card,'p','','Tel: '+item.phone);
  if(company.email)txt(card,'p','',company.email);
  branchCards.append(card);
 }
 brand.append(branchCards);
 const social=el('div','a4-branch-social');
 txt(social,'span','','Web: perdekonagi.com');
 txt(social,'span','','Instagram: '+(String(company.instagram||'').trim()||'@perdekonagi'));
 brand.append(social);
 const customer=el('div','a4-new-customer');
 if(company.logo_url&&/^https:\/\//.test(company.logo_url)){
  const logo=el('img','a4-new-logo');logo.src=company.logo_url;logo.alt=company.name;customer.append(logo);
 }
 const dl=el('dl');
 pair(dl,'Sipariş No','#'+order.order_number);
 pair(dl,'Müşteri',order.customer_name);
 pair(dl,'Telefon',order.customer_phone);
 pair(dl,'Teslim Tarihi',date(order.delivery_date));
 if(order.created_at)pair(dl,'Sipariş Tarihi',date(order.created_at));
 customer.append(dl);
 header.append(brand,customer);
 page.append(header);
 a4Category(page,'TÜL PERDE',10);
 a4Category(page,'FON PERDE',5);
 a4Category(page,'GÜNEŞLİK',5);
 a4Category(page,'STOR PERDE',6);
 if(items.some(x=>x.category==='PLİSE PERDE'&&x.status!=='cancelled'))a4Category(page,'PLİSE PERDE',6);
 if(items.some(x=>x.category==='AHŞAP JALUZİ'&&x.status!=='cancelled'))a4Category(page,'AHŞAP JALUZİ',6);
 a4Category(page,'AKSESUAR',6);
 const note=el('div','a4-new-note');
 txt(note,'strong','','SİPARİŞ NOTU');
 txt(note,'p','',order.customer_note||'—');
 page.append(note);
 const subtotal=Number(order.subtotal_amount||0);
 const finalAmount=Number(order.total_amount||0);
 const storedPercent=Math.max(0,Number(order.discount_percent||0));
 const discount=Math.max(0,Math.round((subtotal-finalAmount)*100)/100);
 if(discount>0.005){
  // Reuse the proven A4 total cards so the discount row has identical styling
  // on screen, paper, PDF and WhatsApp exports; never leave raw unstyled lines.
  const discountCards=el('div','a4-new-totals a4-discount-cards');
  discountCards.style.gridTemplateColumns='repeat(2,minmax(0,1fr))';
  const effectivePercent=subtotal>0?discount/subtotal*100:0;
  const percentText=new Intl.NumberFormat('tr-TR',{maximumFractionDigits:2}).format(storedPercent>0?storedPercent:effectivePercent);
  for(const [name,value] of [
   ['İskonto Öncesi',fmt(subtotal)],
   ['İskonto (%'+percentText+')','− '+fmt(discount)]
  ]){
   const cell=el('div','a4-new-total');
   txt(cell,'span','',name);
   txt(cell,'strong','',value);
   discountCards.append(cell);
  }
  page.append(discountCards);
 }
 const totals=el('div','a4-new-totals');
 for(const [name,value] of [
  ['Toplam',order.total_amount],['Ödenen',order.paid_amount],
  ['Kalan',Math.max(0,Number(order.total_amount)-Number(order.paid_amount))]
 ]){
  const cell=el('div','a4-new-total');
  txt(cell,'span','',name);txt(cell,'strong','',fmt(value));totals.append(cell);
 }
 page.append(totals);
 txt(page,'footer','a4-new-footer','Özel ölçüyle hazırlanan ürünlerde iade ve değişim koşulları yürürlükteki mevzuata tabidir.');
}

 addA4();
 // The legacy screen CSS truncates long product labels. Override clipping only in this staged printable output.
 const safePrint='@page{size:A4;margin:12mm 12mm 10mm} @media print{body.a4-mode{width:auto!important;margin:0!important;padding:0!important}.a4-mode .label-workspace{display:block!important;width:auto!important;max-width:none!important;margin:0!important;padding:0!important;overflow:visible!important}.a4-mode .page{width:186mm!important;min-height:0!important;padding:0!important;margin:0!important;max-width:none!important;box-shadow:none!important}} .a4-mode .a4-product-name{max-height:none;overflow:visible}.a4-mode .a4-entry-line span:last-child{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere}.a4-mode .a4-category{break-inside:auto}.a4-mode .a4-category-heading{break-after:avoid}.a4-mode .a4-entry-line{break-inside:avoid}.preview-label{font:700 9px Arial;color:#805322;margin-bottom:2mm}';
 return '<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>KONAK A4 sunucu taslağı</title><style>'+css+safePrint+'</style></head><body class="a4-mode"><div class="label-workspace"><div class="page"><div class="preview-label">TEST SÜRÜMÜ · GÖNDERİME KAPALI</div>'+page.children.map(n=>n.html()).join('')+'</div></div></body></html>';
}

 // Dispatch variant uses the same reviewed template, but is not approved for release.
 export function renderOrderDispatchHtml(snapshot,css){
  const source=renderLegacyA4(snapshot,css);
  const marker='<div class="preview-label">TEST SÜRÜMÜ · GÖNDERİME KAPALI</div>';
  if(!source.includes(marker))throw Error('Preview marker missing');
  return source.replace(marker,'').replace('<title>KONAK A4 sunucu taslağı</title>','<meta name="konak-document-purpose" content="order-dispatch"><title>KONAK A4 sipariş formu</title>');
 }
