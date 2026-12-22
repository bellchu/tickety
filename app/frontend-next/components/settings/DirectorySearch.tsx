"use client";

import type { RefObject } from "react";
import { Button } from "@/components/ui/Button";
import { SearchField } from "@/components/ui/SearchField";
import { agentSearch } from "@/lib/agent-search";

interface DirectorySearchProps {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  applied: string;
  onChange: (value: string) => void;
  onApply: (term: string) => void;
}

export function DirectorySearch({ inputRef, value, applied, onChange, onApply }: DirectorySearchProps) {
  const { term, error, pending } = agentSearch(value, applied);
  return (
    <form
      role="search"
      aria-label="Search external ITSM directory"
      onSubmit={(event) => {
        event.preventDefault();
        if (!error) onApply(term);
      }}
    >
      <p className="mb-2 text-xs font-medium text-ink-600">Search by name, email, title or provider ID</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <SearchField
          label="Search external ITSM directory"
          inputRef={inputRef}
          clearLabel="Clear directory search"
          placeholder="Find an identity"
          value={value}
          error={error}
          onChange={(next) => {
            onChange(next);
            if (!next.trim() && applied) onApply("");
          }}
        />
        <Button type="submit" disabled={Boolean(error)}>Search</Button>
      </div>
      {(pending || (error && applied)) && (
        <p className="mt-2 text-xs leading-5 text-ink-600 [overflow-wrap:anywhere]">
          {applied && `Still showing results for “${applied}”. `}
          {pending && "Press Search to apply."}
        </p>
      )}
    </form>
  );
}
