"use client";
import { useMemo, useState } from "react";
import { Check, Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Alert } from "@/components/ui/misc";
import { SubmitButton } from "@/components/ui/submit-button";
import { ActionForm } from "@/components/dashboard/action-form";
import { CopyButton } from "@/components/dashboard/copy-button";
import { cn } from "@/lib/utils";
import { addExistingPlayer, createPlayer } from "../actions";

export type LeaguePlayerOption = { id: string; name: string; batch: number | null; claimed: boolean; busy: boolean };

export function AddPlayerDialog({
  teamId, entrantId, competitionName, players, showBatch, full,
}: {
  teamId: string;
  entrantId: string;
  competitionName: string;
  players: LeaguePlayerOption[];
  showBatch: boolean;
  full?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [invite, setInvite] = useState<{ token: string; name: string } | null>(null);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    return players.filter((p) => !s || p.name.toLowerCase().includes(s) || String(p.batch ?? "").includes(s)).slice(0, 30);
  }, [q, players]);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setInvite(null);
          setSelected(null);
          setQ("");
        }
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" disabled={full}><UserPlus /> Add player</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a player</DialogTitle>
          <DialogDescription>{competitionName}</DialogDescription>
        </DialogHeader>

        {invite ? (
          <div className="grid gap-3">
            <Alert variant="success" title={`${invite.name} was added`}>Share this link so they can claim their profile, see the schedule and sign waivers. It only works for the email you entered.</Alert>
            <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-2">
              <code className="min-w-0 flex-1 truncate text-xs" data-testid="invite-link">/invite/{invite.token}</code>
              <CopyButton value={`/invite/${invite.token}`} />
            </div>
            <Button variant="outline" onClick={() => setInvite(null)}>Add another</Button>
          </div>
        ) : (
          <>
            <div role="tablist" className="inline-flex w-fit rounded-lg bg-muted p-1 text-sm">
              {(["existing", "new"] as const).map((m) => (
                <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
                  className={cn("h-8 rounded-md px-3 font-medium", mode === m ? "bg-card shadow-sm" : "text-muted-foreground")}>
                  {m === "existing" ? "Existing player" : "New player"}
                </button>
              ))}
            </div>

            {mode === "existing" ? (
              <ActionForm action={addExistingPlayer} className="grid gap-3" onSuccess={() => { setSelected(null); setQ(""); }}>
                <input type="hidden" name="team_id" value={teamId} />
                <input type="hidden" name="entrant_id" value={entrantId} />
                <input type="hidden" name="player_id" value={selected ?? ""} />
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input className="pl-9" placeholder={showBatch ? "Search by name or batch" : "Search league players by name"} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search players" />
                </div>
                <div className="max-h-60 overflow-y-auto rounded-lg border" role="listbox" aria-label="Players">
                  {matches.length ? matches.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      role="option"
                      aria-selected={selected === p.id}
                      disabled={p.busy}
                      onClick={() => setSelected(p.id)}
                      className={cn("flex w-full items-center gap-2 border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50", selected === p.id && "bg-accent/15")}
                    >
                      <span className="min-w-0 flex-1 truncate">{p.name}</span>
                      {showBatch && p.batch && <span className="text-xs text-muted-foreground">Batch {p.batch}</span>}
                      {p.busy && <span className="text-xs text-muted-foreground">already entered</span>}
                      {selected === p.id && <Check className="size-4" />}
                    </button>
                  )) : <p className="p-4 text-center text-sm text-muted-foreground">No players found. Create a new player instead.</p>}
                </div>
                <Field label="Jersey # (optional)" htmlFor="ex-jersey"><Input id="ex-jersey" name="jersey_number" maxLength={4} inputMode="numeric" className="w-28" /></Field>
                <SubmitButton disabled={!selected} pendingText="Adding…">Add to roster</SubmitButton>
              </ActionForm>
            ) : (
              <ActionForm
                action={createPlayer}
                className="grid gap-3"
                resetOnSuccess
                onSuccess={(d) => {
                  const data = d as { inviteToken?: string; playerName: string } | undefined;
                  if (data?.inviteToken) setInvite({ token: data.inviteToken, name: data.playerName });
                }}
              >
                <input type="hidden" name="team_id" value={teamId} />
                <input type="hidden" name="entrant_id" value={entrantId} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="First name" htmlFor="np-first"><Input id="np-first" name="first_name" required /></Field>
                  <Field label="Last name" htmlFor="np-last"><Input id="np-last" name="last_name" required /></Field>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Gender" htmlFor="np-gender">
                    <Select id="np-gender" name="gender" defaultValue="">
                      <option value="">—</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                    </Select>
                  </Field>
                  <Field label="Jersey #" htmlFor="np-jersey"><Input id="np-jersey" name="jersey_number" maxLength={4} inputMode="numeric" /></Field>
                  {showBatch && <Field label="Batch" htmlFor="np-batch"><Input id="np-batch" name="graduation_batch" type="number" min={1900} max={2100} /></Field>}
                </div>
                <Field label="Email" htmlFor="np-email" hint="Private — visible to you and league staff only"><Input id="np-email" name="email" type="email" /></Field>
                <label className="flex items-start gap-2 text-sm">
                  <Checkbox name="invite" defaultChecked className="mt-0.5" />
                  <span>Invite them to claim their account <span className="block text-xs text-muted-foreground">You&apos;ll get a link to share; they sign in with this email to see games and sign waivers.</span></span>
                </label>
                <SubmitButton pendingText="Creating…">Create &amp; add</SubmitButton>
              </ActionForm>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
