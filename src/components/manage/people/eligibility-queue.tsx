"use client";
import * as React from "react";
import Link from "next/link";
import { CheckCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/input";
import { ActionButton } from "@/components/manage/content/action-ui";
import type { ActionResult } from "@/lib/utils";
import { EvidenceLink, ReviewButtons } from "./eligibility-review";
import { ELIG_STATUS_VARIANT } from "./meta";

export type QueueItem = {
  id: string;
  playerId: string;
  playerName: string;
  rule: string;
  requiresProof: boolean;
  status: "pending" | "approved" | "rejected";
  evidence: string;
  evidencePath: string | null;
  evidenceUrl: string | null;
  submitted: string;
  reviewed: string | null;
  note: string;
};

export function EligibilityQueue({
  slug,
  items,
  review,
  bulkApprove,
}: {
  slug: string;
  items: QueueItem[];
  review: (id: string, status: "approved" | "rejected" | "pending", fd?: FormData) => Promise<ActionResult>;
  bulkApprove: (ids: string[]) => Promise<ActionResult<{ count: number }>>;
}) {
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const pendingIds = items.filter((i) => i.status === "pending").map((i) => i.id);
  const allSelected = pendingIds.length > 0 && pendingIds.every((id) => sel.has(id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selected = Array.from(sel).filter((id) => pendingIds.includes(id));
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={allSelected} disabled={!pendingIds.length} onChange={() => setSel(allSelected ? new Set() : new Set(pendingIds))} />
          Select all pending ({pendingIds.length})
        </label>
        <ActionButton
          size="sm"
          disabled={!selected.length}
          action={() => bulkApprove(selected)}
          onSuccess={() => setSel(new Set())}
          confirm={{ title: `Approve ${selected.length} record${selected.length === 1 ? "" : "s"}?`, description: "Make sure you reviewed the evidence of every selected record.", confirmLabel: "Approve all" }}
        >
          <CheckCheck /> Approve selected ({selected.length})
        </ActionButton>
      </div>
      <ul className="grid gap-2">
        {items.map((i) => (
          <li key={i.id} className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-[auto_1fr_auto] sm:items-start">
            <div className="pt-0.5">
              {i.status === "pending" ? <Checkbox aria-label={`Select ${i.playerName}`} checked={sel.has(i.id)} onChange={() => toggle(i.id)} /> : <span className="inline-block size-4" />}
            </div>
            <div className="grid min-w-0 gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/manage/${slug}/players/${i.playerId}`} className="font-medium hover:underline">{i.playerName}</Link>
                <span className="text-sm text-muted-foreground">{i.rule}</span>
                <Badge variant={ELIG_STATUS_VARIANT[i.status]}>{i.status}</Badge>
                {i.requiresProof && !i.evidencePath && !i.evidence ? <Badge variant="outline">no evidence</Badge> : null}
              </div>
              {i.evidence ? <p className="whitespace-pre-wrap text-sm">{i.evidence}</p> : null}
              <EvidenceLink path={i.evidencePath} url={i.evidenceUrl} />
              <p className="text-xs text-muted-foreground">
                Submitted {i.submitted}
                {i.reviewed ? ` · reviewed ${i.reviewed}` : ""}
                {i.note ? ` · “${i.note}”` : ""}
              </p>
            </div>
            <ReviewButtons status={i.status} review={(s, fd) => review(i.id, s, fd)} />
          </li>
        ))}
      </ul>
    </div>
  );
}
