---
name: GrowerTrace product scope
description: User-defined purpose of the cooperative's internal operational system
---
The user proposes the working name GrowerTrace for an internal web application managing grower deliveries, evaluation, payments, and export shipment tracking.

The app is for four office staff and facility/grading staff; growers do not use the app.

**Why:** The user explicitly defined an internal staff workflow, not a grower portal.

**How to apply:** Keep navigation and permissions staff-oriented, usable on phones/tablets beside the scale.

Inspect the actual existing six-table PostgreSQL schema before planning database changes. Ask the user before adding any columns or tables; do not recreate existing tables.

**Why:** The user explicitly requires building on the real schema and preserving its data rather than inventing a replacement.

**How to apply:** Prefer read-only inspection and parameterized queries; obtain approval for any proposed schema extension.

The user confirmed GrowerTrace as the primary visible brand, with "تعاونية تل الرمانة" beneath it.

**Why:** Preserve both the product identity and cooperative attribution rather than replacing one with the other.

**How to apply:** Use this hierarchy in future branded interface surfaces.

The user requires a traceability file for every export shipment. When creating a shipment, an employee links the deliveries included in it. The system derives associated growers, delivery dates, weights, and grades, and provides a downloadable file for the buyer. The download format remains unspecified.

**Why:** Shipment provenance must be grounded in original delivery records rather than re-entered or disconnected buyer documentation.

**How to apply:** Preserve shipment-to-delivery relationships and generate buyer-facing traceability exports from those linked records. Do not treat the export as official certification.

The user requires entitlement calculation to aggregate approved deliveries only and apply pricing rules approved by the cooperative. Show the total owed, paid amount, remaining balance, and payment status, and support a detailed statement explaining how the amount was calculated. Specific pricing formulas, deductions, approval procedures, and statement formats have not yet been specified.

**Why:** Financial tracking is part of the crop lifecycle, not merely sales totals.

**How to apply:** Exclude unapproved deliveries from entitlement calculations, use cooperative-approved pricing rules, and make calculations traceable in statements. Distinguish these confirmed requirements from still-unspecified calculation policies.

The user explicitly states: "مش مجرد dashboard تعرض أرقام؛ هو نظام يربط دورة المحصول من لحظة التسليم إلى لحظة دفع المستحقات وإثبات مصدر الشحنة."

The user requires a digital record for every delivery: the receiving employee records the grower, weight, and delivery date; each delivery receives a unique number and is saved directly to the database instead of relying on paper.

The user requires documented human evaluation: the evaluator chooses the crop grade, recorded with their identity and evaluation time. The system must preserve that decision, never decide quality on their behalf or reassess their judgment. A reason for a subsequent amendment can be documented.

**Why:** Quality assessment belongs to the human evaluator; software provides traceability rather than an alternative quality judgment.

**How to apply:** Link evaluations to deliveries and record evaluator identity and time. Support documenting amendment reasons without introducing automated grading or overriding human decisions.

**Why:** Delivery intake must be a persistent operational record, not a browser-only dashboard entry.

**How to apply:** Treat database-backed intake and unique delivery numbering as explicit requirements for implementation.

**Why:** A dashboard alone does not meet the product goal; the essential value is the connected crop lifecycle and provenance.

**How to apply:** Scope future work around linked operational records from delivery through evaluation, payment, and shipment source evidence. Treat dashboard totals as a supporting view, not the main deliverable. Detailed payment policies and formal certification requirements remain unconfirmed.
