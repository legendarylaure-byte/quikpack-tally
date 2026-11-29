import { NextResponse } from "next/server";
import { readBody } from "@/lib/api-body";
import { activityActor, requireMember } from "@/lib/api-member";
import { getDoc, updateDoc } from "@/lib/data";
import type { Invoice } from "@/lib/domain";
import { getErrorMessage } from "@/lib/errors";
import { prepareInvoicePatch } from "@/lib/invoice-status";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  const member = await requireMember(request, "invoicing");
  if (member instanceof NextResponse) {
    return member;
  }
  const { id } = await context.params;
  try {
    const item = await getDoc("invoices", id);
    if (!item) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }
    return NextResponse.json({ item });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: Context) {
  const member = await requireMember(request, "invoicing");
  if (member instanceof NextResponse) {
    return member;
  }
  if (!member.admin && !["admin", "accountant", "cashier"].includes(member.role)) {
    return NextResponse.json({ error: "You cannot change invoices." }, { status: 403 });
  }

  const body = await readBody(request);
  if (body instanceof NextResponse) {
    return body;
  }
  const { id } = await context.params;
  try {
    const item = await getDoc("invoices", id);
    if (!item) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }
    const prepared = prepareInvoicePatch(
      item as unknown as Invoice,
      body as Record<string, unknown>,
    );
    if (prepared.error || !prepared.patch) {
      return NextResponse.json(
        { error: prepared.error ?? "Nothing to update." },
        { status: 400 },
      );
    }
    const nextStatus = String(prepared.patch.status ?? "");
    const action =
      nextStatus === "sent" ? "invoice.post" : nextStatus === "void" ? "invoice.void" : "invoice.update";
    const number = String(item.number ?? id);
    await updateDoc("invoices", id, prepared.patch, activityActor(member), {
      activity: {
        action,
        number,
        summary:
          action === "invoice.post"
            ? `Posted invoice ${number}`
            : action === "invoice.void"
              ? `Voided invoice ${number}`
              : `Updated invoice ${number}`,
        meta: { status: nextStatus || "updated" },
      },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function DELETE(request: Request, context: Context) {
  const member = await requireMember(request, "invoicing");
  if (member instanceof NextResponse) {
    return member;
  }
  if (!member.admin && member.role !== "accountant") {
    return NextResponse.json({ error: "You cannot delete invoices." }, { status: 403 });
  }
  const { id } = await context.params;
  try {
    const item = await getDoc("invoices", id);
    if (!item) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }
    if (item.status !== "draft") {
      return NextResponse.json(
        { error: "Only draft invoices can be deleted. Void sent invoices instead." },
        { status: 409 },
      );
    }
    const number = String(item.number ?? id);
    const updated = await updateDoc(
      "invoices",
      id,
      { status: "void" },
      activityActor(member),
      {
        activity: {
          action: "invoice.void",
          number,
          summary: `Voided invoice ${number}`,
          meta: { status: "void" },
        },
      },
    );
    if (!updated) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
