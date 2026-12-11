"use client";
import * as React from "react";
import { FileText, Loader2, Paperclip, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

type Bucket = "public-assets" | "private-documents";

function safeName(name: string) {
  const dot = name.lastIndexOf(".");
  const base = (dot > 0 ? name.slice(0, dot) : name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "file";
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  return ext ? `${base}.${ext}` : base;
}

async function upload(bucket: Bucket, prefix: string, file: File) {
  const supabase = createClient();
  const path = `${prefix.replace(/\/$/, "")}/${crypto.randomUUID().slice(0, 8)}-${safeName(file.name)}`;
  const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw new Error(error.message.includes("row-level security") ? "You don't have permission to upload here." : error.message);
  const url = bucket === "public-assets" ? supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl : path;
  return { path, url };
}

/**
 * Uploads one file straight to Supabase Storage (RLS applies) and puts the public URL
 * (public-assets) or the object path (private-documents) in a hidden input called `name`.
 */
export function FileUpload({
  bucket,
  prefix,
  name,
  defaultValue,
  accept = "image/*",
  maxMb = 5,
  label = "Upload",
  preview = "image",
}: {
  bucket: Bucket;
  prefix: string;
  name: string;
  defaultValue?: string | null;
  accept?: string;
  maxMb?: number;
  label?: string;
  preview?: "image" | "file";
}) {
  const [value, setValue] = React.useState(defaultValue ?? "");
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <input type="hidden" name={name} value={value} />
      {value && preview === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="" className="size-14 rounded-md border object-cover" />
      ) : value ? (
        <span className="inline-flex max-w-56 items-center gap-1 truncate rounded-md border bg-muted/50 px-2 py-1 text-xs"><FileText className="size-3.5 shrink-0" /> {value.split("/").pop()}</span>
      ) : null}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (file.size > maxMb * 1024 * 1024) return void toast.error(`File is larger than ${maxMb} MB`);
          setBusy(true);
          try {
            const { url } = await upload(bucket, prefix, file);
            setValue(url);
            toast.success("Uploaded");
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Upload failed");
          } finally {
            setBusy(false);
          }
        }}
      />
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <Upload />} {value ? "Replace" : label}
      </Button>
      {value ? (
        <Button type="button" variant="ghost" size="sm" onClick={() => setValue("")}><X /> Remove</Button>
      ) : null}
    </div>
  );
}

export type Attachment = { name: string; url: string };

/** Multiple public attachments → hidden JSON input `[{name,url}]`. */
export function AttachmentsUpload({ prefix, name, defaultValue = [] }: { prefix: string; name: string; defaultValue?: Attachment[] }) {
  const [items, setItems] = React.useState<Attachment[]>(defaultValue);
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  return (
    <div className="grid gap-2">
      <input type="hidden" name={name} value={JSON.stringify(items)} />
      {items.length ? (
        <ul className="grid gap-1">
          {items.map((a, i) => (
            <li key={a.url} className="flex items-center gap-2 rounded-md border px-2 py-1 text-sm">
              <Paperclip className="size-3.5 text-muted-foreground" />
              <a href={a.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:underline">{a.name}</a>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${a.name}`} onClick={() => setItems(items.filter((_, j) => j !== i))}><X /></Button>
            </li>
          ))}
        </ul>
      ) : null}
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (!files.length) return;
          setBusy(true);
          const added: Attachment[] = [];
          for (const f of files) {
            if (f.size > 5 * 1024 * 1024) { toast.error(`${f.name} is larger than 5 MB`); continue; }
            try {
              const { url } = await upload("public-assets", prefix, f);
              added.push({ name: f.name, url });
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Upload failed");
            }
          }
          setItems((cur) => [...cur, ...added]);
          setBusy(false);
        }}
      />
      <div>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
          {busy ? <Loader2 className="animate-spin" /> : <Paperclip />} Add attachments
        </Button>
      </div>
    </div>
  );
}
