import { NextResponse } from "next/server";
import { readBody } from "@/lib/api-body";
import { activityActor, requireMember } from "@/lib/api-member";
import { createDoc, queryDocs } from "@/lib/data";
import { getErrorMessage } from "@/lib/errors";
import {
  invoiceQuickAddRecord,
  prepareInvoiceQuickAdd,
} from "@/lib/invoice-quick-add";

export async function POST(request: Request) {
  const member = await requireMember(request, "vouchers");
  if (member instanceof NextResponse) {
    return member;
  }
  if (!member.admin) {
    return NextResponse.json(
      { error: "Only admins can add suppliers here." },
      { status: 403 },
    );
  }

  const body = await readBody(request);
  if (body instanceof NextResponse) {
    return body;
  }

  let prepared;
  try {
    prepared = prepareInvoiceQuickAdd({ ...body, kind: "customer", type: "supplier" });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 400 });
  }

  try {
    const existing = [
      ...(await queryDocs("parties", "nameKey", prepared.name.toLowerCase())),
      ...(await queryDocs("parties", "name", prepared.name)),
    ];
    if (existing.length > 0) {
      return NextResponse.json({
        id: existing[0].id,
        created: false,
        party: existing[0],
      });
    }
    const id = await createDoc(
      "parties",
      prepared.data,
      activityActor(member),
    );
    return NextResponse.json(
      { id, created: true, party: invoiceQuickAddRecord(prepared, id) },
      { status: 201 },
    );
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
