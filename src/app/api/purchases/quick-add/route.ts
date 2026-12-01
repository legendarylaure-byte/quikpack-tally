import { NextResponse } from "next/server";
import { readBody } from "@/lib/api-body";
import { activityActor, requireMember } from "@/lib/api-member";
import { createDoc } from "@/lib/data";
import { rememberFallbackRecord } from "@/lib/demo-fallback";
import { getErrorMessage } from "@/lib/errors";
import {
  invoiceQuickAddRecord,
  prepareInvoiceQuickAdd,
  prepareSupplierQuickAdd,
} from "@/lib/invoice-quick-add";
import { findQuickAddDuplicate } from "@/lib/quick-add-duplicates";

export async function POST(request: Request) {
  const member = await requireMember(request, "vouchers");
  if (member instanceof NextResponse) {
    return member;
  }
  if (!member.admin && !["admin", "accountant"].includes(member.role)) {
    return NextResponse.json(
      { error: "Only admins and accountants can add suppliers or items here." },
      { status: 403 },
    );
  }

  const body = await readBody(request);
  if (body instanceof NextResponse) {
    return body;
  }

  const kind = body.kind === "item" ? "item" : "supplier";
  let prepared;
  try {
    prepared =
      kind === "item"
        ? prepareInvoiceQuickAdd({ ...body, kind: "item" })
        : prepareSupplierQuickAdd(body);
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 400 });
  }

  try {
    const duplicate = await findQuickAddDuplicate(prepared, body, kind);
    if (duplicate.conflict) {
      return NextResponse.json({ error: duplicate.conflict }, { status: 409 });
    }
    if (duplicate.existing) {
      const message = duplicate.matchedTin
        ? `Existing ${kind} with this TIN selected.`
        : `Existing ${kind} selected.`;
      return NextResponse.json({
        id: duplicate.existing.id,
        created: false,
        message,
        party: kind === "supplier" ? duplicate.existing : null,
        item: kind === "item" ? duplicate.existing : null,
      });
    }

    const id = await createDoc(prepared.collection, prepared.data, activityActor(member));
    const record = invoiceQuickAddRecord(prepared, id);
    if (prepared.collection === "parties") {
      rememberFallbackRecord("parties", record);
    }
    return NextResponse.json(
      {
        id,
        created: true,
        message: `${kind === "item" ? "Item" : "Supplier"} added.`,
        party: kind === "supplier" ? record : null,
        item: kind === "item" ? record : null,
      },
      { status: 201 },
    );
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
