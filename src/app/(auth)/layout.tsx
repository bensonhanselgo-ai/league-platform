import Link from "next/link";
import { Trophy } from "lucide-react";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-primary p-10 text-primary-foreground lg:flex lg:flex-col lg:justify-between">
        <Link href="/" className="flex items-center gap-2 font-display text-xl font-semibold"><Trophy className="size-5 text-accent" /> Courtside</Link>
        <div>
          <p className="font-display text-4xl leading-tight">Every league,<br />every sport,<br /><span className="text-accent">one scoreboard.</span></p>
          <p className="mt-4 max-w-md text-primary-foreground/70">Registration, fixtures, live scoring, standings, brackets and waivers for alumni, recreational, corporate and sponsored competitions.</p>
        </div>
        <p className="text-xs text-primary-foreground/50">Built for volunteer organizers and tournament operators alike.</p>
        <div className="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full border-[40px] border-accent/10" />
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </div>
  );
}
