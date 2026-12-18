// Staged adapter. Never pass customer-supplied HTML or accept arbitrary URLs.
// Requires an approved Cloudflare account and a scoped Browser Run token.
// This module does not expose an HTTP endpoint or send WhatsApp messages.
export async function renderCloudflarePreview({html,accountId,token,enabled=false,purpose='preview',fetchImpl=fetch}){
 if(enabled!==true)throw Error('Cloudflare preview disabled');
 if(!/^[a-f0-9]{32}$/i.test(accountId||'')||typeof token!=='string'||!token.trim())throw Error('Missing approved Cloudflare configuration');
 if(typeof html!=='string'||html.length>2_000_000||!html.startsWith('<!doctype html>')||!html.includes("default-src 'none'")||!(purpose==='preview'?html.includes('TEST SÜRÜMÜ · GÖNDERİME KAPALI'):purpose==='order_dispatch'&&html.includes('<meta name="konak-document-purpose" content="order-dispatch">')&&!html.includes('<div class="preview-label">')))throw Error('Only approved staged preview HTML is supported');
 // Renderer emits escaped content and self-contained CSS; reject additional active resources.
 if(/<(?:script|iframe|object|embed|img|link|form|svg|video|audio|base)\b/i.test(html)||/(?:@import|url\s*\()/i.test(html))throw Error('Active or remote content not allowed');
 const response=await fetchImpl('https://api.cloudflare.com/client/v4/accounts/'+accountId+'/browser-run/pdf?cacheTTL=0',{
  method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  redirect:'error',cache:'no-store',signal:AbortSignal.timeout(45000),
  body:JSON.stringify({html,rejectRequestPattern:['^https?://','^wss?://'],pdfOptions:{format:'a4',printBackground:true,preferCSSPageSize:true,displayHeaderFooter:false}})
 });
 if(!response.ok||!/^application\/pdf(?:;|$)/i.test(response.headers.get('content-type')||''))throw Error('Cloudflare PDF response not verified');
 const max=16_000_000;
 if(Number(response.headers.get('content-length'))>max||!response.body)throw Error('PDF response exceeds limit or has no body');
 const reader=response.body.getReader();const parts=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){await reader.cancel();throw Error('PDF exceeds size limit')}parts.push(value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(total);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength}
 if(bytes.length<8||String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')throw Error('Invalid PDF header');
 return bytes;
}
