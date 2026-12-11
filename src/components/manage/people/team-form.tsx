"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { FormDialog, type FormAction } from "@/components/manage/content/action-ui";
import { FileUpload } from "@/components/manage/content/file-upload";

export type TeamValues = {
  name: string;
  short_name: string | null;
  primary_color: string | null;
  logo_url: string | null;
  graduation_batch: number | null;
  affiliation: string | null;
};

function TeamFields({ leagueId, values, showBatch, showAffiliation, affiliationLabel }: { leagueId: string; values?: TeamValues; showBatch: boolean; showAffiliation: boolean; affiliationLabel: string }) {
  const [color, setColor] = React.useState(values?.primary_color ?? "#1d4ed8");
  const [useColor, setUseColor] = React.useState(!!values?.primary_color || !values);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <Field label="Team name" htmlFor="team-name"><Input id="team-name" name="name" required maxLength={80} defaultValue={values?.name} /></Field>
        <Field label="Short name" htmlFor="team-short" hint="Scoreboards"><Input id="team-short" name="short_name" maxLength={12} defaultValue={values?.short_name ?? ""} /></Field>
      </div>
      <Field label="Team colour">
        <div className="flex items-center gap-3">
          <input type="hidden" name="primary_color" value={useColor ? color : ""} />
          <input type="color" aria-label="Team colour" value={color} onChange={(e) => { setColor(e.target.value); setUseColor(true); }} className="h-10 w-14 cursor-pointer rounded-md border bg-card p-1" />
          <span className="font-mono text-xs text-muted-foreground">{useColor ? color : "none"}</span>
          {useColor ? <Button type="button" variant="ghost" size="sm" onClick={() => setUseColor(false)}>Clear</Button> : null}
        </div>
      </Field>
      <Field label="Logo">
        <FileUpload bucket="public-assets" prefix={`${leagueId}/teams`} name="logo_url" defaultValue={values?.logo_url} />
      </Field>
      {showBatch || showAffiliation ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {showBatch ? (
            <Field label="Graduation batch" htmlFor="team-batch" hint="For batch-based teams">
              <Input id="team-batch" name="graduation_batch" type="number" min={1900} max={2100} defaultValue={values?.graduation_batch ?? ""} />
            </Field>
          ) : null}
          {showAffiliation ? (
            <Field label={affiliationLabel} htmlFor="team-aff">
              <Input id="team-aff" name="affiliation" maxLength={120} defaultValue={values?.affiliation ?? ""} />
            </Field>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

export function CreateTeamButton(props: { action: FormAction<{ id: string }>; slug: string; leagueId: string; showBatch: boolean; showAffiliation: boolean; affiliationLabel: string }) {
  const router = useRouter();
  return (
    <FormDialog
      title="New team"
      trigger={<Button><Plus /> New team</Button>}
      action={props.action}
      submitLabel="Create team"
      onSuccess={(d) => d?.id && router.push(`/manage/${props.slug}/teams/${d.id}`)}
    >
      <TeamFields {...props} />
    </FormDialog>
  );
}

export function EditTeamButton(props: { action: FormAction; leagueId: string; values: TeamValues; showBatch: boolean; showAffiliation: boolean; affiliationLabel: string }) {
  return (
    <FormDialog title="Edit team" trigger={<Button variant="outline"><Pencil /> Edit</Button>} action={props.action}>
      <TeamFields {...props} />
    </FormDialog>
  );
}
