import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, MailWarning, Trophy, Users } from "lucide-react";
import { SiteHeader } from "@/components/shell/site-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { getUser, ROLE_LABELS } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { contrastText, initials } from "@/lib/utils";
import { AcceptInvitation } from "./accept";

export const metadata: Metadata = { title: "Invitation" };

const ROLE_BLURB: Record<string, string> = {
  player: "Claim your player profile to see your games, sign waivers and track your stats.",
  team_captain: "Manage your team's roster, registrations and eligibility.",
  scorekeeper: "Keep live scores for matches in this league.",
  referee: "Officiate and confirm official results.",
  tournament_organizer: "Help run competitions, schedules and results.",
  league_admin: "Administer the league.",
};

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const user = await getUser();
  const next = `/invite/${token}`;

  const card = (children: React.ReactNode) => (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">{children}</div>
      </main>
    </>
  );

  if (!user) {
    return card(
      <div className="p-6 text-center sm:p-8">
        <Trophy className="mx-auto mb-3 size-9 text-accent" />
        <h1 className="font-display text-2xl font-semibold">You&apos;ve been invited</h1>
        <p className="mt-2 text-sm text-muted-foreground">Sign in — or create an account — with the email address this invitation was sent to. You&apos;ll come right back here to accept it.</p>
        <div className="mt-6 grid gap-2">
          <Button asChild size="lg"><Link href={`/signup?next=${encodeURIComponent(next)}`}>Create an account</Link></Button>
          <Button asChild size="lg" variant="outline"><Link href={`/login?next=${encodeURIComponent(next)}`}>I already have an account</Link></Button>
        </div>
      </div>,
    );
  }

  const supabase = await createClient();
  // RLS lets the invitee read an invitation addressed to their email.
  const { data: inv } = await supabase
    .from("invitations")
    .select("id, role, accepted_at, email, created_at, league:leagues(name, slug, logo_url, primary_color, secondary_color), team:teams(id, name), player:players(first_name, last_name, user_id)")
    .eq("token", token)
    .maybeSingle();

  if (!inv) {
    return card(
      <div className="p-6 sm:p-8">
        <MailWarning className="mb-3 size-9 text-warning" />
        <h1 className="font-display text-2xl font-semibold">We can&apos;t open this invitation</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          You&apos;re signed in as <strong className="text-foreground">{user.email}</strong>. This invitation was either sent to a different email address, has already been used, or the link is incomplete.
        </p>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Sign out and sign in with the address the invitation was sent to.</li>
          <li>Or ask your captain / organizer to re-send it to {user.email}.</li>
        </ul>
        <div className="mt-6 grid gap-2">
          <AcceptInvitation token={token} label="Try to accept anyway" />
          <Button asChild variant="outline"><Link href={`/login?next=${encodeURIComponent(next)}`}>Use a different account</Link></Button>
        </div>
      </div>,
    );
  }

  const league = inv.league;
  const emailMatches = inv.email.toLowerCase() === user.email.toLowerCase();
  const color = league?.primary_color ?? "#0f172a";

  return card(
    <>
      <div className="flex items-center gap-4 p-6" style={{ background: `linear-gradient(135deg, ${color}, ${color} 60%, ${league?.secondary_color ?? color})`, color: contrastText(color) }}>
        <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-white/30 bg-white/10 text-lg font-bold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {league?.logo_url ? <img src={league.logo_url} alt="" className="size-full object-cover" /> : initials(league?.name ?? "L")}
        </div>
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] opacity-75">Invitation</div>
          <div className="truncate font-display text-xl font-semibold">{league?.name ?? "League"}</div>
        </div>
      </div>
      <div className="grid gap-4 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default">{ROLE_LABELS[inv.role]}</Badge>
          {inv.team && <Badge variant="outline"><Users className="size-3" /> {inv.team.name}</Badge>}
        </div>
        <p className="text-sm text-muted-foreground">{ROLE_BLURB[inv.role]}</p>
        {inv.player && <p className="text-sm">You&apos;ll be linked to the player profile <strong>{inv.player.first_name} {inv.player.last_name}</strong>.</p>}
        {inv.accepted_at ? (
          <>
            <Alert variant="success"><span className="inline-flex items-center gap-1"><CheckCircle2 className="size-4" /> This invitation has already been accepted.</span></Alert>
            <Button asChild><Link href={inv.role === "team_captain" && inv.team ? `/team/${inv.team.id}` : "/dashboard"}>Continue</Link></Button>
          </>
        ) : emailMatches ? (
          <AcceptInvitation token={token} />
        ) : (
          <Alert variant="warning" title="Different email address">
            This invitation was sent to another address, but you&apos;re signed in as {user.email}. Sign in with the invited email to accept it.
          </Alert>
        )}
        <p className="text-center text-xs text-muted-foreground">Signed in as {user.email}</p>
      </div>
    </>,
  );
}
