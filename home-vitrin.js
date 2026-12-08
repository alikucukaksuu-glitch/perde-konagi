(() => {
  'use strict';
  const M=window.PKHomeModel, legacy=document.getElementById('one-cikanlar');
  const root=document.getElementById('pk-home-vitrin');
  if(!root || !legacy) return;
  const preview=new URLSearchParams(location.search).has('vitrin-onizleme') && window.parent!==window;
  const legacyScripts=['catalog-live.js?v=tul-search-20261109-2','product-installment-badge.js?v=1','campaign-storefront.js?v=20261108-multi-3'];
  const money=new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY',maximumFractionDigits:2});
  let data, sections, previewConfig, offset=0, timer, nextBoundary, midnight, legacyLoaded=false, serial=0;
  let dialog, dialogSection, invoker, observers=[], favClient, sessionId, favVersion=0, favoriteTask;
  const saved=new Set(), busy=new Set();
  const clock=()=>Date.now()+offset;
  function el(tag,cls,content) {
    const n=document.createElement(tag);
    if(cls) n.className=cls;
    if(content!==undefined) n.textContent=content;
    return n;
  }
  function script(src) {
    return new Promise((resolve,reject)=>{const s=el('script');s.src=src;s.onload=resolve;s.onerror=reject;document.head.append(s);});
  }
  function cleanup() {
    clearInterval(timer);
    observers.forEach(o=>o.disconnect());
    observers=[];
    if(dialog?.open) dialog.close();
    dialog?.remove();
    dialog=null;
  }
  function useLegacy() {
    cleanup();root.hidden=true;root.replaceChildren();legacy.hidden=false;
    if(!legacyLoaded) {
      legacyLoaded=true;
      legacyScripts.forEach(src=>{const s=el('script');s.async=false;s.src=src;document.head.append(s);});
    }
  }
  function status(message,login=false) {
    let n=document.getElementById('pk-hv-message');
    if(!n){n=el('div','hv-toast');n.id='pk-hv-message';n.setAttribute('role','status');document.body.append(n);}
    n.replaceChildren(document.createTextNode(message));
    if(login){const a=el('a','','Giriş yap');a.href='hesabim.html';n.append(' ',a);}
    n.hidden=false;clearTimeout(n.hideTimer);n.hideTimer=setTimeout(()=>n.hidden=true,6000);
  }
  function paintFavorites() {
    document.querySelectorAll('.hv-heart').forEach(b=>{
      const active=saved.has(b.dataset.slug);
      b.setAttribute('aria-pressed',String(active));
      b.setAttribute('aria-label',b.dataset.title+' · '+(active?'Favorilerden çıkar':'Favorilere ekle'));
      b.disabled=busy.has(b.dataset.slug);
    });
  }
  async function loadFavorites(id) {
    const version=++favVersion;sessionId=id;saved.clear();paintFavorites();
    if(!id) return;
    const {data:rows,error}=await favClient.from('customer_favorites').select('product_slug').eq('user_id',id);
    if(error || version!==favVersion) return;
    rows.forEach(r=>saved.add(r.product_slug));paintFavorites();
  }
  function enableFavorites() {
    if(!favoriteTask) favoriteTask=(async()=>{
      if(!window.supabase) await script('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.0/dist/umd/supabase.js');
      favClient=window.supabase.createClient(M.endpoint,M.publicKey);
      const {data:auth}=await favClient.auth.getSession();
      await loadFavorites(auth.session?.user.id);
      favClient.auth.onAuthStateChange((_,s)=>{if(s?.user.id!==sessionId)setTimeout(()=>loadFavorites(s?.user.id),0);});
    })().catch(e=>{favoriteTask=null;throw e;});
    return favoriteTask;
  }
  async function toggleFavorite(p) {
    if(preview) return status('Ön izlemede favori değişiklikleri kaydedilmez.');
    if(busy.has(p.slug)) return;
    busy.add(p.slug);paintFavorites();
    try {
      if(!localStorage.getItem('sb-rwylhxrtggsicieuyjrm-auth-token') && !favClient) return status('Favorilere eklemek için hesabınıza giriş yapın.',true);
      await enableFavorites();
      const {data:auth}=await favClient.auth.getSession(), id=auth.session?.user.id;
      if(!id) return status('Favorilere eklemek için hesabınıza giriş yapın.',true);
      const removing=saved.has(p.slug);
      const query=favClient.from('customer_favorites');
      const result=removing ? await query.delete().eq('user_id',id).eq('product_slug',p.slug) :
        await query.upsert({user_id:id,product_slug:p.slug},{onConflict:'user_id,product_slug',ignoreDuplicates:true});
      if(result.error) throw result.error;
      if(id===sessionId){if(removing)saved.delete(p.slug);else saved.add(p.slug);}
      status(removing?'Ürün favorilerinizden çıkarıldı.':'Ürün favorilerinize eklendi.');
    } catch {status('Favori kaydedilemedi. Lütfen tekrar deneyin.');}
    finally {busy.delete(p.slug);paintFavorites();}
  }
  function titleOf(s) {
    let month=new Intl.DateTimeFormat('tr-TR',{month:'long',timeZone:'Europe/Istanbul'}).format(clock());
    return s.title.replace('{ay}',month);
  }
  function productCard(p,kind) {
    const article=el('article','hv-card'), media=el('div','hv-media'), photo=el('a','hv-photo');
    const href=window.pkProductPageUrl(p.slug,p.collection);photo.href=href;photo.setAttribute('aria-label',p.title);
    const src=M.photo(p);
    if(src){const img=el('img');img.loading='lazy';img.decoding='async';img.src=src;img.alt=p.title;photo.append(img);}
    else photo.textContent='Ürün görseli hazırlanıyor';
    const heart=el('button','hv-heart');heart.type='button';heart.dataset.title=p.title;heart.dataset.slug=p.slug;
    heart.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20.5 4.8a5.3 5.3 0 0 0-7.5 0l-1 1-1-1a5.3 5.3 0 0 0-7.5 7.5L12 21l8.5-8.7a5.3 5.3 0 0 0 0-7.5Z"/></svg>';
    heart.addEventListener('click',()=>toggleFavorite(p));media.append(photo,heart);
    const value=M.price(p,clock());
    if(value.discount){
      const percent=Math.round(100*(1-value.current/p.price));
      if(percent>0)media.append(el('span','hv-discount','%'+percent+' indirim'));
    }
    const name=el('h3'), link=el('a','',p.title);link.href=href;name.append(link);
    const info=el('div','hv-info');info.append(name);
    if(p.reviews>0) info.append(el('span','hv-rating','★ '+Number(p.stars).toLocaleString('tr-TR')+' ('+p.reviews+' değerlendirme)'));
    if(kind==='best') info.append(el('span','hv-fact','Bu ay '+p.sold+' adet satıldı'));
    if(p.stock!=null) info.append(el('span','hv-fact',p.stock===0?'Stokta yok':'Stokta '+p.stock+' adet'));
    const price=el('div','hv-price');
    if(value.discount) price.append(el('s','',money.format(p.price)));
    price.append(el('strong','',money.format(value.current)),el('small','',' / '+M.unit(p)));
    const action=el('a','hv-action','Ölçünü Seç ve İncele');action.href=href;info.append(price,action);
    article.append(media,info);return article;
  }
  function openAll(s,trigger) {
    if(!dialog){
      dialog=el('dialog','hv-dialog');document.body.append(dialog);
      dialog.addEventListener('close',()=>{dialogSection=null;invoker?.focus();});
    }
    invoker=trigger;dialogSection=s.id;
    const heading=el('h2','',titleOf(s));heading.id='hv-dialog-title';
    dialog.setAttribute('aria-labelledby',heading.id);
    const close=el('button','hv-close','Kapat');close.type='button';close.onclick=()=>dialog.close();
    const head=el('div','hv-dialog-head');head.append(heading,close);
    const grid=el('div','hv-all-grid');
    M.productsFor(s,data.products,clock()).forEach(p=>grid.append(productCard(p,s.kind)));
    dialog.replaceChildren(head,grid);dialog.showModal();paintFavorites();
  }
  function clockBox(end) {
    const box=el('div','hv-clock');box.dataset.end=end;box.setAttribute('aria-label','Kampanyanın bitmesine kalan süre');
    ['Gün','Saat','Dakika','Saniye'].forEach(label=>{const x=el('span');x.append(el('b','','00'),el('small','',label));box.append(x);});
    return box;
  }
  function shelf(s,items) {
    const wrap=el('section','hv-shelf'), top=el('div','hv-head'), label=el('div','hv-label');
    const h=el('h2','',titleOf(s));label.append(h);
    if(s.description) label.append(el('p','',s.description));top.append(label);
    if(s.kind==='offers' && s.countdown){
      const end=Math.min(M.dateBound(s.end,true),...items.map(p=>M.price(p,clock()).until));
      if(Number.isFinite(end)) top.append(clockBox(end));
    }
    const all=el('a','hv-all','Tümünü Gör');all.href='#vitrin-'+encodeURIComponent(s.id);
    all.onclick=e=>{e.preventDefault();openAll(s,all);};top.append(all);wrap.append(top);
    const rail=el('div','hv-rail'), track=el('div','hv-track');
    track.tabIndex=0;track.setAttribute('aria-label',titleOf(s));rail.append(track);
    items.slice(0,Math.max(1,Number(s.count)||15)).forEach(p=>track.append(productCard(p,s.kind)));
    const prev=el('button','hv-arrow hv-prev','‹'), next=el('button','hv-arrow hv-next','›');
    for(const [button,direction,label] of [[prev,-1,'Önceki ürünler'],[next,1,'Sonraki ürünler']]){
      button.type='button';button.setAttribute('aria-label',label);button.onclick=()=>track.scrollBy({left:direction*(track.clientWidth+parseFloat(getComputedStyle(track).columnGap)),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});rail.append(button);
    }
    const progress=el('div','hv-progress'), marker=el('span');progress.append(marker);
    const sync=()=>{
      const width=track.clientWidth,total=track.scrollWidth;if(!width)return;
      const overflow=total-width>2;
      prev.hidden=next.hidden=progress.hidden=!overflow;
      prev.disabled=track.scrollLeft<2;next.disabled=track.scrollLeft>=total-width-2;
      marker.style.width=(100*width/total)+'%';marker.style.left=(100*track.scrollLeft/total)+'%';
    };
    track.addEventListener('scroll',sync,{passive:true});
    const obs=new ResizeObserver(sync);obs.observe(track);observers.push(obs);
    wrap.append(rail,progress);return wrap;
  }
  function bannerPair(s) {
    const pair=el('section','hv-pair');pair.setAttribute('aria-label',titleOf(s));
    if(s.description) pair.append(el('p','hv-pair-description',s.description));
    for(const b of s.banners || []){
      const items=data.products.filter(p=>M.matches(p,b.family));
      const href=M.localLink(b.href);if(!items.length || !href) continue;
      const a=el('a','hv-banner');a.href=href;
      const img=el('img');img.alt='';img.loading='lazy';img.decoding='async';
      const src=M.imageLink(b.image) || (b.family==='zebra'?'zebra-koleksiyon.png':M.photo(items.find(p=>M.photo(p))||items[0]));
      if(src){img.src=src;a.append(img);}
      const copy=el('div','hv-banner-copy');copy.append(el('h3','',b.title));
      if(b.description) copy.append(el('p','',b.description));
      copy.append(el('span','hv-banner-link','Koleksiyonu Keşfet →'));a.append(copy);pair.append(a);
    }
    return pair.querySelector('a') ? pair:null;
  }
  function draw(){
    const priorDialog=dialogSection;cleanup();
    const fragment=document.createDocumentFragment(), now=clock();
    nextBoundary=midnight;
    for(const p of data.products)for(const c of p.offers || []) {
      for(const t of [Date.parse(c.starts),Date.parse(c.ends)]) if(t>now) nextBoundary=Math.min(nextBoundary,t);
    }
    for(const s of sections){
      if(!s.visible) continue;
      let node;
      if(s.kind==='banners') node=bannerPair(s);
      else {
        for(const t of [M.dateBound(s.start),M.dateBound(s.end,true)])if(t>now)nextBoundary=Math.min(nextBoundary,t);
        const items=M.productsFor(s,data.products,now);
        if(items.length) node=shelf(s,items);
      }
      if(node){node.id='vitrin-'+s.id;fragment.append(node);}
    }
    const wasHidden=root.hidden;
    root.replaceChildren(fragment);legacy.hidden=true;root.hidden=false;
    if(preview && wasHidden)requestAnimationFrame(()=>root.scrollIntoView({block:'start'}));
    window.pkCatalogSearchProducts=data.products.map(p=>[p.title,window.pkProductPageUrl(p.slug,p.collection)]);
    const restore=sections.find(s=>s.id===priorDialog);
    const trigger=restore && document.getElementById('vitrin-'+restore.id)?.querySelector('.hv-all');
    if(trigger) openAll(restore,trigger);
    paintFavorites();tick();timer=setInterval(tick,1000);
  }
  function nextMidnight(now){
    const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul'}).format(now);
    return M.dateBound(day)+86400000;
  }
  function tick(){
    const now=clock();
    if(now>=nextBoundary){
      const refresh=now>=midnight;
      if(refresh) midnight=nextMidnight(now);
      draw();if(refresh) refreshFeed(true);return;
    }
    root.querySelectorAll('.hv-clock').forEach(box=>{
      const seconds=Math.max(0,Math.ceil((Number(box.dataset.end)-now)/1000));
      [Math.floor(seconds/86400),Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60].forEach((n,i)=>{
        const cell=box.children[i].firstElementChild,txt=String(n).padStart(2,'0');if(cell.textContent!==txt)cell.textContent=txt;
      });
    });
  }
  function apply() {
    if(!data)return;
    const cfg=previewConfig || data;
    if(cfg.design!=='collections') return useLegacy();
    sections=cfg.sections;
    if(!Array.isArray(sections)||!Array.isArray(data.products)) return useLegacy();
    draw();
    try{if(!preview && localStorage.getItem('sb-rwylhxrtggsicieuyjrm-auth-token')) enableFavorites().catch(()=>{});}catch{}
  }
  async function refreshFeed(background=false){
    const round=++serial;
    try{
      const r=await fetch(M.endpoint+'/rest/v1/rpc/shop_home_feed',{method:'POST',headers:{apikey:M.publicKey,'Content-Type':'application/json'},body:JSON.stringify({preview}),cache:'no-store',signal:AbortSignal.timeout(8000)});
      if(!r.ok)throw Error();const result=await r.json();if(round!==serial)return;
      data=result;offset=Date.parse(data.now)-Date.now();midnight=nextMidnight(clock());apply();
    }catch{if(round===serial && !background)useLegacy();}
  }
  if(preview) {
    window.addEventListener('message',e=>{if(e.origin!==location.origin || e.source!==window.parent || e.data?.type!=='pk-home-preview')return;previewConfig=e.data.config;apply();});
    window.parent.postMessage({type:'pk-home-ready'},location.origin);
  }
  refreshFeed();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && data && clock()>=midnight) refreshFeed(true);});
})();
