import * as React from "react";

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

const HIDDEN = new Set(["organization_id", "league_id", "id", "created_at", "updated_at", "live_state"]);

function fmt(v: Json | undefined): string {
  if (v === null || v === undefined) return "∅";
  if (typeof v === "string") return v.length > 80 ? `${v.slice(0, 80)}…` : v;
  if (typeof v === "object") {
    const s = JSON.stringify(v);
    return s.length > 120 ? `${s.slice(0, 120)}…` : s;
  }
  return String(v);
}

function isPairDiff(data: Record<string, Json>) {
  const vals = Object.values(data);
  return vals.length > 0 && vals.every((v) => Array.isArray(v) && v.length === 2);
}

/** Renders audit_log.data: update diffs ({col:[old,new]}), result corrections ({reason,before,after}), or row snapshots. */
export function AuditDiff({ action, data, resolve }: { action: string; data: Json; resolve?: (key: string, value: Json) => string | null }) {
  if (!data || typeof data !== "object" || Array.isArray(data) || !Object.keys(data).length) return <span className="text-xs text-muted-foreground">—</span>;
  const obj = data as Record<string, Json>;
  const show = (k: string, v: Json | undefined) => (v !== undefined && resolve ? resolve(k, v) ?? fmt(v) : fmt(v));

  if (obj.before && obj.after && typeof obj.before === "object" && typeof obj.after === "object") {
    const before = obj.before as Record<string, Json>;
    const after = obj.after as Record<string, Json>;
    const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
    return (
      <div className="grid gap-1 text-xs">
        {obj.reason ? <div><span className="text-muted-foreground">Reason:</span> <span className="font-medium">{fmt(obj.reason)}</span></div> : null}
        {keys.map((k) => (
          <div key={k} className="flex flex-wrap items-center gap-1">
            <span className="font-mono text-muted-foreground">{k}</span>
            <del className="rounded bg-destructive/10 px-1 text-destructive">{show(k, before[k])}</del>→
            <ins className="rounded bg-success/15 px-1 no-underline">{show(k, after[k])}</ins>
          </div>
        ))}
      </div>
    );
  }
  if (action === "update" && isPairDiff(obj)) {
    return (
      <div className="grid gap-1 text-xs">
        {Object.entries(obj).map(([k, v]) => {
          const [a, b] = v as [Json, Json];
          return (
            <div key={k} className="flex flex-wrap items-center gap-1">
              <span className="font-mono text-muted-foreground">{k}</span>
              <del className="rounded bg-destructive/10 px-1 text-destructive">{show(k, a)}</del>→
              <ins className="rounded bg-success/15 px-1 no-underline">{show(k, b)}</ins>
            </div>
          );
        })}
      </div>
    );
  }
  const entries = Object.entries(obj).filter(([k, v]) => !HIDDEN.has(k) && v !== null && v !== "" && !(Array.isArray(v) && !v.length));
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-muted-foreground">
        {entries.slice(0, 3).map(([k, v]) => `${k}: ${show(k, v)}`).join(" · ")}
        {entries.length > 3 ? ` (+${entries.length - 3})` : ""}
      </summary>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
        {entries.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="font-mono text-muted-foreground">{k}</dt>
            <dd className="break-all">{show(k, v)}</dd>
          </React.Fragment>
        ))}
      </dl>
    </details>
  );
}
