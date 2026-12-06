const selectionFields = [
  ['p_kasa_tip', 'Kasa', {acik: 'Açık', klasik: 'Kapalı klasik', renkli: 'Kapalı renkli'}],
  ['p_kasa_renk', 'Kasa rengi'],
  ['p_zincir', 'Zincir', {plastik: 'Plastik', metal: 'Metal'}],
  ['p_yon', 'Zincir yönü', {sag: 'Sağ', sol: 'Sol'}],
  ['p_boru', 'Boru', {standart: 'Standart', jumbo: 'Jumbo'}],
  ['p_ayak', 'Yan ayak', {plastik: 'Plastik', metal: 'Metal'}],
  ['p_fabric', 'Kumaş rengi'], ['p_profile', 'Profil rengi'],
  ['p_color', 'Ahşap rengi'], ['p_system', 'Sistem'],
  ['p_surface', 'Montaj yeri'], ['p_mounting', 'Montaj şekli'],
  ['p_pleat', 'Pile'], ['p_sewing', 'Dikim'], ['p_lining_color', 'Saten güneşlik']
];

const text = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

function variants(selections) {
  if (!selections || Array.isArray(selections) || typeof selections !== 'object') return [];
  return Object.entries(selections)
    .map(([key, value]) => [text(key), text(typeof value === 'string' ? value : value?.label)])
    .filter(([key, value]) => key && value);
}

export function checkoutLine(item) {
  const options = {...item.options};
  const chosen = variants(item.variantSelections);
  if (chosen.length) options.variantSelections = Object.fromEntries(chosen);
  if (text(item.orderNote)) options.orderNote = text(item.orderNote);
  return {type: item.type || 'zebra', quantity: item.quantity, options};
}

export function describeOptions(options = {}) {
  const parts = [];
  const width = options.p_width_cm ?? options.width_cm;
  const height = options.p_height_cm ?? options.height_cm;
  if (options.p_fabric_only === true && Number(options.p_fabric_m) > 0) {
    parts.push('Dikimsiz kumaş · ' + options.p_fabric_m + ' metre');
  } else if (Number(width) > 0 && Number(height) > 0) {
    parts.push(width + ' × ' + height + ' cm');
  }
  for (const [key, label, labels] of selectionFields) {
    const value = text(options[key]);
    if (value) parts.push(label + ': ' + (labels && Object.hasOwn(labels, value) ? labels[value] : value));
  }
  for (const [key, value] of variants(options.variantSelections)) parts.push(key + ': ' + value);
  if (text(options.orderNote)) parts.push('Sipariş notu: ' + text(options.orderNote));
  return parts.join(' · ');
}
