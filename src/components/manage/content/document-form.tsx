"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, FilePlus2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { FormDialog } from "./action-ui";
import { FileUpload } from "./file-upload";
import type { ActionResult } from "@/lib/utils";
import { DOC_KIND_LABEL } from "./labels";

export type DocumentValues = {
  id: string;
  kind: keyof typeof DOC_KIND_LABEL;
  title: string;
  body: string;
  required: boolean;
  applies_to_competition_id: string | null;
  current_version: number;
  file_path: string | null;
  signatures: number;
};

export function DocumentDialog({
  slug,
  leagueId,
  competitions,
  values,
  action,
}: {
  slug: string;
  leagueId: string;
  competitions: { id: string; name: string }[];
  values?: DocumentValues;
  action: (fd: FormData) => Promise<ActionResult<{ id: string; newVersion: boolean }>>;
}) {
  const router = useRouter();
  const [body, setBody] = React.useState(values?.body ?? "");
  const changed = !!values && body !== values.body;
  return (
    <FormDialog
      wide
      title={values ? `Edit “${values.title}”` : "New document"}
      description={values ? `Current version: v${values.current_version}` : "Players sign the current version electronically from their dashboard."}
      trigger={values ? <Button variant="outline" size="sm"><Pencil /> Edit</Button> : <Button><FilePlus2 /> New document</Button>}
      action={action}
      submitLabel={changed ? `Save as v${(values?.current_version ?? 0) + 1}` : "Save"}
      onSuccess={(d) => {
        if (!values && d?.id) router.push(`/manage/${slug}/documents/${d.id}`);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Field label="Type" htmlFor="doc-kind">
          <Select id="doc-kind" name="kind" defaultValue={values?.kind ?? "waiver"}>
            {Object.entries(DOC_KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        <Field label="Title" htmlFor="doc-title"><Input id="doc-title" name="title" required maxLength={160} defaultValue={values?.title} placeholder="Assumption of risk and waiver" /></Field>
      </div>
      <Field label="Document text" htmlFor="doc-body" hint="Plain text. Players must scroll through the full text before signing.">
        <Textarea id="doc-body" name="body" required minLength={20} value={body} onChange={(e) => setBody(e.target.value)} className="min-h-64 font-mono text-xs leading-relaxed" />
      </Field>
      {changed ? (
        <div role="alert" className="flex gap-2 rounded-lg border border-warning/50 bg-warning/15 p-3 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">Editing the text creates version {values!.current_version + 1}.</p>
            <p>All {values!.signatures} existing signature{values!.signatures === 1 ? "" : "s"} become outdated and every player must sign again before they are cleared to play. Fix typos only if that is acceptable.</p>
          </div>
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Applies to" htmlFor="doc-comp">
          <Select id="doc-comp" name="applies_to_competition_id" defaultValue={values?.applies_to_competition_id ?? ""}>
            <option value="">Whole league</option>
            {competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="PDF copy (optional, private)">
          <FileUpload bucket="private-documents" prefix={`${leagueId}/templates`} name="file_path" defaultValue={values?.file_path} accept="application/pdf" maxMb={10} preview="file" label="Upload PDF" />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm"><Checkbox name="required" defaultChecked={values?.required ?? true} /> Required before playing</label>
    </FormDialog>
  );
}
