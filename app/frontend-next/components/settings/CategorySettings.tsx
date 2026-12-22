"use client";

import { useCallback, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus, Trash2 } from "lucide-react";
import { Button, ConfirmDialog, Dialog, EmptyState, ErrorState, IconButton, Skeleton } from "@/components/ui";
import { api, APIError } from "@/lib/api";
import { categoryColors, categoryNameError, categoryNameLimit } from "@/lib/category-draft";
import { queryKeys } from "@/lib/query-keys";
import type { TicketCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

const queryKey = queryKeys.ticketCategories;

function categoryError(error: Error) {
  if (error instanceof APIError) {
    if (error.status === 403) return "Check your administrator access and try again.";
    if (error.status === 409) return "This category already exists. Choose another name.";
  }
  return "Couldn’t create the category. Check your connection and try again.";
}

function CreateCategory({ categories, onClose }: {
  categories: TicketCategory[];
  onClose: (created?: TicketCategory) => void;
}) {
  const client = useQueryClient();
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const focusNameOnError = useCallback((message: HTMLParagraphElement | null) => {
    if (message) nameRef.current?.focus();
  }, []);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState<(typeof categoryColors)[number]>(categoryColors[0]);
  const invalidName = categoryNameError(name, categories);
  const mutationKey = [...queryKey, "create"];
  const create = useMutation({
    mutationKey,
    mutationFn: () => api.createCategory(name.trim(), description.trim(), color.value),
    onSuccess: async created => {
      await client.invalidateQueries({ queryKey });
      onClose(created);
    },
  });
  const busy = create.isPending;
  const conflict = create.error instanceof APIError && create.error.status === 409;
  const nameProblem = Boolean(name && invalidName) || conflict;
  const feedback = create.error ? categoryError(create.error) : name && invalidName;

  return (
    <Dialog
      open
      title="Add ticket category"
      initialFocusRef={nameRef}
      dismissible={!busy}
      onOpenChange={open => { if (!open) onClose(); }}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={() => onClose()}>Cancel</Button>
          <Button type="submit" form={id} disabled={Boolean(invalidName) || conflict} pending={busy} pendingLabel="Creating…">
            Create category
          </Button>
        </>
      }
    >
      <form id={id} onSubmit={event => {
        event.preventDefault();
        if (!invalidName && !conflict && !client.isMutating({ mutationKey })) create.mutate();
      }}>
        <fieldset disabled={busy} className="min-w-0 space-y-3 sm:space-y-4">
          <div>
            <label htmlFor={id + "-name"} className="text-sm font-medium text-ink-600">Category name</label>
            <input
              id={id + "-name"}
              ref={nameRef}
              required
              value={name}
              aria-invalid={nameProblem}
              aria-describedby={id + "-hint"}
              onChange={event => { setName(event.target.value); create.reset(); }}
              className="input-base mt-1.5"
            />
            {!busy && feedback ? (
              <p
                id={id + "-hint"}
                role="alert"
                ref={create.isError ? focusNameOnError : undefined}
                className="mt-1 text-xs font-medium leading-5 text-rust-600"
              >
                {feedback}
              </p>
            ) : (
              <p id={id + "-hint"} className="mt-1 text-xs leading-5 text-ink-500">
                Up to {categoryNameLimit} characters for ticket filters.
              </p>
            )}
          </div>
          <label className="block text-sm font-medium text-ink-600">
            Description (optional)
            <input className="input-base mt-1.5" value={description} onChange={event => setDescription(event.target.value)} />
          </label>
          <fieldset className="min-w-0">
            <legend className="mb-1 text-sm font-medium text-ink-600">Color <span className="ml-1 font-normal">{color.label}</span></legend>
            <div className="grid grid-cols-4 gap-1 min-[26rem]:grid-cols-7">
              {categoryColors.map(option => (
                <label key={option.value} className="relative grid min-h-11 place-items-center">
                  <input
                    type="radio"
                    name="category-color"
                    aria-label={option.label}
                    value={option.value}
                    checked={color === option}
                    onChange={() => setColor(option)}
                    onFocus={event => event.currentTarget.scrollIntoView({ block: "nearest" })}
                    className="absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-lg border border-transparent hover:bg-linen-200 checked:border-ink-600 checked:bg-linen-200 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  />
                  <span aria-hidden="true" className={cn("pointer-events-none relative grid h-6 w-6 place-items-center rounded-full", option.swatch)}>
                    {color === option && <Check className="h-4 w-4 rounded-full bg-white text-ink-700" />}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </fieldset>
      </form>
    </Dialog>
  );
}

export function CategorySettings() {
  const client = useQueryClient();
  const query = useQuery({ queryKey, queryFn: api.getCategories, retry: false });
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<TicketCategory | null>(null);
  const [notice, setNotice] = useState("");
  const addButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLButtonElement>(null);
  const remove = useMutation({
    mutationFn: (category: TicketCategory) => api.deleteCategory(category.id),
    onSuccess: async (_, category) => {
      returnFocus.current = addButton.current;
      await client.invalidateQueries({ queryKey });
      setNotice(`Removed ${category.name} from category choices.`);
      setRemoving(null);
    },
  });

  if (query.isError) {
    return (
      <ErrorState
        density="compact"
        title="Ticket categories could not be loaded"
        actionLabel="Retry categories"
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  if (query.isPending) {
    return (
      <div role="status" className="space-y-2">
        <span className="sr-only">Loading ticket categories</span>
        {[1, 2, 3].map(i => <Skeleton key={i} className="h-14 w-full" />)}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <Button ref={addButton} variant="secondary" size="sm" leadingIcon={<Plus className="h-4 w-4" />}
        onClick={() => { setNotice(""); setCreating(true); }}>
        Add category
      </Button>
      {notice && <p role="status" className="text-sm font-medium text-moss-600 [overflow-wrap:anywhere]">{notice}</p>}
      {query.data.length === 0 ? (
        <EmptyState density="compact" title="No ticket categories configured" />
      ) : (
        <ul className="divide-y divide-linen-400 rounded-xl border border-linen-400">
          {query.data.map(category => (
            <li key={category.id} className="flex items-center gap-3 px-3 py-2">
              <span aria-hidden="true" className={cn("h-3 w-3 shrink-0 rounded-full", categoryColors.find(option => option.value === category.color)?.swatch ?? "bg-slate-500")} />
              <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <p className="text-sm font-medium text-ink-700">{category.name}</p>
                {category.description && <p className="mt-0.5 text-xs leading-5 text-ink-500">{category.description}</p>}
              </div>
              <IconButton
                icon={<Trash2 className="h-4 w-4" />}
                size="lg"
                aria-label={`Remove category ${category.name}`}
                className="scroll-mt-(--settings-offset) hover:text-rust-600"
                onClick={event => {
                  returnFocus.current = event.currentTarget;
                  setNotice("");
                  setRemoving(category);
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {creating && <CreateCategory categories={query.data} onClose={created => {
        if (created) setNotice(`Created category ${created.name}.`);
        setCreating(false);
      }} />}
      <ConfirmDialog
        open={Boolean(removing)}
        title="Remove ticket category?"
        description={<>Remove <strong>{removing?.name}</strong> from future choices? Existing tickets keep their category.</>}
        destructive
        confirmLabel="Remove category"
        returnFocusRef={returnFocus}
        onOpenChange={open => { if (!open) setRemoving(null); }}
        failureMessage="Couldn’t confirm removal. Check the category list before trying again."
        onConfirm={async () => { if (removing) await remove.mutateAsync(removing); }}
      />
    </div>
  );
}
