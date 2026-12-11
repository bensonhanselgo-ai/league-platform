import { cn } from "@/lib/utils";

/** Minimal line icons per sport (lucide style: 24px grid, 2px stroke, currentColor). */
const PATHS: Record<string, React.ReactNode> = {
  basketball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3v18M5.6 5.6c3 2.4 3 10.4 0 12.8M18.4 5.6c-3 2.4-3 10.4 0 12.8" />
    </>
  ),
  volleyball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 12a8 8 0 0 0-7.8-6.2M12 12c4.3-.2 7.6 2.5 8.6 5.4M12 12c-2.2 3.6-5.9 5-8.6 4.8M12 3c2.6 2.4 3.3 5.8 0 9" />
    </>
  ),
  badminton: (
    <>
      <path d="M8 21a3 3 0 0 1-3-3l1-3h6l1 3a3 3 0 0 1-3 3Z" />
      <path d="M7 15 5 4l4 2 3-3 3 3 4-2-2 11" />
      <path d="M9.5 6.5 10 15M14.5 6.5 14 15" />
    </>
  ),
  pickleball: (
    <>
      <rect x="4" y="3" width="10" height="13" rx="5" />
      <path d="M9 16v5" />
      <circle cx="18" cy="17" r="3" />
      <path d="M17 16h.01M19 18h.01" />
    </>
  ),
  custom: <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />,
};

export function SportIcon({ sport, className, title }: { sport: string; className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={cn("size-4", className)} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      {PATHS[sport] ?? PATHS.custom}
    </svg>
  );
}
