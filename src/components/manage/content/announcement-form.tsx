"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Eye, Megaphone, Save } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { ActionForm, FormSubmit } from "./action-ui";
import { AttachmentsUpload, FileUpload, type Attachment } from "./file-upload";
import { MarkdownLite } from "./markdown-lite";
import { SCOPE_LABEL } from "./labels";
import type { ActionResult } from "@/lib/utils";

type Scope = keyof typeof SCOPE_LABEL;

export type AnnouncementValues = {
  id: string;
  title: string;
  body: string;
  image_url: string | null;
  attachments: Attachment[];
  event_at_local: string;
  event_location: string | null;
  scope: Scope;
  sport_id: string | null;
  competition_id: string | null;
  division_id: string | null;
  team_id: string | null;
  is_public: boolean;
  pinned: boolean;
  sponsor_id: string | null;
  published: boolean;
};

export function AnnouncementForm({
  slug,
  leagueId,
  values,
  options,
  action,
}: {
  slug: string;
  leagueId: string;
  values?: AnnouncementValues;
  options: {
    sports: { id: string; name: string }[];
    competitions: { id: string; name: string; sport_id: string }[];
    divisions: { id: string; name: string; competition_id: string }[];
    teams: { id: string; name: string }[];
    sponsors: { id: string; name: string }[] | null;
  };
  action: (fd: FormData) => Promise<ActionResult<{ id: string }>>;
}) {
  const router = useRouter();
  const [scope, setScope] = React.useState<Scope>(values?.scope ?? "league");
  const [comp, setComp] = React.useState(values?.competition_id ?? "");
  const [body, setBody] = React.useState(values?.body ?? "");
  const [preview, setPreview] = React.useState(false);
  const privateScope = scope === "team" || scope === "captains";
  const divs = options.divisions.filter((d) => d.competition_id === comp);
  return (
    <ActionForm
      action={action}
      className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]"
      onSuccess={(d) => {
        if (d?.id) router.push(`/manage/${slug}/announcements`);
      }}
    >
      <Card>
        <CardContent className="grid gap-4 pt-5">
          <Field label="Title" htmlFor="ann-title"><Input id="ann-title" name="title" required maxLength={160} defaultValue={values?.title} /></Field>
          <Field label="Message" htmlFor="ann-body" hint="Supports **bold**, *italic*, [links](https://…), lists starting with “- ” and blank lines between paragraphs.">
            <div className="mb-1 flex gap-1 text-xs">
              <button type="button" onClick={() => setPreview(false)} className={`rounded px-2 py-1 ${!preview ? "bg-muted font-medium" : "text-muted-foreground"}`}>Write</button>
              <button type="button" onClick={() => setPreview(true)} className={`flex items-center gap-1 rounded px-2 py-1 ${preview ? "bg-muted font-medium" : "text-muted-foreground"}`}><Eye className="size-3" /> Preview</button>
            </div>
            <Textarea id="ann-body" name="body" value={body} onChange={(e) => setBody(e.target.value)} className={preview ? "hidden" : "min-h-56"} maxLength={20000} />
            {preview ? <div className="min-h-56 rounded-md border p-3">{body.trim() ? <MarkdownLite text={body} /> : <p className="text-sm text-muted-foreground">Nothing to preview</p>}</div> : null}
          </Field>
          <Field label="Image"><FileUpload bucket="public-assets" prefix={`${leagueId}/announcements`} name="image_url" defaultValue={values?.image_url} /></Field>
          <Field label="Attachments"><AttachmentsUpload prefix={`${leagueId}/announcements`} name="attachments" defaultValue={values?.attachments} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Event date & time" htmlFor="ann-event" hint="Optional, league time zone"><Input id="ann-event" name="event_at" type="datetime-local" defaultValue={values?.event_at_local} /></Field>
            <Field label="Event location" htmlFor="ann-loc"><Input id="ann-loc" name="event_location" maxLength={200} defaultValue={values?.event_location ?? ""} /></Field>
          </div>
        </CardContent>
      </Card>
      <div className="grid gap-4">
        <Card>
          <CardHeader><CardTitle>Audience</CardTitle></CardHeader>
          <CardContent className="grid gap-3">
            <Field label="Send to" htmlFor="ann-scope">
              <Select id="ann-scope" name="scope" value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
                {(Object.keys(SCOPE_LABEL) as Scope[]).filter((s) => s !== "sport" || options.sports.length > 1).map((s) => <option key={s} value={s}>{SCOPE_LABEL[s]}</option>)}
              </Select>
            </Field>
            {scope === "sport" ? (
              <Field label="Sport" htmlFor="ann-sport">
                <Select id="ann-sport" name="sport_id" required defaultValue={values?.sport_id ?? ""}><option value="">Choose…</option>{options.sports.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
              </Field>
            ) : null}
            {scope === "competition" || scope === "division" ? (
              <Field label="Competition" htmlFor="ann-comp">
                <Select id="ann-comp" name="competition_id" required value={comp} onChange={(e) => setComp(e.target.value)}><option value="">Choose…</option>{options.competitions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
              </Field>
            ) : null}
            {scope === "division" ? (
              <Field label="Division" htmlFor="ann-div" hint={comp && !divs.length ? "This competition has no divisions" : undefined}>
                <Select id="ann-div" name="division_id" required defaultValue={values?.division_id ?? ""}><option value="">Choose…</option>{divs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
              </Field>
            ) : null}
            {scope === "team" ? (
              <Field label="Team" htmlFor="ann-team">
                <Select id="ann-team" name="team_id" required defaultValue={values?.team_id ?? ""}><option value="">Choose…</option>{options.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
              </Field>
            ) : null}
            <label className={`flex items-start gap-2 text-sm ${privateScope ? "opacity-50" : ""}`}>
              <Checkbox name="is_public" defaultChecked={values?.is_public ?? true} disabled={privateScope} className="mt-0.5" />
              <span>Show on the public league page{privateScope ? " (not available for team/captain messages)" : ""}</span>
            </label>
            <label className="flex items-center gap-2 text-sm"><Checkbox name="pinned" defaultChecked={values?.pinned} /> Pin to top</label>
            {options.sponsors ? (
              <Field label="Sponsored by" htmlFor="ann-sponsor">
                <Select id="ann-sponsor" name="sponsor_id" defaultValue={values?.sponsor_id ?? ""}><option value="">No sponsor</option>{options.sponsors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
              </Field>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="grid gap-2 pt-5">
            {values?.published ? (
              <>
                <FormSubmit name="intent" value="save"><Save /> Save changes</FormSubmit>
                <FormSubmit name="intent" value="draft" variant="outline">Unpublish & save as draft</FormSubmit>
              </>
            ) : (
              <>
                <FormSubmit name="intent" value="publish"><Megaphone /> Publish now</FormSubmit>
                <FormSubmit name="intent" value="draft" variant="outline"><Save /> Save draft</FormSubmit>
              </>
            )}
            <p className="text-xs text-muted-foreground">Publishing notifies the selected audience in the app.</p>
          </CardContent>
        </Card>
      </div>
    </ActionForm>
  );
}
