import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { BrandStyle } from "@/components/shell/brand-style";
import { SiteHeader } from "@/components/shell/site-header";
import { ConsoleNav, type ConsoleNavItem } from "@/components/manage/console-nav";

export async function generateMetadata({ params }: LayoutProps<"/manage/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: { template: `%s · Manage ${slug}`, default: `Manage ${slug}` } };
}

export default async function ManageLayout({ children, params }: LayoutProps<"/manage/[slug]">) {
  const { slug } = await params;
  const { league, access, sports } = await requireStaff(slug);
  const supabase = await createClient();
  const [{ count: pendingEntrants }, { count: pendingElig }] = await Promise.all([
    supabase.from("entrants").select("id", { count: "exact", head: true }).eq("league_id", league.id).eq("status", "pending"),
    supabase.from("player_eligibility").select("id", { count: "exact", head: true }).eq("league_id", league.id).eq("status", "pending"),
  ]);

  const base = `/manage/${slug}`;
  const items: ConsoleNavItem[] = [
    { key: "overview", label: "Overview", href: base },
    { key: "competitions", label: "Competitions", href: `${base}/competitions`, badge: pendingEntrants ?? 0 },
    { key: "schedule", label: "Schedule", href: `${base}/schedule` },
    { key: "teams", label: "Teams", href: `${base}/teams` },
    { key: "players", label: "Players", href: `${base}/players` },
    { key: "eligibility", label: "Eligibility", href: `${base}/eligibility`, badge: pendingElig ?? 0 },
    { key: "venues", label: "Venues", href: `${base}/venues` },
    { key: "officials", label: "Officials", href: `${base}/officials` },
    { key: "documents", label: "Documents", href: `${base}/documents` },
    { key: "announcements", label: "Announcements", href: `${base}/announcements` },
    ...(league.sponsorship_enabled ? [{ key: "sponsors" as const, label: "Sponsors", href: `${base}/sponsors` }] : []),
    { key: "roles", label: "Roles & staff", href: `${base}/roles` },
    ...(access.isAdmin ? [{ key: "settings" as const, label: "Settings", href: `${base}/settings` }] : []),
    { key: "audit", label: "Audit log", href: `${base}/audit` },
  ];
  const scopeNote =
    access.staffSportIds === "all"
      ? undefined
      : `Organizer for ${sports.filter((s) => (access.staffSportIds as string[]).includes(s.id)).map((s) => s.name).join(", ") || "no sports yet"}`;

  return (
    <BrandStyle primary={league.primary_color} secondary={league.secondary_color}>
      <SiteHeader />
      <div className="flex flex-1 flex-col lg:flex-row">
        <ConsoleNav
          league={{ slug: league.slug, name: league.name, logoUrl: league.logo_url, status: league.status, categoryLabel: league.category_label }}
          items={items}
          scopeNote={scopeNote}
        />
        <div className="min-w-0 flex-1">
          {league.status === "draft" ? (
            <div className="border-b border-warning/40 bg-warning/10 px-4 py-2 text-sm lg:px-8">
              This league is a <strong>draft</strong> — only staff can see it.{" "}
              {access.isAdmin ? (
                <Link href={`${base}/settings`} className="font-medium underline underline-offset-2">
                  Publish it in Settings
                </Link>
              ) : null}
            </div>
          ) : league.status === "archived" ? (
            <div className="border-b bg-muted px-4 py-2 text-sm lg:px-8">This league is archived and read-only for players.</div>
          ) : null}
          <main className="mx-auto w-full max-w-6xl px-4 py-6 lg:px-8">{children}</main>
        </div>
      </div>
    </BrandStyle>
  );
}
