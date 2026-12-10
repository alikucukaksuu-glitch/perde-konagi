const base='https://rwylhxrtggsicieuyjrm.supabase.co/rest/v1/';
const key='sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
const $=id=>document.getElementById(id);
const money=new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'});
async function rpc(name,args){
 const response=await fetch(base+'rpc/'+name,{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(args)});
 if(!response.ok)throw Error('Fiyat doğrulanamadı.');
 return response.json();
}
const rooms=['Salon','Yatak Odası','Çocuk Odası','Misafir Odası','Oturma Odası','Mutfak','Çalışma Odası','Diğer'];
const groups=[['tul','Tül','tulle_count'],['guneslik','Güneşlik','shade_count'],['fon','Fon','drape_count']];
const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
let active,lines=[];
function persist(){localStorage.setItem('pk-apartment-draft-'+active.id,JSON.stringify(lines))}
function refresh(){const count=lines.filter(l=>l.slug&&l.width>0&&l.height>0).length;$('progress').textContent=count+' / '+lines.length+' ürün için model ve ölçü girildi';$('bar').value=count;$('bar').max=lines.length||1}
async function read(path){const r=await fetch(base+path,{headers:{apikey:key,Authorization:'Bearer '+key}});if(!r.ok)throw Error();return r.json()}
function field(parent,title,input){const l=el('label',title);l.append(input);parent.append(l);return input}
function select(options,value){const s=el('select');for(const [id,name] of options)s.add(new Option(name,id));s.value=value;return s}
function edit(p,products){active=p;let saved;try{saved=JSON.parse(localStorage.getItem('pk-apartment-draft-'+p.id))}catch{}lines=Array.isArray(saved)?saved:groups.flatMap(([category,,key])=>Array.from({length:p[key]},(_,i)=>({category,room:rooms[i%rooms.length],slug:'',width:'',height:''})));$('editor').hidden=false;$('summary').textContent=p.layout+' '+p.title+' · %'+p.discount_percent;$('rooms').replaceChildren();
for(const [category,title] of groups){const group=el('section');group.append(el('h3',title+' perdeler'));for(const item of lines.filter(l=>l.category===category)){const f=el('fieldset');f.append(el('legend',title));const room=field(f,'Oda / pencere',el('input'));room.value=item.room;room.setAttribute('list','room-options');const model=field(f,'Model',select([['','Model seçin'],...products.filter(x=>x.collection===category&&(!p.allowed_slugs.length||p.allowed_slugs.includes(x.slug))).map(x=>[x.slug,x.title])],item.slug));item.slug=model.value;for(const [prop,name] of [['width','En (cm)'],['height','Boy (cm)']]){const input=field(f,name,el('input'));input.type='number';input.min='1';input.value=item[prop];input.oninput=()=>{item[prop]=input.value;persist();refresh()}}
room.oninput=()=>{item.room=room.value;persist()};model.onchange=()=>{item.slug=model.value;persist();refresh()};const remove=el('button','Kaldır');remove.onclick=()=>{lines.splice(lines.indexOf(item),1);persist();edit(p,products)};f.append(remove);group.append(f)}const add=el('button','+ '+title+' ekle');add.onclick=()=>{lines.push({category,room:'Salon',width:'',height:'',slug:''});persist();edit(p,products)};group.append(add);$('rooms').append(group)}refresh()}
async function start(){const [packs,products,details]=await Promise.all([read('shop_apartment_packages?active=eq.true&select=*&order=display_order'),read('shop_products?is_active=eq.true&visibility=eq.published&select=slug,title,collection'),read('shop_product_details?display_status=eq.published&select=slug,stock_qty')]);const sale=new Set(details.filter(d=>d.stock_qty===null||d.stock_qty>0).map(d=>d.slug));const list=el('datalist');list.id='room-options';rooms.forEach(x=>list.append(new Option(x,x)));document.body.append(list);for(const p of packs){const c=el('article');c.className='card'+(p.recommended?' recommended':'');if(p.recommended){const badge=el('span','Önerilen Paket');badge.className='badge';c.append(badge)}c.append(el('strong',p.layout),el('h2',p.title),el('p',p.tulle_count+' tül · '+p.shade_count+' güneşlik · '+p.drape_count+' fon'),el('p','%'+p.discount_percent+' paket indirimi'));const starting=el('p','Başlangıç fiyatı hesaplanıyor…');
 c.append(starting);
 const button=el('button','Paketi Oluştur');
 button.disabled=true;
 rpc('shop_apartment_starting_quote',{p_package:p.id}).then(quote=>{
  if(!quote){starting.textContent='Bu içerik için uygun model bulunamadı.';return}
  starting.textContent='Başlangıç fiyatı '+money.format(quote.total);
  button.disabled=false;
 }).catch(()=>{starting.textContent='Başlangıç fiyatı doğrulanamadı.'});
 button.onclick=()=>{edit(p,products.filter(x=>sale.has(x.slug)));$('editor').scrollIntoView({block:'start'})};c.append(button);$('packages').append(c)}if(!packs.length)$('status').textContent='Şu anda satışa açık daire paketi bulunmuyor.'}
$('save').onclick=()=>{persist();$('status').textContent='Paket taslağınız bu cihazda kaydedildi.'};start().catch(()=>{$('status').textContent='Paket bilgileri yüklenemedi. Lütfen tekrar deneyin.'});