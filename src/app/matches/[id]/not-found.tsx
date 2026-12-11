import Link from "next/link";
import { SearchX } from "lucide-react";
import { SiteHeader } from "@/components/shell/site-header";
import { Button } from "@/components/ui/button";

export default function MatchNotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 py-20 text-center">
        <span className="mb-5 flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
          <SearchX className="size-7" />
        </span>
        <h1 className="font-display text-3xl font-semibold">Match not found</h1>
        <p className="mt-2 text-muted-foreground">This match doesn&apos;t exist or belongs to a league you can&apos;t view.</p>
        <Button asChild className="mt-6">
          <Link href="/leagues">Browse leagues</Link>
        </Button>
      </main>
    </>
  );
}
