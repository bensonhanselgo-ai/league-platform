import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Globe, Lock, Megaphone, Paperclip, Pencil, Pin, Plus, Trash2 } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { ActionButton } from "@/components/manage/content/action-ui";
import { MarkdownLite } from "@/components/manage/content/markdown-lite";
import { SCOPE_LABEL } from "@/components/manage/content/labels";
import { deleteAnnouncement, setPinned, setPublished } from "./actions";

export const metadata: Metadata = { title: "Announcements" };

export default async function AnnouncementsPage({ params, searchParams }: PageProps<"/manage/[slug]/announcements">) {
  const { slug } = await params;
  const sp = await searchParams;
  const status = sp.status === "draft" || sp.status === "published" ? sp.status : "all";
  const scope = typeof sp.scope === "string" && sp.scope in SCOPE_LABEL ? (sp.scope as keyof typeof SCOPE_LABEL) : "";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const { league, sports } = await requireStaff(slug);
  const tz = league.timezone;
  const supabase = await createClient();
  let req = supabase
    .from("announcements")
    .select("*, sports(name), competitions(name), divisions(name), teams(name), sponsors(name)")
    .eq("league_id", league.id)
    .order("pinned", { ascending: false })
    .order("published_at", { ascending: false, nullsFirst: true })
    .order("created_at", { ascending: false })
    .limit(200);
  if (status === "draft") req = req.is("published_at", null);
  if (status === "published") req = req.not("published_at", "is", null);
  if (scope) req = req.eq("scope", scope);
  if (q) req = req.ilike("title", `%${q.replace(/[%_]/g, "")}%`);
  const { data: rows } = await req;

  const target = (a: NonNullable<typeof rows>[number]) => {
    const name = (x: unknown) => (x as { name: string } | null)?.name;
    switch (a.scope) {
      case "sport": return `Sport: ${name(a.sports) ?? "?"}`;
      case "competition": return `Competition: ${name(a.competitions) ?? "?"}`;
      case "division": return `Division: ${name(a.competitions) ?? "?"} · ${name(a.divisions) ?? "?"}`;
      case "team": return `Team: ${name(a.teams) ?? "?"}`;
      default: return SCOPE_LABEL[a.scope];
    }
  };

  return (
    <div>
      <PageHeader
        title="Announcements"
        description="News, reminders and event notices. Publishing notifies the selected audience."
        actions={<Button asChild><Link href={`/manage/${slug}/announcements/new`}><Plus /> New announcement</Link></Button>}
      />
      <form className="mb-4 grid gap-2 sm:flex sm:flex-wrap">
        <Input name="q" defaultValue={q} placeholder="Search titles" aria-label="Search titles" className="sm:max-w-xs" />
        <Select name="status" defaultValue={status} aria-label="Status" className="sm:w-36">
          <option value="all">All</option><option value="published">Published</option><option value="draft">Drafts</option>
        </Select>
        <Select name="scope" defaultValue={scope} aria-label="Audience" className="sm:w-44">
          <option value="">Any audience</option>
          {Object.entries(SCOPE_LABEL).filter(([k]) => k !== "sport" || sports.length > 1).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Button type="submit" variant="secondary">Filter</Button>
      </form>
      {!rows?.length ? (
        <EmptyState icon={<Megaphone />} title="No announcements" description={status !== "all" || scope || q ? "Nothing matches these filters." : "Share news, schedule changes and event details with your league."} />
      ) : (
        <div className="grid gap-3">
          {rows.map((a) => {
            const attachments = Array.isArray(a.attachments) ? a.attachments.length : 0;
            return (
              <Card key={a.id} className={cn("grid gap-3 p-4 sm:grid-cols-[1fr_auto]", !a.published_at && "border-dashed")}>
                <div className="flex min-w-0 gap-3">
                  {a.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={a.image_url} alt="" className="hidden size-16 shrink-0 rounded-md object-cover sm:block" />
                  ) : null}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {a.pinned ? <Pin className="size-4 text-accent" aria-label="Pinned" /> : null}
                      <Link href={`/manage/${slug}/announcements/${a.id}`} className="font-semibold hover:underline">{a.title}</Link>
                      {a.published_at ? <Badge variant="success">Published</Badge> : <Badge variant="outline">Draft</Badge>}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{target(a)}</span>
                      <span className="flex items-center gap-1">{a.is_public ? <><Globe className="size-3" /> Public</> : <><Lock className="size-3" /> Members only</>}</span>
                      {a.published_at ? <span>{formatDateTime(a.published_at, tz)}</span> : <span>Created {formatDateTime(a.created_at, tz)}</span>}
                      {a.event_at ? <span className="flex items-center gap-1"><CalendarDays className="size-3" /> {formatDateTime(a.event_at, tz)}{a.event_location ? ` · ${a.event_location}` : ""}</span> : null}
                      {attachments ? <span className="flex items-center gap-1"><Paperclip className="size-3" /> {attachments}</span> : null}
                      {(a.sponsors as { name: string } | null)?.name ? <span>Sponsored by {(a.sponsors as { name: string }).name}</span> : null}
                    </div>
                    {a.body ? <div className="mt-2 line-clamp-3 text-muted-foreground"><MarkdownLite text={a.body} className="gap-1" /></div> : null}
                  </div>
                </div>
                <div className="flex flex-wrap items-start gap-1 sm:justify-end">
                  {a.published_at ? (
                    <ActionButton size="sm" variant="outline" action={setPublished.bind(null, slug, a.id, false)} confirm={{ title: "Unpublish this announcement?", description: "It disappears from the league page and members' feeds. Notifications already sent are not recalled.", confirmLabel: "Unpublish" }}>Unpublish</ActionButton>
                  ) : (
                    <ActionButton size="sm" action={setPublished.bind(null, slug, a.id, true)} confirm={{ title: "Publish now?", description: `Members in “${target(a)}” will be notified.`, confirmLabel: "Publish" }}><Megaphone /> Publish</ActionButton>
                  )}
                  <ActionButton size="icon-sm" variant="ghost" action={setPinned.bind(null, slug, a.id, !a.pinned)} aria-label={a.pinned ? "Unpin" : "Pin"} title={a.pinned ? "Unpin" : "Pin"}><Pin /></ActionButton>
                  <Button asChild size="icon-sm" variant="ghost" aria-label="Edit"><Link href={`/manage/${slug}/announcements/${a.id}`}><Pencil /></Link></Button>
                  <ActionButton size="icon-sm" variant="ghost" action={deleteAnnouncement.bind(null, slug, a.id)} aria-label="Delete" confirm={{ title: `Delete “${a.title}”?`, confirmLabel: "Delete", destructive: true }}><Trash2 /></ActionButton>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
