import { Undo2 } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { emailLimits, type EmailLimitKey } from "@/lib/email-settings";
import type { Settings } from "@/lib/types";

interface EmailLimitsProps {
  values: Partial<Settings>;
  baseline: Partial<Settings>;
  errors: Partial<Record<EmailLimitKey, string>>;
  onChange: (key: EmailLimitKey, value: string) => void;
}

export function EmailLimits({ values, baseline, errors, onChange }: EmailLimitsProps) {
  return (
    <fieldset className="grid min-w-0 gap-4 border-t border-linen-400 pt-4 md:grid-cols-2">
      <legend className="pr-3 text-sm font-semibold text-ink-700">Delivery limits</legend>
      {emailLimits.map(({ key, label, limit, fallback }) => {
        const saved = baseline[key] ?? fallback;
        const value = values[key] ?? saved;
        const id = `settings-${key}`;
        const error = errors[key];
        return (
          <div key={key} className="min-w-0 space-y-1.5">
            <label htmlFor={id} className="block text-sm font-medium text-ink-600">{label}</label>
            <div className="flex items-center gap-2">
              <input
                id={id}
                type="text"
                inputMode="numeric"
                value={value}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : `${id}-hint`}
                className="input-base min-h-11 min-w-0 flex-1 tabular-nums focus:scroll-mt-[calc(var(--settings-offset)+1.25rem)] focus:scroll-mb-44 min-[32rem]:focus:scroll-mb-28"
                onChange={(event) => {
                  if (value === saved) event.currentTarget.scrollIntoView({ block: "nearest" });
                  onChange(key, event.target.value);
                }}
              />
              {value !== saved && (
                <IconButton
                  size="lg"
                  aria-label={`Undo ${label} change`}
                  title={`Restore ${saved}`}
                  icon={<Undo2 className="size-4" />}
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
                1–{limit.toLocaleString("en-US")} · {saved === value ? `Default ${fallback}` : `Was ${saved}`}
              </p>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}
