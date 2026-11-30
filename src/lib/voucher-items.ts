import type { VoucherItemLine, VoucherType } from "./domain";

export function voucherStockDirection(type: VoucherType): "in" | "out" | null {
  if (type === "purchase") {
    return "in";
  }
  if (type === "sales") {
    return "out";
  }
  return null;
}

export function prepareVoucherItemLines(
  raw: unknown,
  type: VoucherType,
): VoucherItemLine[] {
  if (raw === undefined || raw === null) {
    return [];
  }
  const direction = voucherStockDirection(type);
  if (!direction) {
    throw new Error("Item lines are only available on purchase and sales vouchers.");
  }
  if (!Array.isArray(raw)) {
    throw new Error("Invalid item lines.");
  }

  return raw.map((entry) => {
    if (!entry || typeof entry !== "object") {
      throw new Error("Invalid item line.");
    }
    const line = entry as Record<string, unknown>;
    const itemId = String(line.itemId ?? "").trim();
    const quantity = Number(line.quantity ?? 0);
    const unitCostMinor = Number(line.unitCostMinor ?? 0);
    if (!itemId) {
      throw new Error("Each item line needs an item.");
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Item quantity must be above zero.");
    }
    if (!Number.isInteger(unitCostMinor) || unitCostMinor < 0) {
      throw new Error("Enter a valid item unit cost.");
    }
    const result: VoucherItemLine = {
      itemId,
      location: String(line.location ?? "Main").trim() || "Main",
      direction,
      quantity,
      unitCostMinor,
      description: String(line.description ?? "").slice(0, 200),
    };
    const taxCategory = String(line.taxCategory ?? "");
    if (["standard", "zeroRated", "exempt"].includes(taxCategory)) {
      result.taxCategory = taxCategory as VoucherItemLine["taxCategory"];
    }
    for (const field of [
      "taxableMinor",
      "vatMinor",
      "nhilMinor",
      "getfundMinor",
      "lineTotalMinor",
    ] as const) {
      if (line[field] === undefined) {
        continue;
      }
      const amount = Number(line[field]);
      if (!Number.isInteger(amount) || amount < 0) {
        throw new Error(`Enter a valid ${field}.`);
      }
      result[field] = amount;
    }
    return result;
  });
}
