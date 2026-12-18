// A product-specific coupon must not prevent unrelated lines from being priced.
export async function quoteWithEligibleCoupon(requestQuote, args, coupon) {
  const response = await requestQuote(args);
  if (response.ok || !coupon || !Object.hasOwn(args, 'p_coupon_code')) return response;
  const error = await response.clone().json().catch(() => null);
  if (error?.code !== '22023' || error?.message !== 'Coupon invalid or expired') return response;
  return requestQuote({...args, p_coupon_code: null});
}

export function couponWasApplied(coupon, lines) {
  return !coupon || lines.some(line => line.coupon_applied === coupon.toUpperCase());
}
