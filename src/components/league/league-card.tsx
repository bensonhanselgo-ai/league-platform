import Link from "next/link";
import { MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { contrastText, initials } from "@/lib/utils";
import { SportIcon } from "./sport-icon";

export type LeagueCardData = {
  slug: string;
  name: string;
  description: string;
  category_label: string;
  logo_url: string | null;
  cover_url: string | null;
  primary_color: string;
  secondary_color: string;
  location: string;
  sports?: { sport_key: string; name: string }[] | null;
};

export function LeagueCard({ league, href }: { league: LeagueCardData; href?: string }) {
  return (
    <Link href={href ?? `/l/${league.slug}`} className="group overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-lg">
      <div
        className="relative h-28"
        style={{ background: league.cover_url ? `center/cover url(${league.cover_url})` : `linear-gradient(135deg, ${league.primary_color}, ${league.primary_color} 55%, ${league.secondary_color})` }}
      >
        <div className="absolute -bottom-6 left-4 flex size-14 items-center justify-center overflow-hidden rounded-xl border-4 border-card text-lg font-bold" style={{ background: league.primary_color, color: contrastText(league.primary_color) }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {league.logo_url ? <img src={league.logo_url} alt="" className="size-full object-cover" /> : initials(league.name)}
        </div>
      </div>
      <div className="p-4 pt-8">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold leading-tight group-hover:underline">{league.name}</h3>
          <Badge variant="outline">{league.category_label}</Badge>
        </div>
        {league.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{league.description}</p>}
        <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1">{league.location && <><MapPin className="size-3.5" /> {league.location}</>}</span>
          <span className="flex gap-1">{league.sports?.map((s) => <SportIcon key={s.name} sport={s.sport_key} className="size-4" title={s.name} />)}</span>
        </div>
      </div>
    </Link>
  );
}
