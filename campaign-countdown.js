(() => {
  'use strict';
  const api = 'https://rwylhxrtggsicieuyjrm.supabase.co/rest/v1/shop_campaign_countdown';
  const key = 'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
  const homepage = Boolean(document.querySelector('#anasayfa'));
  const bar = document.createElement('section');
  bar.className = 'pk-countdown-bar';
  bar.setAttribute('aria-label', 'Kampanya sayacı');
  bar.innerHTML = `
    <div class="pk-countdown-inner">
    <div class="pk-countdown-promo"><span aria-hidden="true">✦</span><div class="pk-countdown-messages"></div></div>
    <div class="pk-countdown-clock">
      <span class="pk-countdown-label">Kampanya bitimine</span>
      <div class="pk-countdown-units" role="timer" aria-label="Kalan süre" aria-live="off">
        <div><strong>00</strong><span>Gün</span></div>
        <div><strong>00</strong><span>Saat</span></div>
        <div><strong>00</strong><span>Dakika</span></div>
        <div><strong>00</strong><span>Saniye</span></div>
      </div>
    </div>
    <div class="pk-countdown-actions">
      <a href="index.html#koleksiyonlar">Koleksiyonları İncele <span aria-hidden="true">→</span></a>
      <button type="button" aria-label="Sayaç ve metinleri duraklat"><span aria-hidden="true">Ⅱ</span></button>
    </div>
    </div>`;
  const messageList = bar.querySelector('.pk-countdown-messages');
  const label = bar.querySelector('.pk-countdown-label');
  const units = [...bar.querySelectorAll('.pk-countdown-units strong')];
  const button = bar.querySelector('button');
  const icon = button.querySelector('span');
  let end = 0;
  let paused = false;
  let interval;
  let loading = false;
  let lastRead = 0;
  let messages = [];
  let messageIndex = 0;
  let nextMessageAt = 0;
  const rotationMs = 5000;

  const resize = new ResizeObserver(() => {
    if (homepage && bar.isConnected) {
      document.body.style.setProperty('--pk-countdown-offset', bar.getBoundingClientRect().height + 'px');
    }
  });
  function hide() {
    clearInterval(interval);
    interval = undefined;
    resize.disconnect();
    bar.remove();
    document.body.classList.remove('pk-countdown-active', 'pk-countdown-home');
    document.body.style.removeProperty('--pk-countdown-offset');
  }
  function render() {
    const now = Date.now();
    const remaining = Math.ceil((end - now) / 1000);
    if (remaining <= 0) {
      hide();
      return;
    }
    if (paused) return;
    if (messages.length > 1 && now >= nextMessageAt) {
      const steps = Math.floor((now - nextMessageAt) / rotationMs) + 1;
      messageList.children[messageIndex].classList.remove('is-current');
      messageIndex = (messageIndex + steps) % messages.length;
      messageList.children[messageIndex].classList.add('is-current');
      nextMessageAt += steps * rotationMs;
    }
    const values = [
      Math.floor(remaining / 86400),
      Math.floor(remaining / 3600) % 24,
      Math.floor(remaining / 60) % 60,
      remaining % 60
    ];
    values.forEach((value, index) => {
      const digits = String(value).padStart(2, '0');
      if (units[index].textContent !== digits) units[index].textContent = digits;
    });
  }
  function show(nextMessages, deadline) {
    if (end !== deadline) setPaused(false);
    end = deadline;
    if (!bar.isConnected || messages.length !== nextMessages.length || messages.some((message, i) => message !== nextMessages[i])) {
      messages = nextMessages;
      messageIndex = 0;
      nextMessageAt = Date.now() + rotationMs;
      messageList.replaceChildren(...messages.map((message, i) => {
        const item = document.createElement('strong');
        item.textContent = message;
        if (i === 0) item.className = 'is-current';
        return item;
      }));
    }
    if (!bar.isConnected) {
      const topLine = homepage ? document.body.querySelector(':scope > .top-line') : null;
      if (topLine) topLine.after(bar);
      else document.body.prepend(bar);
      document.body.classList.add('pk-countdown-active');
      if (homepage) {
        document.body.classList.add('pk-countdown-home');
        document.body.style.setProperty('--pk-countdown-offset', bar.getBoundingClientRect().height + 'px');
      }
      resize.observe(bar);
    }
    render();
    if (bar.isConnected && interval === undefined) interval = setInterval(render, 250);
  }
  function setPaused(value) {
    paused = value;
    if (!paused) nextMessageAt = Date.now() + rotationMs;
    label.textContent = paused ? 'Sayaç duraklatıldı' : 'Kampanya bitimine';
    button.setAttribute('aria-label', paused ? 'Sayaç ve metinleri sürdür' : 'Sayaç ve metinleri duraklat');
    icon.textContent = paused ? '▶' : 'Ⅱ';
  }
  button.addEventListener('click', () => {
    setPaused(!paused);
    render();
  });
  async function refresh() {
    const now = Date.now();
    if (loading || now - lastRead < 15000) return;
    loading = true;
    try {
      const response = await fetch(api + '?id=eq.1&select=enabled,message,additional_messages,ends_at', {
        headers: {apikey:key, Accept:'application/json'},
        cache: 'no-store',
        signal: AbortSignal.timeout(7000)
      });
      if (!response.ok) return;
      const [config] = await response.json();
      lastRead = Date.now();
      const deadline = Date.parse(config?.ends_at);
      const messages = [config?.message, ...(config?.additional_messages ?? [])]
        .filter(message => typeof message === 'string' && message.trim()).slice(0, 5);
      if (config?.enabled === true && messages.length && deadline > lastRead) show(messages, deadline);
      else hide();
    } catch {
      // The storefront remains usable when campaign settings cannot be loaded.
    } finally {
      loading = false;
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (bar.isConnected) render();
      refresh();
    }
  });
  window.addEventListener('pageshow', refresh);
  refresh();
})();
