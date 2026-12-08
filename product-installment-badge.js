(() => {
  'use strict';
  const origin = 'https://rwylhxrtggsicieuyjrm.supabase.co';
  const key = 'sb_publishable_ZuVtzdkaKytcl7i4rWcEuQ_XWgA28sA';
  const image = new URL('pesin-fiyatina-3-taksit.png', document.currentScript.src).href;
  const selector = 'a.product-image[href], .cards a.product[href], a.pp-collection-card[href]';
  const style = document.createElement('style');
  style.textContent = `
.pk-cash-badge{position:absolute;z-index:5;top:8px;left:8px;display:grid;justify-items:start;width:clamp(64px,11vw,104px);pointer-events:none}
.pk-cash-badge--detail{width:clamp(88px,15vw,132px);top:12px;left:12px}
.pk-cash-badge-art{display:block;width:100%;aspect-ratio:218/222;
  background:url("${image}") 60.3% 69.8% / 128.9% 123.9% no-repeat;
  clip-path:polygon(50% 0,64% 2%,76% 7%,87% 15%,95% 27%,99% 40%,100% 52%,97% 65%,91% 77%,82% 87%,70% 95%,58% 99%,42% 99%,29% 96%,19% 91%,8% 92%,13% 83%,7% 74%,2% 61%,0 48%,2% 35%,7% 22%,16% 12%,29% 4%,42% 1%)}
.pk-cash-badge-note{color:#fff1d5;background:#400d17;padding:2px 4px;border-radius:4px;text-align:center;font:11px/1.25 Arial,sans-serif}
`;
  function productSlug(url) {
    const page = new URL(url, location.href);
    if (page.origin !== location.origin) return null;
    return page.searchParams.get('slug') ?? page.pathname.split('/').pop().replace(/\.html$/, '');
  }
  function attach(host, detail = false) {
    if (!host || host.querySelector(':scope > .pk-cash-badge')) return;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const badge = document.createElement('span');
    badge.className = detail ? 'pk-cash-badge pk-cash-badge--detail' : 'pk-cash-badge';
    const art = document.createElement('span');
    art.className = 'pk-cash-badge-art';
    art.setAttribute('role', 'img');
    art.setAttribute('aria-label', 'Peşin fiyatına 3 taksit');
    const note = document.createElement('span');
    note.className = 'pk-cash-badge-note';
    note.textContent = 'Uygun kredi kartlarında';
    badge.append(art, note);
    host.append(badge);
  }
  async function init() {
    const params = new URLSearchParams({
      select: 'slug',
      show_cash_price_installment_badge: 'eq.true',
      is_active: 'eq.true',
      visibility: 'eq.published'
    });
    const response = await fetch(origin + '/rest/v1/shop_products?' + params, {
      headers: {apikey:key, Accept:'application/json'},
      cache: 'no-store',
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return;
    const enabled = new Set((await response.json()).map(row => row.slug));
    if (!enabled.size) return;
    document.head.append(style);
    const main = document.querySelector('main') || document.body;
    const detailSlug = productSlug(location.href);
    function render() {
      if (enabled.has(detailSlug)) {
        const photo = main.querySelector('#main.mainpic, #pp-main-image, #wb-main-image, #tc-photo');
        if (photo) {
          const existing = main.querySelector('.pk-cash-badge--detail');
          if (existing && existing.parentElement !== photo.parentElement) existing.remove();
          attach(photo.parentElement, true);
        }
      }
      for (const link of main.querySelectorAll(selector)) {
        if (enabled.has(productSlug(link.href))) attach(link);
      }
    }
    render();
    new MutationObserver(render).observe(main, {childList:true,subtree:true});
  }
  init().catch(() => {});
})();
