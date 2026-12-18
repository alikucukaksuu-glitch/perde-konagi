import {createServer} from 'node:http';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname} from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const root=process.cwd(), temp=await mkdtemp(join(tmpdir(),'pk-browser-'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
 try{
  const path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if(!path.startsWith(root+'/'))throw Error('invalid path');
  let data=await readFile(path);
  if(extname(path)==='.html'){
   data=data.toString().replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>/src=["'](?:daire-paketleri\.mjs|shop-cart-page\.js|product-page-url\.js)/.test(tag)?tag:'');
  }
  res.writeHead(200,{'content-type':mime[extname(path)]||'application/octet-stream'});res.end(data);
 }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=spawn(process.env.CHROME_BIN||'google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+temp,'about:blank'],{stdio:['ignore','ignore','pipe']});
let browserLog='',browserError;
browser.stderr.on('data',d=>{browserLog=(browserLog+d.toString()).slice(-5000)});
browser.on('error',e=>{browserError=e});
let socket;
try{
 let port;
 for(let i=0;i<300&&!port;i++){if(browserError)throw browserError;try{port=(await readFile(join(temp,'DevToolsActivePort'),'utf8')).split('\n')[0]}catch{await sleep(100)}}
 assert.ok(port,'Chrome debugging port unavailable: '+browserLog);
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 const target=targets.find(x=>x.type==='page');
 socket=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((ok,no)=>{socket.addEventListener('open',ok,{once:true});socket.addEventListener('error',no,{once:true})});
 let id=0;const pending=new Map();
 socket.addEventListener('message',event=>{const data=JSON.parse(event.data);if(data.id&&pending.has(data.id)){const {ok,no}=pending.get(data.id);pending.delete(data.id);data.error?no(Error(data.error.message)):ok(data.result)}});
 function call(method,params={}){return new Promise((ok,no)=>{const seq=++id;pending.set(seq,{ok,no});socket.send(JSON.stringify({id:seq,method,params}));setTimeout(()=>{if(pending.delete(seq))no(Error(method+' timeout'))},10000).unref()})}
 async function evaluate(expression){const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
 async function wait(expression){for(let i=0;i<100;i++){try{if(await evaluate(expression))return}catch{}await sleep(100)}throw Error('timeout: '+expression)}
 await call('Page.enable');await call('Runtime.enable');
 // Fixture backend: all network is intercepted in-page. No bank or production calls.
 const mock=()=>{
  const pack={id:'741375c1-a075-4a3f-8a47-630db8864602',layout:'1+1',title:'Başlangıç Paketi',active:true,recommended:true,tulle_count:3,shade_count:3,drape_count:1,discount_percent:8,allowed_slugs:[]};
  const products=['tul','guneslik','fon'].map(collection=>({slug:collection,title:collection,collection}));
  const details=products.map(p=>({slug:p.slug,stock_qty:null,image_paths:[],measurement_options:{min_width:80,max_width:600,min_height:80,max_height:280,collection_pricing:{pleats:[1,2],double_panel:p.slug==='fon'}}}));
  const normal=o=>({slug:o.p_slug,title:o.p_slug,width_cm:o.p_width_cm,height_cm:o.p_height_cm,widths_cm:[o.p_width_cm],unit_total:100,options:{pleat:o.p_pleat,sewing:o.p_sewing}});
  const quote=args=>{const counts={tul:0,guneslik:0,fon:0};for(const l of args.p_lines)counts[l.options.p_slug]++;const eligible=counts.tul>=3&&counts.guneslik>=3&&counts.fon>=1;const categories=Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,v*100]));const gross=args.p_lines.length*100,discount=eligible?gross*.08:0,items_total=gross-discount,shipping=200;return {eligible,currency:'TRY',categories,gross,discount,items_total,shipping,grand_total:items_total+shipping,lines:args.p_lines.map(l=>({room:l.room,slug:l.options.p_slug,category:l.options.p_slug,quantity:1,unit_total:100,line_total:100,discount:eligible?8:0,payable:eligible?92:100}))}};
  function rpc(name,args){if(name==='shop_apartment_starting_quote')return {total:644};if(name==='shop_apartment_quote')return quote(args);if(name==='shop_collection_quote')return normal(args.p_options);if(name==='tul_quote_product')return normal(args);throw Error('unexpected rpc '+name)}
  const localFetch=window.fetch.bind(window);
  window.fetch=async(url,opts)=>{const u=new URL(String(url),location.href);if(u.origin===location.origin)return localFetch(url,opts);const p=u.pathname.split('/').pop();let data;if(u.pathname.includes('/rpc/'))data=rpc(p,JSON.parse(opts.body));else if(p==='shop_apartment_packages')data=[pack];else if(p==='shop_products')data=products;else if(p==='shop_product_details')data=details;else if(p==='tul_product_config')data=[{slug:'tul',pleats:['Düz'],sewings:['Düğmeli']}];else throw Error('external request blocked');return Response.json(data)};
  window.supabase={createClient:()=>({rpc:async(name,args)=>({data:rpc(name,args),error:null}),auth:{getUser:async()=>({data:{user:null}})}})};
  window.confirm=()=>true;
 };
 await call('Page.addScriptToEvaluateOnNewDocument',{source:'('+mock.toString()+')()'});
 for(const width of [1280,390]){
  await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:origin+'/daire-paketleri.html'});
  await wait('document.querySelectorAll("#rooms fieldset").length===7');
  await evaluate('localStorage.clear()');
  await call('Page.reload');await wait('document.querySelectorAll("#rooms fieldset").length===7');
  assert.equal(await evaluate('document.querySelector("#add-package").disabled'),true);
  // Real DOM events through the model picker and input controls.
  for(let i=0;i<7;i++){
   await evaluate('document.querySelectorAll(".model-pick")['+i+'].click()');
   await wait('document.querySelector("dialog[open] .model-list button")!==null');
   await evaluate('document.querySelector("dialog[open] .model-list button").click()');
   await evaluate('(()=>{const f=document.querySelectorAll("#rooms fieldset")['+i+'];for(const e of f.querySelectorAll("input[type=number]")){e.value="100";e.dispatchEvent(new Event("input",{bubbles:true}));}})()');
  }
  await wait('!document.querySelector("#add-package").disabled');
  assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+2'),true,'package horizontal overflow '+width);
  await evaluate('(()=>{const e=document.querySelector("#rooms input[type=number]");e.value="79";e.dispatchEvent(new Event("input",{bubbles:true}));})()');
  assert.equal(await evaluate('document.querySelector("#add-package").disabled'),true);
  await evaluate('(()=>{const e=document.querySelector("#rooms input[type=number]");e.value="100";e.dispatchEvent(new Event("input",{bubbles:true}));})()');
  await wait('!document.querySelector("#add-package").disabled');
  await evaluate('localStorage.setItem("perdeKonagiCartV1",JSON.stringify([{id:"keep"}]));document.querySelector("#add-package").click()');
  await wait('document.querySelector("#package-cart-status").textContent.includes("boş olmalıdır")');
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("perdeKonagiCartV1"))[0].id'),'keep');
  await evaluate('localStorage.removeItem("perdeKonagiCartV1");document.querySelector("#add-package").click()');
  await wait('location.pathname==="/sepet.html" && document.querySelector("#checkout-prep") && !document.querySelector("#checkout-prep").disabled');
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("perdeKonagiCartV1")).length'),7);
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("perdeKonagiCartV1")).reduce((n,l)=>n+l.quote.unit_total,0)'),644);
  assert.equal(await evaluate('document.querySelectorAll(".item").length'),7);
  assert.equal(await evaluate('document.querySelector("#coupon-apply").disabled'),true);
  assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+2'),true,'cart horizontal overflow '+width);
  await evaluate('document.querySelector(".item .remove").click()');
  await wait('JSON.parse(localStorage.getItem("perdeKonagiCartV1")).length===0');
  console.log('PASS viewport '+width+': model selection, dimensions, protected existing cart, discounted cart, coupon lock, whole package removal, no horizontal overflow');
 }
}finally{socket?.close();browser.kill();server.close();await sleep(200);await rm(temp,{recursive:true,force:true}).catch(()=>{});}
