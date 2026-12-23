"use client";

import { useRef, type ComponentProps } from "react";
import { Alert, Button } from "@/components/ui";
import { SearchField } from "@/components/ui/SearchField";

interface TicketSearchFieldProps extends Pick<ComponentProps<typeof SearchField>, "label" | "placeholder" | "value" | "error" | "onChange"> {
  failed: boolean;
  retrying: boolean;
  onRetry: () => void;
}

export function TicketSearchField({ failed, retrying, onRetry, ...search }: TicketSearchFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const retry = () => {
    inputRef.current?.focus();
    onRetry();
  };

  return (
    <>
      <SearchField {...search} inputRef={inputRef} showLabel clearLabel="Clear ticket search" />
      {failed && (
        <Alert
          variant="danger"
          title="Tickets unavailable"
          action={<Button size="sm" variant="ghost" onClick={retry} pending={retrying} pendingLabel="Retrying…">Retry tickets</Button>}
        >
          Try another search or retry this one.
        </Alert>
      )}
    </>
  );
}
