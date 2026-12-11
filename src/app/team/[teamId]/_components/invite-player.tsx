"use client";
import { useState } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { SubmitButton } from "@/components/ui/submit-button";
import { ActionForm } from "@/components/dashboard/action-form";
import { CopyButton } from "@/components/dashboard/copy-button";
import { invitePlayer } from "../actions";

export function InvitePlayerDialog({ teamId, playerId, playerName, email }: { teamId: string; playerId: string; playerName: string; email?: string | null }) {
  const [token, setToken] = useState<string | null>(null);
  return (
    <Dialog onOpenChange={(o) => { if (!o) setToken(null); }}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" title="Invite to claim account"><Mail /> <span className="hidden sm:inline">Invite</span></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite {playerName}</DialogTitle>
          <DialogDescription>They&apos;ll claim this player profile by signing in with the email below.</DialogDescription>
        </DialogHeader>
        {token ? (
          <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-2">
            <code className="min-w-0 flex-1 truncate text-xs" data-testid="invite-link">/invite/{token}</code>
            <CopyButton value={`/invite/${token}`} />
          </div>
        ) : (
          <ActionForm action={invitePlayer} className="grid gap-3" onSuccess={(d) => setToken((d as { inviteToken: string }).inviteToken)}>
            <input type="hidden" name="team_id" value={teamId} />
            <input type="hidden" name="player_id" value={playerId} />
            <Field label="Email" htmlFor={`inv-${playerId}`}><Input id={`inv-${playerId}`} name="email" type="email" required defaultValue={email ?? ""} /></Field>
            <SubmitButton pendingText="Creating link…">Create invitation link</SubmitButton>
          </ActionForm>
        )}
      </DialogContent>
    </Dialog>
  );
}
