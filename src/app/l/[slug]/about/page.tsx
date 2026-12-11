import Link from "next/link";
import { Building2, Clock, MapPin, ScrollText, UserCheck } from "lucide-react";
import { getLeagueContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { SportIcon } from "@/components/league/sport-icon";
import { portalMetadata } from "@/components/portal/metadata";
import { leagueCompetitions } from "@/components/portal/queries";
import { PortalPage, SectionHeader } from "@/components/portal/ui";
import { ENTRANT_TYPE_LABELS, FORMAT_LABELS } from "@/lib/data/competition";

export async function generateMetadata({ params }: PageProps<"/l/[slug]/about">) {
  return portalMetadata(params, "About");
}

const hhmm = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  const d = new Date(Date.UTC(2000, 0, 1, h, m));
  return new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(d);
};

export default async function AboutPage({ params }: PageProps<"/l/[slug]/about">) {
  const { slug } = await params;
  const { league, sports } = await getLeagueContext(slug);
  const base = `/l/${league.slug}`;
  const supabase = await createClient();
  const [competitions, { data: venues }, { data: courts }, { data: rules }] = await Promise.all([
    leagueCompetitions(league.id),
    supabase.from("venues").select("id, name, address, notes").eq("league_id", league.id).order("name"),
    supabase.from("courts").select("id, name, venue_id, sport_ids, open_time, close_time").eq("league_id", league.id).order("name"),
    supabase.from("eligibility_rules").select("id, kind, label").eq("league_id", league.id).eq("enabled", true),
  ]);
  const sportName = new Map(sports.map((s) => [s.id, s]));

  return (
    <PortalPage title={`About ${league.name}`}>
      <div className="grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 content-start gap-10">
          {league.description && <p className="max-w-3xl text-lg leading-relaxed whitespace-pre-line text-foreground/80">{league.description}</p>}

          <section>
            <SectionHeader title="Competitions & rules" />
            {competitions.length === 0 ? (
              <p className="text-sm text-muted-foreground">Competitions will be announced soon.</p>
            ) : (
              <div className="grid gap-4">
                {competitions.map((c) => (
                  <article key={c.id} className="rounded-xl border bg-card p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link href={`${base}/competitions/${c.id}`} className="flex items-center gap-2 font-display text-lg font-semibold hover:underline">
                        <SportIcon sport={c.sport?.sport_key ?? "custom"} className="size-5 text-brand" /> {c.name}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        {FORMAT_LABELS[c.format]} · {ENTRANT_TYPE_LABELS[c.entrant_type]}
                      </span>
                    </div>
                    {c.rules_text ? (
                      <div className="mt-3 flex gap-2 text-sm whitespace-pre-line text-muted-foreground">
                        <ScrollText className="mt-0.5 size-4 shrink-0" />
                        <p>{c.rules_text}</p>
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-muted-foreground">Standard {c.sport?.name ?? ""} rules apply.</p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          <section>
            <SectionHeader title="Venues & courts" />
            {!venues?.length ? (
              <p className="text-sm text-muted-foreground">Venues will be announced soon.</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {venues.map((v) => (
                  <article key={v.id} className="rounded-xl border bg-card p-5">
                    <h3 className="flex items-center gap-2 font-semibold">
                      <Building2 className="size-4 text-brand" /> {v.name}
                    </h3>
                    {v.address && (
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${v.name} ${v.address}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:underline"
                      >
                        <MapPin className="mt-0.5 size-3.5 shrink-0" /> {v.address}
                      </a>
                    )}
                    {v.notes && <p className="mt-2 text-sm text-muted-foreground">{v.notes}</p>}
                    <ul className="mt-3 grid gap-1.5 border-t pt-3">
                      {(courts ?? [])
                        .filter((c) => c.venue_id === v.id)
                        .map((c) => (
                          <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
                            <span className="flex items-center gap-1.5 font-medium">
                              {c.name}
                              {c.sport_ids.map((sid) => sportName.get(sid)).filter(Boolean).map((s) => <SportIcon key={s!.id} sport={s!.sport_key} className="size-3.5 text-muted-foreground" title={s!.name} />)}
                            </span>
                            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                              <Clock className="size-3" /> {hhmm(c.open_time)} – {hhmm(c.close_time)}
                            </span>
                          </li>
                        ))}
                    </ul>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="grid content-start gap-4">
          <section className="rounded-xl border bg-card p-5">
            <h2 className="mb-3 font-semibold">Organizer</h2>
            <dl className="grid gap-2 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Organized by</dt>
                <dd className="font-medium">{league.organizer_name || league.name}</dd>
              </div>
              {league.location && (
                <div>
                  <dt className="text-xs text-muted-foreground">Location</dt>
                  <dd className="font-medium">{league.location}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-muted-foreground">Category</dt>
                <dd className="font-medium">{league.category_label}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Sports</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {sports.map((s) => (
                    <span key={s.id} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium">
                      <SportIcon sport={s.sport_key} className="size-3.5" /> {s.name}
                    </span>
                  ))}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Time zone</dt>
                <dd className="font-medium">{league.timezone}</dd>
              </div>
            </dl>
          </section>
          {(rules ?? []).length > 0 && (
            <section className="rounded-xl border bg-card p-5">
              <h2 className="mb-3 flex items-center gap-2 font-semibold">
                <UserCheck className="size-4 text-brand" /> Who can play
              </h2>
              <ul className="grid gap-1.5 text-sm">
                {(rules ?? []).map((r) => (
                  <li key={r.id} className="flex items-start gap-2">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" /> {r.label}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </PortalPage>
  );
}
