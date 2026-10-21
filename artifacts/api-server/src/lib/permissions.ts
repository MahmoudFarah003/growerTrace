export const allPermissions = ["read", "farmers.create", "farmers.edit", "deliveries.create", "deliveries.edit", "evaluation", "approval", "finance", "shipping", "export", "admin"] as const;
export type Permission = typeof allPermissions[number];
export const roles = ["admin", "receiver", "evaluator", "accountant", "shipping", "pending"] as const;
export const rolePermissions: Record<string, readonly Permission[]> = {
  admin: allPermissions,
  receiver: ["read", "farmers.create", "farmers.edit", "deliveries.create", "deliveries.edit"],
  evaluator: ["read", "evaluation", "approval"],
  accountant: ["read", "finance", "export"],
  shipping: ["read", "shipping", "export"],
  pending: [],
};
export function effectivePermissions(role: string, permissions: string[]): string[] {
  return role === "admin" ? [...allPermissions] : permissions.filter(p => p !== "admin" && allPermissions.includes(p as Permission));
}
