"use client";
import * as React from "react";
import { GitMerge } from "lucide-react";
import { ActionButton } from "@/components/manage/content/action-ui";
import type { ActionResult } from "@/lib/utils";
import { PlayerPicker, type PickerOption } from "./player-picker";

/** Choose a duplicate player and merge it into the current (canonical) one. */
export function MergeForm({ canonicalName, options, action }: { canonicalName: string; options: PickerOption[]; action: (fd: FormData) => Promise<ActionResult> }) {
  const [dup, setDup] = React.useState("");
  const dupName = options.find((o) => o.id === dup)?.label;
  return (
    <div className="grid gap-3">
      <PlayerPicker name="duplicate_id" options={options} placeholder="Find the duplicate…" onChange={setDup} />
      <ActionButton
        variant="outline"
        disabled={!dup}
        action={() => {
          const fd = new FormData();
          fd.set("duplicate_id", dup);
          return action(fd);
        }}
        onSuccess={() => setDup("")}
        confirm={{
          title: `Merge ${dupName ?? "player"} into ${canonicalName}?`,
          description: (
            <div className="grid gap-2">
              <p>Rosters, eligibility records, signed documents, contact details and the linked account move to <b>{canonicalName}</b>. Then <b>{dupName}</b> is deleted.</p>
              <p>This cannot be undone. It is refused if both players are on rosters in the same competition.</p>
            </div>
          ),
          confirmLabel: "Merge players",
          destructive: true,
        }}
      >
        <GitMerge /> Merge into this player
      </ActionButton>
    </div>
  );
}
