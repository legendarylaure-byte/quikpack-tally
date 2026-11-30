import type { VoucherType } from "./domain";

export const VOUCHER_PREFIX: Record<VoucherType, string> = {
  payment: "PMT",
  receipt: "RV",
  contra: "CTR",
  journal: "JV",
  sales: "SV",
  purchase: "PV",
  expense: "EXP",
  creditNote: "CN",
  debitNote: "DN",
};

export function voucherPrefix(type: VoucherType): string {
  return VOUCHER_PREFIX[type];
}
