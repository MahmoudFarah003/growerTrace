---
name: Operational correction boundaries
description: Why pre-approval corrections also stop at dependent assessments
---
Treat intake and farmer correction permissions as narrow data-entry permissions, not permission to rewrite downstream facts. A received delivery becomes ineligible for intake correction once assessed; a farmer becomes ineligible when linked historical, assessed, approved or payment records would have their displayed source identity changed.

**Why:** Merely checking “not approved” permits a weight/crop/grower correction to invalidate an existing human assessment, or changes the provenance shown for an older financial/shipping record. This release deliberately has no reversal workflow.

**How to apply:** Keep these conservative dependency checks when expanding editing UI. Broader corrections require an explicit reviewed correction/reversal design rather than silently relaxing the guards.
