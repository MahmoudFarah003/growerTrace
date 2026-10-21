---
name: Official seasonal payment semantics
description: User-confirmed meaning of source payment values and incomplete delivery corrections
---
The payments table is authoritative: calculated_share_kg is the official share and amount_ils is the total owed for the season, already in ILS. Never recompute amounts or invent grade coefficients, prices, exchange rates, or partial-payment balances.

The user explicitly said they did not request a Prices/Tariff screen. Keep it out of navigation, and do not introduce tariff-based calculations into official Payments. Preserve all existing records when retiring that UI.

The user subsequently explicitly required the old tariff-based approval path to be inactive everywhere, not just hidden. Preserve its source code and stored data, but reject tariff approval, price creation, derived-payment commands and old financial statement exports; do not expose old calculated amounts through other screens or audit payloads. The previously requested informational per-kg rate remains hidden.

The user approved a narrow exception: an optional, manually entered ILS value for each individual delivery, stored separately from seasonal entitlements and shown alongside that delivery in payment details. Existing delivery values must start missing, not zero; entering, editing or clearing this field must be audited. This does not authorize a price-per-kg formula, tariff calculation, or automatic update of the official seasonal payment.

**Why:** The user explicitly clarified “قيمة هذا التسليم فقط بالشيكل” and approved adding a delivery column “مع إبقاء مستحقات الموسم كما هي”.

**How to apply:** Label manual delivery value separately from official seasonal amounts, retain actor/time/before/after attribution, and never overwrite source weight/grade/provenance just to correct this manual value.

**Why:** Pricing controls imply an authority to recalculate entitlements that the user has not granted.

**Why:** The user explicitly clarified that these inputs and a paid-amount column do not exist. Delivery rows explain the source records, not a recoverable pricing formula.

**How to apply:** Show gross delivered weight, official share and their neutral difference; where share is lower, state that the reason is not recorded. amount_ils / calculated_share_kg is informational only; guard zero or missing share. Dispute flag overrides status; otherwise paid_date present means paid, absent means unpaid.

Payment objections are explicit staff decisions, not an automatic consequence of missing grades or weight/share differences. The user approved opening and closing objections inside the grower's payment detail, restricted to finance/admin, with mandatory reason, confirmation, and immutable actor/time/before/after history. Main-table dispute badges link to that detail instead of providing quick close controls.

**Why:** The user wants controlled review of an actual objection, not an inferred financial error or accidental closure. Closing an objection does not mark the payment as paid.

**How to apply:** Change only dispute state/notes; preserve official amount/share/paid date and historical reasons. Existing imported objections lack documented original actor/time; never manufacture attribution. After closing, derive paid/unpaid only from paid_date.

The board dashboard's payment-duration metric is the average of paid_date minus each grower's LAST delivery date, considering paid payments only. Show unpaid payment count separately. Never add a previous-season comparison without actual previous-season data.

**Why:** The user explicitly specified the last delivery, not the first or average delivery date, and the dataset contains only one season.

**How to apply:** Exclude paid rows lacking a last-delivery date from the duration average and disclose that excluded count; do not silently substitute zero days. Use the same traceability completeness definition for delivery and shipment dashboard cards.

For the current single-season dataset, derive the displayed range from MIN/MAX delivery dates. Do not hardcode dates or silently assign all deliveries to multiple seasons if another season appears.

**Why:** The user approved this derivation for one season, but there is no delivery-to-season relationship.

**How to apply:** Require an explicit mapping decision before supporting multiple seasons.

Keep every grade-null delivery visible with its original notes in a yellow review list; flag its grower as incomplete. Staff may fill a NULL grade, including on historical rows, with a grader name and audited actor/time/before/after. This is a narrow exception to historical immutability, not permission to replace an existing grade or change financial values.

**Why:** The user expressly requested completion of missing human decisions and warned that the official payment must not change automatically.

**How to apply:** Only fill missing grades, preserve source notes/legibility/weights, and warn that the payment may need review afterward.

Deliveries with no shipment link are “غير مشحونة بعد”. Show shipment reported total and sum of linked delivery gross weights side by side without declaring their difference an error.

**Why:** The user explicitly treats both weights as recorded facts, not values to reconcile automatically.
