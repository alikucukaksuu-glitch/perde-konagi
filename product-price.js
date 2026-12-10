(() => {
  'use strict';
  const prices = new Intl.NumberFormat('tr-TR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const measures = new Intl.NumberFormat('tr-TR', {maximumFractionDigits: 3});
  function measurement(options = {}) {
    if (options.p_fabric_only) return options.p_fabric_m > 0 ? measures.format(options.p_fabric_m) + ' metre' : '';
    if (options.p_length_cm > 0) return measures.format(options.p_length_cm) + ' cm';
    if (!(options.p_width_cm > 0 && options.p_height_cm > 0)) return '';
    const widths = [options.p_width_cm, options.p_second_width_cm].filter(n => n > 0);
    return widths.map(n => measures.format(n) + ' cm').join(' + ') + ' × ' + measures.format(options.p_height_cm) + ' cm';
  }
  function quantity() {
    const input = document.getElementById('pk-quantity');
    const n = Number(input.value);
    return Number.isInteger(n) && n >= 1 && n <= Number(input.max) ? n : 0;
  }
  function stockLimit(stock) {
    document.getElementById('pk-quantity').max = String(Math.min(stock ?? 20, 20));
  }
  function show(options, unitTotal, count = quantity()) {
    document.getElementById('pk-entered-size').textContent = measurement(options);
    const valid = unitTotal != null && Number.isFinite(Number(unitTotal)) && count > 0;
    const amount = valid
      ? prices.format(Math.round(Number(unitTotal) * 100) * count / 100) + ' TL' : '—';
    document.querySelector('[data-pk-amount]').textContent = amount;
    const button = document.querySelector('[data-pk-add]');
    if (button) {
      const label = button.dataset.pkAdd;
      button.textContent = valid ? amount + ' — ' + label : label;
    }
  }
  window.PKPrice = {show, quantity, stockLimit, money: value => prices.format(value) + ' TL'};
})();
