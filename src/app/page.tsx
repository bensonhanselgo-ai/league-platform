import Link from "next/link";
import { ArrowRight, CalendarDays, ClipboardCheck, Medal, PenLine, Radio, ShieldCheck, Trophy, Users } from "lucide-react";
import { SiteHeader } from "@/components/shell/site-header";
import { Button } from "@/components/ui/button";
import { LeagueCard } from "@/components/league/league-card";
import { createClient } from "@/lib/supabase/server";

const FEATURES = [
  { icon: Users, title: "Any kind of league", body: "Alumni, recreational, corporate, school, club, community, invitational or sponsored — one configurable platform." },
  { icon: Trophy, title: "Real tournament engine", body: "Round robin, single and double elimination, groups to playoffs. Byes, seeding and bracket progression handled for you." },
  { icon: Radio, title: "Live scorekeeping", body: "Mobile scoring consoles for basketball, volleyball, badminton, pickleball and custom sports, streamed live to fans." },
  { icon: Medal, title: "Standings & stats", body: "Sport-aware standings and tie-breakers, box scores and leaderboards from official results only." },
  { icon: CalendarDays, title: "Scheduling", body: "Venues, courts and auto-scheduling with conflict checks for teams, players in multiple sports, courts and officials." },
  { icon: PenLine, title: "Digital waivers", body: "Versioned documents with drawn or typed e-signatures and enforcement before players take the court." },
];

export default async function Home() {
  const supabase = await createClient();
  const { data: leagues } = await supabase
    .from("leagues")
    .select("id, slug, name, description, category_label, logo_url, cover_url, primary_color, secondary_color, location, sports(sport_key, name)")
    .eq("status", "published")
    .eq("visibility", "public")
    .order("published_at", { ascending: false })
    .limit(6);

  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <section className="relative overflow-hidden bg-primary text-primary-foreground">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:py-24 lg:grid-cols-[1.2fr_1fr] lg:items-center">
            <div>
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 px-3 py-1 text-xs uppercase tracking-[0.16em] text-primary-foreground/70">
                <ShieldCheck className="size-3.5 text-accent" /> League management platform
              </p>
              <h1 className="font-display text-4xl font-semibold leading-[1.05] sm:text-6xl">
                Run your league like the <span className="text-accent">pros</span> do.
              </h1>
              <p className="mt-5 max-w-xl text-lg text-primary-foreground/75">
                Set up a league in minutes, register teams and players, generate fixtures and brackets, score games live and publish a branded portal your community will love.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button asChild size="lg" variant="accent"><Link href="/leagues/new">Create a league <ArrowRight /></Link></Button>
                <Button asChild size="lg" variant="outline" className="border-white/25 bg-transparent text-primary-foreground hover:bg-white/10"><Link href="/leagues">Browse leagues</Link></Button>
              </div>
            </div>
            <div className="relative hidden lg:block" aria-hidden>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-5 shadow-2xl backdrop-blur">
                <div className="mb-3 flex items-center justify-between text-xs uppercase tracking-widest text-primary-foreground/60"><span>Basketball · Finals</span><span className="flex items-center gap-1 text-live"><span className="size-2 animate-pulse rounded-full bg-live" /> Live</span></div>
                {[["Batch 2009", "78", true], ["Batch 2012", "74", false]].map(([n, s, w]) => (
                  <div key={n as string} className="flex items-center justify-between border-b border-white/10 py-3 last:border-0">
                    <span className="font-medium">{n}</span>
                    <span className={`font-score text-4xl font-bold ${w ? "text-accent" : "text-primary-foreground/70"}`}>{s}</span>
                  </div>
                ))}
                <div className="mt-3 grid grid-cols-4 gap-2 text-center font-score text-sm text-primary-foreground/70">
                  {["Q1 20-18", "Q2 19-21", "Q3 22-17", "Q4 17-18"].map((q) => <div key={q} className="rounded bg-white/5 py-1">{q}</div>)}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-16">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-xl border bg-card p-6">
                <f.icon className="size-6 text-accent" />
                <h3 className="mt-3 font-semibold">{f.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        {leagues && leagues.length > 0 && (
          <section className="mx-auto max-w-7xl px-4 pb-20">
            <div className="mb-6 flex items-end justify-between">
              <h2 className="font-display text-2xl font-semibold">Leagues on Courtside</h2>
              <Link href="/leagues" className="text-sm font-medium underline-offset-4 hover:underline">View all</Link>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {leagues.map((l) => <LeagueCard key={l.id} league={l} />)}
            </div>
          </section>
        )}
        <section className="border-t bg-card">
          <div className="mx-auto flex max-w-7xl flex-col items-start gap-4 px-4 py-12 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3"><ClipboardCheck className="size-8 text-accent" /><p className="max-w-xl text-sm text-muted-foreground">Built for the volunteer alumni organizer and the sponsored tournament operator alike. No payment setup required.</p></div>
            <Button asChild><Link href="/leagues/new">Start your league</Link></Button>
          </div>
        </section>
      </main>
    </>
  );
}
