import {checkoutLine} from './supabase/functions/perde-iyzico-live-start/item-details.mjs';
(() => {
  'use strict';
  const field = id => document.getElementById(id);
  const root = field('iyzico-live-payment'), start = field('iyzico-live-start'), status = field('iyzico-live-status');
  const base = 'https://rwylhxrtggsicieuyjrm.supabase.co';
  const ownerPilot = new URL(location.href).searchParams.get('iyzico-pilot') === '1';
  const url = base + '/functions/v1/perde-iyzico-live-start' + (ownerPilot ? '?owner_pilot=1' : '');
  const key = 'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
  const notice = field('storefront-payment-notice');
  function showUnavailable() {
    if (notice) notice.textContent = 'Kartlı ödeme şu anda kullanılamıyor. Lütfen daha sonra tekrar deneyin.';
  }
  if (!root || !start || !status || !window.supabase) {
    showUnavailable();
    return;
  }
  let quote, attempt, termsVersion, starting = false;
  const client = window.supabase.createClient(base, key);
  window.addEventListener('pk-quote-verified', event => { quote = event.detail; });
  for (const event of ['pk-quote-invalidated','pk-checkout-cart-changed']) {
    window.addEventListener(event, () => { quote = undefined; });
  }
  window.addEventListener('storage', event => {
    if (event.key === null || ['perdeKonagiCartV1', 'pkCouponCode'].includes(event.key)) {
      window.dispatchEvent(new Event('pk-checkout-cart-changed'));
    }
  });
  async function availability() {
    const headers = {apikey:key};
    if (ownerPilot) {
      const {data} = await client.auth.getSession();
      if (!data.session) return {};
      headers.authorization = 'Bearer ' + data.session.access_token;
    }
    return (await fetch(url,{headers})).json();
  }
  availability().then(data=>{
    if (data.enabled === true && data.termsVersion) {
      termsVersion = data.termsVersion;
      root.hidden = false;
      if (data.pilot) {
        start.textContent = 'Canlı test ödemesine geç';
        if (notice) notice.textContent = 'Mağaza sahibi testi. İyzico ekranında ödeme onaylanırsa karttan gerçek tahsilat yapılır.';
      } else if (notice) {
        notice.textContent = 'Teslimat bilgilerinizi ve sipariş belgelerini kontrol edin. Kartlı ödeme iyzico sayfasında tamamlanır.';
      }
    } else {
      showUnavailable();
    }
  }).catch(showUnavailable);
  const errors = {
    installment_quote_unavailable:'Kartlı ödeme tutarı iyzico tarafından doğrulanamadı. Daha sonra tekrar deneyin.',
    three_ds_policy_unavailable:'iyzico 3D Secure ayarını bildiremedi. Lütfen daha sonra tekrar deneyin.',
    checkout_disabled:'Çevrimiçi ödeme şu anda kapalı.',
    confirmed_email_required:'Ödeme için hesap e-postanızı doğrulayın.',
    invalid_delivery:'Alıcı ve teslimat bilgilerini kontrol edin.',
    quote_changed:'Sepet tutarı değişti. Güncel fiyatı yeniden doğrulayın.',
    request_conflict:'Ödeme denemesi değişti. Hesabım bölümünden sipariş durumunu kontrol edin.',
    payment_initialization_pending:'Ödeme oturumu henüz hazır değil. Tekrar ödeme yapmadan sipariş durumunu kontrol edin.'
  };
  start.addEventListener('click',async()=>{
    if (starting || !termsVersion) return;
    if (!quote) {
      status.textContent = 'Ödemeye geçmeden önce güncel sepet tutarını doğrulayın.';
      return;
    }
    if (!field('checkout-form').reportValidity()) return;
    if (!field('checkout-acknowledgement').checked) {
      status.textContent = 'Ön bilgilendirme formunu ve mesafeli satış sözleşmesini inceleyip teyit edin.';
      return;
    }
    if (field('invoice-type').value !== 'individual' || field('different-invoice').checked) {
      status.textContent = 'Bu ödeme akışı bireysel fatura ve aynı teslimat adresi için kullanılabilir.';
      return;
    }
    const value = id => field(id).value.trim();
    const parts = value('name').split(/\s+/);
    const surname = parts.pop(), name = parts.join(' ');
    const digits = value('phone').replace(/\D/g,'').replace(/^(90(?=\d{10}$)|0(?=\d{10}$))/,'');
    const identityNumber = value('identity');
    if (!name || !surname || digits.length !== 10 || !/^\d{11}$/.test(identityNumber) ||
        !Number.isFinite(quote.result.grand_total)) {
      status.textContent = 'Ad soyad, telefon ve iyzico’nun istediği T.C. kimlik numarasını kontrol edin.';
      return;
    }
    const body = {
      acknowledged:true, termsVersion, expectedCents:Math.round(quote.result.grand_total*100),
      items:quote.cart.map(checkoutLine),
      couponCode:quote.coupon || '',
      delivery:{name,surname,phone:'+90'+digits,city:value('city'),district:value('district'),postal:value('postal'),address:value('address')}
    };
    const fingerprint = JSON.stringify(body);
    if (attempt?.fingerprint !== fingerprint) attempt = {fingerprint,id:crypto.randomUUID()};
    const verifiedQuote = quote;
    starting = true;
    start.disabled = true;
    status.textContent = 'iyzico ödeme oturumu hazırlanıyor.';
    try {
      const {data, error} = await client.auth.getSession();
      if (error || !data.session) throw Error('Ödeme için hesabınıza giriş yapın.');
      if (value('email').toLowerCase() !== data.session.user.email?.toLowerCase())
        throw Error('Teslimat e-postası olarak doğrulanmış hesap adresinizi kullanın.');
      if (quote !== verifiedQuote) throw Error('Sepet değişti. Güncel tutarı yeniden doğrulayın.');
      const response = await fetch(url,{method:'POST',
        headers:{apikey:key,authorization:'Bearer '+data.session.access_token,'content-type':'application/json'},
        body:JSON.stringify({...body,requestId:attempt.id,identityNumber})
      });
      const result = await response.json();
      if (!response.ok) throw Error(errors[result.error] || 'Ödeme oturumu açılamadı. Hesabım bölümünden sipariş durumunu kontrol edin.');
      const destination = new URL(result.paymentPageUrl);
      if (destination.protocol !== 'https:' || destination.host !== 'cpp.iyzipay.com' || destination.username || destination.password)
        throw Error('Ödeme sayfası doğrulanamadı.');
      location.assign(destination.href);
    } catch (error) {
      status.textContent = error.message;
      starting = false;
      start.disabled = false;
    }
  });
})();
