---
name: GrowerTrace product scope
description: User-defined purpose of the cooperative's internal operational system
---
The user proposes the working name GrowerTrace for an internal web application managing grower deliveries, evaluation, payments, and export shipment tracking.

The user explicitly states: "مش مجرد dashboard تعرض أرقام؛ هو نظام يربط دورة المحصول من لحظة التسليم إلى لحظة دفع المستحقات وإثبات مصدر الشحنة."

The user requires a digital record for every delivery: the receiving employee records the grower, weight, and delivery date; each delivery receives a unique number and is saved directly to the database instead of relying on paper.

**Why:** Delivery intake must be a persistent operational record, not a browser-only dashboard entry.

**How to apply:** Treat database-backed intake and unique delivery numbering as explicit requirements for implementation.

**Why:** A dashboard alone does not meet the product goal; the essential value is the connected crop lifecycle and provenance.

**How to apply:** Scope future work around linked operational records from delivery through evaluation, payment, and shipment source evidence. Treat dashboard totals as a supporting view, not the main deliverable. Detailed payment policies and formal certification requirements remain unconfirmed.
