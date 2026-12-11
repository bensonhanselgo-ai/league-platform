import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, ShieldAlert } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EligibilityQueue, type QueueItem } from "@/components/manage/people/eligibility-queue";
import { computeClearance, reviewRules } from "@/components/manage/people/clearance";
import { loadEligibility, loadRosters, loadRules, loadSignatures, loadTemplates, waiversRequired } from "@/components/manage/people/load";
import { ELIGIBILITY_KIND_LABEL, type EligibilityKind } from "@/components/manage/labels";
import { bulkApproveEligibility, reviewEligibility } from "./actions";

export const metadata: Metadata = { title: "Eligibility" };

const STATUS = ["pending", "approved", "rejected", "all"] as const;

export default async function EligibilityPage({ params, searchParams }: PageProps<"/manage/[slug]/eligibility">) {
  const { slug } = await params;
  const sp = await searchParams;
  const status = (STATUS as readonly string[]).includes(String(sp.status)) ? (sp.status as (typeof STATUS)[number]) : "pending";
  const ruleFilter = typeof sp.rule === "string" ? sp.rule : "";
  const { league, settings } = await requireStaff(slug);
  const tz = league.timezone;
  const supabase = await createClient();

  let q = supabase
    .from("player_eligibility")
    .select("id, player_id, rule_id, status, evidence, evidence_path, created_at, reviewed_at, review_note, players(display_name), eligibility_rules(label, requires_proof)")
    .eq("league_id", league.id)
    .order("created_at", { ascending: true })
    .limit(500);
  if (status !== "all") q = q.eq("status", status);
  if (ruleFilter) q = q.eq("rule_id", ruleFilter);
  const [{ data: records }, { rules }, { data: players }, elig, rosters, templates, signatures] = await Promise.all([
    q,
    loadRules(supabase, league.id),
    supabase.from("players").select("id, display_name").eq("league_id", league.id).limit(5000),
    loadEligibility(supabase, league.id),
    loadRosters(supabase, league.id),
    loadTemplates(supabase, league.id),
    loadSignatures(supabase, league.id),
  ]);

  const sorted = [...(records ?? [])].sort((a, b) => (a.status === "pending" ? 0 : 1) - (b.status === "pending" ? 0 : 1) || (a.status === "pending" ? a.created_at.localeCompare(b.created_at) : b.created_at.localeCompare(a.created_at)));
  const paths = sorted.map((r) => r.evidence_path).filter((p): p is string => !!p);
  const urlByPath = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase.storage.from("private-documents").createSignedUrls(paths, 3600);
    for (const s of data ?? []) if (s.path && s.signedUrl) urlByPath.set(s.path, s.signedUrl);
  }
  const items: QueueItem[] = sorted.map((r) => ({
    id: r.id,
    playerId: r.player_id,
    playerName: (r.players as { display_name: string | null } | null)?.display_name ?? "Player",
    rule: (r.eligibility_rules as { label: string } | null)?.label ?? "Rule",
    requiresProof: !!(r.eligibility_rules as { requires_proof: boolean } | null)?.requires_proof,
    status: r.status,
    evidence: r.evidence,
    evidencePath: r.evidence_path,
    evidenceUrl: r.evidence_path ? urlByPath.get(r.evidence_path) ?? null : null,
    submitted: formatDateTime(r.created_at, tz),
    reviewed: r.reviewed_at ? formatDateTime(r.reviewed_at, tz) : null,
    note: r.review_note,
  }));

  // per-rule overview
  const total = players?.length ?? 0;
  const overview = rules.map((r) => {
    const recs = elig.filter((e) => e.rule_id === r.id);
    const c = { approved: 0, pending: 0, rejected: 0 };
    for (const e of recs) c[e.status]++;
    return { ...r, ...c, missing: Math.max(0, total - recs.length), needsReview: reviewRules([r]).length > 0 };
  });

  // blocked rostered players
  const nameOf = new Map((players ?? []).map((p) => [p.id, p.display_name ?? "Player"]));
  const rostered = Array.from(new Set(rosters.map((r) => r.player_id)));
  const reqW = waiversRequired(settings);
  const blocked = rostered
    .map((pid) => ({
      id: pid,
      name: nameOf.get(pid) ?? "Player",
      teams: Array.from(new Set(rosters.filter((r) => r.player_id === pid).map((r) => r.entrant_name))),
      c: computeClearance({ playerId: pid, rules, elig, templates, signatures, competitionIds: rosters.filter((r) => r.player_id === pid).map((r) => r.competition_id), waiversRequired: reqW }),
    }))
    .filter((b) => !b.c.cleared)
    .sort((a, b) => a.name.localeCompare(b.name));

  const tab = (s: (typeof STATUS)[number]) => {
    const u = new URLSearchParams();
    if (s !== "pending") u.set("status", s);
    if (ruleFilter) u.set("rule", ruleFilter);
    return `?${u.toString()}`;
  };
  const pendingCount = elig.filter((e) => e.status === "pending").length;

  return (
    <div className="grid gap-6">
      <PageHeader className="mb-0" title="Eligibility" description="Review proof submitted by players and captains. Approved records clear players to play." />

      <Card>
        <CardHeader>
          <CardTitle>Rules overview</CardTitle>
          <CardDescription>{total} players in the league. Only rules that require proof need an approved record to play; the others are registration criteria checked when entries are approved.</CardDescription>
        </CardHeader>
        <CardContent>
          {rules.length ? (
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <THead><TR><TH>Rule</TH><TH className="text-right">Approved</TH><TH className="text-right">Pending</TH><TH className="text-right">Rejected</TH><TH className="text-right">Missing</TH></TR></THead>
                <TBody>
                  {overview.map((r) => (
                    <TR key={r.id}>
                      <TD>
                        <Link href={`?status=all&rule=${r.id}`} className="font-medium hover:underline">{r.label}</Link>
                        <span className="ml-2 text-xs text-muted-foreground">{ELIGIBILITY_KIND_LABEL[r.kind as EligibilityKind] ?? r.kind}</span>
                        {!r.enabled ? <Badge variant="outline" className="ml-2">disabled</Badge> : r.needsReview ? <Badge variant="secondary" className="ml-2">proof required · blocks play</Badge> : <Badge variant="outline" className="ml-2">registration criterion</Badge>}
                      </TD>
                      <TD className="text-right font-score text-base">{r.approved}</TD>
                      <TD className="text-right font-score text-base">{r.pending ? <Link href={`?rule=${r.id}`} className="text-[oklch(0.5_0.12_70)] hover:underline">{r.pending}</Link> : 0}</TD>
                      <TD className="text-right font-score text-base">{r.rejected}</TD>
                      <TD className="text-right font-score text-base text-muted-foreground">{r.needsReview ? r.missing : "—"}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">This league has no eligibility rules — everyone is eligible. Rules are configured in league settings.</p>
          )}
        </CardContent>
      </Card>

      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Review queue</h2>
          <nav className="flex flex-wrap gap-1.5">
            {STATUS.map((s) => (
              <Link key={s} href={tab(s)} className={`rounded-full border px-3 py-1 text-xs font-medium capitalize ${status === s ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}>
                {s}{s === "pending" ? ` (${pendingCount})` : ""}
              </Link>
            ))}
            {ruleFilter ? <Link href={status === "pending" ? "?" : `?status=${status}`} className="rounded-full border bg-card px-3 py-1 text-xs hover:bg-muted">Rule: {rules.find((r) => r.id === ruleFilter)?.label ?? "?"} ✕</Link> : null}
          </nav>
        </div>
        {items.length ? (
          <EligibilityQueue slug={slug} items={items} review={reviewEligibility.bind(null, slug)} bulkApprove={bulkApproveEligibility.bind(null, slug)} />
        ) : (
          <EmptyState icon={<BadgeCheck />} title={status === "pending" ? "Nothing to review" : "No records"} description={status === "pending" ? "All submitted eligibility records have been reviewed." : undefined} />
        )}
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldAlert className="size-4 text-destructive" /> Blocked from playing</CardTitle>
          <CardDescription>
            Rostered players who are not cleared: proof-based eligibility not approved{reqW ? " or required documents not signed" : ""}.
            {!reqW ? " Waivers are not enforced in this league." : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {blocked.length ? (
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <THead><TR><TH>Player</TH><TH>Entries</TH><TH>Eligibility</TH><TH>Documents</TH></TR></THead>
                <TBody>
                  {blocked.map((b) => (
                    <TR key={b.id}>
                      <TD><Link href={`/manage/${slug}/players/${b.id}`} className="font-medium hover:underline">{b.name}</Link></TD>
                      <TD className="max-w-48 truncate text-muted-foreground">{b.teams.join(", ")}</TD>
                      <TD className="whitespace-normal">
                        <div className="flex flex-wrap gap-1">{b.c.eligibility.map((e) => <Badge key={e.rule_id} variant={e.status === "rejected" ? "destructive" : e.status === "pending" ? "warning" : "outline"}>{e.label}: {e.status}</Badge>)}</div>
                      </TD>
                      <TD className="whitespace-normal">
                        <div className="flex flex-wrap gap-1">{(reqW ? b.c.documents : []).map((d) => <Badge key={d.template_id} variant="outline">{d.title}: {d.state}</Badge>)}</div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Every rostered player is cleared to play.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
