function quoteCents(value) {
  if (!/^\d{1,8}(?:\.\d{1,2}0*)?$/.test(String(value))) return null;
  const amount = Math.round(Number(value) * 100);
  return Number.isSafeInteger(amount) && amount <= 2147483647 ? amount : null;
}

// The hosted form enables counts across all card families. Short terms must be at par everywhere.
export function installmentTotals(details, baseCents, maximumInstallments = 12) {
  if (!Array.isArray(details) || !details.length || !Number.isSafeInteger(baseCents) || baseCents <= 0) return {};
  if (details.some(row => !Array.isArray(row?.installmentPrices) || !row.installmentPrices.length)) return {};
  const totals = {};
  for (const count of [1, 2, 3, 6, 9, 12]) {
    if (count > maximumInstallments) break;
    const offers = details.flatMap(row => row.installmentPrices
      .filter(plan => plan?.installmentNumber === count)
      .map(plan => ({family:String(row.cardFamilyName || '').trim().toLowerCase(), amount:quoteCents(plan.totalPrice)})));
    if (!offers.length || offers.some(({amount}) => amount === null || (count <= 3 ? amount !== baseCents : amount <= baseCents))) continue;
    if (offers.every(offer => offer.amount === offers[0].amount)) {
      totals[count] = offers[0].amount;
    } else if (offers.every(offer => offer.family && offers.every(other => other.family !== offer.family || other.amount === offer.amount))) {
      totals[count] = Object.fromEntries(offers.map(offer => [offer.family,offer.amount]));
    }
  }
  return totals[1] === baseCents ? totals : {};
}
