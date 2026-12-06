const definitions = {
  price: {
    sheet: 'Fiyat', headers: ['Ürün kodu','Ürün adı','Mevcut baz fiyat (TL)','Yeni baz fiyat (TL)'],
    help: 'Sitedeki ürün koduna ait yeni baz fiyatı yazın. Yeni fiyatı boş olan satırlar atlanır.',
    button: 'fiyat değişikliğini onayla'
  },
  stock: {
    sheet: 'Stok', headers: ['Ürün kodu','Ürün adı','Mevcut stok','Yeni stok'],
    help: 'Stoku adet olarak yazın. Takipsiz stok için “Takipsiz” yazın. Yeni stok boşsa satır atlanır.',
    button: 'stok değişikliğini onayla'
  },
  draft: {
    sheet: 'Taslak', headers: ['Ürün kodu','Ürün adı','Koleksiyon','Baz fiyat (TL)'],
    help: 'Aktarılacak satırlara kod, ad, koleksiyon ve baz fiyat girin. Fiyatı boş olan satırlar atlanır. Taslakları Ürünler bölümünden tamamlayabilirsiniz. Koleksiyon kodları: zebra, mat-stor, plise, ahsap-jaluzi, tul.',
    button: 'yeni taslak oluştur'
  }
};
const categories = new Set(['zebra','mat-stor','plise','ahsap-jaluzi','tul']);
const maxRows = 5000;
const text = value => String(value ?? '').trim();
const display = value => value === null ? 'Takipsiz' : String(value ?? '—');

function amount(raw, stock) {
  const value = text(raw);
  if (stock && value.toLocaleLowerCase('tr-TR') === 'takipsiz') return null;
  if (!(stock ? /^\d+$/ : /^\d+(?:[.,]\d{1,2})?$/).test(value))
    throw Error(stock ? 'Stok sıfır veya pozitif bir tam sayı olmalı.' : 'Fiyat en fazla iki ondalık basamak içermeli.');
  const n = Number(value.replace(',', '.'));
  if (stock ? n > 2147483647 : n < 1 || n > 100000) throw Error('Değer izin verilen aralığın dışında.');
  return n;
}

export function readRows(xlsx, book, mode) {
  const {sheet, headers} = definitions[mode];
  const data = book.Sheets[sheet];
  if (!data || !data['!ref']) throw Error('Seçilen işlem için “'+sheet+'” sayfası bulunamadı.');
  const range = xlsx.utils.decode_range(data['!fullref'] || data['!ref']);
  if (range.e.r > maxRows || range.e.c >= headers.length || range.s.r || range.s.c)
    throw Error('Şablon dört sütun ve en fazla 5.000 ürün satırı içerebilir.');
  const rows = [];
  for (let row=0; row<=range.e.r; row++) {
    const values = headers.map((_, col) => {
      const cell = data[xlsx.utils.encode_cell({r:row,c:col})];
      if (cell?.f || cell?.F || cell?.t === 'e') throw Error((row+1)+'. satırda formül veya hücre hatası var.');
      return cell?.v ?? '';
    });
    if (row===0) {
      if (headers.some((h,i)=>h!==values[i])) throw Error('Sütun başlıkları şablonla eşleşmiyor.');
    } else if (values.some(v=>text(v)!=='')) rows.push({line:row+1,values});
  }
  return rows;
}

export function preview(mode, rows, catalog) {
  const seen=new Set();
  return rows.map(({line,values})=>{
    const [rawSlug,title,base,next]=values;
    const slug=text(rawSlug);
    const row={line,slug,old:undefined,next:undefined,status:'Atlandı',action:false};
    try {
      if (text(next)==='') return row;
      if (!slug) throw Error('Ürün kodu eksik.');
      if (seen.has(slug)) throw Error('Ürün kodu birden fazla satırda var.');
      seen.add(slug);
      const item=catalog.get(slug);
      if (mode==='draft') {
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length<3 || slug.length>90)
          throw Error('Ürün kodu 3–90 karakter olmalı. Küçük Latin harfi, sayı ve tire kullanın.');
        if (text(title).length<5 || text(title).length>160) throw Error('Ürün adı 5–160 karakter olmalı.');
        if (!categories.has(text(base))) throw Error('Koleksiyon kodunu kontrol edin.');
        const price=amount(next,false);
        row.record={slug,title:text(title),collection:text(base),price_per_sqm:price,visibility:'draft',is_active:false};
        row.next=row.record.title+' · '+row.record.collection+' · '+price+' TL';
        if (item) {
          if (item.visibility==='draft' && !item.is_active && item.title===row.record.title && item.collection===row.record.collection && Number(item.price_per_sqm)===price) {
            row.status='Taslak zaten mevcut';return row;
          }
          throw Error('Kod başka bir üründe kullanılıyor.');
        }
      } else {
        if (!item) throw Error('Sitede bu kodla ürün yok.');
        if (text(title)!==item.title) throw Error('Ürün adı şablonla eşleşmiyor.');
        const stock=mode==='stock';
        if (stock && !item.detail) throw Error('Önce ürün düzenleyicide stok bilgilerini kaydedin.');
        row.old=stock ? item.detail.stock_qty : Number(item.price_per_sqm);
        row.next=amount(next,stock);
        if (row.old===row.next) {row.status='Zaten güncel';return row;}
        if (amount(base,stock)!==row.old) throw Error('Şablondan sonra değer değişti. Yeni şablon indirin.');
        if (stock && row.next===0 && item.is_active && item.visibility==='published')
          throw Error('Sıfır stok girmeden önce ürün düzenleyicide satışı kapatın.');
      }
      row.status='Onay bekliyor';row.action=true;
    } catch (error) {row.error=true;row.status=error.message;}
    return row;
  });
}

async function fetchPages(client, table, columns) {
  const rows=[];
  let start=0;
  for (;;) {
    const {data,error}=await client.from(table).select(columns).order('slug').range(start,start+499);
    if (error) throw Error('Katalog okunamadı. Sayfayı yenileyip tekrar deneyin.');
    rows.push(...data);
    if (!data.length) return rows;
    start+=data.length;
  }
}

async function loadCatalog(client) {
  const [products,details]=await Promise.all([
    fetchPages(client,'shop_products','slug,title,collection,price_per_sqm,is_active,visibility'),
    fetchPages(client,'shop_product_details','slug,stock_qty')
  ]);
  const bySlug=new Map(details.map(d=>[d.slug,d]));
  return new Map(products.map(p=>[p.slug,{...p,detail:bySlug.get(p.slug)}]));
}

export async function saveRow(client,mode,row) {
  let query;
  if (mode==='draft') {
    query=client.from('shop_products').insert(row.record);
  } else {
    const stock=mode==='stock';
    const table=stock?'shop_product_details':'shop_products';
    const col=stock?'stock_qty':'price_per_sqm';
    query=client.from(table).update({[col]:row.next}).eq('slug',row.slug);
    query=row.old===null ? query.is(col,null) : query.eq(col,row.old);
  }
  const {data,error}=await query.select('slug').maybeSingle();
  if (error || data?.slug!==row.slug)
    throw Error('Kayıt doğrulanamadı. Güncel durumu görmek için yeniden önizleyin.');
}

export function mount(client,refresh) {
  const el=id=>document.getElementById('import-'+id);
  const panel=document.getElementById('catalog-import');
  if (!panel || panel.dataset.ready) return;
  panel.dataset.ready='true';panel.hidden=false;
  let plan=[],busy=false;
  function reset() {
    plan=[];el('rows').replaceChildren();el('table').hidden=true;el('apply').hidden=true;
    el('help').textContent=definitions[el('mode').value].help;el('status').textContent='';
  }
  function draw() {
    const tbody=el('rows');tbody.replaceChildren();
    const fragment=document.createDocumentFragment();
    for (const row of plan.filter(r=>r.status!=='Atlandı')) {
      const tr=document.createElement('tr');
      for (const v of [row.line,row.slug,display(row.old),display(row.next),row.status]) {
        const td=document.createElement('td');td.textContent=String(v);tr.append(td);
      }
      fragment.append(tr);
    }
    tbody.append(fragment);el('table').hidden=!tbody.childElementCount;
  }
  function handler(id,fn) {
    el(id).addEventListener('click',async()=>{
      if (busy) return;
      busy=true;
      const controls=['mode','file','preview','template','apply'];
      controls.forEach(key=>el(key).disabled=true);
      try {
        if (!window.XLSX) throw Error('Excel aracı yüklenemedi. Sayfayı yenileyin.');
        await fn(el('mode').value,window.XLSX);
      } catch (e) {el('status').textContent=e.message || 'İşlem tamamlanamadı.';}
      finally {busy=false;controls.forEach(key=>el(key).disabled=false);}
    });
  }
  el('mode').addEventListener('change',()=>{el('file').value='';reset();});
  el('file').addEventListener('change',reset);
  handler('template',async(mode,xlsx)=>{
    const def=definitions[mode],rows=[def.headers];
    if (mode!=='draft') {
      for (const p of (await loadCatalog(client)).values()) {
        if (mode==='stock' && !p.detail) continue;
        rows.push([p.slug,p.title,mode==='price'?Number(p.price_per_sqm):p.detail.stock_qty??'Takipsiz',null]);
      }
    }
    const sheet=xlsx.utils.aoa_to_sheet(rows);sheet['!cols']=[{wch:35},{wch:48},{wch:25},{wch:25}];
    const book=xlsx.utils.book_new();xlsx.utils.book_append_sheet(book,sheet,def.sheet);
    xlsx.writeFile(book,'Perde_Konagi_'+def.sheet+'.xlsx');
  });
  handler('preview',async(mode,xlsx)=>{
    reset();
    const file=el('file').files[0];
    if (!file || !/\.xlsx$/i.test(file.name)) throw Error('Bir .xlsx şablonu seçin.');
    if (file.size>5*1024*1024) throw Error('Dosya en fazla 5 MB olabilir.');
    const book=xlsx.read(await file.arrayBuffer(),{type:'array',sheetRows:maxRows+2,sheets:[definitions[mode].sheet],cellHTML:false});
    const rows=readRows(xlsx,book,mode);
    plan=preview(mode,rows,await loadCatalog(client));draw();
    const count=plan.filter(r=>r.action).length,errors=plan.filter(r=>r.error).length;
    el('status').textContent=count+' değişiklik, '+errors+' hatalı satır, '+(plan.length-count-errors)+' atlanan veya güncel satır.';
    el('apply').textContent=count+' '+definitions[mode].button;
    el('apply').hidden=Boolean(errors)||!count;
  });
  handler('apply',async mode=>{
    const actions=plan.filter(r=>r.action);
    if (!actions.length || plan.some(r=>r.error)) return;
    el('apply').hidden=true;
    let done=0,stopped=false;
    try {
      for (const row of actions) {
        try {await saveRow(client,mode,row);}
        catch(e){row.status=e.message;stopped=true;break;}
        row.status='Kaydedildi';row.action=false;done++;
        el('status').textContent=done+' / '+actions.length+' satır kaydedildi.';
      }
    } finally {
      if (stopped) for (const row of actions.slice(done+1)) row.status='İşlenmedi';
      draw();
      el('status').textContent=done+' satır kaydedildi.'+(stopped?' İşlem durdu. Kalan satırlar için aynı dosyayı yeniden önizleyin.':'');
      plan=[];
      try {await refresh();}catch{el('status').textContent+=' Ürün listesini görmek için sayfayı yenileyin.';}
    }
  });
  reset();
}
