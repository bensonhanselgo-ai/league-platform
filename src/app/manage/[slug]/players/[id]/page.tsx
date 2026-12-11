import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Link2, ShieldAlert, ShieldCheck, Trash2, Unlink } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/utils";
import { Alert, Avatar, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { ActionButton, CopyButton, FormDialog } from "@/components/manage/content/action-ui";
import { FileUpload } from "@/components/manage/content/file-upload";
import { SignatureDialog } from "@/components/manage/content/signature-dialog";
import { EditPlayerButton, InviteClaimForm } from "@/components/manage/people/player-form";
import { EvidenceLink, ReviewButtons } from "@/components/manage/people/eligibility-review";
import { MergeForm } from "@/components/manage/people/merge-form";
import { docStateFor, reviewRules, requiredDocsFor, type RpcClearance } from "@/components/manage/people/clearance";
import { loadProfileNames, loadRules, loadSignatures, loadTemplates } from "@/components/manage/people/load";
import { ELIG_STATUS_VARIANT, ENTRANT_STATUS_VARIANT } from "@/components/manage/people/meta";
import { invitePath } from "@/lib/services/invitations";
import * as A from "../actions";
import { deleteEligibility, reviewEligibility } from "../../eligibility/actions";
import { getSignature } from "../../documents/actions";

export const metadata: Metadata = { title: "Player" };

export default async function PlayerPage({ params }: PageProps<"/manage/[slug]/players/[id]">) {
  const { slug, id } = await params;
  const { league } = await requireStaff(slug);
  const tz = league.timezone;
  const supabase = await createClient();
  const { data: player } = await supabase.from("players").select("*").eq("id", id).eq("league_id", league.id).maybeSingle();
  if (!player) notFound();

  const [{ data: contact }, { data: elig }, { data: rosters }, { data: others }, { data: invites }, ruleInfo, templates, allSigs, clearanceRes, { data: sigRows }] = await Promise.all([
    supabase.from("player_contacts").select("*").eq("player_id", id).maybeSingle(),
    supabase.from("player_eligibility").select("*, eligibility_rules(label, kind, requires_proof)").eq("player_id", id).order("created_at"),
    supabase.from("entrant_players").select("entrant_id, competition_id, jersey_number, is_captain, entrants(name, status, team_id), competitions(name, sport_id)").eq("player_id", id),
    supabase.from("players").select("id, display_name, user_id, graduation_batch").eq("league_id", league.id).neq("id", id).order("last_name").limit(5000),
    supabase.from("invitations").select("id, email, token, created_at").eq("player_id", id).is("accepted_at", null).order("created_at", { ascending: false }),
    loadRules(supabase, league.id),
    loadTemplates(supabase, league.id),
    loadSignatures(supabase, league.id),
    supabase.rpc("my_player_clearance", { p_player: id }),
    supabase.from("document_signatures").select("id, template_id, signed_at, signature_method, revoked_at, document_versions(version), document_templates(title, current_version)").eq("player_id", id).order("signed_at", { ascending: false }),
  ]);
  const names = await loadProfileNames(supabase, [player.user_id, ...(elig ?? []).map((e) => e.reviewed_by)]);
  const clearance = clearanceRes.data as unknown as RpcClearance | null;

  // signed URLs for private evidence files (staff can read private-documents/{league_id}/…)
  const paths = (elig ?? []).map((e) => e.evidence_path).filter((p): p is string => !!p);
  const urlByPath = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase.storage.from("private-documents").createSignedUrls(paths, 3600);
    for (const s of data ?? []) if (s.path && s.signedUrl) urlByPath.set(s.path, s.signedUrl);
  }

  const compIds = (rosters ?? []).map((r) => r.competition_id);
  const mySigs = allSigs.filter((s) => s.player_id === id);
  const applicableDocs = requiredDocsFor(templates, compIds);
  const missingRules = reviewRules(ruleInfo.rules).filter((r) => !(elig ?? []).some((e) => e.rule_id === r.id));
  const dupOptions = (others ?? []).map((o) => ({
    id: o.id,
    label: o.display_name ?? "",
    hint: [ruleInfo.showBatch && o.graduation_batch ? `Batch ${o.graduation_batch}` : null, o.user_id ? "has account" : null].filter(Boolean).join(" · ") || null,
  }));
  const review = (eid: string) => reviewEligibility.bind(null, slug, eid);

  return (
    <div className="grid gap-6">
      <Link href={`/manage/${slug}/players`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Players</Link>
      <PageHeader
        className="mb-0"
        title={
          <span className="flex items-center gap-3">
            <Avatar name={player.display_name ?? ""} src={player.photo_url} size={48} />
            <span>
              {player.display_name}
              {player.jersey_number ? <span className="ml-2 font-score text-muted-foreground">#{player.jersey_number}</span> : null}
            </span>
          </span>
        }
        description={[player.position, player.gender, ruleInfo.showBatch && player.graduation_batch ? `Batch ${player.graduation_batch}` : null, player.is_public ? null : "hidden from public rosters"].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            <EditPlayerButton action={A.updatePlayer.bind(null, slug, id)} leagueId={league.id} values={player} contact={contact} flags={ruleInfo} />
            <ActionButton action={A.deletePlayer.bind(null, slug, id)} variant="ghost" aria-label="Delete player" confirm={{ title: `Delete ${player.display_name}?`, description: "Removes the player, their rosters, eligibility records and signatures. Players with match statistics cannot be deleted.", confirmLabel: "Delete player", destructive: true }}>
              <Trash2 />
            </ActionButton>
          </>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="grid gap-6">
          {/* Eligibility */}
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-2">
              <div>
                <CardTitle>Eligibility</CardTitle>
                <CardDescription>Records reviewed against this league&apos;s eligibility rules.</CardDescription>
              </div>
              {ruleInfo.rules.length ? (
                <FormDialog title="Add eligibility record" trigger={<Button size="sm" variant="outline">Add record</Button>} action={A.addEligibilityRecord.bind(null, slug, id)}>
                  <Field label="Rule" htmlFor="er-rule">
                    <Select id="er-rule" name="rule_id" required defaultValue={missingRules[0]?.id ?? ""}>
                      <option value="">Choose…</option>
                      {ruleInfo.rules.map((r) => <option key={r.id} value={r.id}>{r.label}{!r.enabled ? " (disabled)" : ""}</option>)}
                    </Select>
                  </Field>
                  <Field label="Status" htmlFor="er-status">
                    <Select id="er-status" name="status" defaultValue="approved"><option value="approved">Approved</option><option value="pending">Pending review</option><option value="rejected">Rejected</option></Select>
                  </Field>
                  <Field label="Evidence" htmlFor="er-ev" hint="e.g. diploma number, employee ID, registry reference"><Textarea id="er-ev" name="evidence" maxLength={2000} /></Field>
                  <Field label="Evidence file (private)"><FileUpload bucket="private-documents" prefix={`${league.id}/${id}`} name="evidence_path" accept="image/*,application/pdf" maxMb={10} preview="file" /></Field>
                  <Field label="Review note" htmlFor="er-note"><Textarea id="er-note" name="review_note" maxLength={1000} /></Field>
                </FormDialog>
              ) : null}
            </CardHeader>
            <CardContent className="grid gap-3">
              {!ruleInfo.rules.length ? <p className="text-sm text-muted-foreground">This league has no eligibility rules.</p> : null}
              {(elig ?? []).map((e) => {
                const rule = e.eligibility_rules as { label: string; kind: string } | null;
                return (
                  <div key={e.id} className="grid gap-2 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{rule?.label ?? "Rule"}</span>
                        <Badge variant={ELIG_STATUS_VARIANT[e.status]}>{e.status}</Badge>
                      </div>
                      <div className="flex items-center gap-1">
                        <ReviewButtons status={e.status} review={review(e.id)} />
                        <ActionButton action={deleteEligibility.bind(null, slug, e.id)} size="icon-sm" variant="ghost" aria-label="Delete record" confirm={{ title: "Delete this eligibility record?", confirmLabel: "Delete", destructive: true }}><Trash2 /></ActionButton>
                      </div>
                    </div>
                    {e.evidence ? <p className="whitespace-pre-wrap text-sm">{e.evidence}</p> : null}
                    <EvidenceLink path={e.evidence_path} url={e.evidence_path ? urlByPath.get(e.evidence_path) ?? null : null} />
                    <p className="text-xs text-muted-foreground">
                      Submitted {formatDateTime(e.created_at, tz)}
                      {e.reviewed_at ? ` · reviewed ${formatDateTime(e.reviewed_at, tz)}${e.reviewed_by ? ` by ${names.get(e.reviewed_by) ?? "staff"}` : ""}` : ""}
                      {e.review_note ? ` · “${e.review_note}”` : ""}
                    </p>
                  </div>
                );
              })}
              {missingRules.map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-lg border border-dashed p-3 text-sm">
                  <span>{r.label}</span>
                  <Badge variant="outline">missing</Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Documents */}
          <Card>
            <CardHeader>
              <CardTitle>Documents</CardTitle>
              <CardDescription>Required documents and every signature on file.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              {applicableDocs.length ? (
                <div className="flex flex-wrap gap-2">
                  {applicableDocs.map((t) => {
                    const st = docStateFor(t, mySigs);
                    return <Badge key={t.id} variant={st === "signed" ? "success" : st === "outdated" ? "warning" : "outline"}>{t.title}: {st === "signed" ? "signed" : st === "outdated" ? "outdated version" : "missing"}</Badge>;
                  })}
                </div>
              ) : <p className="text-sm text-muted-foreground">No required documents apply.</p>}
              {sigRows?.length ? (
                <div className="overflow-hidden rounded-lg border">
                  <Table>
                    <THead><TR><TH>Document</TH><TH>Version</TH><TH>Signed</TH><TH>Method</TH><TH /></TR></THead>
                    <TBody>
                      {sigRows.map((s) => {
                        const v = (s.document_versions as { version: number } | null)?.version;
                        const t = s.document_templates as { title: string; current_version: number } | null;
                        return (
                          <TR key={s.id}>
                            <TD className="font-medium">{t?.title}</TD>
                            <TD>v{v}{s.revoked_at ? <Badge variant="destructive" className="ml-2">revoked</Badge> : v !== t?.current_version ? <Badge variant="warning" className="ml-2">outdated</Badge> : null}</TD>
                            <TD>{formatDateTime(s.signed_at, tz)}</TD>
                            <TD className="capitalize">{s.signature_method}</TD>
                            <TD className="text-right"><SignatureDialog load={getSignature.bind(null, slug, s.id)} tz={tz} /></TD>
                          </TR>
                        );
                      })}
                    </TBody>
                  </Table>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Competitions */}
          <Card>
            <CardHeader><CardTitle>Competitions & entries</CardTitle></CardHeader>
            <CardContent>
              {rosters?.length ? (
                <ul className="grid gap-2">
                  {rosters.map((r) => {
                    const e = r.entrants as { name: string; status: keyof typeof ENTRANT_STATUS_VARIANT; team_id: string | null } | null;
                    const c = r.competitions as { name: string } | null;
                    return (
                      <li key={r.entrant_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
                        <span>
                          <span className="font-medium">{c?.name}</span>
                          <span className="text-muted-foreground"> · </span>
                          {e?.team_id ? <Link className="hover:underline" href={`/manage/${slug}/teams/${e.team_id}`}>{e.name}</Link> : e?.name}
                          {r.jersey_number ? <span className="ml-1 font-score text-muted-foreground">#{r.jersey_number}</span> : null}
                          {r.is_captain ? <Badge variant="secondary" className="ml-2">Captain</Badge> : null}
                        </span>
                        {e ? <Badge variant={ENTRANT_STATUS_VARIANT[e.status]}>{e.status}</Badge> : null}
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="text-sm text-muted-foreground">Not on any roster.</p>}
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6">
          <Card>
            <CardHeader><CardTitle>Clearance</CardTitle></CardHeader>
            <CardContent className="grid gap-2 text-sm">
              {clearance ? (
                clearance.cleared ? (
                  <Alert variant="success"><span className="flex items-center gap-2"><ShieldCheck className="size-4" /> Cleared to play</span></Alert>
                ) : (
                  <Alert variant="warning" title="Not cleared to play">
                    <ul className="mt-1 list-disc pl-4">
                      {clearance.eligibility.map((e) => <li key={e.rule_id}>{e.label}: {e.status}</li>)}
                      {clearance.documents.map((d) => <li key={d.template_id}>{d.title} (v{d.version}) not signed{clearance.waiversRequired ? "" : " — not enforced"}</li>)}
                    </ul>
                  </Alert>
                )
              ) : (
                <Alert variant="warning"><ShieldAlert className="mr-1 inline size-4" /> {clearanceRes.error?.message ?? "Unavailable"}</Alert>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Contact (private)</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">Email</dt><dd className="break-all">{contact?.email ?? "—"}</dd>
                <dt className="text-muted-foreground">Phone</dt><dd>{contact?.phone ?? "—"}</dd>
                <dt className="text-muted-foreground">Birth date</dt><dd>{contact?.birth_date ? formatDate(`${contact.birth_date}T12:00:00Z`, tz) : "—"}</dd>
                {ruleInfo.showEmployee || contact?.employee_id ? <><dt className="text-muted-foreground">Employee ID</dt><dd>{contact?.employee_id ?? "—"}</dd></> : null}
                {ruleInfo.showStudent || contact?.student_id ? <><dt className="text-muted-foreground">Student ID</dt><dd>{contact?.student_id ?? "—"}</dd></> : null}
                {ruleInfo.showMember || contact?.member_id ? <><dt className="text-muted-foreground">Member ID</dt><dd>{contact?.member_id ?? "—"}</dd></> : null}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Account</CardTitle></CardHeader>
            <CardContent className="grid gap-3 text-sm">
              {player.user_id ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2"><Link2 className="size-4 text-muted-foreground" /> Linked to <b>{names.get(player.user_id) ?? "an account"}</b></span>
                  <ActionButton action={A.unlinkAccount.bind(null, slug, id)} variant="ghost" size="sm" confirm={{ title: "Unlink this account?", description: "The person loses access to this player profile (signatures stay on record).", confirmLabel: "Unlink", destructive: true }}>
                    <Unlink /> Unlink
                  </ActionButton>
                </div>
              ) : (
                <>
                  <p className="text-muted-foreground">Not linked. Invite the player to claim this profile with their own account.</p>
                  <InviteClaimForm action={A.invitePlayer.bind(null, slug, id)} defaultEmail={contact?.email} />
                  {invites?.length ? (
                    <ul className="grid gap-2">
                      {invites.map((i) => (
                        <li key={i.id} className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5">
                          <span className="min-w-0 truncate text-xs">{i.email} · {formatDate(i.created_at, tz)}</span>
                          <CopyButton text={invitePath(i.token)} label="Copy" />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Merge duplicate</CardTitle>
              <CardDescription>Same person registered twice? Merge the duplicate into this profile.</CardDescription>
            </CardHeader>
            <CardContent>
              <MergeForm canonicalName={player.display_name ?? ""} options={dupOptions} action={A.mergePlayers.bind(null, slug, id)} />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
