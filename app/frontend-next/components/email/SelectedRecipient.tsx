import { X } from "lucide-react";
import type { EmailRecipient } from "@/lib/types";

interface SelectedRecipientProps {
  recipient: EmailRecipient;
  onRemove: () => void;
}

export function SelectedRecipient({ recipient, onRemove }: SelectedRecipientProps) {
  const { id, email } = recipient;
  const name = recipient.name.trim();
  const showName = name !== "" && name.toLowerCase() !== email.toLowerCase();
  return (
    <button
      id={`remove-${id}`}
      type="button"
      onClick={onRemove}
      className="inline-flex min-h-10 max-w-full scroll-mt-20 items-center gap-2 rounded-lg border border-clay-400/30 bg-clay-50 px-2.5 py-1.5 text-left text-xs text-clay-700 enabled:hover:bg-clay-100"
    >
      <span className="sr-only">Remove </span>
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {showName && <><bdi className="block font-semibold">{name}</bdi>{" "}</>}
        <bdi dir="ltr" className="block text-ink-600">{email}</bdi>
      </span>
      <X className="h-4 w-4 shrink-0" aria-hidden="true" />
    </button>
  );
}
