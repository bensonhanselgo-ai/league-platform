"use client";
import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Bottom sheet on phones, centred dialog on larger screens. Reachable with one thumb. */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "bottom-0 left-0 top-auto max-h-[88dvh] w-full max-w-none translate-x-0 translate-y-0 gap-3 rounded-b-none rounded-t-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]",
          "sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:p-6",
          className,
        )}
      >
        <DialogHeader className="pr-8">
          <DialogTitle className="text-base">{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : <DialogDescription className="sr-only">Scoring actions</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** Large touch button used across the scoring panels (≥ 48px). */
export function TapButton({
  className,
  tone = "default",
  size = "md",
  ...props
}: React.ComponentProps<"button"> & { tone?: "default" | "score" | "miss" | "foul" | "brand" | "ghost"; size?: "md" | "lg" | "xl" }) {
  const tones = {
    default: "bg-card border border-input text-foreground hover:bg-muted active:bg-muted",
    score: "bg-success text-white hover:bg-success/90 active:bg-success/80 border border-transparent",
    miss: "bg-muted text-foreground border border-input hover:bg-muted/70",
    foul: "bg-warning/25 text-foreground border border-warning/50 hover:bg-warning/35",
    brand: "bg-brand text-brand-fg hover:opacity-90 border border-transparent",
    ghost: "bg-transparent text-foreground border border-dashed border-input hover:bg-muted",
  }[tone];
  const sizes = { md: "min-h-12 px-3 text-sm", lg: "min-h-16 px-4 text-base", xl: "min-h-24 px-4 text-xl" }[size];
  return (
    <button
      type="button"
      className={cn(
        "inline-flex select-none items-center justify-center gap-1.5 rounded-xl font-semibold transition-colors touch-manipulation disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-5 [&_svg]:shrink-0",
        tones,
        sizes,
        className,
      )}
      {...props}
    />
  );
}

/** Segmented control (side switcher, kind pickers). */
export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode }[];
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-muted p-1", className)}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "min-h-12 truncate rounded-lg px-3 text-sm font-semibold text-muted-foreground transition-colors touch-manipulation",
            o.value === value && "bg-card text-foreground shadow-sm",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
