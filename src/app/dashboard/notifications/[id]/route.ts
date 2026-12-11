import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Opens a notification: marks it read, then follows its link (resolved to a real route). */
export async function GET(request: NextRequest, ctx: RouteContext<"/dashboard/notifications/[id]">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const to = (path: string) => new URL(path, request.nextUrl.origin);
  const back = to("/dashboard/notifications");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.redirect(back);
  const { data: n } = await supabase.from("notifications").select("id, link, read_at").eq("id", id).maybeSingle();
  if (!n) return NextResponse.redirect(back);
  if (!n.read_at) await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
  const target = resolveLink(n.link);
  return NextResponse.redirect(to(target ?? "/dashboard/notifications"));
}

function resolveLink(link: string | null) {
  if (!link || !link.startsWith("/") || link.startsWith("//")) return null;
  // Announcement notifications carry "/announcements#<id>": show them in the dashboard feed.
  if (link.startsWith("/announcements")) return `/dashboard${link.includes("#") ? `#ann-${link.split("#")[1]}` : "#announcements"}`;
  return link;
}
