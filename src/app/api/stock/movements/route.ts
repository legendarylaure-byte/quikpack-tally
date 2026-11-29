import { NextResponse } from "next/server";
import { readBody } from "@/lib/api-body";
import { activityActor, requireMember } from "@/lib/api-member";
import { listDocs } from "@/lib/data";
import { getErrorMessage } from "@/lib/errors";
import {
  postStockMovement,
  StockPostingError,
  validateStockMovement,
} from "@/lib/stock-posting";

export async function GET(request: Request) {
  const member = await requireMember(request, "inventory");
  if (member instanceof NextResponse) {
    return member;
  }
  try {
    const items = await listDocs("stockMovements");
    items.sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
    return NextResponse.json({ items });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const member = await requireMember(request, "inventory");
  if (member instanceof NextResponse) {
    return member;
  }
  if (!member.admin && !["admin", "accountant", "cashier"].includes(member.role)) {
    return NextResponse.json({ error: "You cannot adjust stock." }, { status: 403 });
  }

  const body = await readBody(request);
  if (body instanceof NextResponse) {
    return body;
  }

  let input;
  try {
    input = validateStockMovement(body);
  } catch (error) {
    const status = error instanceof StockPostingError ? error.status : 400;
    return NextResponse.json({ error: getErrorMessage(error) }, { status });
  }

  try {
    const result = await postStockMovement(input, activityActor(member));
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const status = error instanceof StockPostingError ? error.status : 500;
    return NextResponse.json({ error: getErrorMessage(error) }, { status });
  }
}
