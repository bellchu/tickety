"use client";

import { ChevronUp, Plus } from "lucide-react";
import { useEffect, useMemo, useState, type Ref } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { requirementTextBounds } from "@/lib/requirement-text";
import { prepareRequirementSource } from "@/lib/requirement-source-import";
import { requirementErrorMessage } from "@/lib/requirement-errors";
import { captureRequirementDraftSave, readRequirementSourceDraft, rememberRequirementSourceDraft } from "@/lib/requirement-editor-cache";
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

export function SourceIntakeForm({
  workspaceId, userId, sourceCount, unexploredCount, headingRef, open, onOpenChange, pending, onSave,
}: SourceIntakeFormProps) {
  const visible = sourceCount === 0 || open;
  const client = useQueryClient();
  const [restored] = useState(() => readRequirementSourceDraft(client, userId, workspaceId));
  const [discarding, setDiscarding] = useState(false);
  const [replacement, setReplacement] = useState<File | null>(null);
  const [sourceTitle, setSourceTitle] = useState(restored?.title || "");
  const [sourceKind, setSourceKind] = useState<SourceKind>(restored?.kind || "document");
  const [importWarnings, setImportWarnings] = useState<string[]>(restored?.warnings || []);
  const [importing, setImporting] = useState(false);
  const [content, setContent] = useState(restored?.content || "");
  const [error, setError] = useState<unknown>(null);
  const bounds = useMemo(() => requirementTextBounds(content, 100000), [content]);
  const hasDraft = Boolean(sourceTitle || content);
  useEffect(() => {
    rememberRequirementSourceDraft(client, userId, workspaceId, hasDraft ? { title: sourceTitle, kind: sourceKind, content, warnings: importWarnings } : null);
  }, [client, userId, workspaceId, hasDraft, sourceTitle, sourceKind, content, importWarnings]);
  function clearDraft() {
    rememberRequirementSourceDraft(client, userId, workspaceId, null);
    setSourceTitle(""); setContent(""); setSourceKind("document"); setImportWarnings([]); setError(null); setDiscarding(false);
  }
  async function importText(file?: File) {
    if (!file || importing || pending) return;
    const previous = readRequirementSourceDraft(client, userId, workspaceId);
    rememberRequirementSourceDraft(client, userId, workspaceId, { title: sourceTitle, kind: sourceKind, content, warnings: importWarnings });
    const isCurrent = captureRequirementDraftSave(client, userId, workspaceId, "source");
    setError(null); setImporting(true);
    try {
      const result = await prepareRequirementSource(file, workspaceId, api);
      if (!isCurrent()) return;
      rememberRequirementSourceDraft(client, userId, workspaceId, result);
      setContent(result.content); setSourceTitle(result.title); setSourceKind(result.kind); setImportWarnings(result.warnings);
    } catch (caught) {
      if (isCurrent()) rememberRequirementSourceDraft(client, userId, workspaceId, previous || null);
      setError(caught);
    }
    finally { setImporting(false); }
  }

  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 className="font-semibold text-ink-700">Context & evidence</h2>
        <p className="mt-1 text-xs text-ink-500">{sourceCount} {sourceCount === 1 ? "source" : "sources"} · {unexploredCount} awaiting exploration</p>
        {!visible && hasDraft && <p id="source-draft-notice" role="status" className="mt-1 text-xs font-medium text-amber-900">Unsaved source draft</p>}
      </div>
      {sourceCount > 0 && <Button
        variant="secondary"
        size="sm"
        className="min-w-28 scroll-mt-20"
        leadingIcon={visible ? <ChevronUp size={14} /> : <Plus size={14} />}
        aria-controls="source-intake"
        aria-expanded={visible}
        aria-describedby={!visible && hasDraft ? "source-draft-notice" : undefined}
        onClick={() => onOpenChange(!visible)}
      >
        {visible ? "Hide form" : hasDraft ? "Resume draft" : "Add source"}
      </Button>}
    </div>
    <div id="source-intake" hidden={!visible} className="space-y-4">
      {visible && <>
        <ConfirmDialog open={Boolean(replacement)} onOpenChange={open => { if (!open) setReplacement(null); }} title="Replace unsaved source material?" description={`Importing “${replacement?.name || "this file"}” replaces your unsaved title, text and preview notes. Keep editing to save the current material first. If extraction fails, the current draft is retained.`} confirmLabel="Import replacement" cancelLabel="Keep editing" onConfirm={() => { const file = replacement; setReplacement(null); if (file) void importText(file); }} />
        <ConfirmDialog open={discarding} onOpenChange={setDiscarding} title="Discard source draft?" description="This removes the unsaved title, text and import preview. Saved sources are unchanged." confirmLabel="Discard draft" cancelLabel="Keep editing" destructive onConfirm={clearDraft} />
        {Boolean(error) && <p role="alert" className="rounded-lg bg-rust-400/10 p-3 text-sm text-rust-600">{requirementErrorMessage(error)}</p>}
        <form
          aria-labelledby="source-intake-heading"
          className={`${panelStyle} space-y-4`}
          onSubmit={async event => {
            event.preventDefault();
            if (importing || pending || !bounds.valid) return;
            setError(null);
            const isCurrent = captureRequirementDraftSave(client, userId, workspaceId, "source");
            const saved = await onSave({ title: sourceTitle, kind: sourceKind, content });
            if (saved && isCurrent()) clearDraft();
          }}
        >
          <h2
            id="source-intake-heading"
            ref={headingRef}
            tabIndex={-1}
            className="scroll-mt-24 rounded-md text-lg font-semibold text-ink-700 lg:scroll-mt-10"
          >Add supporting material</h2>
          <p className="text-sm text-ink-500">Paste business material or import a document, email or meeting transcript. Sources are preserved so every requirement can point back to its evidence.</p>
          {hasDraft && <p role="status" className="text-xs text-amber-800">Unsaved material · Kept in this tab while you browse. Save before refreshing or closing.</p>}
          <div className="space-y-2">
            <Field label="Import source file">
              <input
                type="file"
                disabled={importing || Boolean(pending)}
                accept=".txt,.md,.eml,.docx,.pdf,.vtt,.srt"
                aria-describedby="source-file-limits"
                onChange={event => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file || importing || pending) return;
                  if (hasDraft) setReplacement(file);
                  else void importText(file);
                }}
                className="mt-2 block min-h-11 w-full scroll-mt-20 rounded-md text-sm font-normal text-ink-500 file:mr-2 file:min-h-11 file:cursor-pointer file:rounded-md file:border file:border-linen-500 file:bg-linen-100 file:px-3 file:font-semibold file:text-ink-700 hover:file:bg-linen-200"
              />
            </Field>
            <p id="source-file-limits" className="text-xs leading-5 text-ink-500">TXT, Markdown, EML, DOCX, PDF, VTT or SRT · Up to 400 KB</p>
          </div>
          {importing && <p role="status" className="text-xs">Preparing source preview…</p>}
          {importWarnings.map(warning => <p key={warning} className="text-xs text-amber-800">{warning}</p>)}
          <Field label="Source title"><RequirementInput disabled={importing || Boolean(pending)} required maxLength={200} className={inputStyle} value={sourceTitle} onChange={event => setSourceTitle(event.target.value)} /></Field>
          <Field label="Source type"><select disabled={importing || Boolean(pending)} className={inputStyle} value={sourceKind} onChange={event => setSourceKind(event.target.value as SourceKind)}>{Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
          <div className="space-y-1">
            <Field label="Source text">
              <textarea
                disabled={importing || Boolean(pending)}
                required
                aria-invalid={Boolean(content) && !bounds.valid}
                aria-describedby="source-text-limits source-text-count"
                rows={7}
                className={inputStyle}
                value={content}
                onChange={event => setContent(event.target.value)}
              />
            </Field>
            <p id="source-text-count" className="text-xs tabular-nums text-ink-500">{bounds.length.toLocaleString()} / 100,000 characters</p>
            <p id="source-text-limits" className="text-xs text-ink-500">Use 10–100,000 characters after trimming spaces, without NUL characters.</p>
          </div>
          <p className="text-xs text-ink-500">Review the text before saving. Keep speaker names and timestamps when they explain who said what. Select SOP or Meeting transcript when appropriate; file format alone does not establish the business context.</p>
          <Button type="submit" pending={pending === "source"} disabled={importing || Boolean(pending) || !bounds.valid}>Save source</Button>
          {hasDraft && <Button variant="ghost" disabled={importing || Boolean(pending)} onClick={() => setDiscarding(true)}>Discard source draft</Button>}
        </form>
      </>}
    </div>
  </>;
}
