"use client";
import * as React from "react";
import { ImageUp, Loader2, MapPin, X } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { contrastText, cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { ChoiceCard, ColorInput, FieldError } from "./form-bits";
import { VISIBILITY_OPTIONS } from "./labels";
import type { IdentityInput } from "./league-schema";

const MAX_BYTES = 5 * 1024 * 1024;

/** Uploads an image to the public-assets bucket under `prefix/` and returns its public URL. */
async function uploadImage(file: File, prefix: string) {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file (PNG, JPG, WebP or SVG).");
  if (file.size > MAX_BYTES) throw new Error("Images must be 5 MB or smaller.");
  const supabase = createClient();
  const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${prefix}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from("public-assets").upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });
  if (error) throw new Error(error.message);
  return supabase.storage.from("public-assets").getPublicUrl(path).data.publicUrl;
}

function ImageField({ label, value, onChange, prefix, error, aspect }: { label: string; value: string; onChange: (v: string) => void; prefix: string; error?: string; aspect: "square" | "wide" }) {
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const id = React.useId();
  async function onFile(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    try {
      onChange(await uploadImage(f, prefix));
      toast.success(`${label} uploaded`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }
  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-start gap-3">
        <div className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted text-muted-foreground", aspect === "square" ? "size-16" : "h-16 w-28")}>
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" className="size-full object-cover" />
          ) : (
            <ImageUp className="size-5" />
          )}
        </div>
        <div className="grid min-w-0 flex-1 gap-2">
          <div className="flex flex-wrap gap-2">
            <input ref={inputRef} id={id} type="file" accept="image/*" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
              {busy ? <Loader2 className="animate-spin" /> : <ImageUp />} Upload
            </Button>
            {value ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")}>
                <X /> Remove
              </Button>
            ) : null}
          </div>
          <Input aria-label={`${label} URL`} placeholder="…or paste an image URL" value={value} onChange={(e) => onChange(e.target.value.trim())} />
          <FieldError error={error} />
        </div>
      </div>
    </div>
  );
}

/** Live preview of the branded portal header. */
export function BrandPreview({ value }: { value: Pick<IdentityInput, "name" | "logoUrl" | "coverUrl" | "primaryColor" | "secondaryColor" | "location" | "organizerName"> }) {
  const fg = /^#[0-9a-f]{6}$/i.test(value.primaryColor) ? contrastText(value.primaryColor) : "#fff";
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-sm" aria-label="Brand preview">
      <div
        className="relative h-24 bg-cover bg-center"
        style={{ backgroundColor: value.primaryColor, backgroundImage: value.coverUrl ? `linear-gradient(to top, ${value.primaryColor}cc, transparent), url(${value.coverUrl})` : undefined }}
      />
      <div className="relative flex items-end gap-3 px-4 pb-4" style={{ marginTop: -28 }}>
        <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-card font-display text-lg font-semibold shadow" style={{ background: value.primaryColor, color: fg }}>
          {value.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value.logoUrl} alt="" className="size-full object-cover" />
          ) : (
            (value.name || "L").slice(0, 1).toUpperCase()
          )}
        </div>
        <div className="min-w-0 pb-0.5">
          <div className="truncate font-display text-lg font-semibold">{value.name || "Your league name"}</div>
          <div className="flex items-center gap-1 truncate text-xs text-muted-foreground">
            {value.organizerName || "Organizer"}
            {value.location ? (
              <>
                {" · "}
                <MapPin className="size-3" /> {value.location}
              </>
            ) : null}
          </div>
        </div>
      </div>
      <div className="flex gap-2 border-t px-4 py-3">
        <span className="rounded-md px-3 py-1.5 text-xs font-medium" style={{ background: value.primaryColor, color: fg }}>
          Register
        </span>
        <span className="rounded-md border-2 px-3 py-1 text-xs font-medium" style={{ borderColor: value.secondaryColor, color: value.secondaryColor }}>
          Schedule
        </span>
        <span className="ml-auto self-center text-xs font-semibold" style={{ color: value.secondaryColor }}>
          LIVE 54 – 48
        </span>
      </div>
    </div>
  );
}

/** Identity & branding fields shared by the setup wizard (step 1) and league settings. */
export function BrandingFields({
  value,
  onChange,
  errors = {},
  uploadPrefix,
  errorPrefix = "identity.",
  showVisibility = true,
}: {
  value: IdentityInput;
  onChange: (patch: Partial<IdentityInput>) => void;
  errors?: Record<string, string>;
  uploadPrefix: string;
  errorPrefix?: string;
  showVisibility?: boolean;
}) {
  const err = (k: keyof IdentityInput) => errors[errorPrefix + k];
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="grid gap-4">
        <Field label="League name" htmlFor="lg-name" error={err("name")}>
          <Input id="lg-name" value={value.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="e.g. San Lorenzo Alumni Games" aria-invalid={!!err("name")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Organizer / organization" htmlFor="lg-org" hint="Shown on the portal and in the waiver." error={err("organizerName")}>
            <Input id="lg-org" value={value.organizerName} onChange={(e) => onChange({ organizerName: e.target.value })} placeholder="e.g. SLA Alumni Association" />
          </Field>
          <Field label="Location" htmlFor="lg-loc" error={err("location")}>
            <Input id="lg-loc" value={value.location} onChange={(e) => onChange({ location: e.target.value })} placeholder="e.g. Quezon City" />
          </Field>
        </div>
        <Field label="Description" htmlFor="lg-desc" error={err("description")}>
          <Textarea id="lg-desc" value={value.description} onChange={(e) => onChange({ description: e.target.value })} placeholder="What is this league about? Who can join, when and where do you play?" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <ImageField label="Logo" aspect="square" value={value.logoUrl} onChange={(v) => onChange({ logoUrl: v })} prefix={uploadPrefix} error={err("logoUrl")} />
          <ImageField label="Cover image" aspect="wide" value={value.coverUrl} onChange={(v) => onChange({ coverUrl: v })} prefix={uploadPrefix} error={err("coverUrl")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Primary colour" htmlFor="lg-c1" error={err("primaryColor")}>
            <ColorInput id="lg-c1" label="Primary colour" value={value.primaryColor} onChange={(v) => onChange({ primaryColor: v })} />
          </Field>
          <Field label="Secondary colour" htmlFor="lg-c2" error={err("secondaryColor")}>
            <ColorInput id="lg-c2" label="Secondary colour" value={value.secondaryColor} onChange={(v) => onChange({ secondaryColor: v })} />
          </Field>
        </div>
        {showVisibility ? (
          <fieldset className="grid gap-2">
            <legend className="mb-1.5 text-sm font-medium">Visibility</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {VISIBILITY_OPTIONS.map((o) => (
                <ChoiceCard key={o.value} name="visibility" value={o.value} selected={value.visibility === o.value} onSelect={() => onChange({ visibility: o.value })} title={o.label} description={o.help} />
              ))}
            </div>
          </fieldset>
        ) : null}
      </div>
      <div className="lg:sticky lg:top-20 lg:self-start">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Live preview</div>
        <BrandPreview value={value} />
      </div>
    </div>
  );
}
