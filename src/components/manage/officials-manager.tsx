"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Gavel, Link2, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/misc";
import { assignOfficial, deleteOfficial, saveOfficial, unassignOfficial } from "@/app/manage/[slug]/officials/actions";
import { ConfirmActionButton, useActionRunner } from "./competition-dialogs";
import { OFFICIAL_KIND_LABEL } from "./labels";

type Kind = keyof typeof OFFICIAL_KIND_LABEL;
export type OfficialItem = { id: string; name: string; kind: Kind; linkedName: string | null; assignments: number };
export type OfficialMatch = {
  id: string;
  when: string;
  dayKey: string;
  title: string;
  competition: string;
  court: string;
  officials: { id: string; role: string }[];
  doubleBooked: string[];
};

export function OfficialsManager({ slug, officials, matches }: { slug: string; officials: OfficialItem[]; matches: OfficialMatch[] }) {
  const [form, setForm] = React.useState<{ id: string | null; name: string; kind: Kind; email: string } | null>(null);
  const [day, setDay] = React.useState("");
  const { run, pending } = useActionRunner();
  const router = useRouter();
  const name = new Map(officials.map((o) => [o.id, o]));
  const days = [...new Set(matches.map((m) => m.dayKey))];
  const shown = matches.filter((m) => !day || m.dayKey === day);

  return (
    <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
      <Card className="self-start">
        <CardHeader className="flex-row items-center gap-2">
          <CardTitle className="flex-1">Officials</CardTitle>
          <Button size="sm" variant="brand" onClick={() => setForm({ id: null, name: "", kind: "referee", email: "" })}>
            <Plus /> Add
          </Button>
        </CardHeader>
        <CardContent className="grid gap-2">
          {officials.length === 0 ? <EmptyState icon={<Gavel />} title="No officials yet" description="Add referees, umpires, line judges and scorekeepers." className="py-6" /> : null}
          {officials.map((o) => (
            <div key={o.id} className="flex items-center gap-2 rounded-lg border p-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{o.name}</div>
                <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                  <Badge variant="outline">{OFFICIAL_KIND_LABEL[o.kind]}</Badge>
                  {o.linkedName ? (
                    <span className="inline-flex items-center gap-0.5">
                      <Link2 className="size-3" /> {o.linkedName}
                    </span>
                  ) : null}
                  <span>· {o.assignments} upcoming</span>
                </div>
              </div>
              <Button size="icon-sm" variant="ghost" aria-label={`Edit ${o.name}`} onClick={() => setForm({ id: o.id, name: o.name, kind: o.kind, email: "" })}>
                <Pencil />
              </Button>
              <ConfirmActionButton size="icon-sm" variant="ghost" aria-label={`Delete ${o.name}`} action={() => deleteOfficial(slug, o.id)} confirm={`Remove ${o.name} and all their assignments?`}>
                <Trash2 />
              </ConfirmActionButton>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Match assignments</CardTitle>
          <CardDescription>Upcoming matches. Assigning someone already booked at an overlapping time shows a warning (it isn&apos;t blocked).</CardDescription>
          {days.length > 1 ? (
            <Select aria-label="Filter by day" className="mt-2 h-9 w-auto" value={day} onChange={(e) => setDay(e.target.value)}>
              <option value="">All days</option>
              {days.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          ) : null}
        </CardHeader>
        <CardContent className="grid gap-2">
          {shown.length === 0 ? <p className="text-sm text-muted-foreground">No upcoming scheduled matches.</p> : null}
          {shown.map((m) => {
            const free = officials.filter((o) => !m.officials.some((x) => x.id === o.id));
            return (
              <div key={m.id} className={`rounded-lg border p-3 ${m.doubleBooked.length ? "border-destructive/50 bg-destructive/5" : ""}`}>
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-score text-sm font-semibold">{m.when}</span>
                  <span className="font-medium">{m.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {m.competition}
                    {m.court ? ` · ${m.court}` : ""}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {m.officials.map((x) => (
                    <Badge key={x.id} variant={m.doubleBooked.includes(x.id) ? "destructive" : "secondary"} className="gap-1 py-1">
                      {m.doubleBooked.includes(x.id) ? <AlertTriangle className="size-3" /> : null}
                      {name.get(x.id)?.name ?? "?"} <span className="opacity-70">({x.role})</span>
                      <button type="button" aria-label={`Remove ${name.get(x.id)?.name}`} disabled={pending} onClick={() => run(() => unassignOfficial(slug, m.id, x.id))}>
                        <X className="size-3" />
                      </button>
                    </Badge>
                  ))}
                  {free.length ? (
                    <Select
                      aria-label="Assign official"
                      className="h-8 w-auto text-xs"
                      value=""
                      disabled={pending}
                      onChange={async (e) => {
                        const o = officials.find((x) => x.id === e.target.value);
                        if (!o) return;
                        const r = await assignOfficial(slug, m.id, o.id, o.kind);
                        if (!r.ok) return void toast.error(r.error);
                        if (r.data?.warnings.length) toast.warning(`${o.name} is double-booked`, { description: r.data.warnings.join("\n"), duration: 8000 });
                        else toast.success(`${o.name} assigned`);
                        router.refresh();
                      }}
                    >
                      <option value="">+ Assign official…</option>
                      {free.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} ({OFFICIAL_KIND_LABEL[o.kind]})
                        </option>
                      ))}
                    </Select>
                  ) : null}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.id ? "Edit official" : "Add official"}</DialogTitle>
            <DialogDescription>Link an account (by email) so the official sees their assignments on their dashboard.</DialogDescription>
          </DialogHeader>
          {form ? (
            <div className="grid gap-3">
              <Field label="Name" htmlFor="of-name">
                <Input id="of-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field label="Role" htmlFor="of-kind">
                <Select id="of-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Kind })}>
                  {(Object.keys(OFFICIAL_KIND_LABEL) as Kind[]).map((k) => (
                    <option key={k} value={k}>
                      {OFFICIAL_KIND_LABEL[k]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Account email (optional)" htmlFor="of-email" hint={form.id ? "Leave blank to keep the current link." : "Must belong to an existing account."}>
                <Input id="of-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value.trim() })} />
              </Field>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button disabled={pending || !form} onClick={() => form && run(() => saveOfficial(slug, form.id, { name: form.name, kind: form.kind, email: form.email }), { onOk: () => setForm(null) })}>
              {pending ? <Loader2 className="animate-spin" /> : null} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
