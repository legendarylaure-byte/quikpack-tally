import { createHash } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { isAuthAction, isAuthReason, logActivityAsync, writeActivity } from "@/lib/activity";
import { readBody } from "@/lib/api-body";
import { getAdminAuth, getAdminDb } from "@/lib/firebase-admin";
import { getErrorMessage } from "@/lib/errors";

const EMAIL_LIMIT = 5;
const GLOBAL_LIMIT = 50;

export async function POST(request: Request) {
  const body = await readBody(request);
  if (body instanceof NextResponse) {
    return body;
  }

  const action = String(body.action ?? "");
  if (!isAuthAction(action)) {
    return NextResponse.json({ error: "Unknown auth event." }, { status: 400 });
  }

  const reason = String(body.reason ?? "");
  if (reason && !isAuthReason(reason)) {
    return NextResponse.json({ error: "Unknown reason code." }, { status: 400 });
  }

  const email = String(body.email ?? "").trim().toLowerCase().slice(0, 200);
  const failed = action.endsWith("_failed");
  if (failed && !email) {
    return NextResponse.json({ error: "Email is required." }, { status: 400 });
  }
  const hash = createHash("sha256").update(email).digest("hex").slice(0, 24);
  const bucket = String(Math.floor(Date.now() / 600_000));

  const token = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  let uid = email || "unknown";
  let verifiedEmail = email;
  let role: string | undefined;
  if (token) {
    try {
      const decoded = await getAdminAuth().verifyIdToken(token);
      uid = decoded.uid;
      verifiedEmail = decoded.email ?? email;
      role = decoded.admin === true ? "admin" : undefined;
    } catch {
      // Best-effort enrichment only; failed events stay pseudonymous.
    }
  }

  const actor = failed
    ? { uid: `hash-${hash}`, email: hash, role }
    : { uid, email: verifiedEmail, role };
  const event = {
    action,
    number: failed ? hash : email,
    summary: failed
      ? `${action === "auth.mfa_failed" ? "Failed MFA" : "Failed sign-in"} for ${hash}`
      : action === "auth.sign_out"
        ? "Signed out"
        : "Signed in",
    source: "auth" as const,
    outcome: failed ? ("failed" as const) : ("success" as const),
    reason: failed ? reason || "unknown" : undefined,
    meta: failed ? { emailHash: hash } : { email },
  };

  try {
    if (!failed) {
      await logActivityAsync(actor, event);
      return NextResponse.json({ ok: true });
    }

    const db = getAdminDb();
    const emailRef = db.collection("authAttemptLimits").doc(`${hash}-${bucket}`);
    const globalRef = db.collection("authAttemptLimits").doc(`global-${bucket}`);

    const throttled = await db.runTransaction(async (transaction) => {
      const [emailSnap, globalSnap] = await Promise.all([
        transaction.get(emailRef),
        transaction.get(globalRef),
      ]);
      const emailCount = Number(emailSnap.data()?.count ?? 0);
      const globalCount = Number(globalSnap.data()?.count ?? 0);
      if (emailCount >= EMAIL_LIMIT || globalCount >= GLOBAL_LIMIT) {
        return true;
      }
      const updatedAt = FieldValue.serverTimestamp();
      transaction.set(emailRef, { count: emailCount + 1, bucket, updatedAt }, { merge: true });
      transaction.set(globalRef, { count: globalCount + 1, bucket, updatedAt }, { merge: true });
      writeActivity(transaction, actor, event);
      return false;
    });

    if (throttled) {
      return NextResponse.json({ ok: false, throttled: true }, { status: 429 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
