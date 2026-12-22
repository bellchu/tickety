import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

interface SenderStatusProps {
  edited: boolean;
  invalid: boolean;
}

export function SenderStatus({ edited, invalid }: SenderStatusProps) {
  const status = useQuery({
    queryKey: ["email-status"],
    queryFn: api.getEmailStatus,
    retry: false,
  });

  if (!edited && status.isError) {
    return (
      <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs text-ink-600">
        <span role="status">Status unavailable</span>
        <Button size="sm" variant="secondary" pending={status.isFetching} pendingLabel="Checking…" onClick={() => void status.refetch()}>
          Retry check
        </Button>
      </div>
    );
  }

  const configured = !edited && !status.isFetching && status.data?.configured;
  const label = invalid ? "Check sender details"
    : edited ? "Unsaved sender changes"
    : status.isFetching ? "Checking…"
    : configured ? "Configured"
    : "Setup incomplete";

  return (
    <span
      role="status"
      className={cn(
        "w-fit shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold",
        invalid ? "border-rust-600/30 bg-linen-50 text-rust-600"
          : configured ? "border-moss-500/30 bg-moss-500/10 text-moss-600"
          : "border-linen-400 bg-linen-50 text-ink-600"
      )}
    >
      {label}
    </span>
  );
}
