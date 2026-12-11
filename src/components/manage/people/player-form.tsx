"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Pencil, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormDialog, InviteLinkBox, ActionForm, FormSubmit, type FormAction } from "@/components/manage/content/action-ui";
import { FileUpload } from "@/components/manage/content/file-upload";
import type { ActionResult } from "@/lib/utils";

export type FieldFlags = { showBatch: boolean; showEmployee: boolean; showStudent: boolean; showMember: boolean };
export type PlayerValues = {
  first_name: string;
  last_name: string;
  gender: string | null;
  graduation_batch: number | null;
  jersey_number: string | null;
  position: string | null;
  photo_url: string | null;
  bio?: string;
  is_public?: boolean;
};
export type ContactValues = { email: string | null; phone: string | null; birth_date: string | null; employee_id: string | null; student_id: string | null; member_id: string | null };

export function PlayerFields({ leagueId, values, contact, flags, full }: { leagueId: string; values?: PlayerValues; contact?: ContactValues | null; flags: FieldFlags; full?: boolean }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" htmlFor="pf-first"><Input id="pf-first" name="first_name" required maxLength={60} defaultValue={values?.first_name} /></Field>
        <Field label="Last name" htmlFor="pf-last"><Input id="pf-last" name="last_name" required maxLength={60} defaultValue={values?.last_name} /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Gender" htmlFor="pf-gender">
          <Select id="pf-gender" name="gender" defaultValue={values?.gender ?? ""}>
            <option value="">—</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option>
          </Select>
        </Field>
        <Field label="Jersey #" htmlFor="pf-jersey"><Input id="pf-jersey" name="jersey_number" maxLength={4} defaultValue={values?.jersey_number ?? ""} /></Field>
        <Field label="Position" htmlFor="pf-pos"><Input id="pf-pos" name="position" maxLength={40} defaultValue={values?.position ?? ""} /></Field>
      </div>
      {flags.showBatch ? (
        <Field label="Graduation batch" htmlFor="pf-batch"><Input id="pf-batch" name="graduation_batch" type="number" min={1900} max={2100} defaultValue={values?.graduation_batch ?? ""} /></Field>
      ) : null}
      <Field label="Photo"><FileUpload bucket="public-assets" prefix={`${leagueId}/players`} name="photo_url" defaultValue={values?.photo_url} /></Field>
      <fieldset className="grid gap-4 rounded-lg border p-3">
        <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Private contact — staff & captains only</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email" htmlFor="pf-email"><Input id="pf-email" name="email" type="email" defaultValue={contact?.email ?? ""} /></Field>
          <Field label="Phone" htmlFor="pf-phone"><Input id="pf-phone" name="phone" type="tel" maxLength={40} defaultValue={contact?.phone ?? ""} /></Field>
          <Field label="Birth date" htmlFor="pf-birth"><Input id="pf-birth" name="birth_date" type="date" defaultValue={contact?.birth_date ?? ""} /></Field>
          {flags.showEmployee ? <Field label="Employee ID" htmlFor="pf-emp"><Input id="pf-emp" name="employee_id" maxLength={60} defaultValue={contact?.employee_id ?? ""} /></Field> : null}
          {flags.showStudent ? <Field label="Student ID" htmlFor="pf-stu"><Input id="pf-stu" name="student_id" maxLength={60} defaultValue={contact?.student_id ?? ""} /></Field> : null}
          {flags.showMember ? <Field label="Member ID" htmlFor="pf-mem"><Input id="pf-mem" name="member_id" maxLength={60} defaultValue={contact?.member_id ?? ""} /></Field> : null}
        </div>
      </fieldset>
      {full ? (
        <>
          <Field label="Bio" htmlFor="pf-bio"><Textarea id="pf-bio" name="bio" maxLength={2000} defaultValue={values?.bio ?? ""} /></Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="hidden" name="is_public" value="false" />
            <Checkbox name="is_public" value="true" defaultChecked={values?.is_public ?? true} /> Show on public rosters (when the league shows rosters)
          </label>
        </>
      ) : null}
    </>
  );
}

type Dup = { id: string; name: string; reason: "email" | "name_birthdate" | "name" };

export function CreatePlayerButton({
  slug,
  leagueId,
  flags,
  check,
  create,
}: {
  slug: string;
  leagueId: string;
  flags: FieldFlags;
  check: (fd: FormData) => Promise<ActionResult<{ duplicates: Dup[] }>>;
  create: (fd: FormData) => Promise<ActionResult<{ id: string }>>;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [dups, setDups] = React.useState<Dup[] | null>(null);
  const [pending, start] = React.useTransition();
  const formRef = React.useRef<HTMLFormElement>(null);

  const doCreate = (fd: FormData) =>
    start(async () => {
      const r = await create(fd);
      if (!r.ok) return void toast.error(r.fieldErrors ? `${r.error}: ${Object.values(r.fieldErrors).flat()[0]}` : r.error);
      toast.success(r.message ?? "Player created");
      setOpen(false);
      setDups(null);
      if (r.data?.id) router.push(`/manage/${slug}/players/${r.data.id}`);
    });

  const blocking = dups?.filter((d) => d.reason === "email") ?? [];
  const warnings = dups?.filter((d) => d.reason !== "email") ?? [];

  return (
    <>
      <Button onClick={() => { setDups(null); setOpen(true); }}><UserPlus /> New player</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>New player</DialogTitle>
            <DialogDescription>One player identity per person per league — we check for duplicates before creating.</DialogDescription>
          </DialogHeader>
          <form
            ref={formRef}
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              start(async () => {
                const r = await check(fd);
                if (!r.ok) return void toast.error(r.error);
                const found = r.data?.duplicates ?? [];
                if (found.length) setDups(found);
                else doCreate(fd);
              });
            }}
            onChange={() => dups && setDups(null)}
          >
            <PlayerFields leagueId={leagueId} flags={flags} />
            {blocking.length ? (
              <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/8 p-3 text-sm text-destructive">
                <p className="font-semibold">A player with this email already exists in this league.</p>
                {blocking.map((d) => <Link key={d.id} href={`/manage/${slug}/players/${d.id}`} className="underline">Open {d.name}</Link>)}
              </div>
            ) : warnings.length ? (
              <div role="status" className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
                <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4" /> Possible duplicate — open existing?</p>
                <ul className="mt-1 grid gap-1">
                  {warnings.map((d) => (
                    <li key={d.id}>
                      <Link href={`/manage/${slug}/players/${d.id}`} className="underline">{d.name}</Link>
                      <span className="text-muted-foreground"> — {d.reason === "name_birthdate" ? "same name and birth date" : "same name"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              {warnings.length && !blocking.length ? (
                <Button type="button" variant="secondary" disabled={pending} onClick={() => formRef.current && doCreate(new FormData(formRef.current))}>
                  {pending ? <Loader2 className="animate-spin" /> : null} Create anyway
                </Button>
              ) : (
                <Button type="submit" disabled={pending || blocking.length > 0}>{pending ? <Loader2 className="animate-spin" /> : null} Create player</Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function EditPlayerButton({ action, leagueId, values, contact, flags }: { action: FormAction; leagueId: string; values: PlayerValues; contact: ContactValues | null; flags: FieldFlags }) {
  return (
    <FormDialog title="Edit player" trigger={<Button variant="outline"><Pencil /> Edit</Button>} action={action} wide>
      <PlayerFields leagueId={leagueId} values={values} contact={contact} flags={flags} full />
    </FormDialog>
  );
}

export function InviteClaimForm({ action, defaultEmail }: { action: (fd: FormData) => Promise<ActionResult<{ path: string }>>; defaultEmail?: string | null }) {
  const [path, setPath] = React.useState<string | null>(null);
  return (
    <div className="grid gap-3">
      <ActionForm action={action} className="flex flex-wrap items-end gap-2" onSuccess={(d) => setPath(d?.path ?? null)}>
        <Field label="Player's email" htmlFor="claim-email" className="min-w-56 flex-1">
          <Input id="claim-email" name="email" type="email" required defaultValue={defaultEmail ?? ""} />
        </Field>
        <FormSubmit variant="outline">Create invite link</FormSubmit>
      </ActionForm>
      {path ? <InviteLinkBox path={path} /> : null}
    </div>
  );
}
