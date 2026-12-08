import test from 'node:test';
import assert from 'node:assert/strict';
import model from '../../home-vitrin-model.js';
const now=Date.parse('2026-12-08T12:00:00Z');
const product={slug:'test-zebra',title:'Test Zebra',collection:'zebra',price:200};
test('kampanya İstanbul bitiş sınırında fiyattan ve fırsatlardan kalkar',()=>{
  const p={...product,offers:[{type:'percent',value:5,starts:'2026-12-07T21:00:00Z',ends:'2026-12-08T21:00:00Z'}]};
  const s=model.section('offers'),end=Date.parse(p.offers[0].ends);
  assert.equal(model.price(p,now).current,190);
  assert.deepEqual(model.productsFor(s,[p],end-1),[p]);
  assert.deepEqual(model.productsFor(s,[p],end),[]);
  assert.equal(model.price(p,end).current,200);
  assert.deepEqual(model.productsFor({...s,end:'2026-12-08T14:59'},[p],now),[]);
});
test('satış adedi, kayıt tarihi ve doğru koleksiyon seçimleri',()=>{
  const products=[{...product,slug:'a',sold:0},{...product,slug:'b',sold:2,created:'2026-11-01'},{...product,slug:'c',sold:4,created:'2026-12-01'}];
  for(const kind of ['best','recent'])assert.deepEqual(model.productsFor(model.section(kind),products,now).map(p=>p.slug),['c','b']);
  assert.equal(model.matches({...product,title:'Geniş Plise Zebra'},'plise'),false);
  const double={title:'Çift Mekanizmalı Tül ve Blackout',collection:'stor',slug:'ciftli'};
  assert.equal(model.matches(double,'double'),true);
  assert.equal(model.matches(double,'blackout'),true);
  assert.equal(model.matches(double,'stor'),false);
  assert.deepEqual(model.productsFor({...model.section('custom'),sort:'manual',products:['b','a']},products,now).map(p=>p.slug),['b','a']);
  assert.equal(model.unit({collection:'tul'}),'metre');
  assert.equal(model.unit({unit:'adet'}),'adet');
});
