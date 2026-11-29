import { NextResponse } from "next/server";
import { logActivityAsync } from "@/lib/activity";
import { readBody } from "@/lib/api-body";
import { activityActor, requireMember } from "@/lib/api-member";
import { parseCsvObjects } from "@/lib/csv";
import { createDoc, queryDocs, updateDoc } from "@/lib/data";
import { getErrorMessage } from "@/lib/errors";
import { parseMoney } from "@/lib/money";

export async function POST(request: Request) {
  const member = await requireMember(request, "masters");
  if (member instanceof NextResponse) {
    return member;
  }
  if (!member.admin && !["admin", "accountant"].includes(member.role)) {
    return NextResponse.json({ error: "You cannot import catalogue items." }, { status: 403 });
  }

  const body = await readBody(request);
  if (body instanceof NextResponse) {
    return body;
  }

  let rows: Record<string, unknown>[] = [];
  if (Array.isArray(body.items)) {
    rows = body.items as Record<string, unknown>[];
  } else if (typeof body.csv === "string") {
    try {
      rows = parseCsvObjects(body.csv);
    } catch (error) {
      return NextResponse.json({ error: getErrorMessage(error) }, { status: 400 });
    }
  } else {
    return NextResponse.json(
      { error: "Provide items or CSV data to import." },
      { status: 400 },
    );
  }

  if (rows.length === 0 || rows.length > 1000) {
    return NextResponse.json(
      { error: "Import between 1 and 1000 rows." },
      { status: 400 },
    );
  }

  const prepared: Array<Record<string, unknown>> = [];
  for (const [index, row] of rows.entries()) {
    const sku = String(row.sku ?? row.code ?? "").trim();
    const description = String(row.description ?? row.name ?? "").trim();
    const priceRaw = row.sellingprice ?? row.sellingpriceghs ?? row.price ?? 0;
    if (!sku || !description) {
      return NextResponse.json(
        { error: `Row ${index + 2} needs a SKU and description.` },
        { status: 400 },
      );
    }
    let sellingPriceMinor: number;
    try {
      sellingPriceMinor = parseMoney(priceRaw as string | number);
    } catch {
      return NextResponse.json(
        { error: `Row ${index + 2} has an invalid selling price.` },
        { status: 400 },
      );
    }
    prepared.push({
      sku,
      barcode: String(row.barcode ?? ""),
      description,
      pack: String(row.pack ?? ""),
      distributorPriceMinor: safeMoney(row.distributorprice ?? row.distributorpcprice),
      boxPriceMinor: safeMoney(row.boxprice),
      sellingPriceMinor,
      source: String(row.source ?? "WhatsApp catalogue"),
      resellable: String(row.resellable ?? "true").toLowerCase() !== "false",
    });
  }

  try {
    const actor = activityActor(member);
    let imported = 0;
    let updated = 0;
    for (const item of prepared) {
      const existing = await queryDocs("catalogue", "sku", item.sku);
      if (existing.length) {
        await updateDoc(
          "catalogue",
          existing[0].id,
          { ...item, priceConfirmed: existing[0].priceConfirmed === true },
          actor,
          { activity: false },
        );
        updated += 1;
      } else {
        await createDoc(
          "catalogue",
          { ...item, priceConfirmed: false },
          actor,
          undefined,
          { activity: false },
        );
        imported += 1;
      }
    }
    await logActivityAsync(actor, {
      action: "catalogue.import",
      collection: "catalogue",
      number: "catalogue",
      summary: `Imported catalogue · ${imported} created, ${updated} updated`,
      meta: { rows: prepared.length, created: imported, updated },
    });
    return NextResponse.json({ imported, updated }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}

function safeMoney(value: unknown): number {
  try {
    return parseMoney((value ?? 0) as string | number);
  } catch {
    return 0;
  }
}
