"use client";
import { useEffect, useRef } from "react";

/**
 * Marks items as read once they have been on screen for a moment. The current render keeps
 * the unread indicators so the user can still see what is new.
 */
export function MarkReadOnView({ ids, action, delayMs = 1500 }: { ids: string[]; action: (ids: string[]) => Promise<unknown>; delayMs?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const key = ids.join(",");
  useEffect(() => {
    if (!key) return;
    const el = ref.current?.parentElement;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const obs = new IntersectionObserver((entries) => {
      if (done) return;
      if (entries.some((e) => e.isIntersecting)) {
        timer = setTimeout(() => {
          done = true;
          void action(key.split(","));
        }, delayMs);
      } else if (timer) clearTimeout(timer);
    });
    obs.observe(el);
    return () => {
      obs.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [key, action, delayMs]);
  return <span ref={ref} hidden />;
}
