import {checkoutLine} from './supabase/functions/perde-iyzico-live-start/item-details.mjs?v=zebra-trim-20261209';
import {termsVersion as testTerms} from './supabase/functions/perde-iyzico-live-start/terms.js';
import {checkoutSummary, preparePaymentScreen, sandboxReceipt} from './site-ici-odeme.mjs?v=siparis-onayi-1';
import {maintenanceCheckoutMode} from './checkout-maintenance.mjs';
(() => {
  'use strict';
  const field = id => document.getElementById(id);
  const root = field('iyzico-live-payment'), start = field('iyzico-live-start'), status = field('iyzico-live-status');
  const base = 'https://rwylhxrtggsicieuyjrm.supabase.co';
  const merchant = ['https://www.perdekonagi.com','https://perdekonagi.com'].includes(location.origin);
  const sandbox = !merchant || new URL(location.href).searchParams.get('iyzico-test') === '1';
  const sandboxUrl = base + '/functions/v1/perde-iyzico-sandbox?action=';
  const ownerPilot = !sandbox && new URL(location.href).searchParams.get('iyzico-pilot') === '1';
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
  let quote, attempt, termsVersion, starting = false, maintenancePreview = false, directCheckout = false;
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
    if (sandbox) return {enabled:true,termsVersion:testTerms};
    const headers = {apikey:key};
    if (ownerPilot) {
      const {data} = await client.auth.getSession();
      if (!data.session) return {};
      headers.authorization = 'Bearer ' + data.session.access_token;
    }
    const data=await (await fetch(url,{headers})).json();
    if (!ownerPilot && data.enabled===false && await maintenanceCheckoutMode(client)==='owner')
      return {enabled:true,termsVersion:testTerms,maintenancePreview:true};
    return data;
  }
  availability().then(data=>{
    if (data.enabled === true && data.termsVersion) {
      termsVersion = data.termsVersion;
      directCheckout = data.directCheckout === true && !sandbox && !ownerPilot;
      root.hidden = false;
      if (data.maintenancePreview) {
        maintenancePreview=true;
        start.textContent='Kart ile ödemeye geç';
        if (notice) notice.textContent='Bakım modu açık. Mağaza sahibi olarak ödeme ekranını kendi sepetiniz ve örnek kartla inceleyebilirsiniz.';
      } else if (sandbox) {
        start.textContent = 'Test ödeme ekranını aç';
        if (notice) notice.textContent = 'iyzico test ortamı. Mağaza sahibi hesabı ve test kartı kullanılır.';
      } else if (data.pilot) {
        start.textContent = 'Canlı test ödemesine geç';
        if (notice) notice.textContent = 'Mağaza sahibi testi. İyzico ekranında ödeme onaylanırsa karttan gerçek tahsilat yapılır.';
      } else if (notice) {
        notice.textContent = directCheckout ? 'Teslimat bilgilerini ve sipariş belgelerini kontrol edin. Sonraki adım kart ödemesi.' : 'Teslimat bilgilerinizi ve sipariş belgelerini kontrol edin. Kart bilgilerinizi bir sonraki adımda güvenli iyzico formuna girebilirsiniz.';
      }
    } else {
      showUnavailable();
    }
  }).catch(showUnavailable);
  const errors = {
    owner_required:'Test ödemesi için mağaza sahibi hesabıyla giriş yapın.',
    test_cart_quote_failed:'Test sepetinin ürün ve kargo tutarları doğrulanamadı.',
    sandbox_credentials_missing:'iyzico test ortamına şu anda bağlanılamıyor.',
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
    if (maintenancePreview) {
      location.assign('kart-ile-odeme.html');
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
      const summary = checkoutSummary(verifiedQuote);
      if (directCheckout) {
        if (quote !== verifiedQuote) throw Error('Sepet değişti. Güncel tutarı yeniden doğrulayın.');
        sessionStorage.setItem('pkDirectCheckout',JSON.stringify({
          body:{...body,requestId:attempt.id,identityNumber}, userId:data.session.user.id,
          totalCents:summary.total, summary, createdAt:Date.now(),
          cartFingerprint:JSON.stringify([localStorage.getItem('perdeKonagiCartV1'),localStorage.getItem('pkCouponCode')])
        }));
        location.assign('kart-canli.html');
        return;
      }
      const openScreen = await preparePaymentScreen(summary);
      if (quote !== verifiedQuote) throw Error('Sepet değişti. Güncel tutarı yeniden doğrulayın.');
      const headers = {apikey:key,authorization:'Bearer '+data.session.access_token,'content-type':'application/json'};
      const response = await fetch(sandbox ? sandboxUrl+'initialize_cart_embedded' : url,{
        method:'POST', headers, signal:AbortSignal.timeout(30000),
        body:JSON.stringify(sandbox ? {items:body.items,coupon_code:body.couponCode} : {...body,requestId:attempt.id,identityNumber})
      });
      const result = await response.json();
      if (!response.ok) throw Error(errors[result.error] || 'Ödeme oturumu açılamadı. Hesabım bölümünden sipariş durumunu kontrol edin.');
      if (quote !== verifiedQuote) throw Error('Sepet değişti. Yeni bir ödeme başlatmadan sipariş durumunu kontrol edin.');
      if (sandbox && (result.environment !== 'sandbox' || !result.token || !result.conversationId ||
          Math.round(Number(result.paidPrice)*100) !== summary.total)) throw Error('Test oturumu veya ödeme tutarı doğrulanamadı.');
      const verify = sandbox ? async () => {
        const {data:current} = await client.auth.getSession();
        if (!current.session) throw Error('Giriş gerekli.');
        const check = await fetch(sandboxUrl+'retrieve',{method:'POST',signal:AbortSignal.timeout(15000),
          headers:{...headers,authorization:'Bearer '+current.session.access_token},
          body:JSON.stringify({token:result.token,conversationId:result.conversationId})});
        if (!check.ok) throw Error('Sonuç alınamadı.');
        const receipt = await check.json();
        return sandboxReceipt(receipt,summary.total);
      } : result.orderId ? async () => {
        const {data:order,error} = await client.from('shop_orders').select('status,card_paid_amount')
          .eq('id',result.orderId).eq('customer_id',data.session.user.id).single();
        if (error || !order) throw Error('Sipariş durumu alınamadı.');
        if (['paid','processing','shipped','completed'].includes(order.status) && Number(order.card_paid_amount) > 0)
          return {settled:true,orderId:result.orderId,paidCents:Math.round(Number(order.card_paid_amount)*100),message:'Ödemeniz doğrulandı. Siparişinizi Hesabım bölümünden takip edebilirsiniz.'};
        if (['cancelled','refunded'].includes(order.status)) return {settled:true,message:'Sipariş iptal veya iade edilmiş. Ayrıntıları Hesabım bölümünde görebilirsiniz.'};
        return {message:'Ödeme henüz doğrulanmadı. Tekrar ödeme yapmadan önce sipariş durumunu kontrol edin.'};
      } : undefined;
      openScreen({url:result.paymentPageUrl,sandbox,installments:result.installments,verify,
        onClose:()=>{ starting=false; start.disabled=false; status.textContent='Ödeme ekranı kapatıldı.'; }});
      if (!sandbox && result.orderId) {
        try {
          sessionStorage.setItem('pkLivePaymentReturn', JSON.stringify({id:result.orderId, customer:data.session.user.id, time:Date.now()}));
        } catch { /* In-frame confirmation uses the verified order directly. */ }
      }
      status.textContent = 'Güvenli ödeme ekranı açık.';
    } catch (error) {
      status.textContent = error.message;
      starting = false;
      start.disabled = false;
    }
  });
})();
