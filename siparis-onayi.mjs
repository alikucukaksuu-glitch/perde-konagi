import {maintenanceCheckoutMode} from './checkout-maintenance.mjs';
import {productionStage} from './order-status.mjs';
import {describeMeasurement} from './supabase/functions/perde-iyzico-live-start/item-details.mjs';

const base = 'https://rwylhxrtggsicieuyjrm.supabase.co';
const key = 'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const format = new Intl.NumberFormat('tr-TR', {minimumFractionDigits:2, maximumFractionDigits:2});
const money = cents => format.format(cents / 100) + ' TL';
const $ = id => document.getElementById(id);
const validPaid = value => Number.isSafeInteger(value) && value > 0;
const storeBucket = base + '/storage/v1/object/public/product-images/';
const preview = {number:'PK-10482', paid:78555, count:6, stage:'received',
  mode:'Örnek sipariş', subtotal:50000, shipping:20000,
  products:[{name:'Bambu Tül Perde', size:'100 × 100 cm', quantity:2,
    image:storeBucket + 'bambu-tul-perde/132e12d0-46a9-48c2-8e60-ae56aa5d116a.png'}]};

function notice(title, text, action, href) {
  $('notice-title').textContent = title;
  $('notice-text').textContent = text;
  $('notice-action').textContent = action;
  $('notice-action').href = href;
  $('notice-action').hidden = false;
}

function thumbnail(source) {
  if (!source || typeof source !== 'string') return null;
  try {
    const url = new URL(source, location.href);
    if (url.origin === location.origin || url.href.startsWith(storeBucket)) return url.href;
  } catch { /* A legacy item can have no usable picture. */ }
  return null;
}

function productRow(product) {
  const row = document.createElement('li');
  const fallback = product.slug === 'bambu-bej-zebra-perde' ? thumbnail('/bambu-bej-1.webp') : null;
  const src = thumbnail(product.image) || fallback;
  if (src) {
    const img = document.createElement('img');
    img.alt = ''; img.src = src;
    img.addEventListener('error', () => {
      if (fallback && img.src !== fallback) img.src = fallback;
      else img.remove();
    });
    row.append(img);
  }
  const label = document.createElement('div'), name = document.createElement('b'), info = document.createElement('span');
  name.textContent = product.name;
  info.textContent = [product.size, product.quantity ? product.quantity + ' adet' : ''].filter(Boolean).join(' · ');
  label.append(name, info); row.append(label);
  return row;
}

function showReceipt(order) {
  if (!validPaid(order.paid)) throw Error('Invalid receipt amount');
  $('number').textContent = order.number;
  $('paid').textContent = money(order.paid);
  $('method').textContent = 'Kredi kartı' + (order.count > 1 ? ' · ' + order.count + ' taksit' : order.count === 1 ? ' · Tek çekim' : '');
  $('products').replaceChildren(...order.products.map(productRow));
  $('products').hidden = !order.products.length;
  const lastStep = ['shipped','delivered'].includes(order.stage) ? 2 : order.stage === 'received' ? 0 : 1;
  const steps = document.querySelectorAll('.progress li');
  if (order.stage === 'delivered') steps[2].lastChild.textContent = 'Teslim edildi';
  steps.forEach((el, i) => {
    el.classList.toggle('active', i <= lastStep);
    if (i === lastStep) el.setAttribute('aria-current', 'step');
  });
  if (order.id) {
    $('order-link').href = 'hesabim.html#siparis-' + order.id;
    $('order-link').hidden = false;
  } else {
    $('mode-label').textContent = order.mode;
    $('mode-label').hidden = false;
    if (order.attempt) $('number-label').textContent = 'Test işlem numarası';
    $('test-explanation').textContent = order.attempt
      ? 'Bu işlem iyzico test ortamında doğrulandı. Tahsilat yapılmadı.'
      : 'Bu örnek, ödeme onayından sonra göreceğiniz ekranı gösterir.';
    const rows = [];
    if (Number.isSafeInteger(order.subtotal) && Number.isSafeInteger(order.shipping) && order.paid >= order.subtotal + order.shipping) {
      rows.push(['Ürün toplamı', order.subtotal], ['Kargo', order.shipping], ['Vade farkı', order.paid - order.subtotal - order.shipping]);
    }
    rows.push(['İşlem tutarı', order.paid]);
    for (const [label, cents] of rows) {
      const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = label; dd.textContent = money(cents); row.append(dt, dd); $('breakdown').append(row);
    }
    $('test-detail').hidden = false;
  }
  document.title = 'Siparişiniz başarıyla alındı | Perde Konağı';
  $('notice').hidden = true; $('receipt').hidden = false;
  $('receipt').querySelector('h1').focus({preventScroll:true});
}

async function testReceipt(client, id) {
  const {data} = await client.auth.getSession();
  if (!data.session) {notice('Hesabınıza giriş yapın', 'Test sonucunu mağaza sahibi hesabıyla görüntüleyebilirsiniz.', 'Hesabıma git', 'hesabim.html'); return;}
  const response = await fetch(base + '/functions/v1/perde-iyzico-sandbox?action=direct_result', {
    method:'POST', cache:'no-store', redirect:'error', signal:AbortSignal.timeout(25000),
    headers:{apikey:key, authorization:'Bearer ' + data.session.access_token, 'content-type':'application/json'},
    body:JSON.stringify({attempt:id})
  });
  if (!response.ok) throw Error('Receipt unavailable');
  const result = await response.json();
  const checkout = sessionStorage.getItem('pkDirectSandboxStorefrontAttempt') === id ? 'kart-ile-odeme.html' : 'odeme-tek-form-test.html';
  if (['paid','failed'].includes(result.stage)) {
    for (const name of ['pkDirectSandboxAttempt','pkDirectSandboxStorefrontAttempt']) {
      if (sessionStorage.getItem(name) === id) sessionStorage.removeItem(name);
    }
  }
  if (result.stage === 'failed') {
    notice('Test ödemesi reddedildi', result.code === '10051' ? 'Kart limiti yetersiz.' : 'Banka test işlemini onaylamadı.', 'Ödeme ekranına dön', checkout);
    return;
  }
  if (result.stage !== 'paid') {
    if (new URLSearchParams(location.search).get('donus') === 'eksik' && result.stage === 'awaiting') {
      notice('3D Secure doğrulaması tamamlanmadı', 'Bu test işlemi için bankadan ödeme onayı alınmadı.', 'Test ödeme ekranına dön', checkout + '?yeni=1');
      return;
    }
    notice('Ödeme sonucu bekleniyor', 'Bankanın yanıtı henüz kesinleşmedi.', 'Sonucu yeniden kontrol et', location.href);
    return;
  }
  let snapshot;
  try { snapshot = JSON.parse(sessionStorage.getItem('pkSandboxReceiptItems')); } catch { /* Old attempts have no item snapshot. */ }
  const basket = snapshot?.id === id && Array.isArray(snapshot.products) ? snapshot : {};
  showReceipt({attempt:id, mode:'Test siparişi · Tahsilat yapılmadı', number:'TEST-' + id.slice(0,8).toUpperCase(),
    paid:result.paid, count:result.count, stage:'received', products:basket.products || [], subtotal:basket.subtotal, shipping:basket.shipping});
}

async function liveReceipt(client, id) {
  const {data:auth} = await client.auth.getUser();
  if (!auth.user) {notice('Hesabınıza giriş yapın', 'Siparişinizi, alışveriş yaptığınız hesapta görüntüleyebilirsiniz.', 'Hesabıma git', 'hesabim.html#siparis-' + id); return;}
  const {data:order, error} = await client.from('shop_orders').select('id,status,card_paid_amount,card_installments')
    .eq('customer_id', auth.user.id).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!order) {notice('Sipariş bulunamadı', 'Bu hesapta bu numarayla bir sipariş bulunamadı.', 'Siparişlerime git', 'hesabim.html#my-orders'); return;}
  const paid = Math.round(Number(order.card_paid_amount) * 100);
  if (['cancelled','refunded'].includes(order.status)) {
    notice(order.status === 'refunded' ? 'Sipariş iade edildi' : 'Sipariş iptal edildi', '', 'Siparişimi Görüntüle', 'hesabim.html#siparis-' + id); return;
  }
  if (!productionStage(order.status) || !validPaid(paid)) {
    notice('Ödeme sonucu bekleniyor', 'Tahsilat henüz doğrulanmadı. Tekrar ödeme yapmadan sonucu kontrol edebilirsiniz.', 'Sonucu yeniden kontrol et', location.href); return;
  }
  const [lines, progress] = await Promise.all([
    client.from('shop_order_items').select('product_title,product_slug,width_cm,height_cm,quantity,options').eq('order_id', id),
    client.from('shop_order_progress').select('stage').eq('order_id', id).maybeSingle()
  ]);
  if (lines.error || progress.error) throw Error('Order unavailable');
  const products = (lines.data || []).map(line => ({name:line.product_title || line.product_slug, slug:line.product_slug, quantity:line.quantity,
    size:describeMeasurement({...line.options, width_cm:line.width_cm, height_cm:line.height_cm})}));
  showReceipt({id, number:'PK-' + id.slice(0,8).toUpperCase(), paid, count:order.card_installments, products, stage:productionStage(order.status, progress.data?.stage)});
  // Catalog photography is optional. A retired product must still have a receipt.
  if (!products.length) return;
  const {data:photos} = await client.from('shop_product_details').select('slug,image_paths').in('slug', [...new Set(products.map(p => p.slug))]);
  if (!photos?.length) return;
  for (const product of products) {
    const path = photos.find(p => p.slug === product.slug)?.image_paths?.[0];
    if (path) product.image = path.startsWith('legacy:') ? path.slice(7) : storeBucket + path.split('/').map(encodeURIComponent).join('/');
  }
  $('products').replaceChildren(...products.map(productRow));
}

async function init() {
  const client = window.supabase.createClient(base, key);
  const params = new URLSearchParams(location.search);
  if (await maintenanceCheckoutMode(client) === 'maintenance') {location.replace('bakim.html'); return;}
  const id = params.get('siparis'), attempt = params.get('test');
  if (uuid.test(id || '')) return liveReceipt(client, id);
  if (uuid.test(attempt || '')) return testReceipt(client, attempt);
  if (!id && !attempt && params.get('ornek') === '1') {showReceipt(preview); return;}
  notice('Sipariş seçilmedi', 'Siparişlerinize hesabınızdan ulaşabilirsiniz.', 'Siparişlerime git', 'hesabim.html#my-orders');
}
init().catch(() => notice('Sipariş bilgileri alınamadı', 'Bağlantıyı kontrol edip sonucu yeniden görüntüleyebilirsiniz.', 'Yeniden kontrol et', location.href));
