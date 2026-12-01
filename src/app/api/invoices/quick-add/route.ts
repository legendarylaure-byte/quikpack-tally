import { NextResponse } from "next/server";
import { readBody } from "@/lib/api-body";
import { activityActor, requireMember } from "@/lib/api-member";
import { createDoc } from "@/lib/data";
import { rememberFallbackRecord } from "@/lib/demo-fallback";
import { getErrorMessage } from "@/lib/errors";
import { invoiceQuickAddRecord, prepareInvoiceQuickAdd } from "@/lib/invoice-quick-add";
import { findQuickAddDuplicate } from "@/lib/quick-add-duplicates";

export async function POST(request: Request) {
  const member = await requireMember(request, "invoicing");
  if (member instanceof NextResponse) {
    return member;
  }
  // Quick-add stays inside invoicing; masters access is deliberately not raised.
  if (!member.admin && !["admin", "accountant"].includes(member.role)) {
    return NextResponse.json(
      { error: "Only admins and accountants can add customers or items here." },
      { status: 403 },
    );
  }

  const body = await readBody(request);
  if (body instanceof NextResponse) {
    return body;
  }

  const kind = body.kind === "item" ? "item" : "customer";
  let prepared;
  try {
    prepared = prepareInvoiceQuickAdd({ ...body, kind });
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
        ? `Existing customer with this TIN selected.`
        : `Existing ${kind} selected.`;
      return NextResponse.json({
        id: duplicate.existing.id,
        created: false,
        message,
        party: kind === "customer" ? duplicate.existing : null,
        item: kind === "item" ? duplicate.existing : null,
      });
    }

    const id = await createDoc(prepared.collection, prepared.data, activityActor(member));
    const record = invoiceQuickAddRecord(prepared, id);
    rememberFallbackRecord(prepared.collection, record);
    return NextResponse.json(
      {
        id,
        created: true,
        message: `${kind === "item" ? "Item" : "Customer"} added.`,
        party: prepared.collection === "parties" ? record : null,
        item: prepared.collection === "items" ? record : null,
      },
      { status: 201 },
    );
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
