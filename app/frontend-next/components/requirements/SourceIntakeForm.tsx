"use client";

import { ChevronUp, Plus } from "lucide-react";
import { useMemo, useRef, useState, type Ref } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { requirementTextBounds } from "@/lib/requirement-text";
import { prepareRequirementSource } from "@/lib/requirement-source-import";
import { requirementErrorMessage } from "@/lib/requirement-errors";
import { captureRequirementDraftSave, readRequirementSourceDraft, rememberRequirementSourceDraft, type RequirementSourceDraft } from "@/lib/requirement-editor-cache";
import { api } from "@/lib/api";
import type { SourceKind } from "@/lib/requirements-types";
import { Button, ConfirmDialog } from "@/components/ui";
import { RequirementInput } from "./BoundedText";
import { Field, inputStyle, panelStyle, kinds } from "./fields";

interface SourceIntakeFormProps {
  workspaceId: string;
  sourceCount: number;
  unexploredCount: number;
  headingRef: Ref<HTMLHeadingElement>;
  onOpenChange: (open: boolean) => void;
  userId: string;
  open: boolean;
  pending: string;
  onSave: (data: Parameters<typeof api.addRequirementSource>[1]) => Promise<boolean>;
}

const emptyDraft: RequirementSourceDraft = { title: "", kind: "document", content: "", warnings: [] };

type Preview = { state: "idle" | "loading" | "ready" } | { state: "failed"; message: string };

export function SourceIntakeForm({
  workspaceId, userId, sourceCount, unexploredCount, headingRef, open, onOpenChange, pending, onSave,
}: SourceIntakeFormProps) {
  const visible = sourceCount === 0 || open;
  const client = useQueryClient();
  const [draft, setDraft] = useState(() => readRequirementSourceDraft(client, userId, workspaceId) ?? emptyDraft);
  const [discarding, setDiscarding] = useState(false);
  const [replacement, setReplacement] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview>({ state: "idle" });
  const destination = useRef<"feedback" | "file" | null>(null);
  const { title, kind, content, warnings } = draft;
  const bounds = useMemo(() => requirementTextBounds(content, 100000), [content]);
  const invalidTitle = Boolean(title) && !requirementTextBounds(title, 200, 1).valid;
  const hasDraft = Boolean(title || content);
  const importing = preview.state === "loading";
  const disabled = importing || Boolean(pending);
  const hiddenNotice = importing ? "Preparing source preview…"
    : preview.state === "failed" ? "Source import failed"
    : hasDraft ? "Unsaved source draft" : "";

  function focusRequested(node: HTMLElement | null, target: "feedback" | "file") {
    if (!node || destination.current !== target) return;
    if (!importing) destination.current = null;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "center" });
  }

  function updateDraft(next: RequirementSourceDraft) {
    rememberRequirementSourceDraft(client, userId, workspaceId, next.title || next.content ? next : null);
    setDraft(next);
    setPreview({ state: "idle" });
  }

  function discardDraft() {
    destination.current = "file";
    setDiscarding(false);
    updateDraft(emptyDraft);
  }

  async function importText(file: File) {
    if (disabled) return;
    const previous = readRequirementSourceDraft(client, userId, workspaceId);
    rememberRequirementSourceDraft(client, userId, workspaceId, draft);
    const isCurrent = captureRequirementDraftSave(client, userId, workspaceId, "source");
    destination.current = "feedback";
    setPreview({ state: "loading" });
    try {
      const result = await prepareRequirementSource(file, workspaceId, api);
      if (isCurrent()) {
        rememberRequirementSourceDraft(client, userId, workspaceId, result);
        setDraft(result);
        setPreview({ state: "ready" });
        return;
      }
    } catch (caught) {
      if (isCurrent()) {
        rememberRequirementSourceDraft(client, userId, workspaceId, previous ?? null);
        setPreview({ state: "failed", message: requirementErrorMessage(caught) });
        return;
      }
    }
    destination.current = null;
    setPreview({ state: "idle" });
  }

  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 className="font-semibold text-ink-700">Context & evidence</h2>
        <p className="mt-1 text-xs text-ink-500">{sourceCount} {sourceCount === 1 ? "source" : "sources"} · {unexploredCount} awaiting exploration</p>
        {!visible && hiddenNotice && <p id="source-draft-notice" role="status" className="mt-1 text-xs font-medium text-amber-900">{hiddenNotice}</p>}
      </div>
      {sourceCount > 0 && <Button
        variant="secondary"
        size="sm"
        className="min-w-28 scroll-mt-20"
        leadingIcon={visible ? <ChevronUp size={14} /> : <Plus size={14} />}
        aria-controls="source-intake"
        aria-expanded={visible}
        aria-describedby={!visible && hiddenNotice ? "source-draft-notice" : undefined}
        onClick={() => {
          destination.current = null;
          onOpenChange(!visible);
        }}
      >
        {visible ? "Hide form" : hasDraft ? "Resume draft" : "Add source"}
      </Button>}
    </div>
    <div id="source-intake" hidden={!visible} className="space-y-4">
      {visible && <>
        <ConfirmDialog
          open={Boolean(replacement)}
          onOpenChange={open => { if (!open) setReplacement(null); }}
          title="Replace unsaved source material?"
          description={`Importing “${replacement?.name || "this file"}” replaces your unsaved title, text and preview notes. If the import fails, your draft stays intact.`}
          confirmLabel="Import replacement"
          cancelLabel="Keep editing"
          onConfirm={() => {
            setReplacement(null);
            if (replacement) void importText(replacement);
          }}
        />
        <ConfirmDialog
          open={discarding}
          onOpenChange={setDiscarding}
          title="Discard source draft?"
          description="This removes the unsaved title, text and import preview. Saved sources are unchanged."
          confirmLabel="Discard draft"
          cancelLabel="Keep editing"
          destructive
          onConfirm={discardDraft}
        />
        <form
          aria-labelledby="source-intake-heading"
          className={`${panelStyle} space-y-4 [overflow-wrap:anywhere]`}
          onSubmit={async event => {
            event.preventDefault();
            if (disabled || !bounds.valid) return;
            const isCurrent = captureRequirementDraftSave(client, userId, workspaceId, "source");
            const saved = await onSave({ title, kind, content });
            if (saved && isCurrent()) updateDraft(emptyDraft);
          }}
        >
          <h2
            id="source-intake-heading"
            ref={headingRef}
            tabIndex={-1}
            className="scroll-mt-24 rounded-md text-lg font-semibold text-ink-700 lg:scroll-mt-10"
          >Add supporting material</h2>
          <p className="text-sm text-ink-500">Paste text or import a file. Review the preview before saving it as evidence.</p>
          {hasDraft && <p role="status" className="text-xs text-amber-800">Unsaved material · Kept in this tab while you browse. Save before refreshing or closing.</p>}
          <div className="space-y-2">
            {preview.state === "failed" && <p
              ref={node => focusRequested(node, "feedback")}
              role="alert"
              id="source-import-error"
              tabIndex={-1}
              className="scroll-mt-20 rounded-lg border border-rust-400/30 bg-rust-400/10 p-3 text-sm text-rust-600"
            >
              <strong className="block">Import failed{hasDraft ? ". Draft kept." : "."}</strong>
              {preview.message}
            </p>}
            <Field label="Import source file">
              <input
                ref={node => focusRequested(node, "file")}
                type="file"
                disabled={disabled}
                accept=".txt,.md,.eml,.docx,.pdf,.vtt,.srt"
                aria-describedby={preview.state === "failed" ? "source-file-limits source-import-error" : "source-file-limits"}
                onChange={event => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file || disabled) return;
                  if (hasDraft) setReplacement(file);
                  else void importText(file);
                }}
                className="mt-2 block min-h-11 w-full scroll-mt-20 rounded-md text-sm font-normal text-ink-500 file:mr-2 file:min-h-11 file:cursor-pointer file:rounded-md file:border file:border-linen-500 file:bg-linen-100 file:px-3 file:font-semibold file:text-ink-700 hover:file:bg-linen-200"
              />
            </Field>
            <p id="source-file-limits" className="text-xs leading-5 text-ink-500">TXT, Markdown, EML, DOCX, PDF, VTT or SRT · Up to 400 KB</p>
          </div>
          {(importing || preview.state === "ready") && <p
            role="status"
            ref={node => focusRequested(node, "feedback")}
            onBlur={() => { destination.current = null; }}
            tabIndex={-1}
            className="scroll-mt-20 rounded-lg border border-moss-600/30 bg-moss-600/5 p-3 text-sm font-medium text-moss-600"
          >
            {importing ? "Preparing source preview…" : "Preview ready. Check the title, type and text before saving."}
          </p>}
          {warnings.map(warning => <p key={warning} className="text-xs text-amber-800">{warning}</p>)}
          <div className="space-y-1">
            <Field label="Source title">
              <RequirementInput
                disabled={disabled}
                required
                maxLength={200}
                aria-describedby={invalidTitle ? "source-title-error" : undefined}
                className={inputStyle}
                value={title}
                onChange={event => updateDraft({ ...draft, title: event.target.value })}
              />
            </Field>
            {invalidTitle && <p id="source-title-error" className="text-xs text-rust-600">Use 1–200 characters after trimming spaces, without NUL characters.</p>}
          </div>
          <Field label="Source type">
            <select disabled={disabled} className={inputStyle} value={kind} onChange={event => updateDraft({ ...draft, kind: event.target.value as SourceKind })}>
              {Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <div className="space-y-1">
            <Field label="Source text">
              <textarea
                disabled={disabled}
                required
                aria-invalid={Boolean(content) && !bounds.valid}
                aria-describedby="source-text-limits source-text-count"
                rows={7}
                className={inputStyle}
                value={content}
                onChange={event => updateDraft({ ...draft, content: event.target.value })}
              />
            </Field>
            <p id="source-text-count" className="text-xs tabular-nums text-ink-500">{bounds.length.toLocaleString()} / 100,000 characters</p>
            <p id="source-text-limits" className="text-xs text-ink-500">Use 10–100,000 characters after trimming spaces, without NUL characters.</p>
          </div>
          <p className="text-xs leading-5 text-ink-500">Keep speaker names and timestamps when they matter. Choose the source type that best describes the material.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" pending={pending === "source"} disabled={disabled || !bounds.valid}>Save source</Button>
            {hasDraft && <Button variant="ghost" disabled={disabled} onClick={() => setDiscarding(true)}>Discard source draft</Button>}
          </div>
        </form>
      </>}
    </div>
  </>;
}
