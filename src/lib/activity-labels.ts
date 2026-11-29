export const ACTIVITY_CATEGORIES = [
  "invoices",
  "vouchers",
  "payments",
  "stock",
  "masters",
  "users",
  "settings",
  "access",
  "documents",
  "exports",
] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export const ACTION_LABELS: Record<string, string> = {
  "invoice.create": "Created invoice",
  "invoice.update": "Updated invoice",
  "invoice.post": "Posted invoice",
  "invoice.void": "Voided invoice",
  "invoice.pay_full": "Recorded full payment",
  "invoice.pdf": "Downloaded invoice PDF",
  "invoice.waybill": "Generated waybill",
  "voucher.reverse": "Reversed voucher",
  "voucher.pdf": "Downloaded voucher PDF",
  "stock.adjust": "Adjusted stock",
  "masters.import": "Imported masters",
  "catalogue.import": "Imported catalogue",
  "user.invite": "Invited user",
  "user.update": "Updated user",
  "settings.update": "Updated settings",
  "export": "Exported data",
  "privacy.request": "Submitted data request",
  "subscription.proof": "Submitted payment proof",
  "auth.sign_in": "Signed in",
  "auth.sign_out": "Signed out",
  "auth.sign_in_failed": "Failed sign-in",
  "auth.mfa_failed": "Failed MFA",
};

export function activityCategory(action: string): ActivityCategory {
  if (ACTION_LABELS[action] === "Exported data") {
    return "exports";
  }
  if (action.startsWith("auth.")) {
    return "access";
  }
  if (action.startsWith("invoice.pdf") || action.startsWith("invoice.waybill") || action.startsWith("voucher.pdf")) {
    return "documents";
  }
  if (action === "invoice.pay_full" || action.startsWith("payment.")) {
    return "payments";
  }
  if (action.startsWith("voucher.")) {
    return "vouchers";
  }
  if (action.startsWith("invoice.")) {
    return "invoices";
  }
  if (action.startsWith("stock")) {
    return "stock";
  }
  if (action.startsWith("user.")) {
    return "users";
  }
  if (
    action.startsWith("settings.") ||
    action.startsWith("exchangeRate.") ||
    action.startsWith("taxRate.") ||
    action.startsWith("subscription.") ||
    action.startsWith("privacy.")
  ) {
    return "settings";
  }
  if (action.startsWith("masters.") || action.startsWith("catalogue.")) {
    return "masters";
  }
  return "masters";
}

export function activityLabel(action: string): string {
  if (ACTION_LABELS[action]) {
    return ACTION_LABELS[action];
  }
  const voucherPost = action.match(/^voucher\.([A-Za-z]+)\.post$/);
  if (voucherPost) {
    return `Posted ${voucherPost[1]} voucher`;
  }
  const generic = action.match(/^([A-Za-z][A-Za-z0-9]*)\.(create|update|delete)$/);
  if (generic) {
    const verb = generic[2] === "create" ? "Created" : generic[2] === "update" ? "Updated" : "Deleted";
    return `${verb} ${generic[1].replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()}`;
  }
  return action.replace(/[._]/g, " ");
}
