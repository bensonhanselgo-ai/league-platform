"use client";
import * as React from "react";
import { Check, Copy, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ActionResult } from "@/lib/utils";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type FormAction<T = any> = (formData: FormData) => Promise<ActionResult<T>>;
export type PlainAction<T = any> = () => Promise<ActionResult<T>>;

const PendingContext = React.createContext(false);

function report<T>(r: ActionResult<T>, successMessage?: string | false) {
  if (r.ok) {
    if (successMessage !== false) toast.success(r.message ?? successMessage ?? "Saved");
  } else {
    const first = r.fieldErrors ? Object.values(r.fieldErrors).flat()[0] : undefined;
    toast.error(first ? `${r.error}: ${first}` : r.error);
  }
}

/**
 * Form wired to a server action that returns ActionResult. Keeps the user's input on error
 * (unlike a bare `<form action>`, which React resets), toasts the result.
 */
export function ActionForm<T>({
  action,
  onSuccess,
  resetOnSuccess,
  successMessage,
  className,
  children,
  ...rest
}: {
  action: FormAction<T>;
  onSuccess?: (data: T | undefined, form: HTMLFormElement) => void;
  resetOnSuccess?: boolean;
  successMessage?: string | false;
  className?: string;
  children: React.ReactNode;
} & Omit<React.ComponentProps<"form">, "action" | "onSubmit">) {
  const [pending, start] = React.useTransition();
  return (
    <form
      {...rest}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        if (submitter?.name) fd.set(submitter.name, submitter.value);
        start(async () => {
          try {
            const r = await action(fd);
            report(r, successMessage);
            if (r.ok) {
              if (resetOnSuccess) form.reset();
              onSuccess?.(r.data, form);
            }
          } catch (err) {
            if (isRedirect(err)) throw err;
            toast.error("Something went wrong. Please try again.");
          }
        });
      }}
    >
      <PendingContext.Provider value={pending}>{children}</PendingContext.Provider>
    </form>
  );
}

function isRedirect(err: unknown) {
  return typeof err === "object" && err !== null && "digest" in err && String((err as { digest: unknown }).digest).startsWith("NEXT_");
}

export function useFormPending() {
  return React.useContext(PendingContext);
}

/** Submit button for <ActionForm>. */
export function FormSubmit({ children, pendingText, ...props }: ButtonProps & { pendingText?: string }) {
  const pending = useFormPending();
  return (
    <Button type="submit" disabled={pending || props.disabled} {...props}>
      {pending ? <Loader2 className="animate-spin" /> : null}
      {pending && pendingText ? pendingText : children}
    </Button>
  );
}

export type ConfirmSpec = { title: string; description?: React.ReactNode; confirmLabel?: string; destructive?: boolean };

/** Button that runs a (bound) server action, optionally behind a confirmation dialog. */
export function ActionButton<T>({
  action,
  confirm,
  successMessage,
  onSuccess,
  children,
  ...props
}: Omit<ButtonProps, "onClick" | "action"> & {
  action: PlainAction<T>;
  confirm?: ConfirmSpec;
  successMessage?: string | false;
  onSuccess?: (data: T | undefined) => void;
}) {
  const [pending, start] = React.useTransition();
  const [open, setOpen] = React.useState(false);
  const run = () =>
    start(async () => {
      try {
        const r = await action();
        report(r, successMessage);
        if (r.ok) {
          setOpen(false);
          onSuccess?.(r.data);
        }
      } catch (err) {
        if (isRedirect(err)) throw err;
        toast.error("Something went wrong. Please try again.");
      }
    });
  return (
    <>
      <Button type="button" disabled={pending || props.disabled} {...props} onClick={() => (confirm ? setOpen(true) : run())}>
        {pending && !confirm ? <Loader2 className="animate-spin" /> : null}
        {children}
      </Button>
      {confirm ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{confirm.title}</DialogTitle>
              {confirm.description ? <DialogDescription asChild><div>{confirm.description}</div></DialogDescription> : null}
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
              <Button variant={confirm.destructive ? "destructive" : "default"} onClick={run} disabled={pending}>
                {pending ? <Loader2 className="animate-spin" /> : null}
                {confirm.confirmLabel ?? "Confirm"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

/** Dialog containing a form; closes itself when the action succeeds. */
export function FormDialog<T>({
  trigger,
  title,
  description,
  action,
  children,
  submitLabel = "Save",
  successMessage,
  onSuccess,
  wide,
  open: openProp,
  onOpenChange,
}: {
  trigger?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action: FormAction<T>;
  children: React.ReactNode;
  submitLabel?: string;
  successMessage?: string | false;
  onSuccess?: (data: T | undefined) => void;
  wide?: boolean;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
}) {
  const [openState, setOpenState] = React.useState(false);
  const open = openProp ?? openState;
  const setOpen = onOpenChange ?? setOpenState;
  return (
    <>
      {trigger ? <span className="contents" onClick={() => setOpen(true)}>{trigger}</span> : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={wide ? "max-w-2xl" : undefined}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          <ActionForm
            action={action}
            successMessage={successMessage}
            className="grid gap-4"
            onSuccess={(d) => {
              setOpen(false);
              onSuccess?.(d);
            }}
          >
            {children}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <FormSubmit>{submitLabel}</FormSubmit>
            </DialogFooter>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Copies text (relative paths are made absolute with the current origin). */
export function CopyButton({ text, label = "Copy link", ...props }: Omit<ButtonProps, "onClick"> & { text: string; label?: string }) {
  const [done, setDone] = React.useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      {...props}
      onClick={async () => {
        const value = text.startsWith("/") ? `${window.location.origin}${text}` : text;
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          toast.success("Copied to clipboard");
          setTimeout(() => setDone(false), 1500);
        } catch {
          toast.message(value);
        }
      }}
    >
      {done ? <Check /> : <Copy />} {label}
    </Button>
  );
}

const noopSubscribe = () => () => {};

/** Read-only field showing an invite link with a copy button. */
export function InviteLinkBox({ path }: { path: string }) {
  const origin = React.useSyncExternalStore(noopSubscribe, () => window.location.origin, () => "");
  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted/40 p-2">
      <code className="min-w-0 flex-1 truncate text-xs">{origin}{path}</code>
      <CopyButton text={path} label="Copy" />
    </div>
  );
}

/** Client-side CSV export. */
export function CsvButton({ filename, rows, label = "Export CSV", ...props }: Omit<ButtonProps, "onClick"> & { filename: string; rows: (string | number | null | undefined)[][]; label?: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      {...props}
      onClick={() => {
        const csv = rows
          .map((r) => r.map((c) => {
            const s = c == null ? "" : String(c);
            return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
          }).join(","))
          .join("\n");
        const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      }}
    >
      <Download /> {label}
    </Button>
  );
}
