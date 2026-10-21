---
name: Profitability reporting boundaries
description: Approved preliminary surplus basis, manual FX, and source preservation for sales/costs.
---
Profitability is a preliminary all-recorded-data cooperative summary, not a final profit or a season-filtered cash-flow report. Grower deductions use every official seasonal amount, including unpaid entitlements. Missing shipment sales are excluded from sales totals; once at least one sale is entered, still show the preliminary surplus with the coverage warning. No entered sales means an empty state, not invented zero revenue or profit.

**Why:** The user approved comparing partial entered shipment sales against the full official grower obligation, while clearly warning that the coverage is unequal until the whole crop is sold.

**How to apply:** Keep original payments and source tables unchanged. Compare recorded shipment weights with “الوزن المحتسب في الدفعات” (official calculated shares), not claimed cash-paid weight or inferred linked-shipment weights.

Sales and costs are admin-entered only, with manual exchange rates and audited edits. Always show original sale amount, currency and rate alongside the ILS conversion. Do not seed, backfill or create example financial records. Use read-only DB checks and browser network mocks for verification when preserving the initial empty financial tables.

**Why:** The user expressly required no sales/cost records until they enter them, and prohibited invented prices or automatic exchange rates.

**How to apply:** Preserve historical snapshots, use decimal arithmetic, keep unknown distinct from explicitly entered zero, and do not restore tariff-based delivery calculations. These new financial sources are an explicit exception to the earlier “official payments only” display rule, not permission to change grower entitlements.

The user states that export buyers are in Sweden, Germany, the UK, Switzerland and the Netherlands.

**Why:** These markets explain the approved multi-currency entry needs; do not assume all sales are USD or ILS.
