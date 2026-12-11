"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export type PortalNavItem = { href: string; label: string };

/** Sticky, horizontally scrollable league navigation with the active item underlined in brand colour. */
export function PortalNav({ items, base }: { items: PortalNavItem[]; base: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="League" className="sticky top-14 z-30 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-2 [scrollbar-width:none] sm:px-4">
        {items.map((it) => {
          const active = it.href === base ? pathname === base : pathname === it.href || pathname.startsWith(`${it.href}/`);
          return (
            <Link
              key={it.href}
              href={it.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative shrink-0 px-3 py-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground",
                active && "text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-brand",
              )}
            >
              {it.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
