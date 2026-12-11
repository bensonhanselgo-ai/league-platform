"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { acceptInvitation } from "../actions";

export function AcceptInvitation({ token, label = "Accept invitation" }: { token: string; label?: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className="grid gap-3">
      {error && <Alert variant="error">{error}</Alert>}
      <Button
        size="lg"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await acceptInvitation(token);
            if (!r.ok) {
              setError(r.error);
              return;
            }
            router.push(r.data?.redirectTo ?? "/dashboard");
            router.refresh();
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" /> : <Check />} {label}
      </Button>
    </div>
  );
}
