"use client";
import * as React from "react";
import { Check, FileText, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { ActionButton, FormDialog } from "@/components/manage/content/action-ui";
import type { ActionResult } from "@/lib/utils";

type Review = (status: "approved" | "rejected" | "pending", fd?: FormData) => Promise<ActionResult>;

export function ReviewButtons({ status, review, compact }: { status: "pending" | "approved" | "rejected"; review: Review; compact?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {status !== "approved" ? (
        <FormDialog
          title="Approve eligibility"
          trigger={<Button size="sm" aria-label="Approve"><Check /> {compact ? "" : "Approve"}</Button>}
          action={(fd) => review("approved", fd)}
          submitLabel="Approve"
        >
          <Field label="Note (optional)" htmlFor="appr-note"><Textarea id="appr-note" name="review_note" maxLength={1000} placeholder="e.g. Verified against alumni registry" /></Field>
        </FormDialog>
      ) : null}
      {status !== "rejected" ? (
        <FormDialog
          title="Reject eligibility"
          description="The player and their captain will see this note."
          trigger={<Button size="sm" variant="outline" aria-label="Reject"><X /> {compact ? "" : "Reject"}</Button>}
          action={(fd) => review("rejected", fd)}
          submitLabel="Reject"
        >
          <Field label="Reason" htmlFor="rej-note"><Textarea id="rej-note" name="review_note" required maxLength={1000} placeholder="What is missing or wrong?" /></Field>
        </FormDialog>
      ) : null}
      {status !== "pending" ? (
        <ActionButton size="sm" variant="ghost" action={() => review("pending")} aria-label="Reset to pending" title="Reset to pending"><RotateCcw /></ActionButton>
      ) : null}
    </div>
  );
}

export function EvidenceLink({ url, path }: { url: string | null; path: string | null }) {
  if (!path) return null;
  if (!url) return <span className="text-xs text-muted-foreground">File unavailable</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
      <FileText className="size-3.5" /> View evidence file
    </a>
  );
}
