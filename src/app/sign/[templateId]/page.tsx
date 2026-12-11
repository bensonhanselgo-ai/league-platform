import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, FileText, ShieldCheck } from "lucide-react";
import { SiteHeader } from "@/components/shell/site-header";
import { BrandStyle } from "@/components/shell/brand-style";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState } from "@/components/ui/misc";
import { DocumentBody } from "@/components/signature/document-body";
import { SignatureReceipt } from "@/components/signature/receipt";
import { SignForm } from "@/components/signature/sign-form";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { signDocument } from "./actions";

export const metadata: Metadata = { title: "Sign document" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KIND_LABEL: Record<string, string> = { waiver: "Waiver", consent: "Consent form", code_of_conduct: "Code of conduct", participation: "Participation agreement", custom: "Document" };

export default async function SignPage({ params, searchParams }: PageProps<"/sign/[templateId]">) {
  const { templateId } = await params;
  const sp = await searchParams;
  const playerParam = typeof sp.player === "string" ? sp.player : undefined;
  const justSigned = sp.signed === "1";
  const user = await requireUser(`/sign/${templateId}${playerParam ? `?player=${playerParam}` : ""}`);
  if (!UUID.test(templateId)) notFound();
  const supabase = await createClient();

  const { data: template } = await supabase
    .from("document_templates")
    .select("id, title, kind, required, current_version, league_id, active, league:leagues(name, slug, primary_color, secondary_color, timezone)")
    .eq("id", templateId)
    .maybeSingle();

  const shell = (children: React.ReactNode) => (
    <>
      <SiteHeader />
      <BrandStyle primary={template?.league?.primary_color ?? "#0f172a"} secondary={template?.league?.secondary_color ?? "#c8a24a"}>
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:py-8">{children}</main>
      </BrandStyle>
    </>
  );

  if (!template || !template.active) {
    return shell(<EmptyState icon={<FileText />} title="Document not available" description="This document doesn't exist, is no longer active, or you're not a member of its league." action={<Button asChild variant="outline"><Link href="/dashboard">Back to dashboard</Link></Button>} />);
  }
  const league = template.league;

  let playerQ = supabase.from("players").select("id, first_name, last_name, display_name").eq("user_id", user.id).eq("league_id", template.league_id);
  if (playerParam && UUID.test(playerParam)) playerQ = playerQ.eq("id", playerParam);
  const { data: player } = await playerQ.limit(1).maybeSingle();

  if (!player) {
    return shell(
      <EmptyState
        icon={<FileText />}
        title="You need a player profile first"
        description={`Documents are signed by a player registered in ${league?.name ?? "this league"}. Create your player profile, then come back to sign.`}
        action={league ? <Button asChild><Link href={`/l/${league.slug}/register`}>Register in {league.name}</Link></Button> : undefined}
      />,
    );
  }

  const { data: version } = await supabase.from("document_versions").select("id, version, body, content_hash").eq("template_id", template.id).eq("version", template.current_version).maybeSingle();
  if (!version) return shell(<EmptyState title="Document not available" description="The current version of this document could not be loaded." />);

  const { data: sigs } = await supabase
    .from("document_signatures")
    .select("id, version_id, signed_at, revoked_at, signature_method, signature_data, signer_name, consent_text, content_hash")
    .eq("template_id", template.id)
    .eq("player_id", player.id)
    .order("signed_at", { ascending: false });
  const current = (sigs ?? []).find((s) => s.version_id === version.id && !s.revoked_at);
  const signedOlder = !current && (sigs ?? []).some((s) => s.version_id !== version.id);

  const header = (
    <div className="mb-6">
      <Link href="/dashboard" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Dashboard</Link>
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        <span className="size-2 rounded-full bg-brand" aria-hidden /> {league?.name} · {KIND_LABEL[template.kind] ?? "Document"}
      </div>
      <h1 className="mt-1 font-display text-2xl font-semibold sm:text-3xl">{template.title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">Signing as <strong className="text-foreground">{player.display_name}</strong> · version {version.version}{template.required ? " · required to play" : ""}</p>
    </div>
  );

  if (current) {
    return shell(
      <>
        {header}
        {justSigned && (
          <Alert variant="success" className="mb-4" title="Signed successfully">
            <span className="inline-flex items-center gap-1"><CheckCircle2 className="size-4" /> A copy is saved under <Link href="/dashboard/documents" className="underline">My documents</Link>.</span>
          </Alert>
        )}
        {!justSigned && <Alert className="mb-4" title="You have already signed the current version">Here is your receipt.</Alert>}
        <SignatureReceipt
          title={template.title}
          leagueName={league?.name ?? ""}
          version={version.version}
          hash={current.content_hash}
          signedAt={current.signed_at}
          tz={league?.timezone ?? undefined}
          signerName={current.signer_name}
          method={current.signature_method as "drawn" | "typed"}
          signature={current.signature_data}
          consentText={current.consent_text}
        />
        <details className="group mt-6 rounded-2xl border bg-card">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 text-sm font-semibold"><FileText className="size-4" /> View the signed document <span className="ml-auto text-xs font-normal text-muted-foreground group-open:hidden">Show</span></summary>
          <div className="border-t px-5 py-5 sm:px-8"><DocumentBody body={version.body} /></div>
        </details>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button asChild><Link href="/dashboard">Back to dashboard</Link></Button>
          {league && <Button asChild variant="outline"><Link href={`/l/${league.slug}/register`}>Registration</Link></Button>}
        </div>
      </>,
    );
  }

  return shell(
    <>
      {header}
      {signedOlder && <Alert variant="warning" className="mb-4" title="This document was updated">You signed an earlier version. Please review and sign the current version.</Alert>}
      <SignForm
        templateId={template.id}
        playerId={player.id}
        title={template.title}
        body={version.body}
        version={version.version}
        defaultName={`${player.first_name} ${player.last_name}`.trim()}
        signAction={signDocument}
      />
      <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground"><ShieldCheck className="size-3.5" /> Fingerprint of this version: <span className="font-mono">{version.content_hash.slice(0, 12)}…</span></p>
    </>,
  );
}
