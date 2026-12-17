import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderLegacyA4 } from './render-legacy-a4.mjs';
const css=readFileSync(new URL('./legacy-print.css',import.meta.url),'utf8');
const fixture={schema_version:2,company:{name:'KONAK ÖRNEK',email:'test@example.invalid',instagram:'@ornek'},branch:{id:'b2'},branches:[{id:'b1',name:'Gaziosmanpaşa'},{id:'b2',name:'Sultangazi'}],customer_name:'Örnek İğüşçö',contact:'905000000000',order_number:'1001',order_date:'2026-12-17T12:00:00Z',delivery_date:'2026-12-21',customer_note:'<script>TEST</script>',amounts:{subtotal:'2500',discount_percent:'10',total:'2250',paid:'1000',remaining:'1250'},items:[{category:'TÜL PERDE',name:'Tül örneği',width_cm:'124',height_cm:'75',quantity:1,unit_price:'1250',pile:'3,5'},{category:'FON PERDE',name:'Fon örneği',width_cm:'120',height_cm:'200',quantity:1,unit_price:'1250',pile:'3',wing_type:'Çift',wing_size:'60 cm'}]};
test('legacy A4 visible fields, escaping and CSP',()=>{
 const h=renderLegacyA4(fixture,css);
 for(const t of ['Örnek İğüşçö','124 × 75 cm','3,5','Çift','60 cm','2.250,00','1.250,00','SATIŞ YAPILAN ŞUBE','&lt;script&gt;TEST&lt;/script&gt;','TEST SÜRÜMÜ','a4-discount-cards','Content-Security-Policy'])assert.ok(h.includes(t),t);
 assert.ok(!h.includes('<script>'));
});
test('all 100 synthetic rows in HTML',()=>{
 const large=renderLegacyA4({...fixture,items:Array.from({length:100},(_,i)=>({...fixture.items[0],name:'TEST_KALEM_'+String(i+1).padStart(3,'0')}))},css);
 assert.ok(large.includes('TEST_KALEM_100'));
 assert.equal((large.match(/TEST_KALEM_\d{3}/g)||[]).length,100);
});
test('fail closed on invalid or unsupported fields',()=>{
 for(const bad of [{...fixture,items:[]},{...fixture,items:[{...fixture.items[0],quantity:2}]},{...fixture,items:[{...fixture.items[0],category:'UNKNOWN'}]},{...fixture,branches:[]},{...fixture,contact:'wrong'},{...fixture,amounts:{...fixture.amounts,total:null}}])assert.throws(()=>renderLegacyA4(bad,css));
 assert.throws(()=>renderLegacyA4(fixture,"@import 'https://example.invalid'"));
});
