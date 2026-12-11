import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShieldAlert, Users } from "lucide-react";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadScoringContext } from "@/lib/services/scoring";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/misc";
import { ScoringConsole } from "@/components/scoring/scoring-console";
import { loadConsoleMatch, snapshotFromContext } from "./snapshot";

export const metadata: Metadata = { title: "Scorekeeper" };

function Blocked({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center p-4">
      <EmptyState
        icon={icon}
        title={title}
        description={description}
        action={
          <Button asChild size="lg">
            <Link href="/score">My scoring assignments</Link>
          </Button>
        }
      />
    </main>
  );
}

export default async function ScoreMatchPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  if (!z.uuid().safeParse(matchId).success) notFound();
  const user = await requireUser(`/score/${matchId}`);
  const supabase = await createClient();

  // RLS: a match the user may not see does not exist for them.
  const ctx = await loadScoringContext(supabase, matchId);
  if (!ctx) notFound();

  const [canScore, canFinalize, isStaff] = await Promise.all([
    supabase.rpc("can_score_match", { p_match: matchId }),
    supabase.rpc("can_finalize_match", { p_match: matchId }),
    supabase.rpc("is_league_staff", { p_league: ctx.match.league_id, p_sport: ctx.match.sport_id }),
  ]);

  if (!canScore.data) {
    return (
      <Blocked
        icon={<ShieldAlert />}
        title="You're not assigned to this match"
        description="Only league scorekeepers, referees, organizers or officials assigned to this match can score it. Ask the organizer to assign you."
      />
    );
  }

  const match = await loadConsoleMatch(supabase, ctx);
  if (!match) {
    return (
      <Blocked
        icon={<Users />}
        title="Participants not decided yet"
        description="Both sides must be known before the match can be scored (for example, waiting on an earlier bracket result)."
      />
    );
  }

  return (
    <ScoringConsole
      match={match}
      initial={snapshotFromContext(ctx)}
      permissions={{ userId: user.id, canScore: true, canFinalize: !!canFinalize.data, isStaff: !!isStaff.data }}
    />
  );
}
