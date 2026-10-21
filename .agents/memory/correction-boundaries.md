---
name: Operational correction boundaries
description: Why pre-approval corrections also stop at dependent assessments
---
Treat intake and farmer correction permissions as narrow data-entry permissions, not permission to rewrite downstream facts. A received delivery becomes ineligible for intake correction once assessed; a farmer becomes ineligible when linked historical, assessed, approved or payment records would have their displayed source identity changed.

Exception explicitly authorized by the user: a historical NULL grade may be completed with audited grader/actor/time, preserving all existing weights and financial values. See official-payments.md. This does not permit replacement of a non-NULL grade.

**Why:** Merely checking “not approved” permits a weight/crop/grower correction to invalidate an existing human assessment, or changes the provenance shown for an older financial/shipping record. This release deliberately has no reversal workflow.

**How to apply:** Keep these conservative dependency checks when expanding editing UI. Broader corrections require an explicit reviewed correction/reversal design rather than silently relaxing the guards.

Fast intake may record the staff-selected grade and named grader without implying an accepted weight or financial approval. The user explicitly permits edits with who/when attribution. Such intake corrections require a reason and preserve before/after history, while later assessment, approval, and shipment dependencies still prevent edits.

**Why:** Recording a human's grade is not permission to manufacture accepted weight or rewrite downstream financial/provenance facts.

**How to apply:** Keep recorded intake grade separate from downstream assessment state and retain immutable receipt identity when correcting an eligible entry.
