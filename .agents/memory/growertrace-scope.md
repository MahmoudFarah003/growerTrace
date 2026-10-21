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

The user requires a traceability file for every export shipment, grounded in linked deliveries. Exports are PDF and Excel-compatible CSV with Arabic/English headings, the cooperative name, buyer and shipment details, and actual generation timestamp.

A complete traceability delivery requires grower_id, delivery_date, gross_weight_kg, a nonmissing grade, grader_name, and legible explicitly true. Every linked delivery must pass before the shipment is labelled “جاهز للتدقيق”; this label is record readiness, not issued certification.

**Why:** The user explicitly distinguished complete, legible provenance from merely having a grade or a shipment marked certification_required.

**How to apply:** Show all incomplete rows and reasons. Reuse audited missing-grade completion, but never silently set legible=true or imply that filling a grade alone resolves unreadable records. Display both shipment reported weight and linked gross-weight sum neutrally.

Grade codes have no documented quality-ranking meanings in the source data. The user requests the Arabic display label “درجة الجودة”, with “A / B / C” as a neutral helper rather than invented descriptions of each code. Missing quality grades are displayed as “غير مصنّفة”; this is presentation only, never a stored grade value.

**Why:** The user expressly forbids inventing the meaning of grade codes or changing data/calculations while clarifying the UI.

**Why:** Shipment provenance must be grounded in original delivery records rather than re-entered or disconnected buyer documentation.

**How to apply:** Preserve shipment-to-delivery relationships and generate buyer-facing traceability exports from those linked records. Do not treat the export as official certification.

The user's later clarification supersedes the initial planned pricing calculations for the Payments screen: display the stored official seasonal share and total owed without recomputing them. See official-payments.md for authoritative semantics and permitted missing-grade completion.

The user explicitly states: "مش مجرد dashboard تعرض أرقام؛ هو نظام يربط دورة المحصول من لحظة التسليم إلى لحظة دفع المستحقات وإثبات مصدر الشحنة."

The user requires a digital record for every delivery: the receiving employee records the grower, weight, and delivery date; each delivery receives a unique number and is saved directly to the database instead of relying on paper.

The user requires documented human evaluation: the evaluator chooses the crop grade, recorded with their identity and evaluation time. The system must preserve that decision, never decide quality on their behalf or reassess their judgment. A reason for a subsequent amendment can be documented.

**Why:** Quality assessment belongs to the human evaluator; software provides traceability rather than an alternative quality judgment.

**How to apply:** Link evaluations to deliveries and record evaluator identity and time. Support documenting amendment reasons without introducing automated grading or overriding human decisions.

**Why:** Delivery intake must be a persistent operational record, not a browser-only dashboard entry.

**How to apply:** Treat database-backed intake and unique delivery numbering as explicit requirements for implementation.

**Why:** A dashboard alone does not meet the product goal; the essential value is the connected crop lifecycle and provenance.

**How to apply:** Scope future work around linked operational records from delivery through evaluation, payment, and shipment source evidence. Treat dashboard totals as a supporting view, not the main deliverable. Detailed payment policies and formal certification requirements remain unconfirmed.
