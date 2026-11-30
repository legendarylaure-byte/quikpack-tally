import { NextResponse } from "next/server";
import { readBody } from "@/lib/api-body";
import { activityActor, requireMember } from "@/lib/api-member";
import type { Payment } from "@/lib/domain";
import { getErrorMessage } from "@/lib/errors";
import {
  InvoicePaymentError,
  recordFullPayment,
} from "@/lib/invoice-payment";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  const member = await requireMember(request, "invoicing");
  if (member instanceof NextResponse) {
    return member;
  }
  if (!member.admin && !["admin", "accountant", "cashier"].includes(member.role)) {
    return NextResponse.json({ error: "You cannot record payments." }, { status: 403 });
  }

  const { id } = await context.params;
  try {
    let method: Payment["method"] = "cash";
    const body = await readBody(request);
    if (
      !(body instanceof NextResponse) &&
      (body.method === "cash" || body.method === "bank")
    ) {
      method = body.method;
    }
    const result = await recordFullPayment(id, activityActor(member), method);
    return NextResponse.json(result);
  } catch (error) {
    const status = error instanceof InvoicePaymentError ? error.status : 500;
    return NextResponse.json({ error: getErrorMessage(error) }, { status });
  }
}
