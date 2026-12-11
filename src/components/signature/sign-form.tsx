"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, Loader2, Lock, PenLine } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Alert } from "@/components/ui/misc";
import type { ActionResult } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { DocumentBody } from "./document-body";
import { SignaturePad, type SignatureValue } from "./signature-pad";

export type SignInput = {
  templateId: string;
  playerId: string;
  method: "drawn" | "typed";
  signature: string;
  signerName: string;
  consents: { read: boolean; agree: boolean; privacy: boolean; electronic: boolean };
};

const ACKS = [
  { key: "read", label: "I have read the complete document." },
  { key: "agree", label: "I understand and agree to its terms and conditions." },
  { key: "privacy", label: "I consent to the collection and processing of my personal data for league administration, in accordance with the Data Privacy Act of 2012 (RA 10173)." },
  { key: "electronic", label: "I adopt this electronic signature as my own, with the same legal effect as a handwritten signature under the Electronic Commerce Act (RA 8792)." },
] as const;

export function SignForm({
  templateId, playerId, title, body, version, defaultName, signAction,
}: {
  templateId: string;
  playerId: string;
  title: string;
  body: string;
  version: number;
  defaultName: string;
  signAction: (input: SignInput) => Promise<ActionResult<{ id: string }>>;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [acks, setAcks] = useState({ read: false, agree: false, privacy: false, electronic: false });
  const [name, setName] = useState(defaultName);
  const [sig, setSig] = useState<SignatureValue>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const checkScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 12) setScrolled(true);
  }, []);
  useEffect(() => {
    checkScroll();
  }, [checkScroll]);

  const allAck = acks.read && acks.agree && acks.privacy && acks.electronic;
  const canSign = scrolled && allAck && !!sig && name.trim().length >= 2 && !pending;

  const submit = () => {
    if (!sig) return;
    setError(null);
    start(async () => {
      const r = await signAction({ templateId, playerId, method: sig.method, signature: sig.data, signerName: name.trim(), consents: acks });
      if (!r.ok) {
        setError(r.error);
        toast.error(r.error);
        return;
      }
      toast.success("Document signed");
      router.replace(`/sign/${templateId}?player=${playerId}&signed=1`);
      router.refresh();
    });
  };

  return (
    <div className="grid gap-6">
      <section aria-labelledby="doc-title" className="overflow-hidden rounded-2xl border bg-card">
        <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
          <h2 id="doc-title" className="truncate text-sm font-semibold">{title} <span className="font-normal text-muted-foreground">· version {version}</span></h2>
          {!scrolled && <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:inline-flex"><ArrowDown className="size-3.5" /> Scroll to the end</span>}
        </div>
        <div
          ref={scrollRef}
          onScroll={checkScroll}
          tabIndex={0}
          data-testid="document-scroll"
          aria-label="Document text"
          className="max-h-[55vh] overflow-y-auto px-5 py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-8"
        >
          <DocumentBody body={body} />
          <p className="mt-6 border-t pt-3 text-center text-xs text-muted-foreground">— End of document —</p>
        </div>
        {!scrolled && (
          <div className="flex items-center justify-between gap-2 border-t bg-muted/50 px-5 py-2.5 text-xs text-muted-foreground">
            Please read the whole document — signing unlocks when you reach the end.
            <Button type="button" variant="ghost" size="sm" onClick={() => scrollRef.current?.scrollBy({ top: scrollRef.current.clientHeight * 0.8, behavior: "smooth" })}><ArrowDown /> Scroll</Button>
          </div>
        )}
      </section>

      <fieldset disabled={!scrolled || pending} className={cn("grid gap-3 rounded-2xl border bg-card p-5 transition-opacity", !scrolled && "opacity-55")}>
        <legend className="sr-only">Acknowledgements</legend>
        <h2 className="text-sm font-semibold">Acknowledgements</h2>
        {ACKS.map((a) => (
          <label key={a.key} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm has-[:checked]:border-primary/40 has-[:checked]:bg-muted/40">
            <Checkbox
              name={a.key}
              className="mt-0.5 size-5 shrink-0"
              checked={acks[a.key]}
              onChange={(e) => setAcks((s) => ({ ...s, [a.key]: e.target.checked }))}
            />
            <span>{a.label}</span>
          </label>
        ))}
      </fieldset>

      <section className={cn("grid gap-4 rounded-2xl border bg-card p-5 transition-opacity", !(scrolled && allAck) && "opacity-55")}>
        <h2 className="flex items-center gap-2 text-sm font-semibold"><PenLine className="size-4" /> Your signature</h2>
        <Field label="Full legal name" htmlFor="signer_name">
          <Input id="signer_name" value={name} onChange={(e) => setName(e.target.value)} disabled={!(scrolled && allAck) || pending} autoComplete="name" />
        </Field>
        <SignaturePad onChange={setSig} defaultName={defaultName} disabled={!(scrolled && allAck) || pending} />
        {error && <Alert variant="error">{error}</Alert>}
        <Button type="button" size="lg" onClick={submit} disabled={!canSign} className="w-full sm:w-auto sm:justify-self-start">
          {pending ? <Loader2 className="animate-spin" /> : <PenLine />} Sign document
        </Button>
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" />
          Your signature, the time, your IP address and device are recorded with a fingerprint of this exact version. Only you and league administrators can see your signature; captains only see whether it is complete.
        </p>
      </section>
    </div>
  );
}
