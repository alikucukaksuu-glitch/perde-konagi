import {describeMeasurement} from './supabase/functions/perde-iyzico-live-start/item-details.mjs';

const money = new Intl.NumberFormat('tr-TR', {minimumFractionDigits:2, maximumFractionDigits:2});
const tl = cents => money.format(cents / 100) + ' TL';
function cents(amount) {
  if (amount == null || !/^\d+(?:\.\d{1,2})?$/.test(String(amount))) throw Error('Sepet tutarı doğrulanamadı.');
  const value = Math.round(Number(amount) * 100);
  if (!Number.isSafeInteger(value)) throw Error('Geçersiz sepet tutarı.');
  return value;
}

export function checkoutSummary({result, cart}) {
  if (result.currency !== 'TRY' || !Array.isArray(cart) || !cart.length ||
      !Array.isArray(result.items) || result.items.length !== cart.length) throw Error('Sepet bilgileri eşleşmedi.');
  const subtotal = cents(result.items_total), shipping = cents(result.shipping_amount), total = cents(result.grand_total);
  const products = result.items.map((row, index) => {
    const line = cart[index];
    if (!line?.options?.p_slug || row.slug !== line.options.p_slug || row.quantity !== line.quantity ||
        !Number.isSafeInteger(row.quantity) || row.quantity < 1) throw Error('Sepet ürünleri değişti.');
    return {name:line.quote?.title || row.title || row.slug, size:describeMeasurement(line.options),
      quantity:row.quantity, amount:cents(row.line_amount), image:line.productImage, slug:row.slug};
  });
  if (total < 1 || total !== subtotal + shipping || products.reduce((n,p) => n + p.amount, 0) !== subtotal)
    throw Error('Sepet ve ödeme tutarları eşleşmedi.');
  return {products, subtotal, shipping, total};
}

export function providerUrl(raw, sandbox) {
  const url = new URL(raw);
  const host = sandbox ? 'sandbox-cpp.iyzipay.com' : 'cpp.iyzipay.com';
  if (url.origin !== 'https://' + host || url.username || url.password) throw Error('iyzico ödeme adresi doğrulanamadı.');
  url.searchParams.set('iframe','true');
  return url;
}

export function thumbnail(product) {
  if (typeof product.image !== 'string' || !product.image) return null;
  try {
    const url = new URL(product.image, location.href);
    if (url.origin === location.origin || url.origin === 'https://www.perdekonagi.com' ||
        (url.origin === 'https://rwylhxrtggsicieuyjrm.supabase.co' && url.pathname.startsWith('/storage/v1/object/public/')))
      return url.href;
  } catch { /* Older cart entries can lack a product image. */ }
  return null;
}

export async function preparePaymentScreen(summary) {
  const response = await fetch(new URL('./kart-ile-odeme.html',import.meta.url), {signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw Error('Ödeme ekranı yüklenemedi.');
  const template = new DOMParser().parseFromString(await response.text(),'text/html');
  const layout = template.querySelector('.pk-screen'), style = template.getElementById('checkout-style');
  if (!layout || !style) throw Error('Ödeme ekranı yüklenemedi.');
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label','Kart ile ödeme');
  dialog.style.cssText = 'position:fixed;inset:0;margin:0;width:100%;height:100%;max-width:none;max-height:none;border:none;padding:0;background:#fffdf9;overflow:auto';
  const container = document.createElement('div');
  dialog.append(container);
  const shadow = container.attachShadow({mode:'open'});
  shadow.append(document.importNode(style,true),document.importNode(layout,true));
  const find = name => shadow.querySelector('[data-'+name+']');
  const list = find('products'), example = list.firstElementChild.cloneNode(true);
  list.replaceChildren();
  for (const p of summary.products) {
    const row = example.cloneNode(true);
    row.querySelector('strong').textContent = p.name;
    row.querySelector('small').textContent = [p.size,p.quantity > 1 ? p.quantity + ' adet' : ''].filter(Boolean).join(' · ');
    row.querySelector('span').textContent = tl(p.amount);
    const image = row.querySelector('img');
    const source = thumbnail(p);
    if (source) { image.src = source; image.addEventListener('error',()=>image.remove(),{once:true}); }
    else image.remove();
    list.append(row);
  }
  find('subtotal').textContent = tl(summary.subtotal);
  find('shipping').textContent = summary.shipping ? tl(summary.shipping) : 'Ücretsiz';
  find('total').textContent = tl(summary.total);
  find('tools').replaceChildren();
  return function openPayment({url,sandbox,installments,verify,onClose}) {
    const target = providerUrl(url,sandbox);
    const frame = document.createElement('iframe');
    frame.className = 'pk-provider';
    frame.title = sandbox ? 'iyzico test kartı ve 3D Secure doğrulaması' : 'iyzico güvenli kart ve taksit formu';
    frame.referrerPolicy = 'no-referrer';
    frame.setAttribute('allow','payment');
    const fields = find('fields');
    fields.replaceWith(frame);
    const pay = find('pay'), status = find('status'), tools = find('tools');
    const max = Math.max(0,...(installments || []).filter(n => Number.isInteger(n) && n > 0 && n <= 12));
    find('offer').textContent = max > 1 ? max+' taksite varan fırsat' : max === 1 ? 'Tek çekim' : 'Kartınıza özel taksitler';
    find('plans').textContent = max === 1 ? 'Tek çekimde sepet toplamı geçerlidir.' : 'Vade farkı ve kesin tutar iyzico formunda gösterilir.';
    if (max !== 1) find('total-label').textContent = 'Sepet toplamı';
    const addTool = (label, handler) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'pk-link'; button.textContent = label;
      button.addEventListener('click',handler); tools.append(button); return button;
    };
    if (sandbox) {
      const note = document.createElement('strong'); note.textContent = 'iyzico test ortamı · Yalnızca test kartı kullanın';
      tools.append(note);
    }
    let checking = false, settled = false;
    async function check() {
      if (!verify || checking || settled || !dialog.open) return;
      checking = true;
      try {
        const receipt = await verify();
        if (!dialog.open) return;
        status.textContent = receipt.message;
        if (receipt.settled) {
          settled = true;
          if (!sandbox && receipt.orderId && receipt.paidCents > 0) {
            try { sessionStorage.removeItem('pkLivePaymentReturn'); } catch { /* Storage is optional. */ }
            location.replace('siparis-onayi.html?siparis=' + encodeURIComponent(receipt.orderId));
            return;
          }
          frame.remove(); pay.hidden = true; resultButton.hidden = true;
          if (receipt.paidCents != null) {
            find('total-label').textContent = 'Doğrulanan ödeme';
            find('total').textContent = tl(receipt.paidCents);
          }
          status.setAttribute('tabindex','-1'); status.focus();
        }
      } catch { status.textContent = 'Ödeme sonucu henüz alınamadı. Yeniden ödeme yapmadan sonucu kontrol edin.'; }
      finally { checking = false; }
    }
    const resultButton = addTool('Ödeme sonucunu kontrol et',check);
    resultButton.hidden = !verify;
    if (!sandbox) {
      const account = document.createElement('a'); account.className = 'pk-link'; account.href = 'hesabim.html#my-orders';
      account.textContent = 'Siparişlerim'; tools.append(account);
    }
    addTool('Teslimata dön',()=>dialog.close());
    function invalidate() {
      if (settled) return;
      frame.remove(); pay.hidden = true;
      status.textContent = 'Sepet değişti. Bir ödeme gönderdiyseniz önce sonucunu kontrol edin. Yeni sepet için teslimata dönün.';
    }
    dialog.addEventListener('close',()=>{
      window.removeEventListener('pk-checkout-cart-changed',invalidate);
      dialog.remove(); onClose?.();
    },{once:true});
    window.addEventListener('pk-checkout-cart-changed',invalidate);
    pay.addEventListener('click',()=>{
      frame.scrollIntoView({block:'center'}); frame.focus();
      status.textContent = 'Kart bilgilerinizi ve taksit tutarını kontrol edip iyzico formundaki ödeme düğmesiyle onaylayın.';
    });
    frame.addEventListener('load',()=>{
      // A bank or provider load event cannot certify payment. Only a verified receipt can.
      try {
        const u = new URL(frame.contentWindow.location.href);
        if (u.origin === location.origin && u.pathname === '/hesabim.html' && u.hash === '#my-orders') {
          if (verify) void check();
          else location.assign('hesabim.html#my-orders');
        }
      } catch { /* Provider and bank frames have separate origins. */ }
    });
    const heading = shadow.querySelector('h1');
    heading.tabIndex = -1; heading.setAttribute('autofocus','');
    frame.src = target.href;
    document.body.append(dialog);
    dialog.showModal(); heading.focus({preventScroll:true}); dialog.scrollTop = 0;
  };
}

export function sandboxReceipt(receipt,expectedCents) {
  if (receipt.environment !== 'sandbox' || (receipt.baseCents ?? receipt.paidCents) !== expectedCents ||
      !Number.isSafeInteger(receipt.paidCents) || receipt.paidCents < expectedCents || receipt.status === 'mismatch')
    return {message:'Test işlem bilgisi veya tutarı eşleşmedi.'};
  if (receipt.status === 'paid_sandbox')
    return {settled:true,paidCents:receipt.paidCents,message:'Test ödemeniz iyzico tarafından doğrulandı.'};
  if (receipt.status === 'failed') return {settled:true,message:receipt.providerCode === '10051' ?
    'Test ödemesi reddedildi. Kart limiti yetersiz.' : 'Test ödemesi reddedildi.'};
  return {message:'Test ödemesi henüz doğrulanmadı.'};
}
