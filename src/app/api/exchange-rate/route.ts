import { NextResponse } from "next/server";
import { requireMember } from "@/lib/api-member";
import { getErrorMessage } from "@/lib/errors";
import {
  normalizeCurrency,
  parseExchangeRateResponse,
} from "@/lib/exchange-rate";

const RATE_PROVIDER = "https://open.er-api.com/v6/latest";

export async function GET(request: Request) {
  const member = await requireMember(request, "invoicing");
  if (member instanceof NextResponse) {
    return member;
  }

  const currency = normalizeCurrency(
    new URL(request.url).searchParams.get("currency"),
  );
  if (!currency) {
    return NextResponse.json(
      { error: "Choose a valid currency." },
      { status: 400 },
    );
  }

  if (currency === "GHS") {
    return NextResponse.json(parseExchangeRateResponse(currency));
  }

  try {
    const response = await fetch(`${RATE_PROVIDER}/${currency}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      throw new Error(`Rate provider returned ${response.status}.`);
    }
    const payload: unknown = await response.json();
    return NextResponse.json(parseExchangeRateResponse(currency, payload));
  } catch (error) {
    return NextResponse.json(
      { error: `Live rate unavailable: ${getErrorMessage(error)}` },
      { status: 502 },
    );
  }
}
