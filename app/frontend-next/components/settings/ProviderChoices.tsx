import { useId } from "react";
import { cn } from "@/lib/utils";

interface ProviderChoice<T extends string> {
  value: T;
  label: string;
  description: string;
  disabled?: boolean;
}

interface ProviderChoicesProps<T extends string> {
  legend: string;
  options: readonly ProviderChoice<T>[];
  value: T;
  onChange: (value: T) => void;
}

export function ProviderChoices<T extends string>({ legend, options, value, onChange }: ProviderChoicesProps<T>) {
  const group = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium text-ink-600">{legend}</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((option) => {
          const id = `${group}-${option.value}`;
          const selected = value === option.value;
          return (
            <label
              key={option.value}
              className={cn(
                "flex min-h-16 min-w-0 items-center gap-3 rounded-lg border px-3 py-2",
                "has-focus-visible:ring-2 has-focus-visible:ring-[var(--focus-ring)] has-focus-visible:ring-offset-2",
                selected ? "border-clay-500 bg-clay-50 text-clay-700" : "border-linen-500 bg-linen-50 text-ink-600",
                option.disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-clay-500",
              )}
            >
              <input
                type="radio"
                name={group}
                value={option.value}
                checked={selected}
                disabled={option.disabled}
                aria-labelledby={id}
                aria-describedby={`${id}-description`}
                onChange={() => onChange(option.value)}
                className="h-4 w-4 shrink-0 accent-semantic-primary"
              />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <span id={id} className="block text-sm font-semibold">{option.label}</span>
                <span id={`${id}-description`} className="mt-0.5 block text-xs leading-4 text-ink-500">{option.description}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
