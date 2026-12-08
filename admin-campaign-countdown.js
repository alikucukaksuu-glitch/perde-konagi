(() => {
  'use strict';
  const form = document.getElementById('pk-countdown-form');
  if (!form || !window.supabase) return;
  const sb = window.supabase.createClient(
    'https://rwylhxrtggsicieuyjrm.supabase.co',
    'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA'
  );
  const fields = form.querySelector('fieldset');
  const enabled = form.elements.enabled;
  const message = form.elements.message;
  const additional = [...form.querySelectorAll('[name="additional_message"]')];
  const ends = form.elements.ends_at;
  const status = form.querySelector('[role="status"]');
  const zone = new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Europe/Istanbul', year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', hourCycle:'h23'
  });
  const selection = 'enabled,message,additional_messages,ends_at,updated_at';
  let revision;
  let loading = false;
  function paint(row) {
    revision = row.updated_at;
    enabled.checked = row.enabled;
    message.value = row.message;
    additional.forEach((input, i) => { input.value = row.additional_messages?.[i] ?? ''; });
    ends.value = row.ends_at ? zone.format(new Date(row.ends_at)).replace(' ', 'T') : '';
  }
  async function load() {
    if (loading) return;
    loading = true;
    fields.disabled = true;
    status.textContent = 'Ayarlar yükleniyor…';
    try {
      const auth = await sb.auth.getUser();
      if (auth.error || !auth.data?.user) throw Error('Yönetici oturumu gerekli.');
      const role = await sb.from('admin_access').select('role').eq('user_id', auth.data.user.id).maybeSingle();
      if (role.error || !['owner','admin'].includes(role.data?.role)) throw Error('Bu ayarı kurucu veya yönetici düzenleyebilir.');
      const {data,error} = await sb.from('shop_campaign_countdown').select(selection).eq('id',1).single();
      if (error) throw error;
      paint(data);
      const active = data.enabled && Date.parse(data.ends_at) > Date.now();
      status.textContent = active ? 'Sayaç yayında.' : data.enabled ? 'Kampanya süresi doldu.' : 'Sayaç kapalı.';
      fields.disabled = false;
    } catch (error) {
      status.textContent = 'Ayarlar yüklenemedi. ' + error.message;
    } finally {
      loading = false;
    }
  }
  document.addEventListener('click', event => {
    if (event.target.closest('#pk-hub-general-open')) load();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (fields.disabled || !revision) return;
    const value = message.value.trim();
    const localDate = ends.value;
    const deadline = localDate ? new Date(localDate + ':00+03:00') : null;
    if (!value || value.length > 140) {
      status.textContent = 'Sol tarafta gösterilecek metni girin.';
      return;
    }
    if ((deadline && !Number.isFinite(deadline.getTime())) || (enabled.checked && (!deadline || deadline <= Date.now()))) {
      status.textContent = 'Sayacı açmak için gelecekte bir bitiş tarihi ve saati girin.';
      return;
    }
    const patch = {
      enabled:enabled.checked,
      message:value,
      additional_messages:additional.map(input => input.value.trim()).filter(Boolean),
      ends_at:deadline?.toISOString() ?? null,
      updated_at:new Date().toISOString()
    };
    fields.disabled = true;
    status.textContent = 'Kaydediliyor…';
    try {
      const {data,error} = await sb.from('shop_campaign_countdown').update(patch)
        .eq('id',1).eq('updated_at',revision).select(selection).maybeSingle();
      if (error) throw error;
      if (!data) throw Error('Ayar değişmiş. Genel Site Ayarları’nı yeniden açıp tekrar deneyin.');
      paint(data);
      status.textContent = data.enabled ? 'Sayaç yayına alındı.' : 'Sayaç kapatıldı.';
    } catch (error) {
      status.textContent = 'Kaydedilemedi. ' + error.message;
    } finally {
      fields.disabled = false;
    }
  });
})();
