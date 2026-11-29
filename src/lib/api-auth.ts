import { NextResponse } from "next/server";
import { requireMember, type MemberAuth } from "./api-member";

export type AdminAuthResult = MemberAuth | NextResponse;

export async function requireAdmin(request: Request): Promise<AdminAuthResult> {
  const member = await requireMember(request);
  if (member instanceof NextResponse) {
    return member;
  }
  if (!member.admin) {
    return NextResponse.json({ error: "Admin access is required." }, { status: 403 });
  }
  return member;
}
