(()=>{'use strict';
const API='https://rwylhxrtggsicieuyjrm.supabase.co',KEY='sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
const menus={orders:'orders.html?v=sewing-pile-20261201c',quotes:'quotes.html?v=sewing-pile-20261201c',appointments:'appointments.html?v=whatsapp-popup-fix-20261118',missing:'missing.html?v=accessory-pdf-whatsapp-20261125',products:'hub.html?tab=products&v=product-actions-20261125',workshop:'hub.html?tab=workshop',customers:'hub.html?tab=customers',cash:'cash-approval.html?v=erp-ciro-20261209-v2',reports:'reports.html?v=erp-ciro-20261209-v2',activity:'staff-activity.html?v=activity-tr-details-20261201',calendar:'calendar.html',whatsapp:'whatsapp-inbox.html?v=10permissions',notifications:'notifications.html?v=notify-client-v2-20261120',company:'company.html#account'};
const defaults={orders:true,quotes:true,appointments:true,missing:true,products:true,workshop:true,customers:true,cash:false,reports:false,activity:false,calendar:true,whatsapp:false,notifications:true,company:true};
const stage=document.getElementById('erp-shell-stage'),notice=document.getElementById('erp-shell-notice'),navigation=document.querySelector('.erp-shell-nav');
const frames=new Map(),allowed={...defaults};let selected='',orgId='',authenticated=false;
const mobileToggle=document.querySelector('.erp-mobile-toggle');
function closeMobileMenu(){navigation.classList.remove('open');mobileToggle?.setAttribute('aria-expanded','false')}
mobileToggle?.addEventListener('click',event=>{event.stopPropagation();const open=navigation.classList.toggle('open');mobileToggle.setAttribute('aria-expanded',String(open))});
document.addEventListener('click',event=>{if(!event.target.closest('.erp-shell-nav,.erp-mobile-toggle'))closeMobileMenu()});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeMobileMenu()});

const client=window.__konakErpClient||(window.__konakErpClient=window.supabase?.createClient(API,KEY));

const waBadge=document.getElementById('erp-wa-unread'),waSound=document.getElementById('erp-wa-sound'),waDesktop=document.getElementById('erp-wa-desktop'),waToast=document.getElementById('erp-wa-toast'),waPrefStatus=document.getElementById('erp-wa-pref-status');
let waIdentity='',waLastCount=null,waGeneration=0,waPolling=false,waToastTimer,waAudio=null,waNotification=null,waPreferences={sound:false,desktop:false};
function waCount(totals){return ['0850','0501','pending'].reduce((sum,key)=>{const n=Number(totals?.[key]);return sum+(Number.isSafeInteger(n)&&n>=0?n:0)},0)}
function waKey(){return 'konak-wa-notify-v1:'+waIdentity}
function waReadPrefs(){try{const p=JSON.parse(localStorage.getItem(waKey())||'{}');return {sound:p.sound===true,desktop:p.desktop===true}}catch{return {sound:false,desktop:false}}}
function waSavePrefs(){try{localStorage.setItem(waKey(),JSON.stringify(waPreferences))}catch{}}
function waRenderPrefs(enabled){
 waSound.hidden=waDesktop.hidden=!enabled;
 waSound.textContent='WhatsApp sesi: '+(waPreferences.sound?(waAudio?.state==='running'?'Açık':'Etkinleştirmek için tıklayın'):'Kapalı');
 waDesktop.textContent='Masaüstü bildirimi: '+(waPreferences.desktop&&window.Notification?.permission==='granted'?'Açık':'Kapalı');
 waSound.setAttribute('aria-pressed',String(waPreferences.sound&&waAudio?.state==='running'));
 waDesktop.setAttribute('aria-pressed',String(waPreferences.desktop&&window.Notification?.permission==='granted'));
}
function waClear(){
 ++waGeneration;waNotification?.close();waNotification=null;waIdentity='';waLastCount=null;waBadge.hidden=true;waBadge.textContent='';waToast.hidden=true;clearTimeout(waToastTimer);waPrefStatus.textContent='';waPreferences={sound:false,desktop:false};waRenderPrefs(false);
}
function waPlay(){
 if(!waPreferences.sound||!waAudio||waAudio.state!=='running')return;
 try{const osc=waAudio.createOscillator(),gain=waAudio.createGain(),now=waAudio.currentTime;osc.type='sine';osc.frequency.setValueAtTime(660,now);osc.frequency.setValueAtTime(880,now+.11);gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.07,now+.02);gain.gain.exponentialRampToValueAtTime(.0001,now+.28);osc.connect(gain);gain.connect(waAudio.destination);osc.start(now);osc.stop(now+.3)}catch{}
}
function waAlert(delta){
 const msg='WhatsApp okunmamış mesaj sayısı '+delta+' arttı';
 waToast.textContent=msg+' · Aç';waToast.hidden=false;clearTimeout(waToastTimer);waToastTimer=setTimeout(()=>{waToast.hidden=true},8000);
 waPlay();
 if(waPreferences.desktop&&window.Notification?.permission==='granted'){
  try{waNotification?.close();const identity=waIdentity;const n=new Notification('KONAK ERP',{body:msg,tag:'konak-wa-unread'});waNotification=n;n.onclick=()=>{n.close();window.focus();if(identity===waIdentity&&authenticated&&allowed.whatsapp)navigate('whatsapp',true)}}catch{waPrefStatus.textContent='Masaüstü bildirimi bu tarayıcıda gösterilemedi.'}
 }
}
waToast.onclick=()=>{waToast.hidden=true;if(authenticated&&allowed.whatsapp)navigate('whatsapp',true)};
waSound.onclick=async()=>{
 if(!waIdentity||!authenticated)return;
 const identity=waIdentity;
 if(waPreferences.sound&&waAudio?.state==='running'){waPreferences.sound=false;waSavePrefs();waRenderPrefs(true);return}
 try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw Error();waAudio=waAudio||new Audio();await waAudio.resume();if(identity!==waIdentity)return;if(waAudio.state!=='running')throw Error();waPreferences.sound=true;waSavePrefs();waRenderPrefs(true);waPlay();waPrefStatus.textContent='Ses bildirimi açık. Bu sekmede çalışır.'}catch{waPrefStatus.textContent='Tarayıcı ses izni vermedi.'}
};
waDesktop.onclick=async()=>{
 if(!waIdentity||!authenticated)return;
 const identity=waIdentity;
 if(waPreferences.desktop){waPreferences.desktop=false;waSavePrefs();waRenderPrefs(true);return}
 if(!window.Notification||!window.isSecureContext){waPrefStatus.textContent='Masaüstü bildirimleri bu tarayıcıda desteklenmiyor.';return}
 try{const permission=await Notification.requestPermission();if(identity!==waIdentity)return;waPreferences.desktop=permission==='granted';waSavePrefs();waRenderPrefs(true);waPrefStatus.textContent=waPreferences.desktop?'Masaüstü bildirimi açık. ERP sekmesi çalışırken bildirim alınır.':'Tarayıcı bildirim izni verilmedi.'}catch{waPrefStatus.textContent='Bildirim izni alınamadı.'}
};
async function waPoll(){
 if(waPolling||!authenticated||!allowed.whatsapp||!orgId)return;
 waPolling=true;const generation=waGeneration,scopeOrg=orgId;
 try{
  const session=(await client.auth.getSession()).data?.session;
  if(generation!==waGeneration||scopeOrg!==orgId)return;
  if(!session?.access_token||!session.user?.id){waClear();return}
  const identity=scopeOrg+':'+session.user.id;
  const url=new URL(API+'/functions/v1/konak-whatsapp-unread');url.searchParams.set('org',scopeOrg);url.searchParams.set('bucket','0850');
  const response=await fetch(url,{headers:{Authorization:'Bearer '+session.access_token},signal:AbortSignal.timeout(10000),cache:'no-store',redirect:'error'});
  if(generation!==waGeneration||scopeOrg!==orgId||!authenticated)return;
  if(response.status===401||response.status===403){waClear();return}
  if(!response.ok)throw Error('unread');
  const data=await response.json();
  if(generation!==waGeneration||scopeOrg!==orgId||!authenticated)return;
  if(!data.totals||!['0850','0501','pending'].every(key=>Object.hasOwn(data.totals,key)&&Number.isSafeInteger(Number(data.totals[key]))&&Number(data.totals[key])>=0))throw Error('invalid counts');
  if(waIdentity!==identity){waNotification?.close();waNotification=null;waToast.hidden=true;waIdentity=identity;waLastCount=null;waPreferences=waReadPrefs()}
  const total=waCount(data.totals),previous=waLastCount;waLastCount=total;
  waBadge.textContent=String(total);waBadge.hidden=total===0;waRenderPrefs(true);
  if(previous!==null&&total>previous)waAlert(total-previous);
 }catch{if(generation===waGeneration){waBadge.hidden=true;waBadge.textContent='';waLastCount=null;waToast.hidden=true;waPrefStatus.textContent='WhatsApp sayacı şu anda alınamıyor.'}}
 finally{waPolling=false}
}
setInterval(()=>{void waPoll()},20000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void waPoll()});

function waitFor(promise,ms,label){
 return Promise.race([promise,new Promise((_,reject)=>setTimeout(()=>reject(new Error(label+' bağlantısı zaman aşımına uğradı')),ms))]);
}
function showRecovery(reason){
 if(!notice||notice.hidden)return;
 notice.replaceChildren();
 const box=document.createElement('div');box.style.cssText='display:grid;gap:12px;max-width:390px;text-align:left';
 const heading=document.createElement('strong');heading.textContent='KONAK ERP bağlantısı gecikti';
 const info=document.createElement('div');info.textContent=reason||'Sunucudan yanıt bekleniyor. Tekrar deneyebilir veya giriş sayfasını açabilirsiniz.';
 info.style.cssText='font-size:13px;line-height:1.5;color:#617367';
 const actions=document.createElement('div');actions.style.cssText='display:flex;gap:8px;flex-wrap:wrap';
 const retry=document.createElement('button');retry.type='button';retry.textContent='Yeniden Dene';retry.style.cssText='background:#214832;color:white;border:0;border-radius:8px;padding:11px 14px;font-weight:bold;cursor:pointer';
 retry.onclick=()=>location.reload();
 const signIn=document.createElement('a');signIn.href='../erp/';signIn.textContent='Giriş Sayfası';signIn.style.cssText='background:#eef4ee;border-radius:8px;padding:11px 14px;color:#214832;font-size:13px;font-weight:bold;text-decoration:none';
 const direct=document.createElement('a');direct.href='./orders.html';direct.textContent='Siparişleri Aç';direct.style.cssText='color:#214832;font-size:12px;text-decoration:underline;align-self:center';
 actions.append(retry,signIn,direct);box.append(heading,info,actions);notice.append(box);notice.hidden=false;
}

function routeFromUrl(raw){
 const url=new URL(raw,location.href),path=url.pathname;
 if(url.origin!==location.origin||!path.startsWith('/magaza/'))return null;
 if(path.endsWith('/order-new.html'))return null;
 if(path.endsWith('/quotes.html'))return 'quotes';
 if(path.endsWith('/appointments.html'))return 'appointments';
 if(path.endsWith('/missing.html'))return 'missing';
 if(path.endsWith('/cash.html')||path.endsWith('/cash-approval.html'))return 'cash';
 if(path.endsWith('/reports.html'))return 'reports';
 if(path.endsWith('/staff-activity.html'))return 'activity';
 if(path.endsWith('/calendar.html'))return 'calendar';
 if(path.endsWith('/whatsapp-inbox.html'))return 'whatsapp';
 if(path.endsWith('/notifications.html'))return 'notifications';
 if(path.endsWith('/company.html'))return 'company';
 if(path.endsWith('/hub.html'))return ['products','workshop','customers'].includes(url.searchParams.get('tab'))?url.searchParams.get('tab'):'products';
 if(path.endsWith('/orders.html')||path.endsWith('/index.html')||path==='/magaza/')return 'orders';
 return null;
}
function iframeAddress(view){const [base,fragment]=menus[view].split('#'),url=new URL(base,location.href);url.searchParams.set('embedded','1');const requestedOrg=orgId||new URLSearchParams(location.search).get('org');if(requestedOrg&&view!=='company')url.searchParams.set('org',requestedOrg);if(view==='orders'){const initial=new URLSearchParams(location.search);for(const key of ['scan','received'])if(initial.has(key))url.searchParams.set(key,initial.get(key)||'1')}return url.href+(fragment?'#'+fragment:'')}
function hideEmbeddedChrome(frame){
 try{
  const doc=frame.contentDocument;if(!doc)return;
  if(!doc.getElementById('konak-shell-embedded-style')){
   const style=doc.createElement('style');style.id='konak-shell-embedded-style';
   style.textContent='header.topbar, footer, .foot {display:none !important} body {background:#f5f7f6 !important} main.shell, main.hub-main {padding-top:24px !important}';
   doc.head.append(style);
  }
  doc.addEventListener('click',event=>{
   const link=event.target.closest?.('a[href]');if(!link||link.target==='_blank'||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   const view=routeFromUrl(link.href);
   if(view&&allowed[view]!==false){event.preventDefault();event.stopPropagation();navigate(view,true)}
  },true);
 }catch(error){/* Files outside this origin retain their normal navigation. */}
}
function ensureFrame(view){
 if(frames.has(view))return frames.get(view);
 const frame=document.createElement('iframe');frame.className='erp-shell-page';frame.title='KONAK ERP '+view;frame.setAttribute('allow','camera; clipboard-write');frame.setAttribute('referrerpolicy','strict-origin-when-cross-origin');
 const record={frame,loaded:false};frames.set(view,record);
 const loadWatchdog=setTimeout(()=>{if(!record.loaded&&selected===view)showRecovery('Sipariş ekranı yüklenemedi. İnternet veya sunucu bağlantısını kontrol edip yeniden deneyin.');},12000);
 frame.addEventListener('load',()=>{
  try{
   const url=new URL(frame.contentWindow.location.href);
   if(url.pathname==='/magaza/'||url.pathname.endsWith('/index.html')){
    if(view==='orders'){frame.src=iframeAddress('orders');return}
    frame.remove();frames.delete(view);navigate('orders',true);return;
   }
  }catch(e){}
  clearTimeout(loadWatchdog);hideEmbeddedChrome(frame);record.loaded=true;
  if(selected===view){showFrame(view);notice.hidden=true}
 });
 stage.append(frame);frame.src=iframeAddress(view);
 return record;
}
function showFrame(view){
 for(const [key,value] of frames)value.frame.classList.toggle('active',key===view);
}
function navigate(view,push){
 if(!menus[view]||allowed[view]===false)return;
 selected=view;
 closeMobileMenu();
 document.querySelectorAll('[data-view]').forEach(node=>{if(node.tagName==='A'){if(node.dataset.view===view)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current')}});
 if(push&&view==='orders'){
  const orders=frames.get('orders');
  const currentPath=orders?.frame.contentDocument?.location.pathname;
  if(orders?.loaded&&currentPath&&currentPath!==new URL(menus.orders,location.href).pathname){
   orders.frame.remove();
   frames.delete('orders');
  }
 }
 const record=ensureFrame(view);
 if(record.loaded){showFrame(view);notice.hidden=true;if(view==='orders')record.frame.contentWindow.postMessage({type:'konak-erp-refresh-orders'},location.origin);if(view==='whatsapp')record.frame.contentWindow.postMessage({type:'konak-erp-refresh-whatsapp'},location.origin)}
 else{notice.textContent='Bölüm açılıyor...';notice.hidden=false}
 if(push){const url=new URL(location.href);url.searchParams.set('view',view);history.pushState({view},'',url.pathname+url.search+url.hash)}
 document.title='KONAK ERP | '+({orders:'Siparişler',quotes:'Teklif Siparişleri',appointments:'Montaj Randevu',missing:'Eksik Ürünler',products:'Ürünler',workshop:'Atölye',customers:'Müşteriler',cash:'Kasa',reports:'Raporlar',activity:'Personel Hareketleri',calendar:'Takvim',whatsapp:'WhatsApp Gelen Kutusu',notifications:'Bildirim Merkezi',company:'Hesabım'}[view]||'Mağaza');
}
async function initialize(){
 let initializationError=null;
 waClear();
 authenticated=false;
 Object.assign(allowed,defaults);
 try{
  if(!client)throw new Error('Supabase bağlantı kitaplığı yüklenemedi');
  const session=(await waitFor(client.auth.getSession(),10000,'Oturum')).data?.session;
  if(session?.user){
   authenticated=true;
   const {data:members,error}=await waitFor(client.from('erp_members').select('organization_id,role').eq('user_id',session.user.id),10000,'Personel üyeliği');
   if(error)throw error;
   const chosen=(members||[]).find(m=>m.organization_id===new URLSearchParams(location.search).get('org'))||(members||[])[0];
   if(chosen){
    const previousOrg=orgId;
    orgId=chosen.organization_id;
    if(previousOrg!==orgId&&frames.has('whatsapp')){frames.get('whatsapp').frame.remove();frames.delete('whatsapp')}
    if(chosen.role!=='staff')Object.keys(allowed).forEach(key=>allowed[key]=true);
    else{
     const {data:rows,error:permissionError}=await waitFor(client.from('erp_member_permissions').select('menu_key,can_view').eq('organization_id',orgId).eq('user_id',session.user.id),10000,'Yetki');
     if(permissionError)throw permissionError;
     for(const row of rows||[])if(row.menu_key in allowed&&row.menu_key!=='activity')allowed[row.menu_key]=!!row.can_view;
     allowed.activity=false;
     const savedKeys=new Set((rows||[]).map(row=>row.menu_key));
     if(!savedKeys.has('missing'))allowed.missing=allowed.workshop;
     if(!savedKeys.has('quotes'))allowed.quotes=allowed.orders;
     if(!savedKeys.has('appointments'))allowed.appointments=allowed.orders;
     if(!savedKeys.has('notifications'))allowed.notifications=allowed.orders;
     allowed.company=true;
    }
    allowed.whatsapp=orgId==='8efe5730-8513-45a3-8e9a-aabec93add6f';
   }else Object.keys(allowed).forEach(key=>allowed[key]=(key==='orders'||key==='company'));
  }else {Object.keys(allowed).forEach(key=>allowed[key]=(key==='orders'||key==='company'));for(const record of frames.values())record.frame.remove();frames.clear()}
 }catch(error){
  initializationError=error;
  authenticated=false;
  Object.keys(allowed).forEach(key=>allowed[key]=(key==='orders'||key==='company'));
  console.warn('KONAK ERP menü yetkileri okunamadı',error?.message);
 }
 for(const [key,record] of frames){if(!allowed[key]){record.frame.remove();frames.delete(key)}}
 for(const link of navigation.querySelectorAll('[data-view]'))link.hidden=!allowed[link.dataset.view];
 navigation.style.visibility=authenticated?'visible':'hidden';
 document.querySelector('.erp-shell-account-wrap').hidden=!authenticated;
 document.body.classList.toggle('erp-shell-guest',!authenticated);
 document.querySelector('.erp-shell-brand').href=authenticated?'./?view=orders':'../erp/';
 if(!authenticated)closeAccountMenu();
 if(initializationError){
  notice.hidden=false;
  showRecovery('Oturum veya veritabanı bağlantısı kurulamadı: '+String(initializationError.message||initializationError));
  return;
 }
 const requested=new URLSearchParams(location.search).get('view')||'orders';
 const fallback=Object.keys(menus).find(key=>allowed[key])||'orders';
 navigate(allowed[requested]===false?fallback:requested,false);
 void waPoll();
}
const accountTrigger=document.getElementById('erp-account-trigger'),accountMenu=document.getElementById('erp-account-menu');
function closeAccountMenu(){accountMenu.hidden=true;accountTrigger.setAttribute('aria-expanded','false')}
accountTrigger.addEventListener('click',event=>{
 event.stopPropagation();
 accountMenu.hidden=!accountMenu.hidden;
 accountTrigger.setAttribute('aria-expanded',String(!accountMenu.hidden));
});
document.addEventListener('click',event=>{if(!event.target.closest('.erp-shell-account-wrap'))closeAccountMenu()});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeAccountMenu()});
function showPasswordSection(){
 navigate('company',true);
 const record=frames.get('company');
 const reveal=()=>{
  try{const target=record.frame.contentDocument?.getElementById('security');if(target){target.scrollIntoView({block:'start'});record.frame.contentWindow.location.hash='security'}}catch(e){}
 };
 if(record.loaded)reveal();else record.frame.addEventListener('load',reveal,{once:true});
}
document.querySelectorAll('[data-account-action]').forEach(button=>button.addEventListener('click',async()=>{
 const action=button.dataset.accountAction;closeAccountMenu();
 if(action==='password'){showPasswordSection();return}
 if(action==='logout'){
  button.disabled=true;
  waClear();
  try{const {error}=await client.auth.signOut();if(error)throw error;
   window.location.replace(new URL('../erp/',location.href).href);
  }catch(error){alert('Çıkış yapılamadı: '+(error?.message||'Bilinmeyen hata'))}
  finally{button.disabled=false}
 }
}));
document.addEventListener('click',event=>{
 const link=event.target.closest?.('a[href]');if(!link||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
 const view=link.dataset.view||routeFromUrl(link.href);
 if(view){event.preventDefault();closeAccountMenu();navigate(view,true)}
});
window.addEventListener('popstate',()=>{const view=new URLSearchParams(location.search).get('view')||'orders';navigate(view,false)});
let sessionRefreshTimer;
window.addEventListener('storage',event=>{
 if(event.key&&event.key.includes('auth-token')){
  clearTimeout(sessionRefreshTimer);
  sessionRefreshTimer=setTimeout(()=>initialize(),120);
 }
});
window.addEventListener('message',event=>{
 if(event.origin!==location.origin)return;
 if(event.data?.type==='konak-erp-members-changed'){initialize();return}
 if(event.data?.type==='konak-erp-org-changed'&&/^[0-9a-f-]{36}$/i.test(String(event.data.org||''))){
  orgId=event.data.org;
  const url=new URL(location.href);url.searchParams.set('org',orgId);history.replaceState(history.state,'',url.pathname+url.search+url.hash);
  for(const [key,record] of frames)if(record.frame.contentWindow!==event.source){record.frame.remove();frames.delete(key)}
  initialize();
 }
});
// Create orders iframe only after session initialization to avoid parallel auth on iOS.
initialize().catch(error=>{notice.hidden=false;showRecovery('Başlatma başarısız: '+String(error?.message||error));});
})();