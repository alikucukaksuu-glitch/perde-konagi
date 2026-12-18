import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {renderLegacyA4} from './render-legacy-a4.mjs';
const css=readFileSync(new URL('./legacy-print.css',import.meta.url),'utf8');
const base={schema_version:2,company:{name:'KONAK ÖRNEK',email:'test@example.invalid',instagram:'@ornek'},branch:{id:'b2'},branches:[{id:'b1',name:'Gaziosmanpaşa'},{id:'b2',name:'Sultangazi'}],customer_name:'Örnek İğüşçö',contact:'905000000000',order_number:'1001',order_date:'2026-12-17T12:00:00Z',delivery_date:'2026-12-21',customer_note:'SENTETIK TEST NOTU',amounts:{subtotal:'2500',discount_percent:'10',total:'2250',paid:'1000',remaining:'1250'},items:[{category:'TÜL PERDE',name:'TEST_KALEM_001',width_cm:'124',height_cm:'75',quantity:1,unit_price:'1250',pile:'3,5'},{category:'FON PERDE',name:'TEST_KALEM_002',width_cm:'120',height_cm:'200',quantity:1,unit_price:'1250',pile:'3',wing_type:'Çift',wing_size:'60 cm'}]};
const dir=process.argv[2];if(!dir)throw Error('Output directory required');
mkdirSync(dir,{recursive:true});
writeFileSync(dir+'/sample.html',renderLegacyA4(base,css));
const large={...base,amounts:{subtotal:'125000',discount_percent:'10',total:'112500',paid:'50000',remaining:'62500'},items:Array.from({length:100},(_,i)=>({...base.items[0],name:'TEST_KALEM_'+String(i+1).padStart(3,'0')}))};
writeFileSync(dir+'/large.html',renderLegacyA4(large,css));
