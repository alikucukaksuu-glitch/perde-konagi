import {agreement, disclosure, termsVersion} from './terms.js';

export const sampleTermsVersion = termsVersion + '-pickup-1';

export function sampleQuote(offer) {
  const price = offer.unit_cents / 100;
  return {currency:'TRY',items_total:price,shipping_amount:0,grand_total:price,
    items:[{slug:offer.product_slug,quantity:1,unit_amount:price,line_amount:price}]};
}

export function sampleTerms(offer) {
  const pickup = 'Bu sipariş mağazadan teslim edilir. Teslim yeri: ' + offer.pickup_address +
    '. Hazırlık süresi 2–3 iş günüdür. Bu siparişte kargo bedeli 0,00 TL’dir.';
  const adapt = text => text.split('\n\n').map(paragraph =>
    paragraph.startsWith('Sipariş alındığında ürünün hazırlanması veya üretimi') ? pickup : paragraph).join('\n\n');
  return {agreement:adapt(agreement),disclosure:adapt(disclosure)};
}
