import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ChevronRight, FileCheck2, FileSignature, PenLine, Type } from "lucide-react";
import { SiteHeader } from "@/components/shell/site-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "My documents" };

export default async function DocumentsPage() {
  const user = await requireUser("/dashboard/documents");
  const supabase = await createClient();
  const { data: players } = await supabase.from("players").select("id, league_id, league:leagues(name, timezone)").eq("user_id", user.id);
  const playerIds = (players ?? []).map((p) => p.id);
  const [{ data: sigs }, { data: templates }] = await Promise.all([
    playerIds.length
      ? supabase.from("document_signatures")
          .select("id, signed_at, revoked_at, signature_method, content_hash, player_id, template_id, league_id, template:document_templates(title, kind, current_version), version:document_versions(version)")
          .in("player_id", playerIds).order("signed_at", { ascending: false })
      : Promise.resolve({ data: [] as never[] }),
    playerIds.length
      ? supabase.from("document_templates").select("id, title, required, current_version, league_id").in("league_id", (players ?? []).map((p) => p.league_id)).eq("active", true)
      : Promise.resolve({ data: [] as never[] }),
  ]);
  const leagueOf = new Map((players ?? []).map((p) => [p.league_id, p.league]));
  const playerByLeague = new Map((players ?? []).map((p) => [p.league_id, p.id]));
  const signedCurrent = new Set((sigs ?? []).filter((s) => !s.revoked_at && s.version?.version === s.template?.current_version).map((s) => s.template_id));
  const toSign = (templates ?? []).filter((t) => !signedCurrent.has(t.id));

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <Link href="/dashboard" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Dashboard</Link>
        <PageHeader title="My documents" description="Waivers and consents you have signed electronically." />

        {toSign.length > 0 && (
          <Card className="mb-6 border-warning/50">
            <CardHeader><CardTitle className="flex items-center gap-2"><FileSignature className="size-4" /> Waiting for your signature</CardTitle></CardHeader>
            <CardContent className="grid gap-2">
              {toSign.map((t) => (
                <div key={t.id} className="flex items-center gap-3 rounded-lg border p-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{t.title}</div>
                    <div className="text-xs text-muted-foreground">{leagueOf.get(t.league_id)?.name} · version {t.current_version}{t.required ? " · required" : " · optional"}</div>
                  </div>
                  <Button asChild size="sm"><Link href={`/sign/${t.id}?player=${playerByLeague.get(t.league_id)}`}>Sign</Link></Button>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {sigs?.length ? (
          <Card className="divide-y">
            {sigs.map((s) => {
              const outdated = !s.revoked_at && s.version?.version !== s.template?.current_version;
              return (
                <Link key={s.id} href={`/dashboard/documents/${s.id}`} className="flex items-center gap-3 p-4 hover:bg-muted/40">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-success/15 text-[oklch(0.42_0.12_150)]"><FileCheck2 className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {s.template?.title ?? "Document"}
                      <Badge variant="outline">v{s.version?.version}</Badge>
                      {s.revoked_at && <Badge variant="destructive">Revoked</Badge>}
                      {outdated && <Badge variant="warning">New version available</Badge>}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      <span>{leagueOf.get(s.league_id)?.name}</span>
                      <span>· Signed {formatDateTime(s.signed_at, leagueOf.get(s.league_id)?.timezone ?? undefined)}</span>
                      <span className="inline-flex items-center gap-1">· {s.signature_method === "drawn" ? <PenLine className="size-3" /> : <Type className="size-3" />} {s.signature_method === "drawn" ? "Drawn" : "Typed"}</span>
                    </div>
                  </div>
                  <ChevronRight className="size-4 text-muted-foreground" />
                </Link>
              );
            })}
          </Card>
        ) : (
          <EmptyState icon={<FileSignature />} title="No signed documents yet" description="When a league asks you to sign a waiver or consent form, your signed copies are kept here." />
        )}
      </main>
    </>
  );
}
