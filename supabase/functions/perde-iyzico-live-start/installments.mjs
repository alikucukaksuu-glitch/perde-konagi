// iyzico's hosted form accepts installment counts globally, across card families.
export function installmentTotals(details, baseCents) {
  if (!Array.isArray(details) || !details.length || !Number.isSafeInteger(baseCents) || baseCents <= 0) return {};
  if (details.some(row => !Array.isArray(row?.installmentPrices) || !row.installmentPrices.length)) return {};
  const totals = {};
  for (const count of [1, 2, 3, 6, 9, 12]) {
    const prices = details.flatMap(row => row.installmentPrices.filter(plan => plan?.installmentNumber === count));
    if (!prices.length) continue;
    const amounts = prices.map(plan => {
      const value = String(plan.totalPrice);
      return /^\d{1,8}(?:\.\d{1,2}0*)?$/.test(value) ? Math.round(Number(value) * 100) : null;
    });
    const amount = amounts[0];
    if (!Number.isSafeInteger(amount) || amount > 2147483647 || !amounts.every(value => value === amount)) continue;
    if (count <= 3 ? amount === baseCents : amount > baseCents) totals[count] = amount;
  }
  return totals[1] === baseCents ? totals : {};
}
