(() => {
  'use strict';
  const start = document.getElementById('pk-iyzico-start');
  const result = document.getElementById('pk-iyzico-result');
  const paymentLink = document.getElementById('pk-iyzico-form');
  const status = document.getElementById('pk-iyzico-status');
  const base = 'https://rwylhxrtggsicieuyjrm.supabase.co';
  const key = 'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
  if (!start || !result || !paymentLink || !status || !window.supabase) return;
  const client = window.supabase.createClient(base, key);
  let reference;
  const errors = {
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
    if (!response.ok) throw Error(errors[payload.error] || ('iyzico testi başlatılamadı. Kod: ' + (payload.providerCode || response.status)));
    return payload;
  }
  start.addEventListener('click', async () => {
    start.disabled = true;
    result.disabled = true;
    paymentLink.hidden = true;
    paymentLink.removeAttribute('href');
    reference = undefined;
    status.textContent = 'Test oturumu hazırlanıyor…';
    try {
      const data = await request('initialize', {});
      paymentLink.href = data.paymentPageUrl;
      paymentLink.hidden = false;
      reference = {token: data.token, conversationId: data.conversationId};
      result.disabled = false;
      status.textContent = 'iyzico test sayfası hazır.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      start.disabled = false;
    }
  });
  result.addEventListener('click', async () => {
    if (!reference) return;
    start.disabled = true;
    result.disabled = true;
    status.textContent = 'Sonuç iyzico üzerinden doğrulanıyor…';
    try {
      const data = await request('retrieve', reference);
      status.textContent = ({
        paid_sandbox: '650 TL test ödemesi doğrulandı.',
        mismatch: 'Test ödeme tutarı veya işlem bilgisi eşleşmedi.',
        failed: 'Test ödemesi başarısız.',
        pending: 'Test ödemesi bekliyor.',
        unverified: 'iyzico test ödemesini henüz doğrulamadı.'
      })[data.status] || 'Test sonucu alınamadı.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      start.disabled = false;
      result.disabled = false;
    }
  });
})();
