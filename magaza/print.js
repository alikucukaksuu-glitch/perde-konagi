(()=>{'use strict';
const API='https://rwylhxrtggsicieuyjrm.supabase.co',KEY='sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
const sb=window.supabase?.createClient(API,KEY),$=id=>document.getElementById(id);
const q=new URLSearchParams(location.search),id=q.get('id'),orgId=q.get('org'),mode=q.get('type')==='bulk'?'bulk':q.get('type')==='label'?'label':'a4',reprint=q.get('reprint')==='1',bulkReprint=mode==='bulk'&&q.get('bulk_reprint')==='1';
let order=null,company=null,branch=null,allBranches=[],items=[];

const waOrderMode=q.get('wa_order')==='1';
const waParams=new URLSearchParams(location.hash.slice(1)),waBucket=waParams.get('wa_bucket'),waContact=waParams.get('wa_contact');
let waSending=false,waBlocked=false;
function waOrderPhone(value){
 const n=String(value??'').replace(/[^0-9]/g,'');
 if(/^90[0-9]{10}$/.test(n))return n;
 if(/^0090[0-9]{10}$/.test(n))return n.slice(2);
 if(/^0[0-9]{10}$/.test(n))return '9'+n;
 if(/^[0-9]{10}$/.test(n))return '90'+n;
 return '';
}
async function waVerifiedSession(){
 if(!waOrderMode||mode!=='a4'||!['0850','0501'].includes(waBucket)||!/^90[0-9]{10}$/.test(waContact||''))throw Error('WhatsApp sohbet bilgisi geçersiz.');
 const session=(await sb.auth.getSession()).data?.session;
 if(!session?.access_token||!session.user?.id)throw Error('ERP oturumu gerekli.');
 const member=await sb.from('erp_members').select('role').eq('organization_id',orgId).eq('user_id',session.user.id).maybeSingle();
 if(member.error||member.data?.role!=='owner')throw Error('Şirket sahibi yetkisi gerekli.');
 return session;
}
async function waCheckOrder(){
 const session=await waVerifiedSession();
 const fresh=await sb.from('erp_orders').select('id,order_number,customer_name,customer_phone,status,order_type,updated_at').eq('organization_id',orgId).eq('id',id).single();
 const current=fresh.data;
 if(fresh.error||!current||!order||waOrderPhone(current.customer_phone)!==waContact||waOrderPhone(order.customer_phone)!==waContact||
    String(current.order_number)!==String(order.order_number)||String(current.updated_at)!==String(order.updated_at)||
    ['cancelled','voided'].includes(current.status)||current.order_type!=='new')throw Error('Sipariş değişti veya alıcı eşleşmiyor. Formu yeniden açın.');
 const url=new URL(API+'/functions/v1/konak-whatsapp-erp/thread');
 url.searchParams.set('org',orgId);url.searchParams.set('bucket',waBucket);url.searchParams.set('contact',waContact);
 const r=await fetch(url,{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('WhatsApp müşteri eşleşmesi doğrulanamadı.');
 const context=(await r.json()).customer_context;
 const name=v=>String(v??'').trim().toLocaleLowerCase('tr-TR');
 if(context?.state!=='matched'||!name(context.name)||name(context.name)!==name(current.customer_name)||!Array.isArray(context.orders)||
    context.orders.filter(o=>String(o.number)===String(current.order_number)).length!==1)throw Error('Sipariş bu sohbetin doğrulanmış müşteri kayıtları arasında değil.');
 return session;
}
let waReviewedDigest=null;
async function waOrderDispatchRequest(session,action,digest){
 const payload={org:orgId,bucket:waBucket,contact:waContact,order:id};
 if(action==='send')payload.snapshot_digest=digest;
 const res=await fetch(API+'/functions/v1/konak-whatsapp-order-pdf/'+(action==='send'?'send':'send-status'),{
  method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
  cache:'no-store',redirect:'error',signal:AbortSignal.timeout(action==='send'?110000:20000),body:JSON.stringify(payload)
 });
 const data=await res.json();
 if(!data||typeof data.state!=='string')throw Error('Sunucu gönderim durumu doğrulanamadı.');
 return data;
}
const waDispatchLabels={
 rate_unverified:'Bu hattın Netgsm ücret doğrulaması eksik.',
 window_closed:'24 saatlik WhatsApp yanıt süresi dolmuş.',
 release_locked:'Sunucu PDF gönderimi canlı yayın onayı bekliyor.',
 configuration_missing:'Netgsm medya gönderim ayarları eksik.',
 order_changed:'Sipariş değişti. Güncel formun önizlemesini tekrar indirin.',
 already_recorded:'Bu sipariş sürümü için daha önce gönderim kaydı var. Tekrar gönderilmedi.',
 rate_limited:'PDF üretim sınırına ulaşıldı.',
 order_not_verified:'Sipariş ve alıcı doğrulanamadı.',
 renderer_unavailable:'Sunucu PDF oluşturamadı.',
 reservation_blocked:'Gönderim güvenlik kontrolünde engellendi.'
};
async function waRefreshEligibility(){
 const button=$('erp-wa-send-pdf');
 if(!waOrderMode||!button)return;
 button.hidden=false;button.disabled=true;
 try{
  const session=await waCheckOrder(),data=await waOrderDispatchRequest(session,'status');
  if(data.state==='ready'){
   if(!waBlocked&&waReviewedDigest&&data.snapshot_digest===waReviewedDigest&&!pdfBusy){button.disabled=false;pdfStatus('Önizlemesi indirilen sipariş sürümü gönderime hazır.');}
   else pdfStatus('Doğrudan gönderimden önce güncel Sunucu PDF Önizleme dosyasını indirip inceleyin.');
  }else pdfStatus((waDispatchLabels[data.state]||'Doğrudan PDF gönderimi şu anda kullanılamıyor.')+' PDF önizlemesi indirilebilir.');
 }catch{pdfStatus('Gönderim durumu doğrulanamadı. PDF önizlemesi kullanılabilir.');}
}

async function waDownloadServerPreview(){
 const button=$('erp-wa-preview-pdf'),status=$('server-pdf-status');
 if(!waOrderMode||mode!=='a4'||!order||pdfBusy||button.disabled)return;
 if(!window.confirm('#'+order.order_number+' siparişinin test PDF önizlemesi Cloudflare PDF servisiyle oluşturulsun mu? WhatsApp mesajı gönderilmez.'))return;
 waReviewedDigest=null;$('erp-wa-send-pdf').disabled=true;
 pdfBusy=true;button.disabled=true;status.textContent='Sunucuda A4 önizlemesi hazırlanıyor…';
 try{
  const session=await waCheckOrder();
  const res=await fetch(API+'/functions/v1/konak-whatsapp-order-pdf',{
   method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(80000),
   body:JSON.stringify({org:orgId,bucket:waBucket,contact:waContact,order:id})
  });
  if(!res.ok){let code='';try{code=(await res.json()).state}catch{}
   throw Error(({rate_limited:'PDF üretim sınırına ulaşıldı. Daha sonra tekrar deneyin.',order_changed:'Sipariş değişti. Formu yeniden açın.',unsupported_order:'Bu siparişin kalemleri henüz sunucu şablonuyla uyumlu değil.',order_not_verified:'Sipariş ve alıcı eşleşmesi doğrulanamadı.',unauthenticated:'ERP oturumu sona erdi.'})[code]||'Sunucu PDF önizlemesi şu anda oluşturulamadı.');
  }
  if(!/^application\/pdf(?:;|$)/i.test(res.headers.get('content-type')||''))throw Error('PDF yanıtı geçersiz.');
  const snapshotDigest=res.headers.get('X-KONAK-Snapshot')||'';
  if(!/^[a-f0-9]{64}$/.test(snapshotDigest))throw Error('Belge sürümü doğrulanamadı.');
  const blob=await res.blob();
  if(blob.size<8||blob.size>16000000||await blob.slice(0,5).text()!=='%PDF-')throw Error('PDF dosyası doğrulanamadı.');
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='KONAK_Onizleme_'+String(order.order_number).replace(/[^0-9]/g,'')+'.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  waReviewedDigest=snapshotDigest;
  status.textContent='Sunucu PDF önizlemesi indirildi. WhatsApp mesajı gönderilmedi.';
 }catch(e){status.textContent=e.message||'Önizleme oluşturulamadı.';}
 finally{pdfBusy=false;button.disabled=false;void waRefreshEligibility();}
}


async function waSendOrderPdf(){
 const button=$('erp-wa-send-pdf');
 if(waSending||waBlocked||pdfBusy||button.disabled||!order||!waReviewedDigest)return;
 if(!window.confirm('#'+order.order_number+' numaralı siparişin incelediğiniz PDF sürümü '+waBucket+' hattından '+waContact+' numarasına gönderilsin mi?'))return;
 waSending=pdfBusy=true;button.disabled=true;$('erp-wa-preview-pdf').disabled=true;$('pdf-btn').disabled=true;$('customer-whatsapp-btn').disabled=true;
 let attempted=false;
 try{
  const session=await waCheckOrder(),status=await waOrderDispatchRequest(session,'status');
  if(status.state!=='ready'||status.snapshot_digest!==waReviewedDigest)throw Error(waDispatchLabels[status.state]||'Sipariş değişti veya gönderime hazır değil.');
  attempted=true;pdfStatus('Sunucu doğrulanmış sipariş PDF’sini hazırlıyor ve Netgsm’e iletiyor…');
  const result=await waOrderDispatchRequest(session,'send',waReviewedDigest);
  if(result.state==='accepted'){waBlocked=true;pdfStatus('Netgsm PDF gönderimini kabul etti. Teslim durumunu sohbetten kontrol edin.');}
  else if(result.state==='rejected'||result.state==='unknown'||result.state==='already_recorded'){waBlocked=true;pdfStatus(waDispatchLabels[result.state]||'Gönderim reddedildi veya sonucu belirsiz. Tekrar göndermeden önce sohbeti kontrol edin.',true);}
  else{waBlocked=true;pdfStatus(waDispatchLabels[result.state]||'Gönderim tamamlanamadı. Sonucu kontrol etmeden yeniden göndermeyin.',true);}
 }catch(e){if(attempted)waBlocked=true;pdfStatus(attempted?'Gönderim sonucu belirsiz. Tekrar göndermeden önce sohbeti kontrol edin.':(e.message||'PDF gönderilemedi.'),true);}
 finally{waSending=pdfBusy=false;$('erp-wa-preview-pdf').disabled=false;$('pdf-btn').disabled=false;$('customer-whatsapp-btn').disabled=false;}
}

const fmt=n=>new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'}).format(Number(n)||0);
const date=s=>s?new Date(s.length===10?s+'T12:00:00':s).toLocaleDateString('tr-TR'):'—';
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text??'');return e}
function txt(parent,tag,cls,text){const n=el(tag,cls,text);parent.append(n);return n}
function fail(t){$('warning').textContent=t;$('print-btn').disabled=true}
function pair(parent,key,val){txt(parent,'dt','',key);txt(parent,'dd','',val||'—')}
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
function parseProductionInfo(note){
 const source=String(note||'');
 const lines=source.split(/\r?\n/);
 const first=lines[0]||'';
 const prefix=/^Özellikler:\s*/i.test(first);
 const metadata=prefix?first.replace(/^Özellikler:\s*/i,''):'';
 const parts=metadata.split(/\s*;\s*/).filter(Boolean);
 const pilePart=parts.find(part=>/^Pile:\s*/i.test(part));
 const pile=pilePart?pilePart.replace(/^Pile:\s*/i,'').trim():'';
 const extra=parts.filter(part=>!/^(Pile|Baz Fiyat):\s*/i.test(part)).join('; ');
 const noteLines=prefix?lines.slice(1):lines;
 const cleanNote=noteLines.join('\n').replace(/(?:^|[;\n]\s*)Baz Fiyat:\s*[\d.,]+/gi,'').trim();
 return {pile,userNote:cleanNote,detail:[extra,cleanNote].filter(Boolean).join(' · '),field:label=>(parts.find(p=>p.startsWith(label+': '))||'').slice(label.length+2)};
}
// Keep production notes complete on paper. A long note gets a matching note-only
// continuation sticker rather than being silently cropped by the 80x50mm QR label.
// Always render exactly one physical 80x50mm label per product.
function appendLabelWithNotes(target,item){
 target.append(makeLabel(item));
}
function makeLabel(item){
 const box=el('article','thermal-label qr-label');
 const details=parseProductionInfo(item.production_note);
 const head=el('div','qr-label-head');
 const heading=el('div','qr-brand');
 if(company.logo_url&&/^https:\/\//.test(company.logo_url)){
  const img=el('img','qr-company-logo');img.src=company.logo_url;img.alt=company.name;
  heading.append(img);
 }
 const companyText=el('div','qr-company-text');
 txt(companyText,'strong','',company.name);
 txt(companyText,'small','','#'+order.order_number+' · '+branch.name);
 heading.append(companyText);head.append(heading);
 box.append(head);
 txt(box,'div','qr-customer','MÜŞTERİ: '+(order.customer_name||'—'));
 txt(box,'h3','','ÜRÜN: '+item.product_name);
 const split=el('div','qr-label-mid'),left=el('div','qr-label-info'),right=el('div','qr-label-code');
 const specs=el('div','label-specs');
 const isStor=item.category==='STOR PERDE',isPlise=item.category==='PLİSE PERDE',isWood=item.category==='AHŞAP JALUZİ';
 const meta=(isStor||isPlise||isWood)?String(item.production_note||'').split(/\r?\n/)[0]:''; 
 const option=(label)=>meta.match(new RegExp('(?:^|;\\s*)'+label+':\\s*([^;]+)'))?.[1]?.trim()||'';
 const lines=['Adet: 1','En: '+(item.width_cm??'—')+' cm','Boy: '+(item.height_cm??'—')+' cm'];
 if(isStor){
  if(option('Kasa'))lines.push('Kasa: '+option('Kasa')+(option('Kasa Rengi')?' / '+option('Kasa Rengi'):''));
  if(option('Zincir'))lines.push('Zincir: '+option('Zincir')+' / '+(option('Zincir Yönü')||'—'));
  if(option('Boru'))lines.push('Boru: '+option('Boru'));
 }else if(isPlise){
  if(option('Montaj'))lines.push('Montaj: '+option('Montaj'));
  if(option('Kasa Rengi'))lines.push('Kasa: '+option('Kasa Rengi'));
 }else if(isWood){
  lines.push('Kurdela: '+(option('Kurdela')||'Yok'));
  if(option('Mekanizma'))lines.push('Mekanizma: '+option('Mekanizma'));
 }else if(item.category==='FON PERDE'){
  lines.push('Kanat: '+(details.field('Kanat Tipi')||'—'));
  lines.push('Kanat Ölçüsü: '+(details.field('Kanat Ölçüsü')||'—'));
  if(details.pile)lines.push('Pile: '+details.pile);
 }else lines.push('Pile: '+(details.pile||'—'));
 if(item.category==='TÜL PERDE'||item.category==='FON PERDE')lines.push('Dikim Türü: '+(details.field('Dikim Türü')||(details.field('S Pile')==='Var'?'S Pile':'Yok')));
 for(const x of lines)txt(specs,'span','',x);
 left.append(specs);
 txt(right,'strong','qr-code-heading','MAĞAZAYA KABUL QR');
 const qr=el('div','qr-image');
 right.append(qr);
 const qrUrl=new URL('./receive.html',location.href);
 qrUrl.searchParams.set('t',item.receiveToken);
 try{
  if(!window.QRCode||!item.receiveToken)throw Error('QR oluşturulamadı');
  new window.QRCode(qr,{text:qrUrl.href,width:220,height:220,colorDark:'#000000',colorLight:'#ffffff',correctLevel:window.QRCode.CorrectLevel.L});
 }catch(e){fail('QR oluşturulamadı: '+e.message)}
 split.append(left,right);box.append(split);
 const notes=el('div','qr-notes');
 txt(notes,'strong','','ÜRÜN NOTU');
 const visibleNote=details.userNote; // Only product-specific free-text note; structured metadata remains in specifications.
 const noteText=visibleNote||'';
 txt(notes,'p','',noteText||'—');
 if(visibleNote)notes.classList.add('has-note');
 if(noteText.length>170)box.classList.add('qr-long-note');
 else if(noteText.length>85)box.classList.add('qr-medium-note');
 box.append(notes);
 return box;
}

// Fit the real label content to its fixed paper size. Never print clipped notes.
function fitPrintLabels(){
 let allFit=true;
 for(const label of document.querySelectorAll('.label-mode .qr-label')){
  const note=label.querySelector('.qr-notes p');
  if(!note)continue;
  note.style.fontSize='';
  const boundary=()=>label.getBoundingClientRect().bottom-5;
  let current=parseFloat(getComputedStyle(note).fontSize)||8;
  while(note.getBoundingClientRect().bottom>boundary()&&current>5.5){
   current=Math.max(5.5,current-.4);
   note.style.setProperty('font-size',current+'px','important');
  }
  if(note.getBoundingClientRect().bottom>boundary()+1)allFit=false;
 }
 return allFit;
}
function verifyLabelFitBeforePrint(){
 if(!fitPrintLabels()){
  alert('Üretim notu 80 × 50 mm etikete sığmıyor. Bilgiler kesilmesin diye baskı durduruldu. Ürün notunu kısaltıp yeniden deneyin.');
  return false;
 }
 return true;
}
function customerPhoneDigits(value){
 let digits=String(value||'').replace(/\D/g,'');
 if(digits.length===10&&digits.startsWith('5'))digits='90'+digits;
 else if(digits.length===11&&digits.startsWith('0'))digits='9'+digits;
 return /^90[1-9]\d{9}$/.test(digits)?digits:'';
}
function customerPdfFileName(){
 const name=String(order.customer_name||'musteri').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9_-]+/g,'_').replace(/^_+|_+$/g,'').slice(0,45);
 return 'Perde_Konagi_Siparis_'+String(order.order_number||'').replace(/[^0-9a-zA-Z_-]/g,'')+'_'+name+'.pdf';
}
let pdfBusy=false;
async function createCustomerPdf(){
 if(mode!=='a4'||!order||!company||!branch)throw Error('Müşteri formu yüklenmedi.');
 if(!window.html2canvas||!window.jspdf?.jsPDF)throw Error('PDF oluşturma bileşenleri yüklenemedi. İnternet bağlantınızı kontrol edin.');
 const page=$('page');
 await document.fonts?.ready;
 // Capture a standalone, desktop-sized A4 form. Never snapshot a horizontally scrolled mobile viewport.
 const wrap=document.createElement('div');
 wrap.className='pdf-capture-wrapper';
 const clone=page.cloneNode(true);
 clone.id='pdf-capture-page';
 clone.classList.add('pdf-capture-page');
 wrap.append(clone);
 document.body.append(wrap);
 try{
  const images=[...clone.querySelectorAll('img')];
  await Promise.all(images.map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true})})));
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const canvas=await window.html2canvas(clone,{
   scale:2,useCORS:true,backgroundColor:'#ffffff',scrollX:0,scrollY:0,
   windowWidth:1100,windowHeight:1400,
   width:clone.scrollWidth,height:clone.scrollHeight,
   logging:false
  });
  if(canvas.width<100||canvas.height<100)throw Error('A4 sayfası boş oluşturuldu.');
  const {jsPDF}=window.jspdf;
  const pdf=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
  const printableWidth=210,printableHeight=297;
  // Slice exactly at A4 boundaries to prevent a blank overflow page.
  const pixelsPerPage=Math.floor(canvas.width*printableHeight/printableWidth);
  const pageCount=Math.max(1,Math.ceil(canvas.height/pixelsPerPage));
  for(let i=0;i<pageCount;i++){
   if(i>0)pdf.addPage();
   const start=i*pixelsPerPage;
   const sliceHeight=Math.min(pixelsPerPage,canvas.height-start);
   const cut=document.createElement('canvas');
   cut.width=canvas.width;cut.height=sliceHeight;
   const ctx=cut.getContext('2d');
   ctx.fillStyle='#fff';ctx.fillRect(0,0,cut.width,cut.height);
   ctx.drawImage(canvas,0,start,canvas.width,sliceHeight,0,0,canvas.width,sliceHeight);
   pdf.addImage(cut.toDataURL('image/jpeg',0.96),'JPEG',0,0,210,sliceHeight/canvas.width*210,undefined,'FAST');
  }
  return pdf.output('blob');
 }finally{wrap.remove()}
}
function downloadPdfBlob(blob){
 const url=URL.createObjectURL(blob);
 const link=document.createElement('a');
 link.href=url;link.download=customerPdfFileName();document.body.append(link);
 link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function pdfStatus(message,failed=false){
 const box=$('pdf-action-status');box.textContent=message;
 box.dataset.error=failed?'1':'0';
}
async function downloadCustomerPdf(){
 if(pdfBusy)return;
 pdfBusy=true;$('pdf-btn').disabled=true;$('customer-whatsapp-btn').disabled=true;
 pdfStatus('A4 müşteri PDF dosyası hazırlanıyor...');
 try{
  const blob=await createCustomerPdf();downloadPdfBlob(blob);
  pdfStatus('PDF indirildi. Dosyayı bilgisayarınızın İndirilenler klasöründe bulabilirsiniz.');
 }catch(e){pdfStatus('PDF hazırlanamadı: '+e.message,true)}
 finally{pdfBusy=false;$('pdf-btn').disabled=false;$('customer-whatsapp-btn').disabled=false}
}
async function sendCustomerPdfWhatsapp(){
 if(pdfBusy)return;
 const number=customerPhoneDigits(order?.customer_phone);
 if(!number){pdfStatus('Müşteri telefon numarası eksik veya geçersiz. Numara 05xx xxx xx xx biçiminde olmalıdır.',true);return}
 // Create/open the WhatsApp tab synchronously as part of the user's click to avoid popup blockers.
 const message='Merhaba '+(order.customer_name||'')+',\nPerde Konağı '+(order.order_number?'#'+order.order_number+' ':'')+'numaralı sipariş formunuz hazırdır. PDF dosyasını bu sohbet üzerinden iletiyoruz.\nİyi günler dileriz.';
 const url='https://wa.me/'+number+'?text='+encodeURIComponent(message);
 const tab=window.open(url,'_blank');
 if(tab){try{tab.opener=null}catch(_){}}
 if(!tab){pdfStatus('WhatsApp sekmesi engellendi. Açılır pencere izni verip tekrar deneyin.',true);return}
 pdfBusy=true;$('pdf-btn').disabled=true;$('customer-whatsapp-btn').disabled=true;
 pdfStatus('WhatsApp sohbeti açıldı. PDF dosyası hazırlanıyor...');
 try{
  const blob=await createCustomerPdf();downloadPdfBlob(blob);
  pdfStatus('PDF indirildi ve müşterinin WhatsApp sohbeti açıldı. PDF’yi sohbete dosya olarak ekleyip Gönder’e basın. Dosya otomatik eklenmez veya gönderilmez.');
 }catch(e){pdfStatus('WhatsApp sohbeti açıldı fakat PDF hazırlanamadı: '+e.message+'. Gerekirse Yazdır > PDF olarak kaydet seçeneğini kullanın.',true)}
 finally{pdfBusy=false;$('pdf-btn').disabled=false;$('customer-whatsapp-btn').disabled=false}
}

function isAccessoryItem(item){return String(item?.category||'').trim().toLocaleUpperCase('tr-TR')==='AKSESUAR';}
function isPrintableItem(item){return !isAccessoryItem(item)&&item.status!=='cancelled';}
function addLabels(){
 document.body.classList.add('label-mode');
 const sheet=document.createElement('style');sheet.textContent='@media print{@page{size:80mm 50mm;margin:0}}';document.head.append(sheet);
 const page=$('page');page.replaceChildren();
 const labels=items.filter(isPrintableItem);
 for(const item of labels)appendLabelWithNotes(page,item);
 if(!labels.length)fail('Bu siparişte etiket basılabilecek ürün bulunamadı. AKSESUAR ürünlerine etiket basılmaz.');
}

async function bulkSelect(table,columns,apply){
 const result=[];
 for(let start=0;start<10000;start+=500){
  const {data,error}=await apply(sb.from(table).select(columns)).range(start,start+499);
  if(error)throw error;
  result.push(...(data||[]));
  if(!data||data.length<500)return result;
 }
 throw Error('Çok sayıda sipariş var; toplu yazdırma sınırı aşıldı.');
}
async function startBulk(){
 $('print-title').textContent=bulkReprint?'İşlemdeki Ürünler · Yeniden Barkod Baskısı':'İşlemdeki Siparişlerin Üretim Etiketleri';
 const switcher=$('bulk-reprint-toggle');
 if(switcher){switcher.hidden=false;switcher.textContent=bulkReprint?'İlk Baskı Etiketlerine Dön':'Önceden Basılanları Yeniden Yazdır';switcher.onclick=()=>{const url=new URL(location.href);if(bulkReprint)url.searchParams.delete('bulk_reprint');else url.searchParams.set('bulk_reprint','1');location.href=url.toString();};}
 $('print-btn').disabled=true;
 if(!sb||!orgId){fail('İşletme bilgisi eksik.');return}
 const {data:session,error:sessionError}=await sb.auth.getUser();
 if(sessionError||!session?.user){fail('Etiket yazdırmak için giriş yapın.');return}
 try{
  const {data:membership,error:membershipError}=await sb.from('erp_members').select('role').eq('organization_id',orgId).eq('user_id',session.user.id).maybeSingle();
  if(membershipError||!['owner','manager'].includes(membership?.role)){fail('Üretim etiketi yazdırma yalnızca yönetici yetkisiyle yapılabilir.');return}
  const [orders,branchList,{data:organization,error:companyError}]=await Promise.all([
   bulkSelect('erp_orders','id,organization_id,branch_id,order_number,customer_name,customer_note,status,barcode_printed_at,created_at',
    query=>query.eq('organization_id',orgId).in('status',['processing','new','partial_waiting','partial_ready']).order('created_at',{ascending:true})),
   bulkSelect('erp_branches','id,name',query=>query.eq('organization_id',orgId)),
   sb.from('erp_organizations').select('id,name,logo_url').eq('id',orgId).single()
  ]);
  if(companyError)throw companyError;
  if(!orders.length){fail('Baskıya uygun aktif sipariş bulunamadı.');return}
  company=organization;
  const orderIds=orders.map(o=>o.id),allItems=[];
  for(let start=0;start<orderIds.length;start+=100){
   const chunk=orderIds.slice(start,start+100);
   const batch=await bulkSelect('erp_order_items','id,order_id,category,product_name,width_cm,height_cm,unit_price,production_note,barcode,status,printed_at',
    query=>query.eq('organization_id',orgId).in('order_id',chunk).order('created_at'));
   allItems.push(...batch);
  }
  const byOrder=new Map();
  allItems.forEach(item=>{
   if(!byOrder.has(item.order_id))byOrder.set(item.order_id,[]);
   byOrder.get(item.order_id).push(item);
  });
  const byBranch=new Map(branchList.map(b=>[b.id,b]));
  const eligible=[],excluded=[];
  for(const o of orders){
   const group=byOrder.get(o.id)||[],active=group.filter(i=>i.status==='processing'&&(bulkReprint?!!i.printed_at:!i.printed_at)&&!isAccessoryItem(i));
   if(!active.length||!byBranch.has(o.branch_id)){
    excluded.push('#'+o.order_number);continue;
   }
   eligible.push({order:o,branch:byBranch.get(o.branch_id),items:active});
  }
  if(!eligible.length){fail(bulkReprint?'Önceden etiket basılmış ve hâlen İşlemde olan ürün bulunamadı.':'İlk baskıya uygun yazdırılmamış İşlemde ürünü bulunamadı. Önceden basılanlar için Yeniden Yazdır seçeneğini kullanın.');return}
  // Tokens remain stable per item, so scanning the printed label still uses the existing receive workflow.
  const all=eligible.flatMap(e=>e.items);
  for(let start=0;start<all.length;start+=10){
   const chunk=all.slice(start,start+10);
   const results=await Promise.all(chunk.map(item=>sb.rpc('erp_get_item_receive_token',{p_org:orgId,p_item:item.id})));
   for(let index=0;index<chunk.length;index++){
    if(results[index].error||!results[index].data)throw results[index].error||Error('Ürüne QR kodu atanamadı.');
    chunk[index].receiveToken=results[index].data;
   }
  }
  document.body.classList.add('label-mode','bulk-label-mode');
  const sheet=document.createElement('style');sheet.textContent='@media print{@page{size:80mm 50mm;margin:0}}';document.head.append(sheet);
  const page=$('page');page.replaceChildren();
  for(const group of eligible){
   order=group.order;branch=group.branch;
   for(const item of group.items)appendLabelWithNotes(page,item);
  }
  if($('warning').textContent&&$('warning').textContent.includes('QR oluşturulamadı'))return;
  $('warning').textContent=(bulkReprint?'YENİDEN BASKI · ':'İLK BASKI · ')+eligible.length+' sipariş, '+all.length+' etiket baskıya hazır.'+
   (excluded.length?' '+excluded.length+' sipariş ürün durumları nedeniyle hariç tutuldu.':'');
  $('print-hint').textContent=bulkReprint?'Yönetici yeniden baskısı: Yazdır sonrası seçilen İşlemde ürünler Atölyede durumuna alınır. Önceki baskı geçmişi korunur.':'İlk baskı: Yazdır ile seçili ürünler Atölyeye geçirilir. Önceden basılmış ürünler hariç tutulur.';
  const flow=$('label-flow');flow.hidden=false;
  flow.querySelector('h2').textContent=bulkReprint?'Toplu Yeniden Baskı Akışı':'Toplu Baskı Akışı';
  if(bulkReprint){
   const rules=flow.querySelector('ol');
   if(rules)rules.innerHTML='<li>1 · Yeniden Yazdır → Seçilen ürünler Atölyede</li><li>2 · Mağazada Okut → Teslime Hazır</li>';
   const description=flow.querySelector('ol + p');
   if(description)description.textContent='Yönetici yeniden baskısında İşlemde ürünler Atölyeye aktarılır. Eski baskı kayıtları korunur.';
  }
  flow.querySelector('#label-order-no').textContent=String(eligible.length)+' sipariş';
  flow.querySelector('#label-count').textContent=String($('page').querySelectorAll('.qr-label').length);
  $('print-btn').disabled=false;
  $('print-btn').onclick=async()=>{
   $('print-btn').disabled=true;
   let reprintReason=null;
   if(bulkReprint){
    reprintReason=prompt('Toplu yeniden baskı nedeni (en az 5 karakter):','Üretim etiketi yeniden gerekli');
    if(reprintReason===null){$('print-btn').disabled=false;return}
    if(reprintReason.trim().length<5||reprintReason.trim().length>250){$('warning').textContent='Yeniden baskı nedeni 5-250 karakter olmalı';$('print-btn').disabled=false;return}
   }
   if(!verifyLabelFitBeforePrint()){ $('print-btn').disabled=false;return; }
   window.print();
   let ok=0;const failures=[];
   for(const group of eligible){
    const {error}=bulkReprint?await sb.rpc('erp_log_selected_label_reprint',{p_org:orgId,p_order:group.order.id,p_items:group.items.map(item=>item.id),p_reason:reprintReason.trim()}):await sb.rpc('erp_mark_selected_items_printed',{p_org:orgId,p_order:group.order.id,p_items:group.items.map(item=>item.id)});
    if(error)failures.push('#'+group.order.order_number+': '+error.message);
    else ok++;
   }
   if(failures.length){
    $('warning').textContent=ok+(bulkReprint?' siparişin yeniden baskısı kaydedildi ve ürünler Atölyeye alındı; ':' siparişin seçili ürünleri Atölyeye geçirildi; ')+failures.length+' sipariş güncellenemedi. '+failures.slice(0,4).join(' | ')+'. Sayfayı yenileyerek kalanları kontrol edin.';
    $('print-hint').textContent='Tekrar baskıya geçmeden önce güncellenmeyen ürünleri kontrol edin. Onaylanan etiketler toplu baskıya yeniden alınmaz.';
   }else{
    $('warning').textContent=bulkReprint?ok+' siparişin yeniden basılan ürünleri Atölyede durumuna alındı. Eski baskı kayıtları korundu.':ok+' siparişin seçili ürünlerinin etiket baskısı onaylandı. Bekleyen ürünler yerinde kaldı.';
    $('print-hint').textContent=bulkReprint?'Yeniden baskı tamamlandı. Seçili ürünler Atölyede; eski baskı geçmişi korundu.':'Toplu baskı tamamlandı. Siparişler sayfasına dönebilirsiniz.';
   }
  };
 }catch(e){fail('Toplu baskı hazırlanamadı: '+e.message)}
}

async function start(){
 $('back').href='./?view=orders'+(orgId?'&org='+encodeURIComponent(orgId):'');
 if(waOrderMode){try{await waVerifiedSession();}catch(e){fail(e.message);return}}
 if(mode==='bulk'){await startBulk();return}
 $('print-title').textContent=mode==='label'?'Üretim Barkod Etiketleri':'A4 Müşteri Çıktısı';
 if(!sb||!id||!orgId){fail('Eksik bağlantı veya giriş bilgisi');return}
 const {data:user,error:authError}=await sb.auth.getUser();
 if(authError||!user?.user){fail('Giriş yapmanız gerekiyor');return}
 if(mode==='label'){
  const {data:membership,error:membershipError}=await sb.from('erp_members').select('role').eq('organization_id',orgId).eq('user_id',user.user.id).maybeSingle();
  if(membershipError||!['owner','manager'].includes(membership?.role)){fail('Üretim etiketi yazdırma yalnızca yönetici yetkisiyle yapılabilir.');return}
 }
 const [{data:o,error:e1},{data:rows,error:e2},{data:co,error:e3}]=await Promise.all([
  sb.from('erp_orders').select('id,organization_id,branch_id,order_number,customer_name,customer_phone,delivery_date,customer_note,subtotal_amount,discount_percent,discount_amount,total_amount,paid_amount,status,barcode_printed_at,created_at,updated_at,order_type').eq('id',id).eq('organization_id',orgId).single(),
  sb.from('erp_order_items').select('id,category,product_name,width_cm,height_cm,unit_price,production_note,barcode,status').eq('order_id',id).eq('organization_id',orgId).order('created_at'),
  sb.from('erp_organizations').select('id,name,logo_url,phone,email,address,instagram').eq('id',orgId).single()
 ]);
 if(e1||e2||e3){fail('Sipariş bilgileri alınamadı: '+(e1||e2||e3).message);return}
 order=o;items=rows||[];company=co;
 if(waOrderMode){try{await waCheckOrder()}catch(e){fail(e.message);return}}
 const {data:br,error:e4}=await sb.from('erp_branches').select('id,name,address,phone').eq('organization_id',orgId).order('name');
 if(e4){fail('Şube bilgisi alınamadı: '+e4.message);return}
 allBranches=br||[];branch=allBranches.find(b=>b.id===o.branch_id);
 if(!branch){fail('Siparişin şubesi bulunamadı.');return}
 $('warning').textContent='';
 if(mode==='label'){
  if(reprint){
   const {data:membership,error:roleError}=await sb.from('erp_members').select('role').eq('organization_id',orgId).eq('user_id',user.user.id).maybeSingle();
   if(roleError||!['owner','manager'].includes(membership?.role)){fail('Yeniden baskı için yönetici yetkisi gerekli.');return}
   if(!order.barcode_printed_at){fail('Henüz ilk barkod baskısı tamamlanmadı.');return}
   if(order.status==='cancelled'){fail('İptal edilen sipariş yazdırılamaz.');return}
  }else{
   if(order.barcode_printed_at){fail('Barkod daha önce basılmış. Yeniden baskı için yöneticinin Yeniden Yazdır seçeneğini kullanması gerekir.');return}
   if(!['processing','new'].includes(order.status)){fail('Barkod yalnızca İşlemde durumunda basılabilir.');return}
   if(items.some(i=>!['processing','cancelled'].includes(i.status))){fail('Bazı ürünlerin durumu farklı, baskıdan önce kontrol edin.');return}
  }
  try{
   const active=items.filter(isPrintableItem);
   const tokens=await Promise.all(active.map(i=>sb.rpc('erp_get_item_receive_token',{p_org:orgId,p_item:i.id})));
   for(let index=0;index<tokens.length;index++){
    if(tokens[index].error||!tokens[index].data)throw tokens[index].error||new Error('QR erişim kodu üretilemedi');
    active[index].receiveToken=tokens[index].data;
   }
  }catch(e){fail('QR kod hazırlanamadı: '+e.message);return}
  addLabels();
  if($('warning').textContent)return;
  $('print-hint').textContent=reprint?'Yönetici yeniden baskısıdır. Sipariş ve üretim durumu değişmez. Baskı gerekçesi işlem geçmişine kaydedilir.':'Yazdır düğmesine basınca baskı penceresi açılır; işlem sonrasında sipariş doğrudan Atölyede durumuna alınır. Yazıcıdan çıktıyı kontrol edin.';
  const flow=$('label-flow');
  if(flow){flow.hidden=false;flow.querySelector('#label-order-no').textContent='#'+order.order_number;flow.querySelector('#label-count').textContent=String(page.querySelectorAll('.qr-label').length);}
 }else{
  addA4();$('print-hint').textContent='A4 müşteri formu. Üretim barkodlarını ayrıca Barkod Yazdır üzerinden alın.';
  $('pdf-btn').hidden=false;$('customer-whatsapp-btn').hidden=false;
  $('pdf-btn').disabled=false;$('customer-whatsapp-btn').disabled=false;
  $('pdf-btn').onclick=downloadCustomerPdf;
  $('customer-whatsapp-btn').onclick=sendCustomerPdfWhatsapp;
  if(waOrderMode){$('back').href='./?view=whatsapp&org='+encodeURIComponent(orgId);$('customer-whatsapp-btn').hidden=true;$('erp-wa-send-pdf').onclick=waSendOrderPdf;void waRefreshEligibility();$('erp-wa-preview-pdf').hidden=false;$('erp-wa-preview-pdf').disabled=false;$('erp-wa-preview-pdf').onclick=waDownloadServerPreview;}
 }
 $('print-btn').disabled=false;
 $('print-btn').onclick=async()=>{
  if(mode==='label'&&reprint){
   const reason=prompt('Etiket yeniden baskı gerekçesi (en az 5 karakter):','QR kod okunmuyor');
   if(reason===null)return;
   if(reason.trim().length<5){$('warning').textContent='Yeniden baskı açıklaması en az 5 karakter olmalı.';return}
   $('print-btn').disabled=true;
   const {error}=await sb.rpc('erp_log_label_reprint',{p_org:orgId,p_order:id,p_reason:reason.trim()});
   $('print-btn').disabled=false;
   if(error){$('warning').textContent='Yeniden baskı kaydı oluşturulamadı: '+error.message;return}
  }
  if(!verifyLabelFitBeforePrint()){ $('print-btn').disabled=false;return; }
   window.print();
  if(mode==='label'&&!reprint){
   $('print-btn').disabled=true;
   try{
    const {error}=await sb.rpc('erp_mark_barcode_printed',{p_org:orgId,p_order:id});
    if(error)throw error;
    $('warning').textContent='Barkod işlemi kaydedildi. Sipariş Atölyede durumuna geçirildi.';
    $('print-hint').textContent='Sipariş Atölyede. Siparişler sayfasına dönebilirsiniz.';
   }catch(e){$('warning').textContent='Atölye durumu kaydedilemedi: '+e.message+' Lütfen tekrar yazdırmadan önce sipariş durumunu kontrol edin.'}
  }
 };
}
start().catch(e=>fail(e.message));
})();
