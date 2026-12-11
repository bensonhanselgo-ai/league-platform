import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Bell, CalendarClock, ChevronRight, Megaphone } from "lucide-react";
import { SiteHeader } from "@/components/shell/site-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";
import { MarkAllReadButton, MarkReadButton } from "../_components";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({ searchParams }: PageProps<"/dashboard/notifications">) {
  await requireUser("/dashboard/notifications");
  const { filter } = await searchParams;
  const unreadOnly = filter === "unread";
  const supabase = await createClient();
  let q = supabase.from("notifications").select("id, title, body, link, kind, read_at, created_at, league:leagues(name, timezone)").order("created_at", { ascending: false }).limit(100);
  if (unreadOnly) q = q.is("read_at", null);
  const [{ data: items }, { count }] = await Promise.all([q, supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null)]);
  const unread = count ?? 0;
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <Link href="/dashboard" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Dashboard</Link>
        <PageHeader title="Notifications" description={unread ? `${unread} unread` : "You're all caught up"} actions={<MarkAllReadButton disabled={!unread} />} />
        <div className="mb-4 flex gap-2">
          <Button asChild size="sm" variant={unreadOnly ? "outline" : "default"}><Link href="/dashboard/notifications">All</Link></Button>
          <Button asChild size="sm" variant={unreadOnly ? "default" : "outline"}><Link href="/dashboard/notifications?filter=unread">Unread</Link></Button>
        </div>
        {items?.length ? (
          <Card className="divide-y">
            {items.map((n) => {
              const Icon = n.kind === "schedule" ? CalendarClock : n.kind === "announcement" ? Megaphone : Bell;
              return (
                <div key={n.id} className={cn("flex items-start gap-3 p-4", !n.read_at && "bg-accent/5")}>
                  <span className={cn("mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full", n.read_at ? "bg-muted text-muted-foreground" : "bg-accent/25")}>
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {!n.read_at && <span className="size-2 shrink-0 rounded-full bg-live" aria-label="Unread" />}
                      <span className={cn("text-sm", !n.read_at && "font-semibold")}>{n.title}</span>
                    </div>
                    {n.body && <p className="mt-0.5 text-sm text-muted-foreground">{n.body}</p>}
                    <p className="mt-1 text-xs text-muted-foreground">{n.league?.name ? `${n.league.name} · ` : ""}{formatDateTime(n.created_at, n.league?.timezone ?? undefined)}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
                    {!n.read_at && <MarkReadButton id={n.id} />}
                    {n.link && <Button asChild variant="outline" size="sm"><a href={`/dashboard/notifications/${n.id}`}>Open <ChevronRight /></a></Button>}
                  </div>
                </div>
              );
            })}
          </Card>
        ) : (
          <EmptyState icon={<Bell />} title={unreadOnly ? "No unread notifications" : "No notifications yet"} description="Schedule changes, announcements and results that involve you will show up here." />
        )}
      </main>
    </>
  );
}
