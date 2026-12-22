import { Button } from "@/components/ui/Button";
import type { UserOut } from "@/lib/types";

interface AgentActionsProps {
  user: UserOut;
  disabled: boolean;
  onLink: () => void;
  onEdit: () => void;
  onDeactivate: () => void;
}

export function AgentActions({ user, disabled, onLink, onEdit, onDeactivate }: AgentActionsProps) {
  const account = `${user.name} (${user.email || user.id})`;
  const control = "min-h-11 flex-auto px-2 sm:min-h-11 xl:min-h-9 xl:flex-none";
  return (
    <div role="group" aria-label={`Actions for ${account}`} className="flex flex-wrap gap-1.5 xl:justify-end">
      <Button
        size="sm"
        variant="secondary"
        className={control}
        aria-label={`Link work identity for ${account}`}
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={onLink}
      >
        Identity
      </Button>
      <Button size="sm" variant="secondary" className={control} aria-label={`Edit ${account}`} aria-haspopup="dialog" onClick={onEdit}>
        Edit
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className={`${control} text-rust-600 hover:bg-rust-400/10 hover:text-rust-600`}
        aria-label={`Deactivate ${account}`}
        aria-haspopup="dialog"
        onClick={onDeactivate}
      >
        Deactivate
      </Button>
    </div>
  );
}
