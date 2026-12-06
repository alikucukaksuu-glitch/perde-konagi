const {access,writeFile,rename} = require('node:fs/promises');
const productPageUrl = require('../../product-page-url.js');
const site = 'https://www.perdekonagi.com/';
const api = 'https://rwylhxrtggsicieuyjrm.supabase.co/rest/v1/';
const apiKey = 'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
const publicPages = ['', 'zebra-perde.html', 'stor-perde.html', 'plise-perde.html', 'ahsap-jaluzi.html',
  'tul-perde.html', 'hakkimizda.html', 'iletisim.html', 'iade-iptal.html', 'mesafeli-satis-sozlesmesi.html',
  'on-bilgilendirme.html', 'gizlilik-politikasi.html', 'kvkk.html', 'cerez-politikasi.html'];

async function catalogRows(table,query) {
  const url=new URL(table,api);
  for (const [key,value] of Object.entries(query)) url.searchParams.set(key,value);
  url.searchParams.set('order','slug.asc');
  url.searchParams.set('limit','500');
  const rows=[];
  for (;;) {
    url.searchParams.set('offset',String(rows.length));
    const response=await fetch(url,{headers:{apikey:apiKey},signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('Katalog okunamadı ('+response.status+').');
    const page=await response.json();
    if (!Array.isArray(page)) throw Error('Katalog yanıtı geçersiz.');
    if (!page.length) return rows;
    rows.push(...page);
  }
}

async function main() {
  const [products,details]=await Promise.all([
    catalogRows('shop_products',{select:'slug,collection',is_active:'eq.true',visibility:'eq.published'}),
    catalogRows('shop_product_details',{select:'slug',display_status:'eq.published'})
  ]);
  const publishedDetails=new Set(details.map(d=>d.slug));
  const routes=new Set(publicPages);
  for (const product of products) {
    const path=productPageUrl(product.slug,product.collection);
    if (!path.includes('?') || publishedDetails.has(product.slug)) routes.add(path);
  }
  const entries=[];
  for (const route of routes) {
    const url=new URL(route,site);
    await access(url.pathname.slice(1)||'index.html');
    entries.push('  <url><loc>'+url.href.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</loc></url>');
  }
  const xml=['<?xml version="1.0" encoding="UTF-8"?>','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',...entries,'</urlset>',''].join('\n');
  await writeFile('sitemap.xml.tmp',xml);await rename('sitemap.xml.tmp','sitemap.xml');
  console.log(routes.size+' adres site haritasına eklendi.');
}

main().catch(error=>{console.error(error.message);process.exitCode=1;});
