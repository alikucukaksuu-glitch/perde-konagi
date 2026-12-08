const M=window.PKHomeModel;
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
export function mount(client) {
  const root=document.getElementById('view-home-vitrin');
  if(root.dataset.mounted) return;
  root.dataset.mounted='true';
  let live,draft,sections=[],products=[],dirty=false,loading=false,saving=false,dragged=null,frame,previewDesign;
  const note=el('p');note.className='hv-admin-note';note.setAttribute('role','status');
  const controls=el('div'),list=el('div'),toolbar=el('div'),preview=el('div');
  controls.className='hv-admin-controls';toolbar.className='hv-admin-toolbar';list.className='hv-admin-list';
  const h=el('h2','Ana Sayfa Vitrin Tasarımı');
  const liveLabel=el('strong');
  function button(label,fn){const b=el('button',label);b.type='button';b.addEventListener('click',fn);return b;}
  function options(values,current) {
    const select=el('select');
    for(const [value,label] of values){const o=el('option',label);o.value=value;select.append(o);}
    select.value=current;return select;
  }
  function field(label,input) {const l=el('label');l.className='hv-admin-field';l.append(el('span',label),input);return l;}
  function mark(){dirty=true;note.textContent='Düzenlenen taslak henüz yayınlanmadı.';}
  function bind(obj,key,label,type='text') {
    const input=el('input');input.type=type;
    if(type==='checkbox')input.checked=!!obj[key];else input.value=obj[key]??'';
    if(type==='number'){input.min=1;input.max=100;}
    input.oninput=()=>{obj[key]=type==='checkbox'?input.checked:type==='number'?Number(input.value):input.value;mark();};
    return field(label,input);
  }
  function action(fn){
    return async()=>{if(saving)return;saving=true;root.setAttribute('aria-busy','true');root.inert=true;
      try{await fn();}catch(e){note.textContent=e.message||'İşlem tamamlanamadı.';}
      finally{saving=false;root.inert=false;root.removeAttribute('aria-busy');}};
  }
  function validate(){
    for(const s of sections){
      if(!s.title.trim())throw Error('Her bölümün bir başlığı olmalı.');
      if(s.kind==='banners'){
        for(const b of s.banners)if(!b.title.trim() || !M.localLink(b.href) || (b.image && !M.imageLink(b.image)))throw Error('Banner başlığını, site içi bağlantısını ve görselini kontrol edin.');
      }else if(!Number.isInteger(s.count)||s.count<1||s.count>100)throw Error('Ürün sayısı 1 ile 100 arasında olmalı.');
      if(s.kind==='offers' && M.dateBound(s.start)>=M.dateBound(s.end,true))throw Error('Bitiş tarihi başlangıçtan sonra olmalı.');
    }
  }
  async function persist(row,changes){
    const revision=crypto.randomUUID();
    const {data,error}=await client.from('shop_home_layouts').update({...changes,revision}).eq('stage',row.stage).eq('revision',row.revision).select('stage,design,sections,revision').maybeSingle();
    if(error)throw Error('Ayar kaydedilemedi. Bağlantınızı ve yönetici yetkinizi kontrol edin.');
    if(!data)throw Error('Ayarlar başka bir oturumda değişti. Güncel ayarları yükleyip tekrar deneyin.');
    return data;
  }
  async function saveDraft(){
    validate();draft=await persist(draft,{design:'collections',sections:structuredClone(sections)});dirty=false;
    note.textContent='Taslak kaydedildi.';
  }
  async function changeDesign(design){
    live=await persist(live,{design});updateLive();note.textContent='Yayındaki vitrin tasarımı değiştirildi.';
  }
  const oldButton=button('Eski Tasarım',action(()=>changeDesign('legacy')));
  const newButton=button('Yeni Tasarım',action(()=>changeDesign('collections')));
  function updateLive(){
    liveLabel.textContent='Yayında · '+(live.design==='legacy'?'Eski Tasarım':'Yeni Tasarım');
    oldButton.disabled=live.design==='legacy';newButton.disabled=live.design==='collections';
  }
  controls.append(liveLabel,oldButton,newButton);
  function move(s,delta) {
    const i=sections.indexOf(s),to=i+delta;if(to<0||to>=sections.length)return;
    sections.splice(i,1);sections.splice(to,0,s);mark();renderList();
  }
  function pickProducts(s,box) {
    const mode=options([['auto','Otomatik sıralama'],['manual','Manuel sıralama']],s.sort);
    mode.onchange=()=>{s.sort=mode.value;mark();};
    box.append(field('Ürün sıralaması',mode),bind(s,'count','Gösterilecek ürün sayısı','number'));
    const picker=el('details'),summary=el('summary','Ürün seçimi ve sırası'),chosen=el('div');
    const select=options([['','Ürün seçin'],...products.map(p=>[p.slug,p.title])],'');
    const names=new Map(products.map(p=>[p.slug,p.title]));
    function render(){
      chosen.replaceChildren();
      s.products.forEach((slug,i)=>{
        const line=el('div');line.className='hv-admin-selected';line.append(el('span',names.get(slug)||slug));
        for(const [label,delta] of [['↑',-1],['↓',1]]){
          const b=button(label,()=>{[s.products[i],s.products[i+delta]]=[s.products[i+delta],s.products[i]];s.sort='manual';mode.value='manual';mark();render();});
          b.disabled=i+delta<0||i+delta>=s.products.length;b.setAttribute('aria-label',label==='↑'?'Ürünü yukarı taşı':'Ürünü aşağı taşı');line.append(b);
        }
        line.append(button('Çıkar',()=>{s.products.splice(i,1);mark();render();}));chosen.append(line);
      });
    }
    select.onchange=()=>{if(select.value&&!s.products.includes(select.value)){s.products.push(select.value);mark();render();}select.value='';};
    picker.append(summary,el('p',s.kind==='custom'?'Bu bölümde göstermek istediğiniz ürünleri seçin.':'Seçim boşsa bu bölüme uygun tüm ürünler kullanılır.'),select,chosen);box.append(picker);render();
  }
  function banners(s,box){
    for(const [i,b] of s.banners.entries()){
      const group=el('fieldset');group.append(el('legend',i===0?'Sol banner':'Sağ banner'));
      const family=options(Object.entries(M.families).filter(([,v])=>v[1]).map(([k,v])=>[k,v[0]]),b.family);
      const href=bind(b,'href','Kategori bağlantısı');
      family.onchange=()=>{b.family=family.value;b.href=M.families[b.family][1];href.querySelector('input').value=b.href;mark();};
      const image=bind(b,'image','Görsel adresi'), upload=el('input');upload.type='file';upload.accept='image/jpeg,image/png,image/webp,image/avif';
      upload.onchange=action(async()=>{
        const f=upload.files[0];if(!f)return;
        const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif'}[f.type];
        if(!ext||f.size>5242880)throw Error('En fazla 5 MB boyutunda JPG, PNG, WebP veya AVIF seçin.');
        const path=crypto.randomUUID()+'.'+ext, bucket=client.storage.from('shop-home-banners');
        const {error}=await bucket.upload(path,f,{contentType:f.type,upsert:false});if(error)throw Error('Banner yüklenemedi.');
        b.image=bucket.getPublicUrl(path).data.publicUrl;image.querySelector('input').value=b.image;mark();note.textContent='Banner taslağa eklendi.';
      });
      group.append(field('Koleksiyon',family),bind(b,'title','Banner başlığı'),bind(b,'description','Kısa açıklama'),href,image,field('Banner görseli yükle',upload));box.append(group);
    }
  }
  function renderList(openId) {
    list.replaceChildren();
    sections.forEach((s,i)=>{
      const row=el('article'),head=el('div'),edit=el('details'),summary=el('summary',s.title.replace('{ay}','Bu'));
      head.className='hv-admin-row';const handle=el('span','⠿');handle.draggable=true;handle.title='Sürükleyerek sırala';
      handle.ondragstart=e=>{dragged=s;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',s.id);};
      handle.ondragend=()=>{dragged=null;};row.ondragover=e=>{if(dragged)e.preventDefault();};
      row.ondrop=e=>{if(!dragged)return;e.preventDefault();move(dragged,i-sections.indexOf(dragged));dragged=null;};
      const up=button('↑',()=>move(s,-1)),down=button('↓',()=>move(s,1));up.disabled=i===0;down.disabled=i===sections.length-1;
      up.setAttribute('aria-label','Bölümü yukarı taşı');down.setAttribute('aria-label','Bölümü aşağı taşı');
      head.append(handle,bind(s,'visible','Göster','checkbox'),up,down);
      edit.open=s.id===openId;
      const box=el('div');box.className='hv-admin-fields';
      const name=bind(s,'title','Bölüm başlığı');
      name.addEventListener('input',()=>{summary.textContent=s.title;});
      box.append(name,bind(s,'description','Açıklama'));
      if(s.kind==='banners') banners(s,box);else pickProducts(s,box);
      if(s.kind==='offers'){
        box.append(bind(s,'start','Vitrin başlangıcı · İstanbul','datetime-local'),bind(s,'end','Vitrin bitişi · İstanbul','datetime-local'),bind(s,'countdown','Geri sayımı göster','checkbox'));
        const campaign=button('Ürün kampanyalarını yönet',()=>document.querySelector('[data-section="coupons"]').click());
        box.append(el('p','İndirim ve ürün kampanyası tarihleri Kampanyalar alanından gelir. Bu tarihler vitrin gösterimini sınırlar.'),campaign);
      }
      edit.append(summary,box);row.append(head,edit);list.append(row);
    });
  }
  function sendPreview(){
    if(frame?.contentWindow)frame.contentWindow.postMessage({type:'pk-home-preview',config:{design:previewDesign,sections}},location.origin);
  }
  window.addEventListener('message',e=>{if(e.origin===location.origin && frame && e.source===frame.contentWindow && e.data?.type==='pk-home-ready')sendPreview();});
  function showPreview(){
    validate();previewDesign='collections';preview.replaceChildren();const bar=el('div');bar.className='hv-admin-toolbar';
    frame=el('iframe');frame.title='Ana sayfa vitrin ön izlemesi';frame.src='index.html?vitrin-onizleme=1#pk-home-vitrin';
    for(const [label,width] of [['Bilgisayar','100%'],['Tablet','820px'],['Mobil','390px']])bar.append(button(label,()=>frame.style.width=width));
    bar.append(button('Ön izlemeyi kapat',()=>{preview.replaceChildren();frame=null;}));preview.append(bar,frame);preview.scrollIntoView({block:'start'});
  }
  const kind=options(Object.entries(M.kinds),'custom');
  toolbar.append(field('Bölüm türü',kind),button('Bölüm ekle',()=>{
    if(sections.length>=60){note.textContent='En fazla 60 bölüm eklenebilir.';return;}
    const s=kind.value==='banners'?structuredClone(M.defaults.find(x=>x.kind==='banners')):M.section(kind.value);
    s.id=crypto.randomUUID();sections.push(s);mark();renderList(s.id);list.lastElementChild.scrollIntoView({block:'center'});
  }),button('Taslağı kaydet',action(saveDraft)),button('Ön izleme',action(showPreview)),button('Yeni tasarımı yayınla',action(async()=>{
    validate();if(dirty)await saveDraft();live=await persist(live,{design:'collections',sections:structuredClone(sections)});updateLive();note.textContent='Yeni vitrin yayınlandı.';
  })),button('Güncel ayarları yükle',action(async()=>{
    if(dirty && !confirm('Kaydedilmemiş taslağın yerine güncel ayarlar yüklensin mi?'))return;await load();
  })));
  async function load(){
    if(loading)return;loading=true;
    try{
      const [layouts,catalog]=await Promise.all([client.from('shop_home_layouts').select('*'),client.rpc('shop_home_feed',{preview:true})]);
      if(layouts.error||catalog.error)throw Error('Vitrin ayarları alınamadı.');
      live=layouts.data.find(r=>r.stage==='live');draft=layouts.data.find(r=>r.stage==='draft');
      if(!live||!draft)throw Error('Bu işlem için yönetici erişimi gerekiyor.');
      products=catalog.data.products;sections=structuredClone(draft.sections);dirty=false;updateLive();renderList();root.replaceChildren(h,controls,toolbar,note,list,preview);note.textContent='';
    }catch(e){note.textContent=e.message;root.replaceChildren(h,note,button('Tekrar dene',load));}finally{loading=false;}
  }
  const observer=new MutationObserver(()=>{if(!root.hidden && !live)load();});
  observer.observe(root,{attributes:true,attributeFilter:['hidden']});
  if(!root.hidden)load();
}
