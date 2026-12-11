import { Badge } from "@/components/ui/badge";
import { STATUS_LABELS_PUBLIC } from "./labels";
import { cn } from "@/lib/utils";

/** Match status pill; `in_progress` gets a pulsing LIVE badge. */
export function MatchStatusBadge({ status, className }: { status: string; className?: string }) {
  if (status === "in_progress") {
    return (
      <Badge variant="live" className={cn("gap-1.5 font-semibold uppercase tracking-wider", className)}>
        <span className="relative flex size-1.5">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-white opacity-75" />
          <span className="relative inline-flex size-1.5 rounded-full bg-white" />
        </span>
        Live
      </Badge>
    );
  }
  const variant =
    status === "finalized" ? "default" : status === "forfeit" ? "warning" : status === "cancelled" || status === "postponed" ? "destructive" : status === "completed" ? "success" : "outline";
  return (
    <Badge variant={variant} className={cn("uppercase tracking-wide", className)}>
      {STATUS_LABELS_PUBLIC[status] ?? status}
    </Badge>
  );
}
