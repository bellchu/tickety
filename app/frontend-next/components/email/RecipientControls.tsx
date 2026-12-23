import type { RefObject } from "react";
import { Check, UserRound, Users } from "lucide-react";
import { SearchField } from "@/components/ui/SearchField";
import { MAX_RECIPIENTS } from "@/lib/email-recipients";
import type { emailText } from "@/lib/email-text";
import type { EmailAudience } from "@/lib/types";
import { cn } from "@/lib/utils";

const audiences = [
  { value: "agents", label: "Agents", description: "Local and synced", icon: Users },
  { value: "users", label: "Users", description: "Synced requesters", icon: UserRound },
] as const;

interface RecipientControlsProps {
  audience: EmailAudience;
  onAudience: (audience: EmailAudience) => void;
  search: ReturnType<typeof emailText>;
  onSearch: (term: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}

export function RecipientControls({ audience, onAudience, search, onSearch, inputRef }: RecipientControlsProps) {
  return (
    <div className="border-b border-linen-400 p-4 sm:p-5">
      <h2 id="email-recipient-heading" className="text-sm font-semibold text-ink-700">Choose recipients</h2>
      <p id="email-audience-hint" className="mt-1 text-xs leading-5 text-ink-500">
        Select up to {MAX_RECIPIENTS} recipients. Switching groups clears your selection.
      </p>
      <div className="my-3 grid grid-cols-2 gap-2" role="group" aria-label="Recipient audience" aria-describedby="email-audience-hint">
        {audiences.map(({ value, label, description, icon: Icon }) => {
          const active = audience === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              onClick={() => onAudience(value)}
              className={cn(
                "flex min-h-16 min-w-0 flex-col justify-center gap-1 rounded-xl border px-2 py-2 text-left transition-colors sm:px-3",
                active ? "border-clay-500 bg-clay-50 text-clay-700" : "border-linen-400 bg-white text-ink-600 hover:bg-linen-100"
              )}
            >
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {label}
                {active && <Check className="ml-auto h-4 w-4 shrink-0" aria-hidden="true" />}
              </span>
              <span className="text-[11px] leading-4 text-ink-500">{description}</span>
            </button>
          );
        })}
      </div>
      <SearchField
        inputRef={inputRef}
        showLabel
        label={`Search ${audience}`}
        clearLabel="Clear recipient search"
        placeholder="Name, email, or title"
        value={search.raw}
        error={search.error}
        onChange={onSearch}
      />
    </div>
  );
}
