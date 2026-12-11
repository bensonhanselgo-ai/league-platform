"use client";
import * as React from "react";
import Link from "next/link";
import { Check, Crown, Plus, ShieldAlert, ShieldCheck, Trash2, UserPlus, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionButton, ActionForm, FormDialog, FormSubmit, InviteLinkBox } from "@/components/manage/content/action-ui";
import type { ActionResult } from "@/lib/utils";
import { PlayerPicker, type PickerOption } from "./player-picker";
import type { RpcClearance } from "./clearance";
import { ENTRANT_STATUS_VARIANT } from "./meta";

type R = Promise<ActionResult>;

export function CaptainPanel({
  captainName,
  accountPlayers,
  assign,
  remove,
}: {
  captainName: string | null;
  accountPlayers: PickerOption[];
  assign: (fd: FormData) => Promise<ActionResult<{ invitePath?: string }>>;
  remove: () => R;
}) {
  const [mode, setMode] = React.useState<"player" | "email">(accountPlayers.length ? "player" : "email");
  const [invite, setInvite] = React.useState<string | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Crown className="size-4 text-accent" /> Captain</CardTitle>
        <CardDescription>Captains manage their roster and see their players&apos; waiver status.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
          <span className={captainName ? "font-medium" : "text-muted-foreground"}>{captainName ?? "No captain assigned"}</span>
          {captainName ? (
            <ActionButton action={remove} variant="ghost" size="sm" confirm={{ title: "Remove captain?", description: "They lose captain access to this team.", confirmLabel: "Remove", destructive: true }}>
              <X /> Remove
            </ActionButton>
          ) : null}
        </div>
        <ActionForm action={assign} className="grid gap-3" onSuccess={(d) => setInvite(d?.invitePath ?? null)}>
          <input type="hidden" name="mode" value={mode} />
          <div className="flex gap-1 rounded-lg bg-muted p-1 text-sm">
            {(["player", "email"] as const).map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)} className={`flex-1 rounded-md px-3 py-1.5 ${mode === m ? "bg-card font-medium shadow-sm" : "text-muted-foreground"}`}>
                {m === "player" ? "Existing player account" : "Invite by email"}
              </button>
            ))}
          </div>
          {mode === "player" ? (
            accountPlayers.length ? <PlayerPicker name="player_id" options={accountPlayers} /> : <p className="text-sm text-muted-foreground">No players with linked accounts yet.</p>
          ) : (
            <Field label="Email" htmlFor="cap-email" hint="Existing accounts are assigned immediately; otherwise an invitation link is created.">
              <Input id="cap-email" name="email" type="email" placeholder="captain@example.com" />
            </Field>
          )}
          <div><FormSubmit size="sm"><UserPlus /> {captainName ? "Change captain" : "Assign captain"}</FormSubmit></div>
        </ActionForm>
        {invite ? <InviteLinkBox path={invite} /> : null}
      </CardContent>
    </Card>
  );
}

export function RegisterTeamButton({ competitions, divisions, action }: { competitions: { id: string; name: string; status: string }[]; divisions: { id: string; name: string; competition_id: string }[]; action: (fd: FormData) => R }) {
  const [comp, setComp] = React.useState("");
  const divs = divisions.filter((d) => d.competition_id === comp);
  return (
    <FormDialog title="Register into a competition" trigger={<Button disabled={!competitions.length}><Plus /> Register team</Button>} action={action} submitLabel="Register">
      <Field label="Competition" htmlFor="reg-comp">
        <Select id="reg-comp" name="competition_id" required value={comp} onChange={(e) => setComp(e.target.value)}>
          <option value="">Choose…</option>
          {competitions.map((c) => <option key={c.id} value={c.id}>{c.name}{c.status !== "registration" ? ` (${c.status})` : ""}</option>)}
        </Select>
      </Field>
      {divs.length ? (
        <Field label="Division" htmlFor="reg-div">
          <Select id="reg-div" name="division_id"><option value="">No division</option>{divs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
        </Field>
      ) : null}
      <label className="flex items-center gap-2 text-sm"><Checkbox name="approve" defaultChecked /> Approve entry now</label>
    </FormDialog>
  );
}

export type RosterEntry = {
  id: string;
  competition: string;
  competitionId: string;
  status: keyof typeof ENTRANT_STATUS_VARIANT;
  division: string | null;
  rosterMin: number | null;
  rosterMax: number | null;
  players: { id: string; name: string; jersey: string | null; captain: boolean; linked: boolean }[];
};

export function EntryCard({
  slug,
  entry,
  playerOptions,
  clearance,
  actions,
}: {
  slug: string;
  entry: RosterEntry;
  playerOptions: PickerOption[];
  clearance: Record<string, RpcClearance | undefined>;
  actions: {
    setStatus: (entrantId: string, status: "approved" | "rejected" | "withdrawn" | "pending") => R;
    remove: (entrantId: string) => R;
    add: (entrantId: string, fd: FormData) => R;
    jersey: (entrantId: string, playerId: string, fd: FormData) => R;
    captain: (entrantId: string, playerId: string, value: boolean) => R;
    removePlayer: (entrantId: string, playerId: string) => R;
  };
}) {
  const onRoster = new Set(entry.players.map((p) => p.id));
  const count = entry.players.length;
  const overMin = entry.rosterMin != null && count < entry.rosterMin;
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle className="flex flex-wrap items-center gap-2">
            {entry.competition}
            <Badge variant={ENTRANT_STATUS_VARIANT[entry.status]}>{entry.status}</Badge>
          </CardTitle>
          <CardDescription>
            {entry.division ? `${entry.division} · ` : ""}
            Roster {count}
            {entry.rosterMax != null ? ` / ${entry.rosterMax} max` : ""}
            {entry.rosterMin != null ? ` · min ${entry.rosterMin}` : ""}
            {overMin ? <span className="ml-1 text-destructive">(below minimum)</span> : null}
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          {entry.status === "pending" || entry.status === "rejected" ? (
            <ActionButton action={() => actions.setStatus(entry.id, "approved")} size="sm"><Check /> Approve</ActionButton>
          ) : null}
          {entry.status === "pending" ? (
            <ActionButton action={() => actions.setStatus(entry.id, "rejected")} size="sm" variant="outline" confirm={{ title: "Reject this entry?", confirmLabel: "Reject", destructive: true }}><X /> Reject</ActionButton>
          ) : null}
          {entry.status === "approved" ? (
            <ActionButton action={() => actions.setStatus(entry.id, "withdrawn")} size="sm" variant="outline" confirm={{ title: "Withdraw this entry?", description: "The team stays registered but is marked withdrawn.", confirmLabel: "Withdraw", destructive: true }}>Withdraw</ActionButton>
          ) : null}
          {entry.status === "withdrawn" ? <ActionButton action={() => actions.setStatus(entry.id, "pending")} size="sm" variant="outline">Reinstate</ActionButton> : null}
          <ActionButton action={() => actions.remove(entry.id)} size="sm" variant="ghost" aria-label="Delete entry" confirm={{ title: "Delete this entry?", description: "Removes the team and its roster from this competition. Not possible once fixtures exist.", confirmLabel: "Delete", destructive: true }}><Trash2 /></ActionButton>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4">
        {entry.players.length ? (
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <THead>
                <TR><TH>Player</TH><TH>Jersey</TH><TH>Captain</TH><TH>Clearance</TH><TH className="text-right"><span className="sr-only">Actions</span></TH></TR>
              </THead>
              <TBody>
                {entry.players.map((p) => {
                  const c = clearance[p.id];
                  const reasons = c ? [...c.eligibility.map((e) => `${e.label}: ${e.status}`), ...(c.waiversRequired ? c.documents.map((d) => `${d.title}: not signed`) : [])] : [];
                  return (
                    <TR key={p.id}>
                      <TD>
                        <Link href={`/manage/${slug}/players/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
                        {!p.linked ? <span className="ml-2 text-xs text-muted-foreground">no account</span> : null}
                      </TD>
                      <TD>
                        <ActionForm action={(fd) => actions.jersey(entry.id, p.id, fd)} className="flex items-center gap-1" successMessage="Jersey saved">
                          <Input name="jersey_number" defaultValue={p.jersey ?? ""} maxLength={4} className="h-8 w-16 text-center" aria-label={`Jersey number for ${p.name}`} />
                          <FormSubmit size="sm" variant="ghost">Save</FormSubmit>
                        </ActionForm>
                      </TD>
                      <TD>
                        <ActionButton action={() => actions.captain(entry.id, p.id, !p.captain)} size="sm" variant={p.captain ? "secondary" : "ghost"} aria-pressed={p.captain}>
                          <Crown className={p.captain ? "text-accent" : "text-muted-foreground"} /> {p.captain ? "Captain" : "Set"}
                        </ActionButton>
                      </TD>
                      <TD className="min-w-48 whitespace-normal">
                        {!c ? <span className="text-xs text-muted-foreground">—</span> : c.cleared ? (
                          <Badge variant="success"><ShieldCheck className="size-3" /> Cleared</Badge>
                        ) : (
                          <div className="grid gap-0.5">
                            <Badge variant="destructive" className="w-fit"><ShieldAlert className="size-3" /> Blocked</Badge>
                            <span className="max-w-64 text-xs text-muted-foreground">{reasons.join(" · ")}</span>
                          </div>
                        )}
                      </TD>
                      <TD className="text-right">
                        <ActionButton action={() => actions.removePlayer(entry.id, p.id)} variant="ghost" size="icon-sm" aria-label={`Remove ${p.name}`} confirm={{ title: `Remove ${p.name} from the roster?`, confirmLabel: "Remove", destructive: true }}>
                          <Trash2 />
                        </ActionButton>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No players on this roster yet.</p>
        )}
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Add player to roster</summary>
          <ActionForm action={(fd) => actions.add(entry.id, fd)} className="mt-3 grid gap-3" resetOnSuccess>
            <PlayerPicker name="player_id" options={playerOptions.map((o) => ({ ...o, disabled: o.disabled || onRoster.has(o.id) }))} />
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Jersey" htmlFor={`j-${entry.id}`}><Input id={`j-${entry.id}`} name="jersey_number" maxLength={4} className="w-20" placeholder="—" /></Field>
              <label className="flex h-10 items-center gap-2 text-sm"><Checkbox name="is_captain" /> Captain</label>
              <FormSubmit size="sm"><Plus /> Add</FormSubmit>
            </div>
          </ActionForm>
        </details>
      </CardContent>
    </Card>
  );
}
