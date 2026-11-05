// Conditional sensitivity only. Uses the exact existing rounded calculation;
// never fills shipping, changes eligibility, or compares incomplete offers.
export const DELIVERY_LIMIT_CENTS = 10000000000n; // Existing delivery input cap: 100,000,000.

export function deliveryThreshold(state, result, supplierId) {
  const supplier = state.suppliers.find(value => value.id === supplierId);
  const offer = result.offers.find(value => value.id === supplierId);
  if (!supplier || !offer) return { kind: 'unavailable', reason: 'missing' };
  // An invalid nonempty input is not an unknown variable. Explicit zero is known.
  if (supplier.shipping !== '') return offer.shipping === null
    ? { kind: 'unavailable', reason: 'delivery-input' } : { kind: 'known' };
  const blockers = offer.issues.filter(issue => !['shipping', 'costs'].includes(issue.code));
  if (blockers.length || [offer.goods, offer.discount, offer.fees].some(value => typeof value !== 'bigint')) {
    return { kind: 'unavailable', reason: 'other-inputs' };
  }
  // A single complete offer is a named benchmark, never a comparison winner.
  const complete = result.offers.filter(value => value.eligible && typeof value.total === 'bigint');
  if (!complete.length) return { kind: 'unavailable', reason: 'no-reference' };
  const referenceTotal = complete.reduce((lowest, value) => value.total < lowest ? value.total : lowest, complete[0].total);
  const base = offer.goods - offer.discount + offer.fees;
  const tieAt = referenceTotal - base;
  const kind = tieAt < 0n ? 'already-higher' : tieAt === 0n ? 'zero' : tieAt > DELIVERY_LIMIT_CENTS ? 'beyond-limit' : 'positive';
  return {
    kind, supplierId, referenceIds: complete.filter(value => value.total === referenceTotal).map(value => value.id),
    completeCount: complete.length, referenceTotal, goods: offer.goods, discount: offer.discount, fees: offer.fees,
    base, tieAt, maxStrictlyCheaper: tieAt > 0n ? (tieAt > DELIVERY_LIMIT_CENTS ? DELIVERY_LIMIT_CENTS : tieAt - 1n) : null,
    costsConfirmed: supplier.costsConfirmed, deliveryLimit: DELIVERY_LIMIT_CENTS
  };
}
