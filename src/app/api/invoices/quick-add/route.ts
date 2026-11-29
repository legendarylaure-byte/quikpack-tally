import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { readBody } from "@/lib/api-body";
import { activityActor, requireMember } from "@/lib/api-member";
import { createDoc, queryDocs } from "@/lib/data";
import { rememberFallbackRecord } from "@/lib/demo-fallback";
import { getErrorMessage } from "@/lib/errors";
import {
  invoiceQuickAddRecord,
  prepareInvoiceQuickAdd,
} from "@/lib/invoice-quick-add";

export async function POST(request: Request) {
  const member = await requireMember(request, "invoicing");
  if (member instanceof NextResponse) {
    return member;
  }
  // Quick-add is an admin-only shortcut; masters access is deliberately not raised.
  if (!member.admin) {
    return NextResponse.json(
      { error: "Only admins can add customers or items here." },
      { status: 403 },
    );
  }

  const body = await readBody(request);
  if (body instanceof NextResponse) {
    return body;
  }

  let prepared;
  try {
    prepared = prepareInvoiceQuickAdd({
      ...body,
      sku:
        body.kind === "item" && !String(body.sku ?? "").trim()
          ? `QA-${randomUUID().slice(0, 8).toUpperCase()}`
          : body.sku,
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 400 });
  }

  try {
    const existing =
      prepared.collection === "parties"
        ? [
            ...(await queryDocs("parties", "nameKey", prepared.name.toLowerCase())),
            ...(await queryDocs("parties", "name", prepared.name)),
          ]
        : await queryDocs(prepared.collection, "name", prepared.name);
    if (existing.length > 0) {
      return NextResponse.json({
        id: existing[0].id,
        created: false,
        party: existing[0],
      });
    }

    const id = await createDoc(prepared.collection, prepared.data, activityActor(member));
    const record = invoiceQuickAddRecord(prepared, id);
    rememberFallbackRecord(prepared.collection, record);
    return NextResponse.json(
      { id, created: true, party: prepared.collection === "parties" ? record : null },
      { status: 201 },
    );
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
