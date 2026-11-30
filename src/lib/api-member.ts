import { NextResponse } from "next/server";
import { actorFromUser, type ActivityActor } from "./activity";
import { getAdminAuth, getAdminDb } from "./firebase-admin";
import { withFirestoreReadTimeout } from "./firestore-read";
import {
  DEMO_FALLBACK,
  demoMembershipForEmail,
  firestoreQuotaHit,
  skipFirestoreReads,
} from "./demo-fallback";
import {
  defaultPermissions,
  hasAdminAccess,
  MAIN_COMPANY_ID,
  toMembership,
  type FeatureKey,
  type Role,
} from "./permissions";

export type MemberAuth = {
  uid: string;
  role: Role;
  admin: boolean;
  email?: string;
  fullName?: string;
  permissions: ReturnType<typeof toMembership>["permissions"];
};

export function activityActor(member: MemberAuth): ActivityActor {
  return actorFromUser(member);
}

export async function requireMember(
  request: Request,
  feature?: FeatureKey,
): Promise<MemberAuth | NextResponse> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";

  if (!token) {
    return NextResponse.json({ error: "Sign in is required." }, { status: 401 });
  }

  let decoded;
  try {
    decoded = await getAdminAuth().verifyIdToken(token);
  } catch {
    return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
  }

  const demoMember = (error?: unknown): MemberAuth | NextResponse => {
    const demo = DEMO_FALLBACK ? demoMembershipForEmail(decoded.email) : null;
    if (!demo && DEMO_FALLBACK && decoded.admin === true) {
      return {
        uid: decoded.uid,
        role: "admin",
        admin: true,
        email: decoded.email,
        fullName: decoded.email,
        permissions: defaultPermissions("admin"),
      };
    }
    if (!demo) {
      console.error("Membership lookup failed", error ?? "Firestore unavailable");
      return NextResponse.json(
        { error: "Service temporarily unavailable. Try again shortly." },
        { status: 503 },
      );
    }
    const admin = hasAdminAccess({ role: demo.role });
    if (feature && !admin && !demo.permissions[feature]) {
      return NextResponse.json({ error: "Feature access is required." }, { status: 403 });
    }
    if (error) {
      console.warn("Using local demo membership", decoded.email, error);
    }
    return {
      uid: decoded.uid,
      role: demo.role,
      admin,
      email: decoded.email,
      fullName: `Demo ${demo.role}`,
      permissions: demo.permissions,
    };
  };

  if (skipFirestoreReads()) {
    return demoMember();
  }

  try {
    const snapshot = await withFirestoreReadTimeout(
      getAdminDb()
        .collection("companyUsers")
        .doc(MAIN_COMPANY_ID)
        .collection("users")
        .doc(decoded.uid)
        .get(),
    );

    const data = snapshot.data();
    const membership = toMembership(data ?? {});
    const isAdmin = hasAdminAccess({
      admin: decoded.admin === true,
      role: membership.role,
    });
    if (!isAdmin && (!snapshot.exists || data?.status !== "approved")) {
      return NextResponse.json({ error: "Active membership is required." }, { status: 403 });
    }

    if (feature && !isAdmin && !membership.permissions[feature]) {
      return NextResponse.json({ error: "Feature access is required." }, { status: 403 });
    }

    return {
      uid: decoded.uid,
      role: membership.role,
      admin: isAdmin,
      email: decoded.email,
      fullName: membership.fullName || decoded.email,
      permissions: membership.permissions,
    };
  } catch (error) {
    firestoreQuotaHit(error);
    return demoMember(error);
  }
}

export function isMemberAuth(value: MemberAuth | NextResponse): value is MemberAuth {
  return !(value instanceof NextResponse);
}
