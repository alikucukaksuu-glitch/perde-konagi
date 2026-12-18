import test from 'node:test';
import assert from 'node:assert/strict';
import {ownerPackagePreview} from '../../supabase/functions/perde-iyzico-sandbox/package-preview.mjs';
const id='741375c1-a075-4a3f-8a47-630db8864602';
const items=[{type:'tul',quantity:1,options:{p_slug:'tul',apartment_package_id:id,apartment_room:'Salon'}}];
const request=new Request('https://example.test',{headers:{authorization:'Bearer test-owner'}});
const payload={package_preview:true,items,coupon_code:''};
const quote={currency:'TRY',eligible:true,lines:[{slug:'tul',category:'tul',room:'Salon',quantity:1,unit_total:100,line_total:100,discount:8,payable:92}],gross:100,discount:8,items_total:92,shipping:200,grand_total:292};
function setup(overrides={}){
 const calls=[];const params={request,payload,project:'https://example.test',key:'test',isOwner:async()=>true,fetcher:async(url,opts)=>{calls.push({url,opts});return Response.json(quote)},...overrides};
 return {calls,run:()=>ownerPackagePreview(params)};
}
test('owner preview quotes inactive package only through authorized preview RPC',async()=>{const x=setup();const q=await x.run();assert.equal(q.grand_total,292);assert.equal(x.calls.length,1);assert.equal(x.calls[0].url,'https://example.test/rest/v1/rpc/shop_apartment_preview_quote');assert.equal(x.calls[0].opts.headers.authorization,'Bearer test-owner');});
test('non-owner, missing preview flag or extra coupon cannot reach preview RPC',async()=>{for(const o of [{isOwner:async()=>false},{payload:{...payload,package_preview:false}},{payload:{...payload,coupon_code:'TEST'}}]){const x=setup(o);assert.equal(await x.run(),null);assert.equal(x.calls.length,0);}});
test('preview rejects forged room, price or incomplete server response',async()=>{for(const q of [{...quote,eligible:false},{...quote,grand_total:291.99},{...quote,lines:[{...quote.lines[0],room:'Mutfak'}]}]){const x=setup({fetcher:async()=>Response.json(q)});assert.equal(await x.run(),null);}});
