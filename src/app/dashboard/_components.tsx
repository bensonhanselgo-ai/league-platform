"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import { acceptInvitation } from "@/app/invite/actions";
import { markAllNotificationsRead, markNotificationRead } from "./actions";

export function AcceptInviteButton({ token, ...props }: { token: string } & ButtonProps) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      size="sm"
      {...props}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await acceptInvitation(token);
          if (!r.ok) {
            toast.error(r.error);
            return;
          }
          toast.success(r.message ?? "Invitation accepted");
          router.push(r.data?.redirectTo ?? "/dashboard");
          router.refresh();
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <Check />} Accept
    </Button>
  );
}

export function MarkAllReadButton({ disabled }: { disabled?: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending || disabled}
      onClick={() =>
        start(async () => {
          const r = await markAllNotificationsRead();
          if (r.ok) toast.success(r.message ?? "Done");
          else toast.error(r.error);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <Check />} Mark all read
    </Button>
  );
}

export function MarkReadButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await markNotificationRead(id);
          if (!r.ok) toast.error(r.error);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <Check />} Mark read
    </Button>
  );
}
