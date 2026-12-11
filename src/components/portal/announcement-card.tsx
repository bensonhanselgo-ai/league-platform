import { CalendarDays, MapPin, Paperclip, Pin } from "lucide-react";
import type { Json } from "@/lib/supabase/database.types";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { LogoTile } from "./ui";

export type AnnouncementData = {
  id: string;
  title: string;
  body: string;
  image_url: string | null;
  attachments: Json;
  event_at: string | null;
  event_location: string | null;
  pinned: boolean;
  published_at: string | null;
  scope: string;
  sport?: { name: string } | null;
  competition?: { name: string } | null;
};

export type AnnouncementSponsor = { name: string; logo_url: string | null; website_url: string | null } | null;

function attachmentsOf(raw: Json): { name: string; url: string }[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((a) => {
    if (!a || typeof a !== "object" || Array.isArray(a)) return [];
    const url = typeof a.url === "string" ? a.url : null;
    if (!url || !/^https?:\/\//i.test(url)) return [];
    return [{ url, name: typeof a.name === "string" && a.name ? a.name : url.split("/").pop() || "Attachment" }];
  });
}

export function AnnouncementCard({ a, tz, sponsor, compact, className }: { a: AnnouncementData; tz: string; sponsor?: AnnouncementSponsor; compact?: boolean; className?: string }) {
  const attachments = attachmentsOf(a.attachments);
  return (
    <article id={`a-${a.id}`} className={cn("overflow-hidden rounded-xl border bg-card", a.pinned && "border-brand/40", className)}>
      {a.image_url && !compact && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={a.image_url} alt="" className="aspect-[2.4/1] w-full object-cover" />
      )}
      <div className="p-4 sm:p-5">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {a.pinned && (
            <Badge variant="brand" className="gap-1">
              <Pin className="size-3" /> Pinned
            </Badge>
          )}
          {a.competition?.name ? <Badge variant="outline">{a.competition.name}</Badge> : a.sport?.name ? <Badge variant="outline">{a.sport.name}</Badge> : null}
          {a.published_at && <time dateTime={a.published_at}>{formatDate(a.published_at, tz)}</time>}
        </div>
        <h3 className={cn("font-display font-semibold leading-snug", compact ? "text-lg" : "text-xl")}>{a.title}</h3>
        {a.body && <p className={cn("mt-2 text-sm whitespace-pre-line text-muted-foreground", compact && "line-clamp-3")}>{a.body}</p>}
        {(a.event_at || a.event_location) && (
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-muted/60 px-3 py-2 text-sm">
            {a.event_at && (
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-4 text-brand" /> {formatDateTime(a.event_at, tz)}
              </span>
            )}
            {a.event_location && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-4 text-brand" /> {a.event_location}
              </span>
            )}
          </div>
        )}
        {!compact && attachments.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {attachments.map((f) => (
              <li key={f.url}>
                <a href={f.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-muted">
                  <Paperclip className="size-3.5" /> {f.name}
                </a>
              </li>
            ))}
          </ul>
        )}
        {sponsor && (
          <div className="mt-4 flex items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
            <span>Brought to you by</span>
            {sponsor.website_url ? (
              <a href={sponsor.website_url} target="_blank" rel="noopener noreferrer sponsored" className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:underline">
                <LogoTile name={sponsor.name} src={sponsor.logo_url} size={22} /> {sponsor.name}
              </a>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                <LogoTile name={sponsor.name} src={sponsor.logo_url} size={22} /> {sponsor.name}
              </span>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
