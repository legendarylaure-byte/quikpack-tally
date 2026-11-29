import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { validateMembershipUpdate } from "@/lib/admin-validation";
import { logActivityAsync } from "@/lib/activity";
import { requireAdmin } from "@/lib/api-auth";
import { activityActor } from "@/lib/api-member";
import { getErrorMessage } from "@/lib/errors";
import { getAdminDb } from "@/lib/firebase-admin";
import { MAIN_COMPANY_ID } from "@/lib/permissions";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ uid: string }> },
) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) {
    return auth;
  }

  const { uid } = await context.params;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  try {
    const membershipRef = getAdminDb()
      .collection("companyUsers")
      .doc(MAIN_COMPANY_ID)
      .collection("users")
      .doc(uid);

    const existing = await membershipRef.get();
    if (!existing.exists) {
      return NextResponse.json({ error: "User membership not found." }, { status: 404 });
    }

    const parsed = validateMembershipUpdate({
      ...body,
      currentRole: body.currentRole ?? existing.data()?.role,
    });
    if ("error" in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const before = existing.data() ?? {};
    const changed = Object.keys(parsed.value).filter(
      (key) =>
        JSON.stringify(before[key]) !==
        JSON.stringify((parsed.value as Record<string, unknown>)[key]),
    );
    await membershipRef.update({
      ...parsed.value,
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (parsed.value.status) {
      await getAdminDb()
        .collection("users")
        .doc(uid)
        .set(
          {
            status: parsed.value.status,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
    }

    if (changed.length > 0) {
      await logActivityAsync(activityActor(auth), {
        action: "user.update",
        collection: "users",
        documentId: uid,
        number: String(before.email ?? uid),
        summary: `Updated user ${String(before.email ?? uid)} · ${changed.join(", ")}`,
        meta: { changed: changed.slice(0, 8).join(","), role: parsed.value.role ?? "" },
      });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
