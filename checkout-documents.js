(() => {
  'use strict';

  const field = id => document.getElementById(id);
  const container = field('checkout-documents');
  const acknowledgement = field('checkout-acknowledgement');
  const form = field('checkout-form');
  const money = new Intl.NumberFormat('tr-TR', {style: 'currency', currency: 'TRY'});
  const headings = [
    ['Ön Bilgilendirme Formu', 'checkout-disclosure', 'on-bilgilendirme.html'],
    ['Mesafeli Satış Sözleşmesi', 'checkout-agreement', 'mesafeli-satis-sozlesmesi.html']
  ];
  let quote;
  let documents = [];

  function resetAcknowledgement() {
    acknowledgement.checked = false;
    field('checkout-ack-status').textContent = '';
  }

  function invalidate() {
    quote = undefined;
    documents = [];
    container.hidden = true;
    resetAcknowledgement();
  }

  function formatItem(item, verifiedLine) {
    const options = item.options || {};
    const width = options.p_width_cm ?? options.width_cm;
    const height = options.p_height_cm ?? options.height_cm;
    const dimensions = [width, height].every(value => Number(value) > 0)
      ? ' · ' + width + ' × ' + height + ' cm' : '';
    const selections = Object.values(item.variantSelections || {})
      .map(selection => typeof selection === 'string' ? selection : selection?.label)
      .filter(Boolean);
    return (item.quote?.title || 'Perde') + ' · ' + item.quantity + ' adet' +
      dimensions + (selections.length ? ' · ' + selections.join(', ') : '') +
      ' · Birim: ' + money.format(verifiedLine.unit_amount) +
      ' · Satır toplamı: ' + money.format(verifiedLine.line_amount);
  }

  function render() {
    resetAcknowledgement();
    if (!quote) return;
    const {result, cart, coupon} = quote;
    const value = id => field(id).value.trim();
    const deliveryAddress = ['address', 'district', 'city', 'postal'].map(value).filter(Boolean).join(', ');
    const customer = ['name', 'phone', 'email'].map(value).filter(Boolean).join(' · ');
    const text = [
      'Hazırlık belgesi · Bu önizleme sipariş veya ödeme oluşturmaz.',
      'Satıcı: Erkam Çantal · Perde Konağı',
      'Bağlarbaşı Mah., Bağlarbaşı Cd., Vatan Sever Apt. No: 80–82A, Gaziosmanpaşa / İstanbul',
      'info@perdekonagi.com · 0501 941 50 45',
      'KEP: erkam.cantal@hs01.kep.tr',
      'Alıcı: ' + (customer || 'Teslimat formunda doldurulacak'),
      'Teslimat adresi: ' + (deliveryAddress || 'Teslimat formunda doldurulacak'),
      '',
      'Ürünler',
      ...cart.map((item, index) => formatItem(item, result.items[index])),
      '',
      'Ürün toplamı: ' + money.format(result.items_total),
      ...(coupon ? ['Girilen kupon: ' + coupon] : []),
      'Kargo: ' + money.format(result.shipping_amount),
      'Ödenecek toplam: ' + money.format(result.grand_total),
      'Taşıyıcı: ' + result.shipping_provider,
      'Hazırlık ve kargoya teslim: 2–3 iş günü. Alıcıya teslim tarihi satış öncesinde bildirilir.',
      '',
      'Standart ürünlerde teslimden itibaren 14 gün içinde cayabilirsiniz. Yazılı bildirim için info@perdekonagi.com e-posta adresini veya erkam.cantal@hs01.kep.tr KEP adresini kullanabilirsiniz. İade taşıyıcısı DHL eCommerce (MNG Kargo).',
      'Gerçekten kişiye özel hazırlanan ürünlerde cayma istisnası uygulanır. Ayıplı veya siparişe aykırı ürüne ilişkin yasal haklar saklıdır.'
    ].join('\n');
    documents = headings.map(([heading, id, path]) => {
      const target = field(id);
      const link = document.createElement('a');
      link.href = path;
      link.textContent = heading + ' genel koşullarını aç';
      target.replaceChildren(document.createTextNode(text + '\n'), link);
      return heading + '\n\n' + text + '\nGenel koşullar: ' + link.href;
    });
    container.hidden = false;
  }

  window.addEventListener('pk-quote-invalidated', invalidate);
  window.addEventListener('pk-checkout-cart-changed', invalidate);
  window.addEventListener('pk-quote-verified', event => {
    const {result, cart} = event.detail;
    const totals = [result.items_total, result.shipping_amount, result.grand_total];
    const validLines = Array.isArray(result.items) && result.items.length === cart.length &&
      result.items.every((line, index) => line.quantity === cart[index].quantity &&
        line.slug === cart[index].options?.p_slug &&
        [line.unit_amount, line.line_amount].every(value => Number.isFinite(value) && value >= 0));
    if (!cart.length || !validLines || !result.shipping_provider ||
        !totals.every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0)) {
      invalidate();
      return;
    }
    quote = event.detail;
    render();
  });

  form.addEventListener('input', event => {
    if (!container.contains(event.target)) render();
  });
  acknowledgement.addEventListener('change', () => {
    field('checkout-ack-status').textContent = acknowledgement.checked
      ? 'İnceleme işareti yalnızca bu ekranda geçerli.' : '';
  });
  const download = field('checkout-download');
  const downloadStatus = field('checkout-download-status');
  download.addEventListener('click', async () => {
    if (!documents.length) return;
    const snapshot = documents;
    download.disabled = true;
    downloadStatus.textContent = 'Belge kopyası hazırlanıyor.';
    try {
      const copies = await Promise.all(headings.map(async ([, , path], index) => {
        const response = await fetch(path, {cache: 'no-cache'});
        if (!response.ok) throw Error('Document unavailable');
        const page = new DOMParser().parseFromString(await response.text(), 'text/html');
        const sections = [...page.querySelectorAll('main h2, main p, main li')];
        if (!sections.length) throw Error('Missing document terms');
        const terms = sections.map(section => section.textContent.trim()).join('\n\n');
        return snapshot[index] + '\n\nGenel koşullar metni\n\n' + terms;
      }));
      if (snapshot !== documents) {
        downloadStatus.textContent = 'Bilgiler değişti. Güncel kopyayı yeniden indirin.';
        return;
      }
      const blob = new Blob(['\uFEFF', copies.join('\n\n────────────────\n\n')], {type: 'text/plain;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Perde_Konagi_Siparis_Belgeleri_Taslak.txt';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      downloadStatus.textContent = 'Belge kopyası indirilmeye hazırlandı.';
    } catch {
      downloadStatus.textContent = 'Genel koşullar alınamadı. Tekrar deneyin.';
    } finally {
      download.disabled = false;
    }
  });
})();
