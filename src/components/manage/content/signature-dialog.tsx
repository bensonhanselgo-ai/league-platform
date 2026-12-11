"use client";
import * as React from "react";
import { Eye, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/misc";
import type { ActionResult } from "@/lib/utils";
import { formatDateTime } from "@/lib/utils";

export type SignatureView = {
  id: string;
  signer_name: string;
  signer_account: string | null;
  player_name: string | null;
  template_title: string;
  version: number;
  current_version: number;
  signature_method: string;
  signature_data: string;
  consent_text: string;
  consents: Record<string, unknown>;
  content_hash: string;
  version_hash: string | null;
  ip_address: string | null;
  user_agent: string | null;
  signed_at: string;
  revoked_at: string | null;
};

const CONSENT_LABEL: Record<string, string> = {
  read: "Read the complete document",
  agree: "Agrees to the terms",
  privacy: "Data privacy consent (RA 10173)",
  electronic: "Electronic signature consent (RA 8792)",
};

/** Staff-only view of a full signature record. The record (incl. image) is fetched only when opened. */
export function SignatureDialog({ load, tz, label = "View" }: { load: () => Promise<ActionResult<SignatureView>>; tz: string; label?: string }) {
  const [open, setOpen] = React.useState(false);
  const [rec, setRec] = React.useState<SignatureView | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  const show = () => {
    setOpen(true);
    if (rec) return;
    start(async () => {
      const r = await load();
      if (r.ok && r.data) setRec(r.data);
      else setErr(r.ok ? "Not found" : r.error);
    });
  };
  const hashOk = rec && rec.version_hash ? rec.version_hash === rec.content_hash : null;
  return (
    <>
      <Button type="button" variant="ghost" size="sm" onClick={show}><Eye /> {label}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Signature record</DialogTitle>
            <DialogDescription>Confidential — visible to league staff and the signer only.</DialogDescription>
          </DialogHeader>
          {pending ? (
            <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
          ) : err ? (
            <Alert variant="error">{err}</Alert>
          ) : rec ? (
            <div className="grid gap-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{rec.template_title}</span>
                <Badge variant="outline">v{rec.version}</Badge>
                {rec.revoked_at ? <Badge variant="destructive">Revoked {formatDateTime(rec.revoked_at, tz)}</Badge> : rec.version === rec.current_version ? <Badge variant="success">Current version</Badge> : <Badge variant="warning">Outdated (current v{rec.current_version})</Badge>}
              </div>
              <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1.5">
                <dt className="text-muted-foreground">Signer</dt><dd>{rec.signer_name}</dd>
                <dt className="text-muted-foreground">Account</dt><dd>{rec.signer_account ?? "—"}</dd>
                <dt className="text-muted-foreground">Player</dt><dd>{rec.player_name ?? "—"}</dd>
                <dt className="text-muted-foreground">Signed at</dt><dd>{formatDateTime(rec.signed_at, tz, { year: "numeric", second: "2-digit" })}</dd>
                <dt className="text-muted-foreground">Method</dt><dd className="capitalize">{rec.signature_method}</dd>
                <dt className="text-muted-foreground">IP address</dt><dd className="font-mono text-xs">{rec.ip_address ?? "—"}</dd>
                <dt className="text-muted-foreground">Device</dt><dd className="break-all text-xs">{rec.user_agent ?? "—"}</dd>
                <dt className="text-muted-foreground">Content hash</dt>
                <dd className="break-all font-mono text-xs">
                  {rec.content_hash}
                  {hashOk === true ? <Badge variant="success" className="ml-2">matches version</Badge> : hashOk === false ? <Badge variant="destructive" className="ml-2">mismatch</Badge> : null}
                </dd>
              </dl>
              <div>
                <div className="mb-1 font-medium">Acknowledgements</div>
                <ul className="grid gap-0.5">
                  {Object.entries(rec.consents).map(([k, v]) => (
                    <li key={k} className="flex items-center gap-2"><span className={v ? "text-[oklch(0.5_0.13_150)]" : "text-destructive"}>{v ? "✓" : "✗"}</span> {CONSENT_LABEL[k] ?? k}</li>
                  ))}
                </ul>
                <p className="mt-2 rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">{rec.consent_text}</p>
              </div>
              <div>
                <div className="mb-1 font-medium">Signature</div>
                <div className="flex min-h-24 items-center justify-center rounded-lg border bg-white p-3">
                  {rec.signature_method === "drawn" && rec.signature_data.startsWith("data:image/png;base64,") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={rec.signature_data} alt={`Signature of ${rec.signer_name}`} className="max-h-40" />
                  ) : (
                    <span className="font-display text-2xl italic text-slate-900">{rec.signature_data}</span>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
