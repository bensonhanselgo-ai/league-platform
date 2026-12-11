import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionButton } from "@/components/manage/content/action-ui";
import { DocumentDialog } from "@/components/manage/content/document-form";
import { DOC_KIND_LABEL } from "@/components/manage/content/labels";
import { SignatureDialog } from "@/components/manage/content/signature-dialog";
import { loadCompetitions } from "@/components/manage/people/load";
import { getSignature, revokeSignature, saveDocument } from "../actions";

export const metadata: Metadata = { title: "Document" };

export default async function DocumentPage({ params }: PageProps<"/manage/[slug]/documents/[id]">) {
  const { slug, id } = await params;
  const { league } = await requireStaff(slug);
  const tz = league.timezone;
  const supabase = await createClient();
  const { data: t } = await supabase.from("document_templates").select("*").eq("id", id).eq("league_id", league.id).maybeSingle();
  if (!t) notFound();
  const [{ data: versions }, { data: sigs }, comps] = await Promise.all([
    supabase.from("document_versions").select("id, version, body, file_path, content_hash, created_at").eq("template_id", id).order("version", { ascending: false }),
    supabase
      .from("document_signatures")
      .select("id, player_id, signer_name, signature_method, signed_at, revoked_at, version_id, players(display_name)")
      .eq("template_id", id)
      .order("signed_at", { ascending: false }),
    loadCompetitions(supabase, league.id),
  ]);
  const current = versions?.find((v) => v.version === t.current_version);
  const versionOf = new Map((versions ?? []).map((v) => [v.id, v.version]));
  const filePaths = (versions ?? []).map((v) => v.file_path).filter((p): p is string => !!p);
  const fileUrl = new Map<string, string>();
  if (filePaths.length) {
    const { data } = await supabase.storage.from("private-documents").createSignedUrls(filePaths, 3600);
    for (const s of data ?? []) if (s.path && s.signedUrl) fileUrl.set(s.path, s.signedUrl);
  }
  const currentSigs = (sigs ?? []).filter((s) => s.version_id === current?.id && !s.revoked_at).length;

  return (
    <div className="grid gap-6">
      <Link href={`/manage/${slug}/documents`} className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Documents</Link>
      <PageHeader
        className="mb-0"
        title={t.title}
        description={`${DOC_KIND_LABEL[t.kind]} · version ${t.current_version} · ${t.required ? "required" : "optional"}${t.active ? "" : " · inactive"} · ${t.applies_to_competition_id ? comps.find((c) => c.id === t.applies_to_competition_id)?.name ?? "competition" : "whole league"}`}
        actions={
          <DocumentDialog
            slug={slug}
            leagueId={league.id}
            competitions={comps}
            values={{ id: t.id, kind: t.kind, title: t.title, body: current?.body ?? "", required: t.required, applies_to_competition_id: t.applies_to_competition_id, current_version: t.current_version, file_path: current?.file_path ?? null, signatures: currentSigs }}
            action={saveDocument.bind(null, slug, t.id)}
          />
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_24rem]">
        <Card>
          <CardHeader>
            <CardTitle>Signatures</CardTitle>
            <CardDescription>{currentSigs} on the current version · {(sigs ?? []).length} in total</CardDescription>
          </CardHeader>
          <CardContent>
            {sigs?.length ? (
              <div className="overflow-hidden rounded-lg border">
                <Table>
                  <THead><TR><TH>Player</TH><TH>Signer</TH><TH>Version</TH><TH>Signed</TH><TH /></TR></THead>
                  <TBody>
                    {sigs.map((s) => {
                      const v = versionOf.get(s.version_id);
                      return (
                        <TR key={s.id}>
                          <TD><Link href={`/manage/${slug}/players/${s.player_id}`} className="font-medium hover:underline">{(s.players as { display_name: string | null } | null)?.display_name}</Link></TD>
                          <TD>{s.signer_name} <span className="text-xs capitalize text-muted-foreground">({s.signature_method})</span></TD>
                          <TD>
                            v{v}
                            {s.revoked_at ? <Badge variant="destructive" className="ml-2">revoked</Badge> : v !== t.current_version ? <Badge variant="warning" className="ml-2">outdated</Badge> : <Badge variant="success" className="ml-2">current</Badge>}
                          </TD>
                          <TD>{formatDateTime(s.signed_at, tz)}</TD>
                          <TD className="text-right">
                            <div className="flex justify-end gap-1">
                              <SignatureDialog load={getSignature.bind(null, slug, s.id)} tz={tz} />
                              {!s.revoked_at ? (
                                <ActionButton size="sm" variant="ghost" action={revokeSignature.bind(null, slug, s.id)} confirm={{ title: "Revoke this signature?", description: "The record is kept for the audit trail, but the player must sign again.", confirmLabel: "Revoke", destructive: true }}>Revoke</ActionButton>
                              ) : null}
                            </div>
                          </TD>
                        </TR>
                      );
                    })}
                  </TBody>
                </Table>
              </div>
            ) : (
              <EmptyState title="No signatures yet" description="Players sign from their dashboard." />
            )}
          </CardContent>
        </Card>
        <div className="grid gap-4">
          {(versions ?? []).map((v) => (
            <Card key={v.id}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  Version {v.version} {v.version === t.current_version ? <Badge variant="success">current</Badge> : <Badge variant="outline">superseded</Badge>}
                </CardTitle>
                <CardDescription className="text-xs">
                  {formatDateTime(v.created_at, tz)} · <span className="font-mono">{v.content_hash.slice(0, 12)}…</span>
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2">
                {v.file_path ? (
                  fileUrl.get(v.file_path) ? (
                    <a href={fileUrl.get(v.file_path)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"><FileText className="size-4" /> PDF copy</a>
                  ) : <span className="text-xs text-muted-foreground">PDF unavailable</span>
                ) : null}
                <details open={v.version === t.current_version}>
                  <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Text</summary>
                  <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-muted/50 p-3 font-sans text-xs leading-relaxed">{v.body}</pre>
                </details>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
