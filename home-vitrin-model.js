/* Shared by the storefront, its preview and the homepage editor. */
(() => {
  'use strict';
  const endpoint = 'https://rwylhxrtggsicieuyjrm.supabase.co';
  const publicKey = 'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
  const families = {
    zebra: ['Zebra Perde Modelleri', 'zebra-perde.html'],
    plise: ['Plise Perde Modelleri', 'plise-perde.html'],
    stor: ['Stor Perde Modelleri', 'stor-perde.html'],
    blackout: ['Blackout Karartma Perdeler'],
    double: ['Çift Mekanizmalı Perde Modelleri'],
    tul: ['Tül Perde Modelleri', 'tul-perde.html'],
    wood: ['Ahşap Jaluzi Perde Modelleri', 'ahsap-jaluzi.html']
  };
  const kinds = {offers:'Kampanyalı ürünler', best:'Çok satanlar', banners:'İkili koleksiyon bannerı',
    ...Object.fromEntries(Object.entries(families).map(([k,v]) => [k,v[0]])), recent:'Yeni gelenler', custom:'Seçili ürünler'};
  function section(kind, title = kinds[kind]) {
    const s = {id:kind, kind, title, description:'', visible:true, count:15, sort:'auto', products:[]};
    if (kind === 'offers') Object.assign(s,{countdown:true, start:'', end:''});
    return s;
  }
  function banner(family, title, description) {
    return {family,title,description,href:families[family][1],image:''};
  }
  const firstPair = {...section('banners','Koleksiyonları keşfet'),id:'zebra-plise',banners:[
    banner('zebra','Zebra Perde Koleksiyonu','Işığı ince şeritlerle ayarlayın.'),
    banner('plise','Plise Perde Koleksiyonu','Camlarınıza yakından uyum sağlayan dokular.')
  ]};
  const secondPair = {...section('banners','Tül ve ahşap koleksiyonları'),id:'tul-ahsap',banners:[
    banner('tul','Tül Perde Koleksiyonu','Gün ışığını yumuşatan hafif dokular.'),
    banner('wood','Ahşap Jaluzi Perde Koleksiyonu','Doğal ahşapla ışığın yönünü belirleyin.')
  ]};
  const defaults = [section('offers','{ay} Ayına Özel Fırsatlar'),{...section('best','Çok Satanlar'),description:'Bu ay en çok tercih edilen perde modelleri.'},
    firstPair,section('zebra'),section('plise'),section('stor'),secondPair,section('blackout'),section('double'),section('tul'),section('wood'),section('recent','Yeni Gelen Ürünler')];
  const normalize = value => String(value || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('ı','i');
  function matches(p, family) {
    const group = normalize(p.collection), words = normalize([group,p.title,p.slug].join(' '));
    switch(family) {
      case 'zebra': return group.includes('zebra');
      case 'plise': return !group.includes('zebra') && group.includes('plise');
      case 'stor': return group.includes('stor') && !matches(p,'blackout') && !matches(p,'double');
      case 'blackout': return /blackout|karartma/.test(words);
      case 'double': return /cift[ -](mekanizma|sistem)|ikili[ -]sistem|tul[ -](ve[ -])?(stor|blackout)|lazer[ -]kesim/.test(words);
      case 'tul': return (group.includes('tul') || /saten[ -]guneslik/.test(words)) && !matches(p,'double');
      case 'wood': return /ahsap|wood.blind/.test(group);
      default: return false;
    }
  }
  function dateBound(value, end=false) {
    if (!value) return end ? Infinity : -Infinity;
    return Date.parse(value + (value.length === 10 ? 'T00:00:00' : '') + '+03:00');
  }
  function unit(p) {
    if (['adet','m²','metre'].includes(p.unit)) return p.unit;
    return p.collection === 'tul' ? 'metre' : 'm²';
  }
  function price(p, now) {
    let current=Number(p.price), until=Infinity;
    for (const c of p.offers || []) {
      if (now < Date.parse(c.starts) || now >= Date.parse(c.ends)) continue;
      const amount=Number(c.value);
      const next=c.type==='percent' ? Number(p.price)-Math.round(Number(p.price)*amount)/100 : amount;
      if (next>=0 && next<current) {current=next; until=Date.parse(c.ends);}
    }
    return {current,until,discount:current<Number(p.price)};
  }
  function productsFor(s, products, now) {
    if (s.kind==='offers' && !(now>=dateBound(s.start) && now<dateBound(s.end,true))) return [];
    const picked = new Map((s.products || []).map((slug,i)=>[slug,i]));
    const items = products.filter(p=>{
      if (picked.size && !picked.has(p.slug)) return false;
      if (s.kind==='custom') return picked.has(p.slug);
      if (s.kind==='offers') return price(p,now).discount;
      if (s.kind==='best') return p.sold>0;
      if (s.kind==='recent') return !!p.created;
      return matches(p,s.kind);
    });
    return items.sort((a,b)=>{
      if (s.sort==='manual') return (picked.get(a.slug)??Infinity)-(picked.get(b.slug)??Infinity) || a.title.localeCompare(b.title,'tr');
      if(s.kind==='best' && a.sold!==b.sold) return b.sold-a.sold;
      if(s.kind==='recent' && a.created!==b.created) return Date.parse(b.created)-Date.parse(a.created);
      return a.title.localeCompare(b.title,'tr');
    });
  }
  function localLink(value) {
    try {const u=new URL(value,location.href);return value && u.origin===location.origin && ['https:','http:'].includes(u.protocol) ? u.pathname+u.search+u.hash : null;} catch {return null;}
  }
  function imageLink(value) {
    if(!value) return '';
    try {const u=new URL(value,location.href);return u.origin===location.origin || (u.protocol==='https:' && u.origin===endpoint) ? u.href : '';} catch {return '';}
  }
  function photo(p) {
    if(p.photo) {
      if(p.photo.startsWith('legacy:')) return imageLink(p.photo.slice(7));
      if(/^https?:/i.test(p.photo)) return imageLink(p.photo);
      return endpoint+'/storage/v1/object/public/product-images/'+p.photo.split('/').map(encodeURIComponent).join('/');
    }
    const page=window.pkProductPageUrl(p.slug,p.collection);
    if(page.includes('?')) return '';
    const prefix=p.slug.replace(/-zebra-perde$/,'');
    return prefix+'-1.'+(p.collection==='zebra' && prefix.includes('siyah')?'png':'webp');
  }
  const model={endpoint,publicKey,families,kinds,section,defaults,matches,unit,price,productsFor,dateBound,localLink,imageLink,photo};
  if(typeof module!=='undefined' && module.exports) module.exports=model;
  else window.PKHomeModel=model;
})();
