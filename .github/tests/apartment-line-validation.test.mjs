import test from 'node:test';
import assert from 'node:assert/strict';
import {lineReady} from '../../apartment-line-validation.mjs';
const detail={stock_qty:null,measurement_options:{min_width:80,max_width:600,min_height:80,max_height:280}};
const line={slug:'bambu-tul-perde',room:'Salon',width:'200',height:'260'};
test('valid measured line and boundary values',()=>{
 assert.equal(lineReady(line,detail),true);
 assert.equal(lineReady({...line,width:'80',height:'80'},detail),true);
 assert.equal(lineReady({...line,width:'600',height:'280'},detail),true);
});
test('invalid dimensions and empty room cannot count as completed',()=>{
 for(const changes of [{width:'79'},{width:'601'},{height:'281'},{height:'80.5'},{width:''},{room:' '},{room:'x'.repeat(101)}])assert.equal(lineReady({...line,...changes},detail),false);
});
test('unavailable and unknown products cannot be quoted',()=>{
 assert.equal(lineReady(line,undefined),false);
 assert.equal(lineReady(line,{...detail,stock_qty:0}),false);
});
test('second panel requires permitted and valid measurement',()=>{
 assert.equal(lineReady({...line,secondWidth:'120'},detail),false);
 const double={...detail,measurement_options:{...detail.measurement_options,collection_pricing:{double_panel:true}}};
 assert.equal(lineReady({...line,secondWidth:'120'},double),true);
 assert.equal(lineReady({...line,secondWidth:'50'},double),false);
});
