import { useQuery } from "@tanstack/react-query";
import { Undo2 } from "lucide-react";
import { Alert, Button, IconButton } from "@/components/ui";
import { api } from "@/lib/api";
import { priorityOverride, slaTargets, type SlaKey } from "@/lib/sla-targets";
import type { Settings } from "@/lib/types";

interface SlaTargetsProps {
  values: Partial<Settings>;
  baseline: Partial<Settings>;
  errors: Partial<Record<SlaKey, string>>;
  onChange: (key: SlaKey, value: string) => void;
}

export function SlaTargets({ values, baseline, errors, onChange }: SlaTargetsProps) {
  const priorities = useQuery({
    queryKey: ["priority-config"],
    queryFn: api.getPriorityConfig,
    retry: false,
  });

  async function retryOverrides() {
    const result = await priorities.refetch();
    if (result.isSuccess && document.activeElement === document.body) {
      document.getElementById(`settings-${slaTargets[0].key}`)?.focus();
    }
  }

  return (
    <>
      {priorities.isLoading && <p role="status" className="text-sm text-ink-500">Checking priority overrides…</p>}
      {priorities.isError && (
        <Alert variant="warning" title="Could not check priority overrides" action={
          <Button variant="secondary" size="sm" pending={priorities.isFetching} pendingLabel="Checking…" onClick={retryOverrides}>
            Retry check
          </Button>
        }>
          Workspace priorities may override these global targets.
        </Alert>
      )}
      <div className="grid min-w-0 gap-4 min-[30rem]:grid-cols-2 xl:grid-cols-4">
        {slaTargets.map(({ key, label, hours, priority }) => {
          const override = priorityOverride(priority, priorities.isSuccess ? priorities.data : undefined);
          const saved = baseline[key] ?? hours;
          const value = values[key] ?? saved;
          const id = `settings-${key}`;
          const error = errors[key];
          const description = error ? `${id}-error` : `${id}-hint`;
          return (
            <div key={key} className="min-w-0 space-y-1.5">
              <label htmlFor={id} className="block text-sm font-medium text-ink-600">
                {label}<span className="sr-only"> resolution hours</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={id}
                  type="text"
                  inputMode="numeric"
                  value={value}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={override ? `${description} ${id}-override` : description}
                  className="input-base min-h-11 min-w-0 flex-1 tabular-nums focus:scroll-mt-[calc(var(--settings-offset)+1.25rem)] focus:scroll-mb-44 min-[32rem]:focus:scroll-mb-28"
                  onChange={(event) => {
                    if (saved === value) event.currentTarget.scrollIntoView({ block: "nearest" });
                    onChange(key, event.target.value);
                  }}
                />
                <span aria-hidden="true" className="text-xs text-ink-500">hours</span>
                {saved !== value && (
                  <IconButton
                    size="lg"
                    aria-label={`Undo ${label} change`}
                    title={`Restore ${saved} hours`}
                    icon={<Undo2 className="size-4" aria-hidden="true" />}
                    onClick={() => {
                      document.getElementById(id)?.focus();
                      onChange(key, saved);
                    }}
                  />
                )}
              </div>
              {error ? (
                <p id={`${id}-error`} className="text-xs font-medium leading-4 text-rust-600">{error}</p>
              ) : (
                <p id={`${id}-hint`} className="text-xs leading-4 text-ink-500 [overflow-wrap:anywhere]">
                  {saved === value ? `Default · ${hours} hours` : `Was ${saved} hours`}
                </p>
              )}
              {override && (
                <p id={`${id}-override`} className="w-fit rounded-md bg-clay-50 px-2 py-1 text-xs font-semibold leading-4 text-ink-700">
                  {priority} uses {override} {override === 1 ? "hour" : "hours"} from Workspace
                </p>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
