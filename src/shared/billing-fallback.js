// Fallback billing values matching the bundled example data/billing.json
// (used only when opts.billing is not injected). Regenerate via tools/data-pipeline/make_example_data.py.
export const BILLING_FALLBACK = {
  usdCny: 6.704,
  apiValue: {
    totalCny: 40215.55, totalUsd: 5998.74,
    detailCny: 34147.51, detailUsd: 5093.6,
    unsplitEstCny: 6068.04, unsplitEstUsd: 905.14,
    freeNominalCny: 1536.64, freeNominalUsd: 229.21,
    effectiveCnyPerM: 3.171, effectiveUsdPerM: 0.4729,
  },
  recordedCost: { usd: 86.4, cny: 579.23, pricedCalls: 2318 },
};
