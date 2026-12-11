import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, Gift, Handshake, MapPin, Trash2 } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";
import { Alert, Avatar, EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ActionButton } from "@/components/manage/content/action-ui";
import { AwardDialog, PlacementDialog, SponsorDialog, type SponsorValues } from "@/components/manage/content/sponsor-forms";
import { PLACEMENT_LABEL, TIER_LABEL } from "@/components/manage/content/labels";
import * as A from "./actions";

export const metadata: Metadata = { title: "Sponsors" };

export default async function SponsorsPage({ params, searchParams }: PageProps<"/manage/[slug]/sponsors">) {
  const { slug } = await params;
  const sp = await searchParams;
  const tab = sp.tab === "placements" || sp.tab === "awards" ? sp.tab : "sponsors";
  const { league, access } = await requireStaff(slug);

  if (!league.sponsorship_enabled) {
    return (
      <div>
        <PageHeader title="Sponsors" />
        <EmptyState
          icon={<Handshake />}
          title="Sponsorship is turned off"
          description="Turn it on to manage sponsors, show their logos on the league page, scoreboards and announcements, and attach sponsored awards and prizes. Nothing is shown publicly until you add active sponsors."
          action={
            access.isAdmin ? (
              <ActionButton action={A.enableSponsorship.bind(null, slug)} confirm={{ title: "Enable sponsorship?", description: "Sponsor management appears in the console; active sponsors become visible on public pages. You can turn it off again in league settings.", confirmLabel: "Enable" }}>
                Enable sponsorship
              </ActionButton>
            ) : (
              <p className="text-sm text-muted-foreground">Ask a league admin to enable sponsorship in league settings.</p>
            )
          }
        />
      </div>
    );
  }

  const supabase = await createClient();
  const tz = league.timezone;
  const [{ data: sponsors }, { data: placements }, { data: awards }, { data: comps }, { data: matches }] = await Promise.all([
    supabase.from("sponsors").select("*").eq("league_id", league.id).order("sort_order").order("name"),
    supabase.from("sponsor_placements").select("*").eq("league_id", league.id).order("created_at"),
    supabase.from("awards").select("*").eq("league_id", league.id).order("sort_order").order("created_at"),
    supabase.from("competitions").select("id, name").eq("league_id", league.id).order("created_at"),
    supabase
      .from("matches")
      .select("id, competition_id, scheduled_at, round, match_number, label, e1:entrants!matches_entrant1_id_fkey(name), e2:entrants!matches_entrant2_id_fkey(name)")
      .eq("league_id", league.id)
      .not("status", "in", "(bye,cancelled)")
      .order("scheduled_at", { ascending: true, nullsFirst: false })
      .limit(500),
  ]);
  const sponsorName = new Map((sponsors ?? []).map((s) => [s.id, s.name]));
  const compName = new Map((comps ?? []).map((c) => [c.id, c.name]));
  const matchOptions = (matches ?? []).map((m) => ({
    id: m.id,
    competition_id: m.competition_id,
    label: `${(m.e1 as { name: string } | null)?.name ?? "TBD"} vs ${(m.e2 as { name: string } | null)?.name ?? "TBD"} · ${m.scheduled_at ? formatDateTime(m.scheduled_at, tz) : m.label || `R${m.round} M${m.match_number}`}`,
  }));
  const matchLabel = new Map(matchOptions.map((m) => [m.id, m.label]));
  const sponsorOpts = (sponsors ?? []).map((s) => ({ id: s.id, name: s.name }));
  const compOpts = comps ?? [];

  const tabs = [
    { key: "sponsors", label: `Sponsors (${sponsors?.length ?? 0})` },
    { key: "placements", label: `Placements (${placements?.length ?? 0})` },
    { key: "awards", label: `Awards & prizes (${awards?.length ?? 0})` },
  ];

  return (
    <div className="grid gap-6">
      <PageHeader
        className="mb-0"
        title="Sponsors"
        description="Partners, where they appear, and sponsored awards."
        actions={
          tab === "sponsors" ? <SponsorDialog leagueId={league.id} action={A.saveSponsor.bind(null, slug, null)} /> :
          tab === "placements" ? <PlacementDialog sponsors={sponsorOpts} competitions={compOpts} matches={matchOptions} action={A.savePlacement.bind(null, slug, null)} /> :
          <AwardDialog sponsors={sponsorOpts} competitions={compOpts} action={A.saveAward.bind(null, slug, null)} />
        }
      />
      <nav className="flex gap-1 overflow-x-auto rounded-lg bg-muted p-1 text-sm sm:w-fit">
        {tabs.map((t) => (
          <Link key={t.key} href={t.key === "sponsors" ? "?" : `?tab=${t.key}`} className={cn("whitespace-nowrap rounded-md px-3 py-1.5", tab === t.key ? "bg-card font-medium shadow-sm" : "text-muted-foreground")}>{t.label}</Link>
        ))}
      </nav>

      {tab === "sponsors" ? (
        sponsors?.length ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {sponsors.map((s) => {
              const links = (Array.isArray(s.social_links) ? s.social_links : []) as { label: string; url: string }[];
              return (
                <Card key={s.id} className={cn("p-4", !s.active && "opacity-60")}>
                  <div className="flex items-start gap-3">
                    <Avatar name={s.name} src={s.logo_url} size={48} className="rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold">{s.name}</span>
                        <Badge variant={s.tier === "title" || s.tier === "presenting" ? "brand" : "secondary"}>{TIER_LABEL[s.tier as keyof typeof TIER_LABEL] ?? s.tier}</Badge>
                        {!s.active ? <Badge variant="outline">inactive</Badge> : null}
                      </div>
                      {s.website_url ? <a href={s.website_url} target="_blank" rel="noreferrer" className="flex items-center gap-1 truncate text-xs text-primary hover:underline">{s.website_url.replace(/^https?:\/\//, "")} <ExternalLink className="size-3" /></a> : null}
                      {s.description ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{s.description}</p> : null}
                      {links.length ? <div className="mt-1 flex flex-wrap gap-2 text-xs">{links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="text-muted-foreground hover:underline">{l.label}</a>)}</div> : null}
                      <p className="mt-1 text-xs text-muted-foreground">Order {s.sort_order} · {(placements ?? []).filter((p) => p.sponsor_id === s.id).length} placements</p>
                    </div>
                    <div className="flex">
                      <SponsorDialog leagueId={league.id} values={s as unknown as SponsorValues} action={A.saveSponsor.bind(null, slug, s.id)} />
                      <ActionButton size="icon-sm" variant="ghost" aria-label={`Delete ${s.name}`} action={A.deleteSponsor.bind(null, slug, s.id)} confirm={{ title: `Delete ${s.name}?`, description: "Its placements are removed; awards and announcements keep their text but lose the sponsor link.", confirmLabel: "Delete", destructive: true }}><Trash2 /></ActionButton>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <EmptyState icon={<Handshake />} title="No sponsors yet" description="Add your partners, then choose where they appear." />
        )
      ) : tab === "placements" ? (
        <Card>
          <CardHeader>
            <CardTitle>Placements</CardTitle>
            <CardDescription>Where each sponsor is shown. Inactive sponsors are never shown publicly.</CardDescription>
          </CardHeader>
          <CardContent>
            {!sponsors?.length ? <Alert>Add a sponsor first.</Alert> : placements?.length ? (
              <ul className="grid gap-2">
                {placements.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <MapPin className="size-4 shrink-0 text-muted-foreground" />
                      <b>{sponsorName.get(p.sponsor_id)}</b>
                      <span>· {PLACEMENT_LABEL[p.placement as keyof typeof PLACEMENT_LABEL] ?? p.placement}</span>
                      {p.competition_id ? <span className="text-muted-foreground">· {compName.get(p.competition_id)}</span> : null}
                      {p.match_id ? <span className="truncate text-muted-foreground">· {matchLabel.get(p.match_id) ?? "match"}</span> : null}
                      {p.label ? <Badge variant="outline">{p.label}</Badge> : null}
                    </span>
                    <span className="flex">
                      <PlacementDialog values={p as never} sponsors={sponsorOpts} competitions={compOpts} matches={matchOptions} action={A.savePlacement.bind(null, slug, p.id)} />
                      <ActionButton size="icon-sm" variant="ghost" aria-label="Remove placement" action={A.deletePlacement.bind(null, slug, p.id)} confirm={{ title: "Remove this placement?", confirmLabel: "Remove", destructive: true }}><Trash2 /></ActionButton>
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">No placements yet.</p>}
          </CardContent>
        </Card>
      ) : awards?.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {awards.map((a) => (
            <Card key={a.id} className="flex items-start gap-3 p-4">
              <Gift className="mt-0.5 size-5 shrink-0 text-accent" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{a.title}</div>
                {a.prize ? <div className="text-sm">{a.prize}</div> : null}
                {a.description ? <p className="mt-1 text-sm text-muted-foreground">{a.description}</p> : null}
                <p className="mt-1 text-xs text-muted-foreground">
                  {a.competition_id ? compName.get(a.competition_id) : "Whole league"}
                  {a.sponsor_id ? ` · presented by ${sponsorName.get(a.sponsor_id) ?? "sponsor"}` : ""}
                </p>
              </div>
              <AwardDialog values={a} sponsors={sponsorOpts} competitions={compOpts} action={A.saveAward.bind(null, slug, a.id)} />
              <ActionButton size="icon-sm" variant="ghost" aria-label={`Delete ${a.title}`} action={A.deleteAward.bind(null, slug, a.id)} confirm={{ title: `Delete ${a.title}?`, confirmLabel: "Delete", destructive: true }}><Trash2 /></ActionButton>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState icon={<Gift />} title="No awards yet" description="Add MVP awards, champion prizes and other recognitions — optionally presented by a sponsor." />
      )}
    </div>
  );
}
