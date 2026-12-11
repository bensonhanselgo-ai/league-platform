import type { Metadata } from "next";
import Link from "next/link";
import { Check, FileSignature, Minus, RefreshCw } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { EmptyState, PageHeader, Stat } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionButton, CsvButton } from "@/components/manage/content/action-ui";
import { DocumentDialog, type DocumentValues } from "@/components/manage/content/document-form";
import { DOC_KIND_LABEL } from "@/components/manage/content/labels";
import { docStateFor, requiredDocsFor, type DocState } from "@/components/manage/people/clearance";
import { loadCompetitions, loadRosters, loadSignatures, loadTemplates, waiversRequired } from "@/components/manage/people/load";
import { saveDocument, setDocumentActive, setDocumentRequired } from "./actions";

export const metadata: Metadata = { title: "Documents" };

const STATE_FILTERS = { all: "All", missing: "Missing", outdated: "Outdated", complete: "Complete" } as const;

export default async function DocumentsPage({ params, searchParams }: PageProps<"/manage/[slug]/documents">) {
  const { slug } = await params;
  const sp = await searchParams;
  const view = sp.view === "matrix" ? "matrix" : "templates";
  const { league, settings } = await requireStaff(slug);
  const supabase = await createClient();
  const [{ data: rows }, { data: versions }, comps, templates, signatures] = await Promise.all([
    supabase.from("document_templates").select("*").eq("league_id", league.id).order("active", { ascending: false }).order("created_at"),
    supabase.from("document_versions").select("template_id, version, body, file_path").eq("league_id", league.id),
    loadCompetitions(supabase, league.id),
    loadTemplates(supabase, league.id),
    loadSignatures(supabase, league.id),
  ]);
  const compName = new Map(comps.map((c) => [c.id, c.name]));
  const docs: (DocumentValues & { active: boolean; signedCurrent: number; outdated: number })[] = (rows ?? []).map((t) => {
    const v = versions?.find((x) => x.template_id === t.id && x.version === t.current_version);
    const lite = templates.find((x) => x.id === t.id)!;
    const sigs = signatures.filter((s) => s.template_id === t.id && !s.revoked_at);
    const current = sigs.filter((s) => s.version_id === lite.current_version_id);
    const currentPlayers = new Set(current.map((s) => s.player_id));
    return {
      id: t.id,
      kind: t.kind,
      title: t.title,
      body: v?.body ?? "",
      required: t.required,
      applies_to_competition_id: t.applies_to_competition_id,
      current_version: t.current_version,
      file_path: v?.file_path ?? null,
      signatures: current.length,
      active: t.active,
      signedCurrent: current.length,
      outdated: new Set(sigs.filter((s) => !currentPlayers.has(s.player_id)).map((s) => s.player_id)).size,
    };
  });

  return (
    <div className="grid gap-6">
      <PageHeader
        className="mb-0"
        title="Documents & waivers"
        description={waiversRequired(settings) ? "Players must sign the current version of every required document before they are cleared to play." : "Signatures are collected but not enforced before play (league setting)."}
        actions={<DocumentDialog slug={slug} leagueId={league.id} competitions={comps} action={saveDocument.bind(null, slug, null)} />}
      />
      <nav className="flex gap-1 rounded-lg bg-muted p-1 text-sm sm:w-fit">
        <Link href="?" className={cn("rounded-md px-3 py-1.5", view === "templates" ? "bg-card font-medium shadow-sm" : "text-muted-foreground")}>Templates</Link>
        <Link href="?view=matrix" className={cn("rounded-md px-3 py-1.5", view === "matrix" ? "bg-card font-medium shadow-sm" : "text-muted-foreground")}>Signature status</Link>
      </nav>
      {view === "templates" ? (
        docs.length ? (
          <div className="grid gap-3">
            {docs.map((d) => (
              <Card key={d.id} className={cn("p-4", !d.active && "opacity-70")}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/manage/${slug}/documents/${d.id}`} className="text-base font-semibold hover:underline">{d.title}</Link>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      <Badge variant="outline">{DOC_KIND_LABEL[d.kind]}</Badge>
                      <Badge variant="secondary">v{d.current_version}</Badge>
                      {d.required ? <Badge variant="brand">Required</Badge> : <Badge variant="outline">Optional</Badge>}
                      {!d.active ? <Badge variant="destructive">Inactive</Badge> : null}
                      <span className="text-muted-foreground">{d.applies_to_competition_id ? compName.get(d.applies_to_competition_id) ?? "Competition" : "Whole league"}</span>
                      {d.file_path ? <span className="text-muted-foreground">· PDF attached</span> : null}
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground">
                      <span className="font-score text-base text-foreground">{d.signedCurrent}</span> signed current version
                      {d.outdated ? <> · <span className="font-score text-base text-foreground">{d.outdated}</span> need to re-sign</> : null}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <DocumentDialog slug={slug} leagueId={league.id} competitions={comps} values={d} action={saveDocument.bind(null, slug, d.id)} />
                    <ActionButton size="sm" variant="ghost" action={setDocumentRequired.bind(null, slug, d.id, !d.required)}>{d.required ? "Make optional" : "Make required"}</ActionButton>
                    {d.active ? (
                      <ActionButton size="sm" variant="ghost" action={setDocumentActive.bind(null, slug, d.id, false)} confirm={{ title: `Deactivate “${d.title}”?`, description: "Players will no longer be asked to sign it. Existing signatures are kept.", confirmLabel: "Deactivate", destructive: true }}>Deactivate</ActionButton>
                    ) : (
                      <ActionButton size="sm" variant="ghost" action={setDocumentActive.bind(null, slug, d.id, true)}>Reactivate</ActionButton>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState icon={<FileSignature />} title="No documents yet" description="Add a waiver, consent form or code of conduct for players to sign electronically." />
        )
      ) : (
        <SignatureMatrix slug={slug} sp={sp} leagueId={league.id} comps={comps} templates={templates} signatures={signatures} />
      )}
    </div>
  );
}

async function SignatureMatrix({
  slug,
  sp,
  leagueId,
  comps,
  templates,
  signatures,
}: {
  slug: string;
  sp: Record<string, string | string[] | undefined>;
  leagueId: string;
  comps: { id: string; name: string }[];
  templates: Awaited<ReturnType<typeof loadTemplates>>;
  signatures: Awaited<ReturnType<typeof loadSignatures>>;
}) {
  const supabase = await createClient();
  const state = typeof sp.state === "string" && sp.state in STATE_FILTERS ? (sp.state as keyof typeof STATE_FILTERS) : "all";
  const team = typeof sp.team === "string" ? sp.team : "";
  const comp = typeof sp.comp === "string" ? sp.comp : "";
  const everyone = sp.who === "all";
  const [{ data: players }, { data: teams }, rosters] = await Promise.all([
    supabase.from("players").select("id, display_name").eq("league_id", leagueId).order("last_name").limit(5000),
    supabase.from("teams").select("id, name").eq("league_id", leagueId).order("name"),
    loadRosters(supabase, leagueId),
  ]);
  const docs = requiredDocsFor(templates, comp ? [comp] : null).filter((t) => !comp || !t.applies_to_competition_id || t.applies_to_competition_id === comp);
  const rows = (players ?? [])
    .map((p) => {
      const mine = rosters.filter((r) => r.player_id === p.id);
      const compIds = mine.map((r) => r.competition_id);
      const applicable = new Set(requiredDocsFor(templates, compIds).map((t) => t.id));
      const sigs = signatures.filter((s) => s.player_id === p.id);
      const cells = docs.map((t) => (applicable.has(t.id) ? docStateFor(t, sigs) : null));
      return {
        id: p.id,
        name: p.display_name ?? "",
        teams: Array.from(new Set(mine.map((r) => r.entrant_name))),
        rostered: mine.length > 0,
        teamIds: mine.map((r) => r.team_id),
        compIds,
        cells,
      };
    })
    .filter((r) => (everyone ? true : r.rostered))
    .filter((r) => !team || r.teamIds.includes(team))
    .filter((r) => !comp || r.compIds.includes(comp))
    .filter((r) => {
      if (state === "missing") return r.cells.includes("missing");
      if (state === "outdated") return r.cells.includes("outdated");
      if (state === "complete") return r.cells.every((c) => c === null || c === "signed");
      return true;
    });
  const totals = { signed: 0, outdated: 0, missing: 0 };
  for (const r of rows) for (const c of r.cells) if (c) totals[c]++;
  const label: Record<DocState, string> = { signed: "Signed", outdated: "Outdated", missing: "Missing" };
  const csv = [["Player", "Entries", ...docs.map((d) => `${d.title} (v${d.current_version})`)], ...rows.map((r) => [r.name, r.teams.join("; "), ...r.cells.map((c) => (c ? label[c] : "n/a"))])];

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Signed" value={totals.signed} />
        <Stat label="Outdated" value={totals.outdated} hint="signed an older version" />
        <Stat label="Missing" value={totals.missing} />
      </div>
      <form className="grid gap-2 sm:flex sm:flex-wrap sm:items-center">
        <input type="hidden" name="view" value="matrix" />
        <Select name="state" defaultValue={state} aria-label="Status" className="sm:w-40">
          {Object.entries(STATE_FILTERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Select name="team" defaultValue={team} aria-label="Team" className="sm:w-44">
          <option value="">All teams</option>
          {(teams ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        <Select name="comp" defaultValue={comp} aria-label="Competition" className="sm:w-48">
          <option value="">All competitions</option>
          {comps.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select name="who" defaultValue={everyone ? "all" : ""} aria-label="Players" className="sm:w-44">
          <option value="">Rostered players</option>
          <option value="all">All players</option>
        </Select>
        <Button type="submit" variant="secondary">Apply</Button>
        <CsvButton filename={`signature-status-${slug}.csv`} rows={csv} className="sm:ml-auto" />
      </form>
      {!docs.length ? (
        <EmptyState icon={<FileSignature />} title="No required documents" description="Mark a document as required to track signatures here." />
      ) : !rows.length ? (
        <EmptyState title="No players match these filters" />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <THead>
              <TR>
                <TH className="sticky left-0 bg-muted">Player</TH>
                {docs.map((d) => <TH key={d.id} className="text-center normal-case">{d.title} <span className="font-normal">v{d.current_version}</span></TH>)}
              </TR>
            </THead>
            <TBody>
              {rows.map((r) => (
                <TR key={r.id}>
                  <TD className="sticky left-0 bg-card">
                    <Link href={`/manage/${slug}/players/${r.id}`} className="font-medium hover:underline">{r.name}</Link>
                    {r.teams.length ? <div className="max-w-48 truncate text-xs text-muted-foreground">{r.teams.join(", ")}</div> : null}
                  </TD>
                  {r.cells.map((c, i) => (
                    <TD key={docs[i].id} className="text-center">
                      {c === "signed" ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[oklch(0.5_0.13_150)]"><Check className="size-4" /> Signed</span>
                      ) : c === "outdated" ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[oklch(0.5_0.12_70)]"><RefreshCw className="size-3.5" /> Outdated</span>
                      ) : c === "missing" ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive"><Minus className="size-4" /> Missing</span>
                      ) : (
                        <span className="text-xs text-muted-foreground">n/a</span>
                      )}
                    </TD>
                  ))}
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
