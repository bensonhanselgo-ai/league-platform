"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { SPORT_PRESETS, type SportKey } from "@/lib/sports";
import type { ActionResult } from "@/lib/utils";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { SportIcon } from "@/components/league/sport-icon";
import { deleteCompetition, deleteSport, saveCompetition, saveSport } from "@/app/manage/[slug]/competitions/actions";
import { CompetitionFields } from "./competition-fields";
import { competitionSchema, defaultCompetition, defaultSportConfig, type CompetitionInput } from "./league-schema";
import type { EntrantTypeKey } from "./labels";
import { SportConfigForm } from "./sport-config-form";
import { cn } from "@/lib/utils";

/** Runs a server action and reports the result with a toast; refreshes the route on success. */
export function useActionRunner() {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const run = React.useCallback(
    (fn: () => Promise<ActionResult<unknown>>, opts?: { success?: string; onOk?: () => void }) =>
      new Promise<boolean>((resolve) => {
        start(async () => {
          try {
            const r = await fn();
            if (r.ok) {
              toast.success(r.message ?? opts?.success ?? "Saved");
              opts?.onOk?.();
              router.refresh();
              resolve(true);
            } else {
              toast.error(r.error);
              resolve(false);
            }
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Something went wrong");
            resolve(false);
          }
        });
      }),
    [router],
  );
  return { run, pending };
}

export function CompetitionDialog({
  slug,
  sportId,
  sportKey,
  sportName,
  competitionId,
  initial,
  entrantTypes,
  showBatches,
  lockStructure,
  trigger,
}: {
  slug: string;
  sportId: string;
  sportKey: SportKey;
  sportName: string;
  competitionId?: string;
  initial?: CompetitionInput;
  entrantTypes: EntrantTypeKey[];
  showBatches: boolean;
  lockStructure?: boolean;
  trigger?: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [value, setValue] = React.useState<CompetitionInput>(() => initial ?? defaultCompetition(sportKey, `${sportName} Open`));
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const { run, pending } = useActionRunner();

  function onOpenChange(o: boolean) {
    setOpen(o);
    if (o) {
      setValue(initial ?? defaultCompetition(sportKey, `${sportName} Open`));
      setErrors({});
    }
  }

  async function submit() {
    const r = competitionSchema.safeParse(value);
    if (!r.success) {
      const errs: Record<string, string> = {};
      for (const i of r.error.issues) errs[i.path.map(String).join(".")] ??= i.message;
      setErrors(errs);
      toast.error(Object.values(errs)[0]);
      return;
    }
    setErrors({});
    await run(() => saveCompetition(slug, sportId, competitionId ?? null, value), { onOk: () => setOpen(false) });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant={competitionId ? "outline" : "brand"}>
            {competitionId ? <Pencil /> : <Plus />} {competitionId ? "Edit" : "Add competition"}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{competitionId ? `Edit ${initial?.name ?? "competition"}` : `New ${sportName} competition`}</DialogTitle>
          <DialogDescription>Format, standings rules, rosters, dates and divisions.</DialogDescription>
        </DialogHeader>
        <CompetitionFields
          idPrefix={`cd-${competitionId ?? "new"}`}
          value={value}
          onChange={(p) => setValue((v) => ({ ...v, ...p }))}
          entrantTypes={entrantTypes}
          errors={errors}
          showBatches={showBatches}
          lockStructure={lockStructure}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : null} {competitionId ? "Save changes" : "Create competition"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SportDialog({
  slug,
  sport,
  existingKeys,
  trigger,
}: {
  slug: string;
  sport?: { id: string; key: SportKey; name: string; config: Record<string, unknown> };
  existingKeys: string[];
  trigger?: React.ReactNode;
}) {
  const available = SPORT_PRESETS.filter((p) => p.key === "custom" || !existingKeys.includes(p.key));
  const initialKey = sport?.key ?? available[0]?.key ?? "custom";
  const [open, setOpen] = React.useState(false);
  const [key, setKey] = React.useState<SportKey>(initialKey);
  const [name, setName] = React.useState(sport?.name ?? SPORT_PRESETS.find((p) => p.key === initialKey)?.name ?? "");
  const [config, setConfig] = React.useState<Record<string, unknown>>(sport?.config ?? defaultSportConfig(initialKey));
  const { run, pending } = useActionRunner();

  function choose(k: SportKey) {
    setKey(k);
    setName(k === "custom" ? "" : (SPORT_PRESETS.find((p) => p.key === k)?.name ?? ""));
    setConfig(defaultSportConfig(k));
  }
  function onOpenChange(o: boolean) {
    setOpen(o);
    if (o) {
      setKey(initialKey);
      setName(sport?.name ?? (initialKey === "custom" ? "" : (SPORT_PRESETS.find((p) => p.key === initialKey)?.name ?? "")));
      setConfig(sport?.config ?? defaultSportConfig(initialKey));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant={sport ? "ghost" : "outline"}>
            {sport ? <Pencil /> : <Plus />} {sport ? "Scoring rules" : "Add sport"}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{sport ? `${sport.name} scoring rules` : "Add a sport"}</DialogTitle>
          <DialogDescription>{sport ? "Changes apply to matches that haven't started yet." : "Each sport has its own competitions and scoring rules."}</DialogDescription>
        </DialogHeader>
        {!sport ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" role="radiogroup" aria-label="Sport">
            {available.map((p) => (
              <button
                key={p.key}
                type="button"
                role="radio"
                aria-checked={key === p.key}
                onClick={() => choose(p.key)}
                className={cn("flex flex-col items-center gap-1 rounded-lg border p-3 text-sm", key === p.key && "border-primary ring-1 ring-primary")}
              >
                <SportIcon sport={p.key} className="size-5" />
                {p.name}
              </button>
            ))}
          </div>
        ) : null}
        <Field label={key === "custom" ? "Sport name" : "Display name"} htmlFor="sport-name">
          <Input id="sport-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={key === "custom" ? "e.g. Futsal" : undefined} />
        </Field>
        <SportConfigForm key={key} sportKey={key} value={config} onChange={setConfig} idPrefix={`sd-${sport?.id ?? "new"}`} />
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={() => run(() => saveSport(slug, sport?.id ?? null, { key, name, config }), { onOk: () => setOpen(false) })} disabled={pending || name.trim().length < 2}>
            {pending ? <Loader2 className="animate-spin" /> : null} {sport ? "Save rules" : "Add sport"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Confirm-then-run button for destructive server actions. */
export function ConfirmActionButton({
  action,
  confirm,
  children,
  ...props
}: Omit<ButtonProps, "onClick" | "action"> & { action: () => Promise<ActionResult<unknown>>; confirm: string }) {
  const { run, pending } = useActionRunner();
  return (
    <Button
      {...props}
      disabled={pending || props.disabled}
      onClick={() => {
        if (window.confirm(confirm)) void run(action);
      }}
    >
      {pending ? <Loader2 className="animate-spin" /> : null}
      {children}
    </Button>
  );
}

export function DeleteCompetitionButton({ slug, id, name }: { slug: string; id: string; name: string }) {
  return (
    <ConfirmActionButton size="sm" variant="ghost" action={() => deleteCompetition(slug, id)} confirm={`Delete “${name}”? Entries, divisions and unplayed fixtures are removed.`}>
      <Trash2 /> Delete
    </ConfirmActionButton>
  );
}

export function DeleteSportButton({ slug, id, name }: { slug: string; id: string; name: string }) {
  return (
    <ConfirmActionButton size="sm" variant="ghost" action={() => deleteSport(slug, id)} confirm={`Remove ${name} from this league?`}>
      <Trash2 /> Remove sport
    </ConfirmActionButton>
  );
}
