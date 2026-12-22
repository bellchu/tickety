import { Undo2 } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import type { EmailField } from "@/lib/email-settings";
import type { Settings } from "@/lib/types";

interface EmailFieldsProps {
  fields: readonly EmailField[];
  values: Partial<Settings>;
  baseline: Partial<Settings>;
  errors: Partial<Record<EmailField["key"], string>>;
  onChange: (key: EmailField["key"], value: string) => void;
}

function fieldHint(field: EmailField, saved: string, value: string) {
  if ("limit" in field) {
    const current = saved === value ? `Default ${field.fallback}` : `Was ${saved}`;
    return `1–${field.limit.toLocaleString("en-US")} · ${current}`;
  }
  if (field.key === "SENDGRID_REPLY_TO_EMAIL") {
    if (!value.trim() && saved) return "After saving, replies will go to the sender.";
    return "Optional. Leave blank to use the sender address.";
  }
  if (field.key === "SENDGRID_FROM_NAME") return "Shown in the recipient’s inbox.";
  return "Use an address verified in SendGrid.";
}

export function EmailFields({ fields, values, baseline, errors, onChange }: EmailFieldsProps) {
  return (
    <>
      {fields.map((field) => {
        const { key, label } = field;
        const saved = baseline[key] ?? ("fallback" in field ? field.fallback : "");
        const isName = key === "SENDGRID_FROM_NAME";
        const placeholder = "placeholder" in field ? field.placeholder : undefined;
        const value = values[key] ?? saved;
        const id = `settings-${key}`;
        const error = errors[key];
        return (
          <div key={key} className="min-w-0 space-y-1.5">
            <label htmlFor={id} className="block text-sm font-medium text-ink-600">{label}</label>
            <div className="flex items-center gap-2">
              <input
                id={id}
                type={"limit" in field || isName ? "text" : "email"}
                inputMode={"limit" in field ? "numeric" : undefined}
                autoCapitalize={isName ? "words" : "none"}
                spellCheck={false}
                placeholder={isName ? values.ORG_NAME || placeholder : placeholder}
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
                  title={saved ? `Restore ${saved}` : "Clear edit"}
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
                {fieldHint(field, saved, value)}
              </p>
            )}
          </div>
        );
      })}
    </>
  );
}
