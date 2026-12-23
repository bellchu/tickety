"use client";

import { useId, useMemo, useRef, useState, type RefObject } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui";
import { readRequirementPassage, rememberRequirementPassage } from "@/lib/requirement-editor-cache";
import { requirementErrorMessage } from "@/lib/requirement-errors";
import { locateEvidenceQuote } from "@/lib/requirement-evidence";
import { requirementTextBounds } from "@/lib/requirement-text";
import { Field, inputStyle } from "./fields";

interface SourceExplorerProps {
  userId: string;
  workspaceId: string;
  sourceId: string;
  title: string;
  content?: string;
  loading: boolean;
  error: Error | null;
  focus?: { quote: string; reference: string };
  focusRequestRef: RefObject<string | null>;
  canAI: boolean;
  busy: boolean;
  onRetry: () => void;
  onCapture: (excerpt: string) => void;
  onExplore: (excerpt: string, trigger: HTMLButtonElement) => void;
}

function focusInView(target: HTMLElement | null, block: ScrollLogicalPosition) {
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block });
}

export function SourceExplorer({
  userId, workspaceId, sourceId, title, content = "", loading, error, focus, focusRequestRef,
  canAI, busy, onRetry, onCapture, onExplore,
}: SourceExplorerProps) {
  const panel = useRef<HTMLDivElement>(null);
  const source = useRef<HTMLPreElement>(null);
  const highlight = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const hint = useId();
  const [occurrence, setOccurrence] = useState<{ focus?: typeof focus; position?: number }>({});
  const { position, previous, next } = useMemo(() => locateEvidenceQuote(content, focus?.quote || "", occurrence.focus === focus ? occurrence.position : undefined), [content, focus, occurrence]);
  const client = useQueryClient();
  const [excerpt, updateExcerpt] = useState(() => readRequirementPassage(client, userId, workspaceId, sourceId));
  const passage = excerpt.trim();
  const bounds = useMemo(() => requirementTextBounds(excerpt, 12000), [excerpt]);
  const matches = bounds.valid && content.includes(passage);
  const invalid = Boolean(passage) && !matches;

  function focusReader(node: HTMLDivElement | null) {
    panel.current = node;
    if (!node) return;
    const stillWaiting = source.current && node.ownerDocument.activeElement === node;
    if (focusRequestRef.current !== sourceId && !stillWaiting) return;
    focusRequestRef.current = null;
    if (highlight.current) focusInView(highlight.current, "center");
    else focusInView(source.current ?? node, "start");
  }

  function moveTo(position: number) {
    focusRequestRef.current = sourceId;
    setOccurrence({ focus, position });
  }

  function retry() {
    focusInView(panel.current, "start");
    onRetry();
  }

  function setExcerpt(value: string) {
    rememberRequirementPassage(client, userId, workspaceId, sourceId, value);
    updateExcerpt(value);
  }

  function clearPassage() {
    setExcerpt("");
    focusInView(field.current, "center");
  }

  function captureSelection() {
    if (busy) return;
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    if (source.current?.contains(range.startContainer) && source.current.contains(range.endContainer)) setExcerpt(selection.toString());
  }

  return <div ref={focusReader} tabIndex={-1} role="group" aria-label={title} className="scroll-mt-20 space-y-3 rounded-lg lg:scroll-mt-5">
    {loading && !content && <p role="status" className="text-sm text-ink-500">Loading source…</p>}
    {error && !loading && <>
      <p role="alert" className="rounded-lg border border-rust-400/30 bg-rust-400/10 p-3 text-sm text-rust-600">{requirementErrorMessage(error)}</p>
      <Button size="sm" variant="secondary" disabled={busy} onClick={retry}>Retry loading source</Button>
    </>}
    {content && <>
      {focus && <p role="status" className="text-xs text-ink-500">{position >= 0 ? `${focus.reference} · Evidence highlighted in the source.` : `${focus.reference} · The excerpt could not be located in this source.`}</p>}
      {focus && (previous >= 0 || next >= 0) && <div className="space-y-2">
        <p className="text-xs text-amber-800">This excerpt appears more than once. Compare the surrounding text before interpreting it.</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={previous < 0} onClick={() => moveTo(previous)}>Previous occurrence</Button>
          <Button size="sm" variant="secondary" disabled={next < 0} onClick={() => moveTo(next)}>Next occurrence</Button>
        </div>
      </div>}
      <pre
        ref={source}
        tabIndex={0}
        role="region"
        aria-label="Saved source text"
        onMouseUp={captureSelection}
        onKeyUp={captureSelection}
        className="max-h-[min(16rem,55dvh)] scroll-mt-20 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-linen-100 p-3 font-sans text-xs leading-5 text-ink-500 lg:scroll-mt-5"
      >{position >= 0 && focus ? <>
        {content.slice(0, position)}
        <mark ref={highlight} tabIndex={-1} aria-label={`Evidence for ${focus.reference}`} className="rounded bg-amber-100 text-ink-700">{focus.quote}</mark>
        {content.slice(position + focus.quote.length)}
      </> : content}</pre>
      <div className="space-y-2 border-t border-linen-300 pt-3">
        <Field label="Focus on a passage">
          <textarea
            ref={field}
            disabled={busy}
            rows={4}
            aria-invalid={invalid}
            aria-describedby={`${hint}-count ${hint}-help${invalid ? ` ${hint}-error` : ""}`}
            className={inputStyle}
            placeholder="Select text above or paste an exact passage to explore a specific section."
            value={excerpt}
            onChange={event => setExcerpt(event.target.value)}
          />
        </Field>
        <p id={`${hint}-count`} className="text-xs text-ink-500">{bounds.length.toLocaleString()} / 12,000 characters · The original source remains unchanged.</p>
        {invalid && <p id={`${hint}-error`} className="text-xs text-amber-800">Choose 10–12,000 characters matching an exact passage in this source.</p>}
        <p id={`${hint}-help`} className="text-xs text-ink-500">Use 10–4,000 characters as evidence for a requirement. {canAI ? "Longer passages can be explored with AI." : "Add the business outcome and acceptance criteria in the draft."}</p>
        {excerpt && <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-ink-500">Passage kept in this tab while you browse. Refreshing or signing out clears it.</p>
          <Button size="sm" variant="ghost" disabled={busy} onClick={clearPassage}>Clear passage</Button>
        </div>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={busy || !matches || bounds.length > 4000} onClick={() => onCapture(passage)}>Draft a requirement from this passage</Button>
          {canAI && <Button size="sm" variant="secondary" leadingIcon={<Sparkles size={13} />} disabled={busy || !matches} onClick={event => onExplore(passage, event.currentTarget)}>Explore this passage</Button>}
        </div>
      </div>
    </>}
  </div>;
}
