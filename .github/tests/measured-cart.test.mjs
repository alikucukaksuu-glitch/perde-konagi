import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setImmediate as nextTurn} from 'node:timers/promises';
import test from 'node:test';
import vm from 'node:vm';

function element() {
  const handlers = new Map();
  return {
    value: '', style: {setProperty() {}}, disabled: false,
    append() {}, replaceChildren() {}, setAttribute() {},
    addEventListener(event, callback) { handlers.set(event, callback); },
    fire(event) { return handlers.get(event)?.(); }
  };
}

async function productPage(file, prefix, stock = 1) {
  const product = {slug: 'ornek-urun', title: 'Perde', price_per_sqm: 500};
  const details = {stock_qty: stock, image_paths: [], measurement_options: {}};
  const config = {colors: ['Beyaz'], systems: ['İpli'], surfaces: ['Duvar'],
    pleats: ['Sık'], sewings: ['Düz'], pleat_factors: [3]};
  const tables = {shop_products: product, shop_product_details: details,
    wood_blind_product_config: config, tul_product_config: config};
  const pending = [], storage = new Map(), nodes = new Map(), timers = new Map();
  let nextTimer = 0;
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, element());
    return nodes.get(id);
  };
  const get = name => node(prefix + '-' + name);
  node('pk-quantity').value = '1';
  get('add').dataset = {pkAdd: '🛒 Sepete Ekle'};
  get('width').value = '100';
  get('height').value = '200';
  const client = {
    from(table) { return {select() {return this;}, eq() {return this;}, single() {return {data: tables[table]};}}; },
    rpc(name, options) { return new Promise(done => pending.push({options, done})); }
  };
  const script = await readFile(new URL('../../' + file, import.meta.url), 'utf8');
  const priceScript = await readFile(new URL('../../product-price.js', import.meta.url), 'utf8');
  vm.runInNewContext(priceScript + '\n' + script, {
    document: {getElementById: node, createElement: element, querySelectorAll: () => [], querySelector: selector => ({'[data-pk-amount]': get('total'), '[data-pk-add]': get('add')})[selector] ?? null},
    location: {search: '?slug=ornek-urun'}, window: {supabase: {createClient: () => client}},
    crypto: {randomUUID: () => 'satir-1'}, URLSearchParams,
    localStorage: {getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value)},
    setTimeout(callback) { timers.set(++nextTimer, callback); return nextTimer; },
    clearTimeout(id) { timers.delete(id); }
  });
  await nextTurn();
  return {
    get, pending, cart: () => JSON.parse(storage.get('perdeKonagiCartV1') || '[]'),
    startQuote() {
      const [id, run] = [...timers].at(-1);
      timers.delete(id);
      return run();
    }
  };
}

for (const [file, prefix] of [['ahsap-jaluzi.js', 'wb'], ['tul-perde.js', 'tc']]) {
  test(file + ' sepete eklerken değişen ölçüyü ve eski fiyatı karıştırmaz', async () => {
    const page = await productPage(file, prefix);
    const submit = page.get('add').fire('click');
    assert.equal(page.pending[0].options.p_width_cm, 100);
    page.get('width').value = '150';
    page.get('width').fire('input');
    page.pending[0].done({data: {width_cm: 100, unit_total: 1000}});
    await submit;
    assert.deepEqual(page.cart(), []);
    const retry = page.get('add').fire('click');
    await page.get('add').fire('click');
    assert.equal(page.pending.length, 2);
    page.pending[1].done({data: {width_cm: 150, unit_total: 1500}});
    await retry;
    assert.equal(page.cart().length, 1);
    assert.equal(page.cart()[0].options.p_width_cm, 150);
    assert.equal(page.cart()[0].quote.unit_total, 1500);
  });

  test(file + ' doğrulanan toplamı kartta ve sepete ekleme düğmesinde gösterir', async () => {
    const page = await productPage(file, prefix);
    const quoted = page.startQuote();
    page.pending[0].done({data: {width_cm: 100, unit_total: 1040.63}});
    await quoted;
    assert.equal(page.get('total').textContent, '1.040,63 TL');
    assert.equal(page.get('add').textContent, '1.040,63 TL — 🛒 Sepete Ekle');
    page.get('width').value = '';
    page.get('width').fire('input');
    assert.equal(page.get('add').textContent, '🛒 Sepete Ekle');
  });

  test(file + ' geçersiz ölçüye dönüldüğünde gecikmiş fiyatı göstermez', async () => {
    const page = await productPage(file, prefix);
    const oldQuote = page.startQuote();
    page.get('width').value = '';
    page.get('width').fire('input');
    page.pending[0].done({data: {width_cm: 100, unit_total: 1000}});
    await oldQuote;
    assert.equal(page.get('total').textContent, '—');
    assert.equal(page.get('add').disabled, true);
  });

  test(file + ' stoğu sıfır üründe ölçü değiştirilince siparişe izin vermez', async () => {
    const page = await productPage(file, prefix, 0);
    page.get('width').fire('input');
    await page.get('add').fire('click');
    assert.equal(page.get('add').disabled, true);
    assert.equal(page.pending.length, 0);
    assert.deepEqual(page.cart(), []);
  });
}
