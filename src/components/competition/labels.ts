/** Client-safe copy of match status labels (src/lib/data/competition.ts is server-only). */
export const STATUS_LABELS_PUBLIC: Record<string, string> = {
  scheduled: "Scheduled",
  in_progress: "Live",
  completed: "Awaiting confirmation",
  finalized: "Final",
  postponed: "Postponed",
  cancelled: "Cancelled",
  forfeit: "Forfeit",
  bye: "Bye",
};
