---
name: Account entry from the application
description: User-requested signup screen and its trust boundary
---
Use a standard Arabic RTL email/password login, with an in-app password change option. The user explicitly rejected Replit-based manager activation after it failed and was confusing.

**Why:** The manager must enter the existing cooperative directly without OAuth verification, setup codes, private files, or creating a separate empty cooperative. They explicitly authorized trusted workspace provisioning of the existing administrator's password.

**How to apply:** Preserve the manager's stable identity and all business records. Do not restore Replit activation as a prerequisite. Administrator provisioning is a trusted operator action, never a public first-visitor claim or email-match privilege grant. Passwords must be bcrypt-hashed; changing one requires the current password and revokes other sessions. Employee registration, where retained, is an unprivileged access request, never automatic administrator authority. Never store account credentials in project memory.
