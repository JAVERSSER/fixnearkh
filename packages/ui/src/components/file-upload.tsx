"use client";

import { useId, useRef, useState, type DragEvent } from "react";
import { FileText, ImageIcon, UploadCloud, Video, X } from "lucide-react";
import { cn } from "../lib/cn";

type Props = {
  label?: string;
  hint?: string;
  /** MIME types or extensions, e.g. ["image/*", "application/pdf"]. */
  accept?: string[];
  maxSizeMB?: number;
  maxFiles?: number;
  value: File[];
  onChange: (files: File[]) => void;
  error?: string;
};

function matches(file: File, accept: string[]) {
  if (!accept.length) return true;
  return accept.some((a) => (a.endsWith("/*") ? file.type.startsWith(a.slice(0, -1)) : a.startsWith(".") ? file.name.toLowerCase().endsWith(a) : file.type === a));
}

/**
 * Client-side pre-validation only — the upload API re-validates type,
 * size and content before writing to a private storage bucket.
 */
export function FileUpload({ label, hint, accept = [], maxSizeMB = 10, maxFiles = 5, value, onChange, error }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string>();

  function add(list: FileList | null) {
    if (!list) return;
    const next = [...value];
    for (const f of Array.from(list)) {
      if (!matches(f, accept)) { setLocalError(`${f.name}: file type not allowed`); continue; }
      if (f.size > maxSizeMB * 1024 * 1024) { setLocalError(`${f.name}: larger than ${maxSizeMB} MB`); continue; }
      if (next.length >= maxFiles) { setLocalError(`Up to ${maxFiles} files`); break; }
      next.push(f);
    }
    onChange(next);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    setLocalError(undefined);
    add(e.dataTransfer.files);
  }

  const shown = error ?? localError;
  return (
    <div className="flex flex-col gap-1.5">
      {label && <label htmlFor={id} className="text-[13px] font-medium text-ink">{label}</label>}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => input.current?.click()}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-4 py-5 text-center transition-colors",
          dragging ? "border-brand bg-mint-soft" : "border-line-strong bg-surface hover:bg-sunken",
          shown && "border-danger",
        )}
      >
        <UploadCloud className="size-5 text-brand" aria-hidden />
        <p className="text-sm text-ink"><span className="font-medium text-brand">Choose files</span> or drag here</p>
        <p className="text-xs text-ink-subtle">{hint ?? `Up to ${maxFiles} files · max ${maxSizeMB} MB each`}</p>
        <input ref={input} id={id} type="file" multiple={maxFiles > 1} accept={accept.join(",")} className="sr-only" onChange={(e) => { setLocalError(undefined); add(e.target.files); e.target.value = ""; }} />
      </div>
      {shown && <p role="alert" className="text-xs text-danger">{shown}</p>}
      {value.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {value.map((f, i) => {
            const Icon = f.type.startsWith("image/") ? ImageIcon : f.type.startsWith("video/") ? Video : FileText;
            return (
              <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
                <Icon className="size-4 shrink-0 text-ink-subtle" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{f.name}</span>
                <span className="tabular text-xs text-ink-subtle">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onChange(value.filter((_, j) => j !== i))} className="rounded p-0.5 text-ink-subtle hover:bg-sunken hover:text-ink">
                  <X className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
