import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { SiteHeader } from "@/components/shell/site-header";
import { SignatureReceipt } from "@/components/signature/receipt";
import { DocumentBody } from "@/components/signature/document-body";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Signed document" };

export default async function SignedDocumentPage({ params }: PageProps<"/dashboard/documents/[id]">) {
  const { id } = await params;
  await requireUser(`/dashboard/documents/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  // RLS: only the signer (and league staff) can read a signature row.
  const { data: s } = await supabase
    .from("document_signatures")
    .select("id, signed_at, revoked_at, signature_method, signature_data, signer_name, consent_text, consents, content_hash, template:document_templates(title, kind), version:document_versions(version, body), league:leagues(name, timezone)")
    .eq("id", id)
    .maybeSingle();
  if (!s || !s.version) notFound();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <Link href="/dashboard/documents" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> My documents</Link>
        <SignatureReceipt
          title={s.template?.title ?? "Document"}
          leagueName={s.league?.name ?? ""}
          version={s.version.version}
          hash={s.content_hash}
          signedAt={s.signed_at}
          tz={s.league?.timezone ?? undefined}
          signerName={s.signer_name}
          method={s.signature_method as "drawn" | "typed"}
          signature={s.signature_data}
          consentText={s.consent_text}
          revokedAt={s.revoked_at}
        />
        <Card className="mt-6">
          <CardHeader><CardTitle>Document text (version {s.version.version})</CardTitle></CardHeader>
          <CardContent><DocumentBody body={s.version.body} /></CardContent>
        </Card>
      </main>
    </>
  );
}
