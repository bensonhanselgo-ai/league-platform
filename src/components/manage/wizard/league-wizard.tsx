"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, Loader2, RotateCcw, Rocket, Save } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { createLeagueAction } from "@/app/leagues/new/actions";
import { DEFAULT_SETTINGS, emptyEligibility, validateStep, WIZARD_STEPS, type FieldErrors, type WizardState } from "../league-schema";
import { defaultWaiverText } from "../waiver-template";
import { AdminStep, BusinessStep, CategoryStep, EligibilityStep, IdentityStep, SportsStep, StructureStep, SummaryStep } from "./wizard-steps";

export type CategoryPreset = {
  key: string;
  label: string;
  description: string;
  sort_order: number;
  defaults: {
    business_model?: WizardState["business"]["model"];
    eligibility?: string[];
    visibility?: WizardState["identity"]["visibility"];
    sponsorship?: boolean;
    settings?: Partial<WizardState["admin"]["settings"]>;
  };
};

const STORAGE_VERSION = 1;
const storageKey = (uid: string) => `league-wizard:v${STORAGE_VERSION}:${uid}`;

type Persisted = { state: WizardState; step: number; maxStep: number };

export function initialWizardState(): WizardState {
  const eligibility = emptyEligibility();
  eligibility.open.enabled = true;
  return {
    identity: { name: "", organizerName: "", description: "", logoUrl: "", coverUrl: "", primaryColor: "#0f172a", secondaryColor: "#c8a24a", location: "", visibility: "public" },
    category: { key: null, label: "" },
    business: { model: "free", sponsorshipEnabled: false },
    eligibility,
    sports: [],
    venues: [],
    admin: { settings: { ...DEFAULT_SETTINGS }, waiver: { enabled: true, title: "Liability Waiver & Data Privacy Consent", body: "" }, invites: [] },
  };
}

function readDraft(uid: string): Persisted | null {
  try {
    const raw = window.localStorage.getItem(storageKey(uid));
    if (!raw) return null;
    const p = JSON.parse(raw) as Persisted;
    if (!p?.state?.identity || !Array.isArray(p.state.sports)) return null;
    // forward-compatible merge with defaults
    const base = initialWizardState();
    return {
      step: Math.min(Math.max(0, p.step | 0), WIZARD_STEPS.length - 1),
      maxStep: Math.min(Math.max(0, p.maxStep | 0), WIZARD_STEPS.length - 1),
      state: {
        ...base,
        ...p.state,
        identity: { ...base.identity, ...p.state.identity },
        eligibility: { ...base.eligibility, ...p.state.eligibility },
        admin: { ...base.admin, ...p.state.admin, settings: { ...base.admin.settings, ...p.state.admin?.settings }, waiver: { ...base.admin.waiver, ...p.state.admin?.waiver } },
      },
    };
  } catch {
    return null;
  }
}

const subscribe = () => () => {};

/** Renders the wizard only on the client so the saved draft (localStorage) is the initial state. */
export function LeagueWizard(props: { userId: string; presets: CategoryPreset[] }) {
  const isClient = React.useSyncExternalStore(subscribe, () => true, () => false);
  if (!isClient)
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 size-5 animate-spin" /> Loading setup wizard…
      </div>
    );
  return <WizardInner {...props} draft={readDraft(props.userId)} />;
}

function WizardInner({ userId, presets, draft }: { userId: string; presets: CategoryPreset[]; draft: Persisted | null }) {
  const router = useRouter();
  const [state, setState] = React.useState<WizardState>(() => draft?.state ?? initialWizardState());
  const [step, setStep] = React.useState(draft?.step ?? 0);
  const [maxStep, setMaxStep] = React.useState(draft?.maxStep ?? 0);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [submitting, setSubmitting] = React.useState<null | "draft" | "publish">(null);
  const [restored] = React.useState(!!draft);
  const topRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify({ state, step, maxStep } satisfies Persisted));
    } catch {
      /* storage full or disabled: the wizard still works without persistence */
    }
  }, [state, step, maxStep, userId]);

  const update = React.useCallback(<K extends keyof WizardState>(key: K, value: WizardState[K] | ((prev: WizardState[K]) => WizardState[K])) => {
    setState((s) => ({ ...s, [key]: typeof value === "function" ? (value as (p: WizardState[K]) => WizardState[K])(s[key]) : value }));
  }, []);

  function goTo(target: number) {
    setErrors({});
    if (WIZARD_STEPS[target]?.key === "admin" && !state.admin.waiver.body.trim()) {
      setState((s) => ({ ...s, admin: { ...s.admin, waiver: { ...s.admin.waiver, body: defaultWaiverText(s.identity.name, s.identity.organizerName || s.identity.name) } } }));
    }
    setStep(target);
    setMaxStep((m) => Math.max(m, target));
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function next() {
    const errs = validateStep(step, state);
    if (Object.keys(errs).length) {
      setErrors(errs);
      toast.error(Object.values(errs)[0] ?? "Please fix the highlighted fields.");
      return;
    }
    goTo(step + 1);
  }

  function firstInvalidStep() {
    for (let i = 0; i < WIZARD_STEPS.length - 1; i++) if (Object.keys(validateStep(i, state)).length) return i;
    return -1;
  }

  async function submit(publish: boolean) {
    const bad = firstInvalidStep();
    if (bad >= 0) {
      setErrors(validateStep(bad, state));
      setStep(bad);
      toast.error(`Please complete “${WIZARD_STEPS[bad].title}” first.`);
      return;
    }
    setSubmitting(publish ? "publish" : "draft");
    try {
      const res = await createLeagueAction(state, publish);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      window.localStorage.removeItem(storageKey(userId));
      toast.success(publish ? "League published!" : "League saved as a draft.");
      if (res.data?.invitesFailed) toast.warning(`${res.data.invitesFailed} staff invitation(s) could not be saved. Add them under Roles.`);
      router.push(`/manage/${res.data!.slug}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create the league");
    } finally {
      setSubmitting(null);
    }
  }

  function startOver() {
    if (!window.confirm("Discard this draft and start over?")) return;
    window.localStorage.removeItem(storageKey(userId));
    setState(initialWizardState());
    setErrors({});
    setStep(0);
    setMaxStep(0);
  }

  const current = WIZARD_STEPS[step];
  const isSummary = current.key === "summary";
  const stepProps = { state, update, setState, errors };

  return (
    <div ref={topRef} className="scroll-mt-20">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">New league</div>
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Set up your league</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your progress is saved on this device automatically.</p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={startOver}>
          <RotateCcw /> Start over
        </Button>
      </div>

      {restored && step > 0 ? (
        <Alert className="mb-4" title="Welcome back">
          We restored the league you were setting up.
        </Alert>
      ) : null}

      {/* Mobile stepper */}
      <div className="mb-5 sm:hidden">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">
            Step {step + 1} of {WIZARD_STEPS.length}: {current.title}
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={1} aria-valuemax={WIZARD_STEPS.length} aria-valuenow={step + 1}>
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((step + 1) / WIZARD_STEPS.length) * 100}%` }} />
        </div>
        <div className="mt-2 flex gap-1 overflow-x-auto pb-1">
          {WIZARD_STEPS.map((s, i) => (
            <button
              key={s.key}
              type="button"
              disabled={i > maxStep}
              onClick={() => goTo(i)}
              className={cn("shrink-0 rounded-full border px-2.5 py-1 text-xs", i === step ? "border-primary bg-primary text-primary-foreground" : "bg-card disabled:opacity-40")}
            >
              {s.short}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 sm:grid-cols-[200px_1fr] lg:grid-cols-[220px_1fr]">
        {/* Desktop stepper */}
        <nav aria-label="Setup steps" className="hidden sm:block">
          <ol className="sticky top-20 grid gap-1">
            {WIZARD_STEPS.map((s, i) => {
              const done = i < step || (i <= maxStep && i !== step && Object.keys(validateStep(i, state)).length === 0);
              return (
                <li key={s.key}>
                  <button
                    type="button"
                    disabled={i > maxStep}
                    onClick={() => goTo(i)}
                    aria-current={i === step ? "step" : undefined}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                      i === step ? "bg-card font-semibold shadow-sm ring-1 ring-border" : "hover:bg-muted",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-score",
                        i === step && "border-primary bg-primary text-primary-foreground",
                        done && i !== step && "border-success bg-success text-white",
                      )}
                    >
                      {done && i !== step ? <Check className="size-3.5" /> : i + 1}
                    </span>
                    {s.title}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <section aria-labelledby="step-title" className="min-w-0">
          <div className="rounded-xl border bg-card p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6">
            <h2 id="step-title" className="mb-1 font-display text-xl font-semibold">
              {current.title}
            </h2>
            <div className="mt-4">
              {current.key === "identity" && <IdentityStep {...stepProps} userId={userId} />}
              {current.key === "category" && <CategoryStep {...stepProps} presets={presets} />}
              {current.key === "business" && <BusinessStep {...stepProps} />}
              {current.key === "eligibility" && <EligibilityStep {...stepProps} />}
              {current.key === "sports" && <SportsStep {...stepProps} />}
              {current.key === "structure" && <StructureStep {...stepProps} />}
              {current.key === "admin" && <AdminStep {...stepProps} />}
              {current.key === "summary" && <SummaryStep {...stepProps} presets={presets} onEdit={goTo} />}
            </div>
          </div>

          <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex items-center gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
            <Button type="button" variant="outline" onClick={() => goTo(step - 1)} disabled={step === 0 || !!submitting}>
              <ChevronLeft /> Back
            </Button>
            <div className="ml-auto flex gap-2">
              {isSummary ? (
                <>
                  <Button type="button" variant="outline" onClick={() => submit(false)} disabled={!!submitting}>
                    {submitting === "draft" ? <Loader2 className="animate-spin" /> : <Save />} Save as draft
                  </Button>
                  <Button type="button" onClick={() => submit(true)} disabled={!!submitting}>
                    {submitting === "publish" ? <Loader2 className="animate-spin" /> : <Rocket />} Publish
                  </Button>
                </>
              ) : (
                <Button type="button" onClick={next}>
                  Next <ChevronRight />
                </Button>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
