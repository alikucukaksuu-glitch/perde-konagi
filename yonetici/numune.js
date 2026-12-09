(async () => {
  'use strict';
  const base = 'https://rwylhxrtggsicieuyjrm.supabase.co';
  const key = 'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
  const directMode = new URLSearchParams(location.search).get('direct');
  const direct = directMode === '1';
  const readiness = directMode === 'check';
  const endpoint = base + '/functions/v1/perde-iyzico-live-start?owner_pickup=1' + (direct ? '&direct_pilot=1' : readiness ? '&direct_readiness=1' : '');
  const field = id => document.getElementById(id);
  const form = field('form');
  const status = field('status');
  const feedback = field('feedback');
  const money = new Intl.NumberFormat('tr-TR',{style:'currency',currency:'TRY'});
  const errors = {
    direct_pilot_disabled:'Doğrudan 3D Secure pilotu şu anda kapalı.',
    invalid_card:'Kart bilgilerini kontrol edin.',
    owner_required:'Bu sayfa mağaza sahibi hesabına açıktır.',
    offer_unavailable:'Bu hesap için açık bir numune siparişi bulunamadı.',
    offer_already_used:'Bu numune için ödeme denemesi tamamlandı. Durumu Hesabım bölümünden kontrol edin.',
    request_conflict:'Bu numune için daha önce sipariş açıldı. Sayfayı yenileyerek mevcut ödeme durumunu kontrol edin.',
    payment_initialization_pending:'Önceki ödeme oturumu hazırlanıyor. Sayfayı yenileyerek durumunu kontrol edin.',
    three_ds_policy_unavailable:'iyzico kart doğrulama ayarlarını bildiremedi. Daha sonra tekrar deneyin.'
  };
  function openPayment(address) {
    const url = new URL(address);
    if (url.origin !== 'https://cpp.iyzipay.com' || url.username || url.password)
      throw Error('iyzico ödeme adresi doğrulanamadı.');
    location.assign(url.href);
  }
  try {
    const client = window.supabase.createClient(base,key);
    async function request(body) {
      const {data} = await client.auth.getSession();
      if (!data.session) throw Error('Önce yönetim paneline mağaza sahibi hesabıyla giriş yapın.');
      const response = await fetch(endpoint,{
        method:body ? 'POST' : 'GET',cache:'no-store',
        headers:{apikey:key,authorization:'Bearer '+data.session.access_token,'content-type':'application/json'},
        body:body ? JSON.stringify(body) : undefined
      });
      const result = await response.json();
      if (!response.ok) throw Error(errors[result.error] || 'Ödeme bilgileri doğrulanamadı. Lütfen sipariş durumunu kontrol edin.');
      return result;
    }
    const offer = await request();
    if (readiness) {
      status.textContent = offer.liveProviderReachable
        ? 'İyzico canlı API bağlantısı doğrulandı. Doğrudan 3DS tahsilatı henüz sınanmadı. Pilot: '+(offer.directPilotEnabled ? 'açık.' : 'kapalı.')
        : 'İyzico canlı API bağlantısı doğrulanamadı.';
      return;
    }
    const quote = offer.quote;
    if (!offer.enabled || !quote || quote.currency !== 'TRY' || quote.items_total !== 20 ||
        quote.shipping_amount !== 0 || quote.grand_total !== 20)
      throw Error('20 TL tutarında mağazadan teslim numunesi doğrulanamadı.');
    for (const [id,text] of Object.entries({title:offer.title,product:money.format(quote.items_total),
      shipping:money.format(quote.shipping_amount),total:money.format(quote.grand_total),pickup:offer.pickupAddress}))
      field(id).textContent=text;
    field('offer').hidden=false;
    status.textContent='Kart bilgileri iyzico ödeme sayfasında girilir.';
    if (offer.paymentPageUrl) {
      const resume=field('resume');
      resume.hidden=false;
      resume.addEventListener('click',()=>openPayment(offer.paymentPageUrl));
      return;
    }
    if (direct) {
      if (offer.directPilot !== true) throw Error('20 TL doğrudan pilot doğrulanamadı.');
      field('direct-card').disabled=false;
      field('direct-card').hidden=false;
      form.querySelector('button[type=submit]').textContent='20,00 TL · Banka doğrulamasına geç';
      status.textContent='Tek çekim · Banka onayından önce 20,00 TL tutarını kontrol edin.';
    }
    form.hidden=false;
    form.elements.email.value=offer.email;
    const value = name => form.elements.namedItem(name).value.trim();
    function renderDocuments() {
      const header=[offer.title+' · 1 adet', 'Satıcı: Erkam Çantal · Perde Konağı',
        'Alıcı: '+[value('name'),value('surname'),offer.email].filter(Boolean).join(' '),
        'Mağazadan teslim: '+offer.pickupAddress,'Ürün: 20,00 TL · Kargo: 0,00 TL · Toplam: 20,00 TL'].join('\n');
      for (const id of ['disclosure','agreement']) field(id).textContent=header+'\n\n'+offer.terms[id];
    }
    renderDocuments();
    form.addEventListener('input',e=>{
      if(e.target!==form.elements.acknowledged && !field('direct-card').contains(e.target)){form.elements.acknowledged.checked=false;renderDocuments();}
    });
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      const button=form.querySelector('button[type=submit]');
      if(button.disabled) return;
      const digits=value('phone').replace(/\D/g,'').replace(/^(90(?=\d{10}$)|0(?=\d{10}$))/,'');
      if(digits.length!==10){feedback.textContent='Telefon numaranızı alan koduyla birlikte kontrol edin.';return;}
      button.disabled=true;
      feedback.textContent='20 TL tutarında iyzico ödeme sayfası hazırlanıyor…';
      try {
        const result=await request({expectedCents:2000,termsVersion:offer.termsVersion,
          acknowledged:form.elements.acknowledged.checked,identityNumber:value('identity'),
          ...(direct ? {paymentCard:{
            cardHolderName:field('direct-name').value.trim(),
            cardNumber:field('direct-number').value.replace(/\s/g,''),
            expireMonth:field('direct-month').value,
            expireYear:field('direct-year').value,
            cvc:field('direct-code').value
          }} : {}),
          delivery:{name:value('name'),surname:value('surname'),phone:'+90'+digits,city:value('city'),district:value('district'),address:value('address')}});
        if (!direct) return openPayment(result.paymentPageUrl);
        if (result.amountCents !== 2000 || result.currency !== 'TRY' || result.installments !== 1 ||
            typeof result.challenge !== 'string' || result.challenge.length > 262144)
          throw Error('20 TL banka doğrulaması doğrulanamadı.');
        const challenge=field('direct-challenge');
        challenge.srcdoc=new TextDecoder().decode(Uint8Array.from(atob(result.challenge),value=>value.charCodeAt(0)));
        form.hidden=true;
        challenge.hidden=false;
        feedback.textContent='Bankanızın doğrulama ekranında devam edin.';

      } catch(error) {feedback.textContent=error.message;button.disabled=false;}
      finally {
        if (direct) for (const id of ['direct-name','direct-number','direct-month','direct-year','direct-code']) field(id).value='';
      }
    });
  } catch(error) {status.textContent=error.message;}
})();