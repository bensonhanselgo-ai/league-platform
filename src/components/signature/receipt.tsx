import { BadgeCheck, Hash, PenLine, Type } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";
import { SCRIPT_FONT_STACK } from "./fonts";

/** Signing receipt: what was signed, when, by whom, and the fingerprint of the exact version. */
export function SignatureReceipt({
  title, leagueName, version, hash, signedAt, tz, signerName, method, signature, consentText, revokedAt,
}: {
  title: string;
  leagueName: string;
  version: number;
  hash: string;
  signedAt: string;
  tz?: string;
  signerName: string;
  method: "drawn" | "typed";
  signature?: string | null;
  consentText?: string | null;
  revokedAt?: string | null;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border bg-card shadow-sm" aria-label="Signature receipt">
      <div className="flex items-center gap-3 border-b bg-success/10 px-5 py-4">
        <BadgeCheck className="size-7 shrink-0 text-[oklch(0.5_0.13_150)]" />
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Signature receipt</div>
          <div className="truncate font-display text-lg font-semibold">{title}</div>
        </div>
        {revokedAt ? <Badge variant="destructive" className="ml-auto">Revoked</Badge> : <Badge variant="success" className="ml-auto">Signed</Badge>}
      </div>
      <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-sm sm:grid-cols-2">
        <Item label="League">{leagueName}</Item>
        <Item label="Version">v{version}</Item>
        <Item label="Signed by">{signerName}</Item>
        <Item label="Signed at">{formatDateTime(signedAt, tz, { year: "numeric", second: "2-digit" })}</Item>
        <Item label="Method"><span className="inline-flex items-center gap-1">{method === "drawn" ? <PenLine className="size-3.5" /> : <Type className="size-3.5" />}{method === "drawn" ? "Drawn signature" : "Typed signature"}</span></Item>
        <Item label="Document fingerprint (SHA-256)">
          <span className="inline-flex items-center gap-1 font-mono text-xs" title={hash}><Hash className="size-3.5" />{hash.slice(0, 16)}…</span>
        </Item>
      </dl>
      {signature && (
        <div className="border-t px-5 py-4">
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Signature</div>
          <div className="flex h-28 items-center justify-center rounded-lg border bg-white px-4">
            {method === "drawn" && signature.startsWith("data:image/png;base64,") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={signature} alt={`Signature of ${signerName}`} className="max-h-24 object-contain" />
            ) : (
              <span className="text-4xl text-[#0b1b3a]" style={{ fontFamily: SCRIPT_FONT_STACK }}>{signature}</span>
            )}
          </div>
        </div>
      )}
      {consentText && <p className="border-t bg-muted/40 px-5 py-3 text-xs leading-relaxed text-muted-foreground">{consentText}</p>}
    </section>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium">{children}</dd>
    </div>
  );
}
