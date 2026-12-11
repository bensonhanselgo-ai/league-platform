import Link from "next/link";
import { Bell, LayoutDashboard, LogOut, Plus, Trophy, User } from "lucide-react";
import { getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/misc";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { signOut } from "@/app/(auth)/actions";

/** Global platform header (outside league-branded portals). */
export async function SiteHeader() {
  const user = await getUser();
  let unread = 0;
  if (user) {
    const supabase = await createClient();
    const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
    unread = count ?? 0;
  }
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
        <Link href="/" className="flex items-center gap-2 font-display text-lg font-semibold">
          <Trophy className="size-5 text-accent" /> Courtside
        </Link>
        <nav className="hidden items-center gap-1 text-sm sm:flex">
          <Link href="/leagues" className="rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">Leagues</Link>
          {user && <Link href="/dashboard" className="rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">My dashboard</Link>}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {user ? (
            <>
              <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
                <Link href="/leagues/new"><Plus /> New league</Link>
              </Button>
              <Button asChild variant="ghost" size="icon-sm" className="relative" aria-label={`Notifications (${unread} unread)`}>
                <Link href="/dashboard/notifications">
                  <Bell />
                  {unread > 0 && <span className="absolute -right-0.5 -top-0.5 flex size-4 items-center justify-center rounded-full bg-live text-[10px] font-bold text-white">{unread > 9 ? "9+" : unread}</span>}
                </Link>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Account menu">
                  <Avatar name={user.profile?.full_name || user.email} src={user.profile?.avatar_url} size={32} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>{user.profile?.full_name || user.email}</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild><Link href="/dashboard"><LayoutDashboard /> Dashboard</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link href="/dashboard/profile"><User /> Profile</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link href="/leagues/new"><Plus /> New league</Link></DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <form action={signOut}>
                    <button type="submit" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted [&_svg]:size-4"><LogOut /> Sign out</button>
                  </form>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm"><Link href="/login">Sign in</Link></Button>
              <Button asChild size="sm"><Link href="/signup">Get started</Link></Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
