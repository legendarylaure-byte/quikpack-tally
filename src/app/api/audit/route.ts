import { NextResponse } from "next/server";
import type { DocumentSnapshot, Query } from "firebase-admin/firestore";
import {
  activityRef,
  ACTIVITY_CATEGORIES,
  type ActivityCategory,
} from "@/lib/activity";
import { requireMember } from "@/lib/api-member";
import { serialize } from "@/lib/data";
import {
  DEMO_FALLBACK,
  fallbackRecords,
  firestoreQuotaHit,
  skipFirestoreReads,
} from "@/lib/demo-fallback";
import { getErrorMessage } from "@/lib/errors";

type Row = Record<string, unknown> & { id: string };

function toRow(id: string, data: Record<string, unknown>): Row {
  return { id, ...serialize(data) };
}

function matches(row: Row, category: ActivityCategory | null, term: string, field: string) {
  if (category && row.category !== category) {
    return false;
  }
  if (!term) {
    return true;
  }
  const haystack = field === "actor" ? String(row.actorLower ?? row.actor ?? "") : String(row.numberLower ?? row.number ?? "");
  return haystack.includes(term);
}

function sortRows(rows: Row[]) {
  return rows.sort((a, b) => String(b.at ?? "").localeCompare(String(a.at ?? "")));
}

function fallbackRows() {
  return fallbackRecords("auditLogs").map((row) => toRow(String(row.id ?? ""), row));
}

export async function GET(request: Request) {
  const member = await requireMember(request, "audit");
  if (member instanceof NextResponse) {
    return member;
  }

  const url = new URL(request.url);
  const rawCategory = url.searchParams.get("category");
  const category = ACTIVITY_CATEGORIES.find((item) => item === rawCategory) ?? null;
  const term = (url.searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 80);
  const field = url.searchParams.get("field") === "actor" ? "actor" : "number";
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 100) || 100, 1), 200);

  if (url.searchParams.get("summary") === "1") {
    try {
      const snapshot = skipFirestoreReads()
        ? null
        : await activityRef().orderBy("at", "desc").limit(500).get();
      const rows = snapshot
        ? snapshot.docs.map((doc) => toRow(doc.id, doc.data() ?? {}))
        : fallbackRows();
      const today = new Date().toISOString().slice(0, 10);
      const recent = sortRows(rows);
      return NextResponse.json({
        total: recent.length,
        today: recent.filter((row) => String(row.at ?? "").slice(0, 10) === today).length,
        risky: recent.filter((row) => {
          const action = String(row.action ?? "");
          return ["delete", "void", "reversal", "export"].some((part) => action.includes(part))
            || action.startsWith("auth.sign_in_failed")
            || action.startsWith("auth.mfa_failed")
            || action === "user.update";
        }).length,
      });
    } catch (error) {
      if (!DEMO_FALLBACK) {
        return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
      }
      firestoreQuotaHit(error);
      const recent = sortRows(fallbackRows());
      return NextResponse.json({
        total: recent.length,
        today: recent.filter((row) => String(row.at ?? "").slice(0, 10) === new Date().toISOString().slice(0, 10)).length,
        risky: 0,
      });
    }
  }

  if (skipFirestoreReads()) {
    const rows = sortRows(fallbackRows()).filter((row) => matches(row, category, term, field));
    return NextResponse.json({ items: rows.slice(0, limit), cursor: null });
  }

  try {
    if (term) {
      const key = field === "actor" ? "actorLower" : "numberLower";
      const snapshot = await activityRef()
        .where(key, ">=", term)
        .where(key, "<", `${term}\uffff`)
        .orderBy(key)
        .orderBy("at", "desc")
        .limit(500)
        .get();
      const rows = sortRows(snapshot.docs.map((doc) => toRow(doc.id, doc.data() ?? {})))
        .filter((row) => matches(row, category, term, field));
      return NextResponse.json({ items: rows.slice(0, limit), cursor: null });
    }

    let cursor: DocumentSnapshot | null = null;
    const cursorId = url.searchParams.get("cursor");
    if (cursorId) {
      const snapshot = await activityRef().doc(cursorId).get();
      if (snapshot.exists) {
        cursor = snapshot;
      }
    }

    let query: Query = activityRef();
    if (category) {
      query = query.where("category", "==", category);
    }
    query = query.orderBy("at", "desc");
    if (cursor) {
      query = query.startAfter(cursor);
    }
    const snapshot = await query.limit(limit + 1).get();
    const rows = snapshot.docs.map((doc) => toRow(doc.id, doc.data() ?? {}));
    const nextCursor = rows.length > limit ? rows[limit - 1]?.id ?? null : null;
    return NextResponse.json({ items: rows.slice(0, limit), cursor: nextCursor });
  } catch (error) {
    if (!DEMO_FALLBACK) {
      return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
    }
    firestoreQuotaHit(error);
    const rows = sortRows(fallbackRows()).filter((row) => matches(row, category, term, field));
    return NextResponse.json({ items: rows.slice(0, limit), cursor: null });
  }
}
