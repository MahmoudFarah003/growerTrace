import type { AccountRole } from "@workspace/api-client-react";

export const PERMISSIONS = ["read", "farmers.create", "farmers.edit", "deliveries.create", "deliveries.edit", "evaluation", "approval", "finance", "shipping", "export", "admin"] as const;
export type Perm = (typeof PERMISSIONS)[number];
export const rolePreset: Record<AccountRole, Perm[]> = {
  admin: [...PERMISSIONS],
  receiver: ["read", "farmers.create", "farmers.edit", "deliveries.create", "deliveries.edit"],
  evaluator: ["read", "evaluation", "approval"],
  accountant: ["read", "finance", "export"],
  shipping: ["read", "shipping", "export"],
  pending: [],
};

/** Both create and edit forms use this exact permission payload. */
export function employeePermissionInput(role: AccountRole, permissions: string[]) {
  return { role, permissions: role === "admin" ? [...PERMISSIONS] : permissions.filter(p => p !== "admin") };
}
