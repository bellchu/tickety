"use client";

import { useCallback, useId, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Plus } from "lucide-react";
import { Button, Dialog } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import { initialOption, nameLimit, optionColors, ticketOption, type ExistingOption, type OptionDraft, type OptionKind } from "@/lib/ticket-option";
import type { TicketPriorityConfig, TicketStatusConfig } from "@/lib/types";
import { cn } from "@/lib/utils";

type Option = TicketStatusConfig | TicketPriorityConfig;
type Payload = NonNullable<ReturnType<typeof ticketOption>["payload"]>;

export function useOptionCreation(kind: OptionKind) {
  const client = useQueryClient();
  const queryKey = [`${kind}-config`];
  const mutationKey = [...queryKey, "create"];
  const create = useMutation({
    mutationKey,
    mutationFn: (payload: Payload): Promise<Option> => "is_open" in payload
      ? api.createStatusConfig(payload)
      : api.createPriorityConfig(payload),
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });
  return {
    kind,
    error: create.error,
    reset: create.reset,
    busy: create.isPending,
    submit(payload: Payload, onSuccess: (option: Option) => void) {
      if (!client.isMutating({ mutationKey })) create.mutate(payload, { onSuccess });
    },
  };
}

type CreatorProps = {
  items: ExistingOption[];
  creation: ReturnType<typeof useOptionCreation>;
};

export function TicketOptionCreator({ items, creation }: CreatorProps) {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const { kind } = creation;
  return (
    <>
      <Button ref={trigger} variant="secondary" size="sm" className="scroll-mt-(--settings-offset) scroll-mb-36"
        leadingIcon={<Plus className="h-4 w-4" />} onClick={() => { setNotice(""); creation.reset(); setOpen(true); }}>
        Add {kind}
      </Button>
      {notice && <p role="status" className="text-sm font-medium text-moss-600 [overflow-wrap:anywhere]">{notice}</p>}
      {open && <OptionDialog items={items} creation={creation} returnFocusRef={trigger} onClose={option => {
        if (option) setNotice(`Created ${kind} ${option.label}.`);
        setOpen(false);
      }} />}
    </>
  );
}

function focusFailure(node: HTMLParagraphElement | null) {
  node?.focus();
}

function OptionDialog({ items, creation, returnFocusRef, onClose }: CreatorProps & {
  returnFocusRef: React.RefObject<HTMLButtonElement | null>;
  onClose: (option?: Option) => void;
}) {
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [changed, setChanged] = useState<Partial<OptionDraft>>({});
  const draft = { ...initialOption, ...changed };
  const { kind, busy, error } = creation;
  const { errors, payload } = ticketOption(kind, draft, items);
  const conflict = error instanceof APIError && error.status === 409;
  const focusName = useCallback((element: HTMLParagraphElement | null) => {
    if (element) nameRef.current?.focus();
  }, []);
  const edit = (change: Partial<OptionDraft>) => {
    setChanged({ ...changed, ...change });
    if (error && (!conflict || change.name !== undefined)) creation.reset();
  };
  function field(key: "name" | "label" | "slaHours" | "weight", title: string, hint: string, placeholder?: string) {
    const numeric = key === "slaHours" || key === "weight";
    const fieldId = id + "-" + key;
    const duplicate = key === "name" && conflict;
    const problem = duplicate ? "This value is already in use. Choose another." : key in changed && errors[key];
    return (
      <div className="min-w-0 space-y-1">
        <label className="text-sm font-medium text-ink-700" htmlFor={fieldId}>{title}</label>
        <input
          id={fieldId}
          ref={key === "name" ? nameRef : undefined}
          required={key !== "slaHours"}
          inputMode={numeric ? "numeric" : "text"}
          value={draft[key]}
          placeholder={placeholder}
          onChange={event => edit({ [key]: event.target.value })}
          aria-invalid={problem ? true : undefined}
          aria-describedby={fieldId + "-hint"}
          className="input-base min-h-11 scroll-mt-9 scroll-mb-20"
        />
        <p id={fieldId + "-hint"} ref={duplicate ? focusName : undefined}
          role={problem ? "alert" : undefined}
          className={cn("text-xs leading-4", problem ? "font-medium text-rust-600" : "text-ink-500")}>
          {problem || hint}
        </p>
      </div>
    );
  }
  return (
    <Dialog
      open
      title={`Add ticket ${kind}`}
      initialFocusRef={nameRef}
      returnFocusRef={returnFocusRef}
      dismissible={!busy}
      onOpenChange={show => { if (!show) onClose(); }}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={() => onClose()}>Cancel</Button>
          <Button type="submit" form={id} disabled={!payload || conflict} pending={busy} pendingLabel="Creating…">
            Create {kind}
          </Button>
        </>
      }
    >
      <form id={id} onSubmit={event => {
        event.preventDefault();
        if (payload && !conflict && !busy) creation.submit(payload, onClose);
      }}>
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {field("name", "Internal value", `Stored on tickets. Start with a letter or digit. Up to ${nameLimit[kind]} ASCII characters.`, kind === "status" ? "Awaiting_vendor" : "P5")}
            {field("label", "Display label", "Shown in ticket choices. Up to 100 characters.", kind === "status" ? "Waiting on vendor" : "Planning")}
          </div>
          {kind === "status" ? (
            <fieldset className="min-w-0">
              <legend className="mb-1.5 text-sm font-medium text-ink-700">Lifecycle behavior</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {([
                  ["open", "Open", "Counts in active queues"],
                  ["terminal", "Terminal", "Closed or resolved"],
                ] as const).map(([value, title, description]) => (
                  <label key={value} className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-linen-400 px-3 py-2 has-checked:border-ink-600 has-checked:bg-linen-200">
                    <input type="radio" name="status-lifecycle" value={value} checked={draft.lifecycle === value}
                      onChange={() => edit({ lifecycle: value })} className="size-4 shrink-0 accent-ink-700" />
                    <span>
                      <span className="block text-sm font-semibold text-ink-700">{title}</span>
                      <span className="block text-xs leading-5 text-ink-500">{description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {field("slaHours", "SLA hours (optional)", "1–8,760 hours. Leave blank to use the global SLA.")}
              {field("weight", "Queue weight", "1–1,000. Lower values rank as more urgent.")}
            </div>
          )}
          <fieldset className="min-w-0">
            <legend className="mb-1.5 text-sm font-medium text-ink-700">Color</legend>
            <div className="grid grid-cols-2 gap-2 xs:grid-cols-3">
              {optionColors.map(option => (
                <label key={option.value} className="relative flex min-h-11 items-center gap-2 px-2.5">
                  <input type="radio" name={kind + "-color"} value={option.value} aria-label={option.label}
                    checked={draft.color === option.value} onChange={() => edit({ color: option.value })}
                    onFocus={event => event.currentTarget.scrollIntoView({ block: "nearest" })}
                    className="absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-lg border border-linen-400 hover:bg-linen-200 checked:border-ink-600 checked:bg-linen-200 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]" />
                  <span aria-hidden="true" className={cn("pointer-events-none relative size-4 shrink-0 rounded-full", option.className)} />
                  <span className="pointer-events-none relative text-xs font-semibold text-ink-700">{option.label}</span>
                  {draft.color === option.value && <Check aria-hidden="true" className="pointer-events-none relative ml-auto size-4 text-ink-700" />}
                </label>
              ))}
            </div>
          </fieldset>
        </fieldset>
        {(errors.order || (error && !conflict)) && (
          <p ref={error ? focusFailure : undefined} tabIndex={-1} role="alert" className="mt-3 rounded-lg bg-[var(--color-danger-soft)] p-3 text-sm text-semantic-danger">
            {errors.order || `Couldn’t confirm the new ${kind}. Check your connection and try again.`}
          </p>
        )}
      </form>
    </Dialog>
  );
}
