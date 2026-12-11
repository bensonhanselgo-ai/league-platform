import type { Metadata } from "next";
import Link from "next/link";
import { History } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime, localInputToIso, tzOffsetMinutes } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { AuditDiff } from "@/components/manage/content/audit-diff";
import { loadProfileNames } from "@/components/manage/people/load";

export const metadata: Metadata = { title: "Audit log" };

const PAGE = 50;
const ENTITY_LABEL: Record<string, string> = {
  matches: "Match",
  scoring_events: "Scoring event",
  entrants: "Entry",
  player_eligibility: "Eligibility",
  league_roles: "Role",
  document_signatures: "Signature",
  leagues: "League",
  invitations: "Invitation",
};
const QUICK = {
  corrections: { label: "Result corrections", entity: "matches", action: "correct" },
  voids: { label: "Voided scoring events", entity: "scoring_events", action: "void" },
} as const;

export default async function AuditPage({ params, searchParams }: PageProps<"/manage/[slug]/audit">) {
  const { slug } = await params;
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const quick = str("quick") in QUICK ? (str("quick") as keyof typeof QUICK) : null;
  const entity = quick ? QUICK[quick].entity : str("entity");
  const action = quick ? QUICK[quick].action : str("action");
  const from = str("from");
  const to = str("to");
  const page = Math.max(1, Number(str("page")) || 1);

  const { league } = await requireStaff(slug);
  const tz = league.timezone;
  const off = tzOffsetMinutes(tz);
  const supabase = await createClient();
  let q = supabase.from("audit_log").select("*", { count: "exact" }).eq("league_id", league.id).order("created_at", { ascending: false }).order("id", { ascending: false });
  if (entity) q = q.eq("entity", entity);
  if (action) q = q.eq("action", action);
  if (from) q = q.gte("created_at", localInputToIso(`${from}T00:00`, off));
  if (to) q = q.lt("created_at", new Date(new Date(localInputToIso(`${to}T00:00`, off)).getTime() + 86_400_000).toISOString());
  const { data: rows, count, error } = await q.range((page - 1) * PAGE, page * PAGE - 1);

  const [{ data: entityRows }, names] = await Promise.all([
    supabase.from("audit_log").select("entity, action").eq("league_id", league.id).order("created_at", { ascending: false }).limit(1000),
    loadProfileNames(supabase, (rows ?? []).map((r) => r.actor_id)),
  ]);
  const entities = Array.from(new Set([...(entityRows ?? []).map((r) => r.entity), ...Object.keys(ENTITY_LABEL)])).sort();
  const actions = Array.from(new Set([...(entityRows ?? []).map((r) => r.action), "insert", "update", "delete", "correct", "void"])).sort();

  // resolve ids that commonly appear in diffs (entrants, players, teams) to names
  const ids = new Set<string>();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const collect = (v: unknown) => {
    if (typeof v === "string" && uuid.test(v)) ids.add(v);
    else if (Array.isArray(v)) v.forEach(collect);
    else if (v && typeof v === "object") Object.values(v).forEach(collect);
  };
  for (const r of rows ?? []) collect(r.data);
  const idList = Array.from(ids).slice(0, 300);
  const [{ data: ents }, { data: pls }] = idList.length
    ? await Promise.all([supabase.from("entrants").select("id, name").in("id", idList), supabase.from("players").select("id, display_name").in("id", idList)])
    : [{ data: [] }, { data: [] }];
  const people = await loadProfileNames(supabase, idList);
  const label = new Map<string, string>([
    ...people.entries(),
    ...(ents ?? []).map((e) => [e.id, e.name] as [string, string]),
    ...(pls ?? []).map((p) => [p.id, p.display_name ?? ""] as [string, string]),
  ]);
  const resolve = (_k: string, v: unknown) => (typeof v === "string" && label.has(v) ? label.get(v)! : null);

  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const qs = (patch: Record<string, string | number | null>) => {
    const u = new URLSearchParams();
    const base: Record<string, string | number | null> = { quick, entity: quick ? null : entity || null, action: quick ? null : action || null, from: from || null, to: to || null, page: null, ...patch };
    for (const [k, v] of Object.entries(base)) if (v !== null && v !== "") u.set(k, String(v));
    return `?${u.toString()}`;
  };
  const entityLink = (e: string, id: string | null) => {
    if (!id) return null;
    if (e === "player_eligibility") return null;
    if (e === "matches") return `/matches/${id}`;
    return null;
  };

  return (
    <div>
      <PageHeader title="Audit log" description="Every change to results, scoring, entries, eligibility, roles and signatures." />
      <nav className="mb-3 flex flex-wrap gap-1.5">
        <Link href="?" className={cn("rounded-full border px-3 py-1 text-xs font-medium", !quick && !entity && !action ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>Everything</Link>
        {(Object.keys(QUICK) as (keyof typeof QUICK)[]).map((k) => (
          <Link key={k} href={qs({ quick: k, entity: null, action: null })} className={cn("rounded-full border px-3 py-1 text-xs font-medium", quick === k ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>{QUICK[k].label}</Link>
        ))}
      </nav>
      <form className="mb-4 grid gap-2 sm:flex sm:flex-wrap sm:items-end">
        <Select name="entity" defaultValue={quick ? "" : entity} aria-label="Entity" className="sm:w-44">
          <option value="">All entities</option>
          {entities.map((e) => <option key={e} value={e}>{ENTITY_LABEL[e] ?? e}</option>)}
        </Select>
        <Select name="action" defaultValue={quick ? "" : action} aria-label="Action" className="sm:w-36">
          <option value="">All actions</option>
          {actions.map((a) => <option key={a} value={a}>{a}</option>)}
        </Select>
        <label className="grid gap-1 text-xs text-muted-foreground">From<Input type="date" name="from" defaultValue={from} className="sm:w-40" /></label>
        <label className="grid gap-1 text-xs text-muted-foreground">To<Input type="date" name="to" defaultValue={to} className="sm:w-40" /></label>
        <Button type="submit" variant="secondary">Filter</Button>
      </form>
      {error ? <p className="text-sm text-destructive">{error.message}</p> : null}
      {!rows?.length ? (
        <EmptyState icon={<History />} title="No audit entries" description="Nothing matches these filters." />
      ) : (
        <>
          <Card className="hidden overflow-hidden md:block">
            <Table>
              <THead><TR><TH>When</TH><TH>Who</TH><TH>Action</TH><TH>Entity</TH><TH>Details</TH></TR></THead>
              <TBody>
                {rows.map((r) => {
                  const href = entityLink(r.entity, r.entity_id);
                  return (
                    <TR key={r.id} className={cn(r.action === "correct" && "bg-warning/8", r.action === "void" && "bg-muted/40")}>
                      <TD className="align-top text-xs text-muted-foreground">{formatDateTime(r.created_at, tz, { year: "numeric", second: "2-digit" })}</TD>
                      <TD className="align-top">{r.actor_id ? names.get(r.actor_id) ?? <span className="font-mono text-xs text-muted-foreground">{r.actor_id.slice(0, 8)}</span> : <span className="text-muted-foreground">system</span>}</TD>
                      <TD className="align-top"><ActionBadge action={r.action} /></TD>
                      <TD className="align-top">
                        {ENTITY_LABEL[r.entity] ?? r.entity}
                        {r.entity_id ? href ? <Link href={href} className="ml-1 font-mono text-xs text-primary hover:underline">{r.entity_id.slice(0, 8)}</Link> : <span className="ml-1 font-mono text-xs text-muted-foreground">{label.get(r.entity_id) ?? r.entity_id.slice(0, 8)}</span> : null}
                      </TD>
                      <TD className="max-w-xl whitespace-normal align-top"><AuditDiff action={r.action} data={r.data as never} resolve={resolve as never} /></TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </Card>
          <div className="grid gap-2 md:hidden">
            {rows.map((r) => (
              <div key={r.id} className={cn("grid gap-1 rounded-xl border bg-card p-3", r.action === "correct" && "border-warning/50")}>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <ActionBadge action={r.action} />
                  <span className="font-medium">{ENTITY_LABEL[r.entity] ?? r.entity}</span>
                  <span className="text-xs text-muted-foreground">{r.actor_id ? names.get(r.actor_id) ?? "user" : "system"}</span>
                </div>
                <div className="text-xs text-muted-foreground">{formatDateTime(r.created_at, tz)}</div>
                <AuditDiff action={r.action} data={r.data as never} resolve={resolve as never} />
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Page {page} of {pages} · {count} entries</span>
            <div className="flex gap-2">
              {page > 1 ? <Button asChild variant="outline" size="sm"><Link href={qs({ page: page - 1 })}>Newer</Link></Button> : null}
              {page < pages ? <Button asChild variant="outline" size="sm"><Link href={qs({ page: page + 1 })}>Older</Link></Button> : null}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ActionBadge({ action }: { action: string }) {
  const v = action === "delete" ? "destructive" : action === "correct" ? "warning" : action === "void" ? "outline" : action === "insert" || action === "create" ? "success" : "secondary";
  return <Badge variant={v}>{action === "insert" ? "created" : action === "delete" ? "deleted" : action === "update" ? "updated" : action === "correct" ? "result corrected" : action === "void" ? "voided" : action}</Badge>;
}
