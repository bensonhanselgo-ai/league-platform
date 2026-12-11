"use client";
import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/utils";

export type FormAction = (prev: ActionResult<unknown> | undefined, formData: FormData) => Promise<ActionResult<unknown>>;

/**
 * `<form>` bound to a server action returning ActionResult. Shows a toast on completion
 * and optionally resets itself on success. Children can use `SubmitButton`.
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess,
  successMessage,
  onSuccess,
  id,
}: {
  action: FormAction;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  successMessage?: string;
  onSuccess?: (data: unknown) => void;
  id?: string;
}) {
  // Toast from inside the action so the message survives when a successful submit re-renders
  // the page without this form (e.g. "create profile" turning into the profile summary).
  const [state, formAction] = useActionState<ActionResult<unknown> | undefined, FormData>(async (prev, fd) => {
    const r = await action(prev, fd);
    if (r.ok) {
      const msg = r.message ?? successMessage;
      if (msg) toast.success(msg);
    } else toast.error(r.error);
    return r;
  }, undefined);
  const ref = useRef<HTMLFormElement>(null);
  const onSuccessRef = useRef(onSuccess);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  });
  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      if (resetOnSuccess) ref.current?.reset();
      onSuccessRef.current?.(state.data);
    }
  }, [state, resetOnSuccess]);
  return (
    <form ref={ref} action={formAction} className={className} id={id}>
      {children}
      {state && !state.ok && (
        <p role="alert" className="sr-only">{state.error}</p>
      )}
    </form>
  );
}
