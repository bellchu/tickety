import { Undo2 } from "lucide-react";
import { organizationColor, organizationFields, type OrganizationKey } from "@/lib/organization-settings";
import type { Settings } from "@/lib/types";
import { IconButton } from "@/components/ui/Button";

interface OrganizationFieldsProps {
  values: Partial<Settings>;
  baseline: Partial<Settings>;
  errors: Partial<Record<OrganizationKey, string>>;
  onChange: (key: OrganizationKey, value: string) => void;
}

export function OrganizationFields({ values, baseline, errors, onChange }: OrganizationFieldsProps) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
      {organizationFields.map(({ key, label, placeholder }) => {
        const value = values[key] ?? "";
        const saved = baseline[key] ?? "";
        const error = errors[key];
        const color = key === "ORG_PRIMARY_COLOR" ? organizationColor(value) : undefined;
        const id = `settings-${key}`;
        return (
          <div key={key} className="min-w-0 space-y-1.5 sm:first:col-span-2">
            <label htmlFor={id} className="flex items-center gap-2 text-sm font-medium text-ink-600">
              {label}
              {color && (
                <span
                  aria-hidden="true"
                  className="size-5 rounded-md border border-black/20"
                  style={{ backgroundColor: color }}
                />
              )}
            </label>
            <div className="flex items-center gap-1">
              <input
                id={id}
                type="text"
                value={value}
                placeholder={placeholder}
                inputMode={key === "ORG_LOGO_URL" ? "url" : "text"}
                autoCapitalize={key === "ORG_NAME" ? "words" : "none"}
                spellCheck={false}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
                className="input-base min-h-11 flex-1 focus:scroll-mt-[calc(var(--settings-offset)+1.25rem)] focus:scroll-mb-44 min-[32rem]:focus:scroll-mb-28"
                onChange={(event) => {
                  if (value === saved) event.currentTarget.scrollIntoView({ block: "nearest" });
                  onChange(key, event.target.value);
                }}
              />
              {value !== saved && (
                <IconButton
                  size="lg"
                  aria-label={`Undo ${label} change`}
                  title={`Undo ${label} change`}
                  icon={<Undo2 className="size-4" aria-hidden="true" />}
                  onClick={() => {
                    document.getElementById(id)?.focus();
                    onChange(key, saved);
                  }}
                />
              )}
            </div>
            {error && <p id={`${id}-error`} className="text-xs font-medium leading-4 text-rust-600">{error}</p>}
          </div>
        );
      })}
    </div>
  );
}
