import { CheckCircle2, FileSignature, ShieldAlert, ShieldX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Shape returned by the `player_clearance` / `my_player_clearance` / `team_clearance` RPCs. */
export type Clearance = {
  cleared: boolean;
  eligibility: { rule_id: string; label: string; status: "missing" | "pending" | "rejected" | "approved" }[];
  documents: { template_id: string; title: string; version: number }[];
  waiversRequired: boolean;
};

export function parseClearance(raw: unknown): Clearance | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Clearance>;
  return {
    cleared: !!r.cleared,
    eligibility: Array.isArray(r.eligibility) ? r.eligibility : [],
    documents: Array.isArray(r.documents) ? r.documents : [],
    waiversRequired: r.waiversRequired !== false,
  };
}

/** Compact status badges: Cleared, or each outstanding item (Waiver needed / Pending eligibility / Eligibility rejected). */
export function ClearanceBadge({ clearance, className }: { clearance: Clearance | null; className?: string }) {
  if (!clearance) return <Badge variant="outline" className={className}>Unknown</Badge>;
  if (clearance.cleared) return <Badge variant="success" className={className}><CheckCircle2 className="size-3" /> Cleared</Badge>;
  const waiver = clearance.waiversRequired && clearance.documents.length > 0;
  const rejected = clearance.eligibility.some((e) => e.status === "rejected");
  const pending = clearance.eligibility.some((e) => e.status !== "rejected");
  return (
    <span className={cn("inline-flex flex-wrap gap-1", className)}>
      {waiver && <Badge variant="warning"><FileSignature className="size-3" /> Waiver needed</Badge>}
      {pending && <Badge variant="warning"><ShieldAlert className="size-3" /> Pending eligibility</Badge>}
      {rejected && <Badge variant="destructive"><ShieldX className="size-3" /> Eligibility rejected</Badge>}
    </span>
  );
}

export const ELIGIBILITY_STATUS_LABEL: Record<string, string> = {
  missing: "Not submitted",
  pending: "Under review",
  rejected: "Rejected",
  approved: "Approved",
};

export function EligibilityStatusBadge({ status }: { status: string }) {
  const variant = status === "approved" ? "success" : status === "rejected" ? "destructive" : status === "pending" ? "warning" : "outline";
  return <Badge variant={variant}>{ELIGIBILITY_STATUS_LABEL[status] ?? status}</Badge>;
}
