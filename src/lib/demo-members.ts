import { DEMO_MODE } from "./demo-mode";
import { defaultPermissions, type Role } from "./permissions";

// Local dev logins, mirrored in scripts/seed-demo.ts. Never used in production builds.
const DEMO_MEMBERSHIPS: Record<string, Role> = {
  "qa.admin@quikpack.local": "admin",
  "qa.accountant@quikpack.local": "accountant",
  "qa.cashier@quikpack.local": "cashier",
  "qa.viewer@quikpack.local": "viewer",
  "qa.auditor@quikpack.local": "auditor",
};

export function demoMembershipForEmail(
  email: unknown,
): { role: Role; permissions: ReturnType<typeof defaultPermissions> } | null {
  if (typeof email !== "string" || !DEMO_MODE) {
    return null;
  }
  const role = DEMO_MEMBERSHIPS[email.toLowerCase()];
  return role ? { role, permissions: defaultPermissions(role) } : null;
}

export function demoUsers() {
  return Object.entries(DEMO_MEMBERSHIPS).map(([email, role]) => ({
    uid: `demo-uid-${role}`,
    email,
    fullName: `Demo ${role}`,
    role,
    status: "approved" as const,
    permissions: defaultPermissions(role),
    createdAt: null,
  }));
}

export function demoClientMembership(email: unknown) {
  const membership = demoMembershipForEmail(email);
  return membership
    ? {
        role: membership.role,
        status: "approved" as const,
        permissions: membership.permissions,
        fullName: `Demo ${membership.role}`,
      }
    : null;
}
