"use client";
import * as React from "react";
import { ShieldPlus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActionForm, FormSubmit, InviteLinkBox } from "@/components/manage/content/action-ui";
import type { ActionResult } from "@/lib/utils";
import { PlayerPicker, type PickerOption } from "./player-picker";

const ROLE_OPTIONS = [
  { value: "league_admin", label: "League admin", help: "Full control of the league, including settings and staff.", admin: true },
  { value: "tournament_organizer", label: "Tournament organizer", help: "Runs competitions, fixtures, teams and results.", admin: true },
  { value: "scorekeeper", label: "Scorekeeper", help: "Keeps live scores for matches.", admin: false },
  { value: "referee", label: "Referee / official", help: "Scores and confirms official results.", admin: false },
  { value: "team_captain", label: "Team captain", help: "Manages one team's roster.", admin: false },
] as const;
type Role = (typeof ROLE_OPTIONS)[number]["value"];

export function GrantRoleButton({
  isAdmin,
  people,
  sports,
  teams,
  action,
}: {
  isAdmin: boolean;
  people: PickerOption[];
  sports: { id: string; name: string }[];
  teams: { id: string; name: string }[];
  action: (fd: FormData) => Promise<ActionResult<{ invitePath?: string }>>;
}) {
  const [open, setOpen] = React.useState(false);
  const [target, setTarget] = React.useState<"email" | "user">("email");
  const [role, setRole] = React.useState<Role>(isAdmin ? "tournament_organizer" : "scorekeeper");
  const [invite, setInvite] = React.useState<string | null>(null);
  const sportScoped = role === "tournament_organizer" || role === "scorekeeper" || role === "referee";
  return (
    <>
      <Button onClick={() => { setInvite(null); setOpen(true); }}><ShieldPlus /> Grant role</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Grant a role</DialogTitle>
            <DialogDescription>Existing accounts get the role immediately. Otherwise we create an invitation link for you to share.</DialogDescription>
          </DialogHeader>
          <ActionForm action={action} className="grid gap-4" onSuccess={(d, form) => { if (d?.invitePath) setInvite(d.invitePath); else { form.reset(); setOpen(false); } }}>
            <input type="hidden" name="target" value={target} />
            <div className="flex gap-1 rounded-lg bg-muted p-1 text-sm">
              {(["email", "user"] as const).map((t) => (
                <button key={t} type="button" onClick={() => setTarget(t)} className={`flex-1 rounded-md px-3 py-1.5 ${target === t ? "bg-card font-medium shadow-sm" : "text-muted-foreground"}`}>
                  {t === "email" ? "By email" : "Known person"}
                </button>
              ))}
            </div>
            {target === "email" ? (
              <Field label="Email" htmlFor="gr-email"><Input id="gr-email" name="email" type="email" required placeholder="name@example.com" /></Field>
            ) : people.length ? (
              <PlayerPicker name="user_id" options={people} placeholder="Search people in this league…" />
            ) : (
              <p className="text-sm text-muted-foreground">No accounts are linked to this league yet — use email.</p>
            )}
            <Field label="Role" htmlFor="gr-role" hint={ROLE_OPTIONS.find((r) => r.value === role)?.help}>
              <Select id="gr-role" name="role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                {ROLE_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value} disabled={r.admin && !isAdmin}>{r.label}{r.admin && !isAdmin ? " (admins only)" : ""}</option>
                ))}
              </Select>
            </Field>
            {sportScoped && sports.length > 1 ? (
              <Field label="Sport scope" htmlFor="gr-sport" hint={target === "email" ? "Applied when the email already has an account. Invitations to new people grant the role league-wide." : "Limit this role to one sport."}>
                <Select id="gr-sport" name="scope_sport_id" defaultValue="">
                  <option value="">All sports</option>
                  {sports.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
            ) : null}
            {role === "team_captain" ? (
              <Field label="Team" htmlFor="gr-team">
                <Select id="gr-team" name="scope_team_id" required defaultValue="">
                  <option value="">Choose…</option>
                  {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </Select>
              </Field>
            ) : null}
            {invite ? <InviteLinkBox path={invite} /> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>{invite ? "Done" : "Cancel"}</Button>
              <FormSubmit><UserPlus /> Grant</FormSubmit>
            </div>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}
