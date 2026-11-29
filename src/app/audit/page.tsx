"use client";

import { Fragment, useCallback, useEffect, useState, type FormEvent } from "react";
import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { useAuth } from "@/components/auth-provider";
import { FeatureGuard } from "@/components/feature-guard";
import { SignOutButton } from "@/components/sign-out-button";
import { UiIcon } from "@/components/ui/icon";
import { activityLabel, ACTIVITY_CATEGORIES } from "@/lib/activity-labels";
import { apiFetch } from "@/lib/api-client";
import { getErrorMessage } from "@/lib/errors";

type Row = Record<string, unknown> & { id: string };
type Page = { items: Row[]; cursor: string | null };

const FILTERS = ["all", ...ACTIVITY_CATEGORIES] as const;

function formatWhen(value: unknown) {
  if (!value) {
    return "—";
  }
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

function ActivityContent() {
  const { user } = useAuth();
  const [logs, setLogs] = useState<Row[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [field, setField] = useState<"number" | "actor">("number");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(
    async (nextCursor: string | null, reset: boolean) => {
      if (!user) {
        return;
      }
      if (reset) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }
      setError("");
      try {
        const token = await user.getIdToken();
        const params = new URLSearchParams({ limit: "100" });
        if (filter !== "all") {
          params.set("category", filter);
        }
        if (term) {
          params.set("q", term);
          params.set("field", field);
        }
        if (nextCursor && !term) {
          params.set("cursor", nextCursor);
        }
        const data = await apiFetch<Page>(token, `/api/audit?${params.toString()}`);
        setLogs((current) => (reset ? data.items : [...current, ...data.items]));
        setCursor(data.cursor);
      } catch (loadError) {
        setError(getErrorMessage(loadError));
        if (reset) {
          setLogs([]);
          setCursor(null);
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [user, filter, term, field],
  );

  useEffect(() => {
    void Promise.resolve().then(() => load(null, true));
  }, [load]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTerm(search.trim());
  }

  function resetFilters() {
    setSearch("");
    setTerm("");
    setFilter("all");
    setField("number");
  }

  return (
    <AppShell
      title="Activity log"
      subtitle="Append-only record of business actions, access events and exports."
      actions={<SignOutButton />}
    >
      {error ? (
        <p role="alert" className="mb-5 rounded-xl bg-error/10 p-4 text-sm text-error">{error}</p>
      ) : null}

      <section className="glass-panel rounded-2xl p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-bold text-brand-900">Activity</h2>
            <p className="mt-1 text-sm text-navy/60">
              Admin controlled. Records cannot be edited or deleted.
            </p>
          </div>
          <form onSubmit={submitSearch} className="flex flex-wrap gap-2">
            <select
              aria-label="Search field"
              value={field}
              onChange={(event) => setField(event.target.value as "number" | "actor")}
              className="ui-input rounded-xl px-3 py-2 text-sm"
            >
              <option value="number">Number</option>
              <option value="actor">User</option>
            </select>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={field === "actor" ? "Search user…" : "Search number…"}
              aria-label="Search activity"
              className="ui-input w-44 rounded-xl px-3 py-2 text-sm sm:w-56"
            />
            <button type="submit" className="ui-btn ui-btn--primary rounded-full px-4 py-2 text-sm">
              Search
            </button>
            <button type="button" onClick={resetFilters} className="ui-btn rounded-full px-4 py-2 text-sm">
              Reset
            </button>
          </form>
        </div>

        <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Activity filters">
          {FILTERS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setFilter(item)}
              aria-pressed={filter === item}
              className={`rounded-full px-3 py-1.5 text-xs font-bold capitalize transition ${
                filter === item
                  ? "bg-brand-700 text-white shadow-sm"
                  : "bg-navy/5 text-navy/60 hover:bg-navy/10"
              }`}
            >
              {item === "all" ? "All" : item}
            </button>
          ))}
        </div>

        <div className="mt-5 overflow-x-auto">
          {loading ? (
            <p className="text-sm text-navy/65">Loading activity…</p>
          ) : logs.length === 0 ? (
            <div className="ui-empty">
              <UiIcon name="shield" />
              <span>No activity matches this view.</span>
            </div>
          ) : (
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead>
                <tr className="border-b border-navy/10 text-xs uppercase text-navy/50">
                  <th className="px-3 py-2">When</th>
                  <th className="px-3 py-2">User</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Record</th>
                  <th className="px-3 py-2">Number</th>
                  <th className="px-3 py-2">Summary</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const meta = log.meta && typeof log.meta === "object" ? log.meta as Record<string, unknown> : null;
                  const isOpen = expanded === String(log.id);
                  return (
                    <Fragment key={String(log.id)}>
                      <tr className="border-b border-navy/5 last:border-0">
                        <td className="px-3 py-3 text-navy/70">{formatWhen(log.at)}</td>
                        <td className="px-3 py-3 text-navy/70">
                          {String(log.actor ?? log.uid ?? "—")}
                          {log.role ? <span className="ml-1 text-xs text-navy/40">({String(log.role)})</span> : null}
                        </td>
                        <td className="px-3 py-3">
                          <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-800">
                            {activityLabel(String(log.action ?? ""))}
                          </span>
                          {log.source === "auth" ? (
                            <span className="ml-2 text-xs text-navy/40">best-effort</span>
                          ) : null}
                        </td>
                        <td className="px-3 py-3 capitalize text-navy/70">{String(log.collection ?? log.category ?? "—")}</td>
                        <td className="px-3 py-3 text-navy/70">{String(log.number ?? log.documentId ?? "—").slice(0, 60)}</td>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() => setExpanded(isOpen ? null : String(log.id))}
                            className="text-left font-semibold text-brand-800 hover:underline"
                            aria-expanded={isOpen}
                          >
                            {String(log.summary ?? "—")}
                            {meta ? <span className="ml-2 text-xs text-navy/40">{isOpen ? "Hide" : "Details"}</span> : null}
                          </button>
                        </td>
                      </tr>
                      {isOpen && meta ? (
                        <tr className="border-b border-navy/5 bg-brand-50/30">
                          <td colSpan={6} className="px-6 py-3">
                            <dl className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-navy/70">
                              {Object.entries(meta).map(([key, value]) => (
                                <div key={key}>
                                  <dt className="font-bold capitalize text-navy/50">{key.replace(/([a-z])([A-Z])/g, "$1 $2")}</dt>
                                  <dd>{typeof value === "object" ? JSON.stringify(value) : String(value)}</dd>
                                </div>
                              ))}
                            </dl>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {cursor ? (
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => void load(cursor, false)}
              disabled={loadingMore}
              className="ui-btn rounded-full px-5 py-2 text-sm"
            >
              {loadingMore ? "Loading…" : "Load older"}
            </button>
          </div>
        ) : null}
      </section>
    </AppShell>
  );
}

export default function AuditPage() {
  return (
    <AuthGuard>
      <FeatureGuard feature="audit">
        <ActivityContent />
      </FeatureGuard>
    </AuthGuard>
  );
}
