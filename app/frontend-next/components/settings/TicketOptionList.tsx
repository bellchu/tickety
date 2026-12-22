"use client";

import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { Button, ConfirmDialog, IconButton } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import { configColorClass, type OptionKind } from "@/lib/ticket-option";
import type { TicketPriorityConfig, TicketStatusConfig } from "@/lib/types";
import { cn } from "@/lib/utils";
import { OptionDialog, type useOptionCreation } from "./TicketOptionCreator";

type Option = TicketStatusConfig | TicketPriorityConfig;

export function useOptionRemoval(kind: OptionKind) {
  const client = useQueryClient();
  const queryKey = [`${kind}-config`];
  const remove = kind === "status" ? api.deleteStatusConfig : api.deletePriorityConfig;
  return useMutation({
    mutationFn: async (item: Option) => {
      try {
        await remove(item.id);
      } catch (error) {
        if (error instanceof APIError && [401, 403].includes(error.status)) throw error;
        await client.invalidateQueries({ queryKey }, { throwOnError: true });
        const latest = client.getQueryData<Option[]>(queryKey);
        if (!latest || latest.some(row => row.id === item.id)) throw error;
        return "absent";
      }
      await client.invalidateQueries({ queryKey });
      return "removed";
    },
  });
}

function OptionDetails({ item }: { item: Option }) {
  if ("weight" in item) {
    return (
      <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs font-medium text-ink-500">
        <span className="rounded-full border border-linen-400 bg-linen-100 px-2 py-0.5">
          {item.sla_hours != null ? `${item.sla_hours}h SLA` : "Global SLA"}
        </span>
        <span className="rounded-full border border-linen-400 bg-linen-100 px-2 py-0.5">Queue weight {item.weight}</span>
      </div>
    );
  }
  const invalid = item.is_open && item.is_terminal;
  return (
    <span className={cn(
      "mt-1.5 inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold",
      invalid ? "border-rust-400/40 bg-[var(--color-danger-soft)] text-rust-600"
        : item.is_open ? "border-moss-500/30 bg-[var(--color-success-soft)] text-moss-600"
          : "border-linen-400 bg-linen-200 text-ink-500",
    )}>
      {invalid ? "Invalid lifecycle" : item.is_terminal ? "Terminal" : item.is_open ? "Open" : "Inactive"}
    </span>
  );
}

export function TicketOptionList({ items, creation, removal, emptyTitle, emptyDescription }: {
  emptyTitle: string;
  emptyDescription: string;
  items: Option[];
  creation: ReturnType<typeof useOptionCreation>;
  removal: ReturnType<typeof useOptionRemoval>;
}) {
  const { kind } = creation;
  const plural = kind === "status" ? "statuses" : "priorities";
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<Option | null>(null);
  const [notice, setNotice] = useState("");
  const addButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLButtonElement>(null);

  async function confirmRemoval() {
    if (!removing || removal.isPending) return;
    const current = items.find(item => item.id === removing.id);
    if (!current || current.name !== removing.name || current.label !== removing.label) {
      returnFocus.current = addButton.current;
      setNotice(`The ${kind} list changed. Review it before removing a choice.`);
    } else {
      const result = await removal.mutateAsync(removing);
      returnFocus.current = addButton.current;
      const identity = `${removing.label} (${removing.name})`;
      setNotice(result === "absent" ? `${identity} is no longer in the list.` : `Removed ${kind} ${identity}.`);
    }
    setRemoving(null);
  }

  return (
    <div className="space-y-3">
      <Button ref={addButton} variant="secondary" size="sm" className="scroll-mt-(--settings-offset) scroll-mb-36"
        leadingIcon={<Plus className="h-4 w-4" />} onClick={() => { setNotice(""); creation.reset(); setCreating(true); }}>
        Add {kind}
      </Button>
      {notice && <p role="status" className="text-sm font-medium text-ink-600 [overflow-wrap:anywhere]">{notice}</p>}
      {items.length ? (
        <ol className="max-h-[30rem] divide-y divide-linen-400 overflow-y-auto rounded-xl border border-linen-400" aria-label={`Configured ticket ${plural}`}>
          {items.map(item => (
            <li key={item.id} className="flex items-center gap-3 px-3 py-2.5">
              <span aria-hidden="true" className={cn("h-3 w-3 shrink-0 rounded-full", configColorClass(item.color))} />
              <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <p className="text-sm font-semibold text-ink-700">{item.label}</p>
                <p className="mt-0.5 font-mono text-xs text-ink-500">{item.name}</p>
                <OptionDetails item={item} />
              </div>
              <IconButton
                size="lg"
                icon={<Trash2 className="h-4 w-4" />}
                aria-label={`Remove ${kind} ${item.label} (${item.name})`}
                className="scroll-mt-(--settings-offset) scroll-mb-36 hover:text-rust-600"
                onClick={event => {
                  returnFocus.current = event.currentTarget;
                  setNotice("");
                  removal.reset();
                  setRemoving(item);
                }}
              />
            </li>
          ))}
        </ol>
      ) : (
        <div className="rounded-xl border border-dashed border-linen-400 bg-linen-50 px-4 py-6 text-center">
          <p className="text-sm font-semibold text-ink-700">{emptyTitle}</p>
          <p className="mt-1 text-xs leading-5 text-ink-500">{emptyDescription}</p>
        </div>
      )}
      {creating && <OptionDialog items={items} creation={creation} returnFocusRef={addButton} onClose={option => {
        if (option) setNotice(`Created ${kind} ${option.label}.`);
        setCreating(false);
      }} />}
      <ConfirmDialog
        open={Boolean(removing)}
        title={`Remove ticket ${kind}?`}
        description={
          <>
            <span className="my-3 block rounded-lg border border-linen-400 bg-linen-100 px-3 py-2">
              <strong className="block text-ink-700">{removing?.label}</strong>
              <span className="mt-1 block font-mono text-xs text-ink-600">{removing?.name}</span>
            </span>
            Remove this {kind} from future choices? Existing tickets keep their current value.
          </>
        }
        destructive
        confirmLabel={`Remove ${kind}`}
        returnFocusRef={returnFocus}
        onOpenChange={open => { if (!open) setRemoving(null); }}
        onConfirm={confirmRemoval}
        failureMessage={`Couldn’t remove this ${kind}. Try again or cancel to review the list.`}
      />
    </div>
  );
}
