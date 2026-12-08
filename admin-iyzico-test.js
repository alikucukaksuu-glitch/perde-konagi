import {installmentTotals} from './supabase/functions/perde-iyzico-live-start/installments.mjs';
import {checkoutLine} from './supabase/functions/perde-iyzico-live-start/item-details.mjs';
(() => {
  'use strict';
  const start = document.getElementById('pk-iyzico-start');
  const cartStart = document.getElementById('pk-iyzico-cart');
  const result = document.getElementById('pk-iyzico-result');
  const paymentLink = document.getElementById('pk-iyzico-form');
  const status = document.getElementById('pk-iyzico-status');
  const base = 'https://rwylhxrtggsicieuyjrm.supabase.co';
  const key = 'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
  if (!start || !cartStart || !result || !paymentLink || !status || !window.supabase) return;
  const client = window.supabase.createClient(base, key);
  let reference;
  const errors = {
    invalid_installment_lookup: 'Kartın ilk 8 hanesini ve geçerli bir sepet tutarını girin.',
    test_cart_quote_failed: 'Sepetteki ürün veya kargo tutarı sunucudan doğrulanamadı.',
    live_credentials_missing: 'Canlı iyzico anahtarları sunucuda bulunamadı.',
    sandbox_key_in_live_slot: 'Canlı anahtar alanında Sandbox anahtarı var.',
    owner_required: 'Mağaza sahibi hesabıyla giriş yapın.',
    sandbox_credentials_missing: 'iyzico test anahtarları sunucuda bulunamadı.',
    invalid_sandbox_payment_url: 'Test ödeme adresi doğrulanamadı.',
    sandbox_request_failed: 'iyzico test servisine ulaşılamadı.'
  };
  async function request(action, body) {
    const {data, error} = await client.auth.getSession();
    if (error || !data.session) throw Error(errors.owner_required);
    const response = await fetch(base + '/functions/v1/perde-iyzico-sandbox?action=' + action, {
      method: 'POST',
      headers: {apikey: key, authorization: 'Bearer ' + data.session.access_token, 'content-type': 'application/json'},
      body: JSON.stringify(body)
    });
    const payload = await response.json();
    if (!response.ok) throw Error(errors[payload.error] || ((action === 'live_connection_check' || action === 'live_card_installments' ? 'Canlı bağlantı sorgusu başarısız. Kod: ' : 'iyzico testi başlatılamadı. Kod: ') + (payload.providerCode || response.status)));
    return payload;
  }
  const liveCheck = document.getElementById('pk-iyzico-live-check');
  const liveStatus = document.getElementById('pk-iyzico-live-check-status');
  liveCheck?.addEventListener('click', async () => {
    liveCheck.disabled = true;
    liveStatus.textContent = 'Canlı iyzico bağlantısı sorgulanıyor. Ödeme başlatılmayacak.';
    try {
      const data = await request('live_connection_check', {});
      if (!data.connectionVerified) throw Error('Canlı iyzico bağlantısı doğrulanamadı.');
      let policy = '3D Secure ayarı doğrulanamadı.';
      if (data.threeDsRequired) {
        policy = '3D Secure zorunlu.';
      } else if (data.optional > 0 && data.unconfirmed === 0) {
        policy = data.required > 0
          ? '3D Secure bazı taksit gruplarında zorunlu, diğerlerinde isteğe bağlı.'
          : '3D Secure isteğe bağlı.';
      }
      liveStatus.textContent = 'Canlı bağlantı doğrulandı. ' + (data.referenceAmount || 650).toLocaleString('tr-TR') + ' TL sorgusunda ' + policy;
      if (Number.isInteger(data.installmentRows)) {
        liveStatus.textContent += ' Kart numarası belirtilmeden ' + data.installmentRows +
          ' taksit grubu döndü. Zorunlu: ' + data.required + ', isteğe bağlı: ' + data.optional +
          ', geçerli 3DS bilgisi bulunmayan: ' + data.unconfirmed + '.';
      }
      if (Array.isArray(data.installmentQuotes)) {
        const details = data.installmentQuotes.map(row => ({
          cardFamilyName:row.family, installmentPrices: row.plans.map(plan => ({installmentNumber:plan.count, totalPrice:plan.total}))
        }));
        const verified = Object.keys(installmentTotals(details, Math.round(data.referenceAmount * 100))).map(Number);
        const line = document.createElement('p');
        line.textContent = 'Bu tutar için doğrulanan seçenekler: ' +
          (verified.map(n => n === 1 ? 'Tek çekim' : n + ' taksit').join(', ') || 'Yok');
        liveStatus.append(line);
      }
      for (const row of data.installmentQuotes || []) {
        const line = document.createElement('div');
        const plans = row.plans.map(plan => (plan.count === 1 ? 'Tek çekim ' : plan.count + ' taksit ') + Number(plan.total).toLocaleString('tr-TR',{style:'currency',currency:'TRY'}));
        line.textContent = (row.family || 'Kart grubu') + ' · ' + plans.join(' / ');
        liveStatus.append(line);
      }
    } catch (error) {
      liveStatus.textContent = error.message;
    } finally {
      liveCheck.disabled = false;
    }
  });
  const cardCheck = document.getElementById('pk-iyzico-bin-check');
  cardCheck?.addEventListener('click', async () => {
    const binNumber = document.getElementById('pk-iyzico-bin').value.trim();
    const price = document.getElementById('pk-iyzico-bin-amount').valueAsNumber;
    const output = document.getElementById('pk-iyzico-bin-status');
    if (!/^\d{8}$/.test(binNumber) || !Number.isFinite(price) || price <= 0) {
      output.textContent = errors.invalid_installment_lookup;
      return;
    }
    cardCheck.disabled = true;
    output.textContent = 'iyzico’dan karta özel taksitler sorgulanıyor…';
    try {
      const {cards} = await request('live_card_installments', {binNumber, price});
      const types = {CREDIT_CARD: 'Kredi kartı', DEBIT_CARD: 'Banka kartı', PREPAID_CARD: 'Ön ödemeli kart'};
      const currency = new Intl.NumberFormat('tr-TR', {style: 'currency', currency: 'TRY'});
      output.textContent = cards.length ? '' : 'iyzico bu kart ve tutar için seçenek döndürmedi.';
      for (const card of cards) {
        const line = document.createElement('span');
        const label = [card.bank, card.family, types[card.type] || card.type].filter(Boolean).join(' · ');
        const plans = card.plans.map(plan => (Number(plan.count) === 1 ? 'Tek çekim' : plan.count + ' taksit') + ' ' + currency.format(plan.total));
        line.textContent = [label, plans.join(' / ') || 'Taksit seçeneği dönmedi.'].filter(Boolean).join(' — ');
        output.append(line, document.createElement('br'));
      }
    } catch (error) {
      output.textContent = error.message;
    } finally {
      cardCheck.disabled = false;
    }
  });
  async function startTest(useCart) {
    start.disabled = true;
    cartStart.disabled = true;
    result.disabled = true;
    paymentLink.hidden = true;
    paymentLink.removeAttribute('href');
    reference = undefined;
    status.textContent = 'Test oturumu hazırlanıyor…';
    try {
      let body = {};
      if (useCart) {
        const cart = JSON.parse(localStorage.getItem('perdeKonagiCartV1') || '[]');
        if (!Array.isArray(cart) || !cart.length) throw Error('Önce Perde Konağı mağazasında sepete ürün ekleyin.');
        body = {items: cart.map(checkoutLine),
          coupon_code: localStorage.getItem('pkCouponCode') || ''};
      }
      const data = await request(useCart ? 'initialize_cart' : 'initialize', body);
      paymentLink.href = data.paymentPageUrl;
      paymentLink.hidden = false;
      reference = {token: data.token, conversationId: data.conversationId};
      result.disabled = false;
      status.textContent = 'iyzico test sayfası hazır. Test tutarı ' + money(Number(data.paidPrice)) + '.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      start.disabled = false;
      cartStart.disabled = false;
    }
  }
  const money = value => new Intl.NumberFormat('tr-TR', {style: 'currency', currency: 'TRY'}).format(value);
  start.addEventListener('click', () => startTest(false));
  cartStart.addEventListener('click', () => startTest(true));
  result.addEventListener('click', async () => {
    if (!reference) return;
    start.disabled = true;
    cartStart.disabled = true;
    result.disabled = true;
    status.textContent = 'Sonuç iyzico üzerinden doğrulanıyor…';
    try {
      const data = await request('retrieve', reference);
      status.textContent = ({
        paid_sandbox: money(data.paidCents / 100) + ' test ödemesi doğrulandı.',
        mismatch: 'Test ödeme tutarı veya işlem bilgisi eşleşmedi.',
        failed: data.providerCode === '10051' ? 'Test ödemesi reddedildi. Kart limiti yetersiz.' : 'Test ödemesi başarısız.',
        pending: 'Test ödemesi bekliyor.',
        unverified: 'iyzico test ödemesini henüz doğrulamadı.' + (data.providerCode ? ' Sağlayıcı kodu: ' + data.providerCode : '')
      })[data.status] || 'Test sonucu alınamadı.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      start.disabled = false;
      cartStart.disabled = false;
      result.disabled = false;
    }
  });
})();
