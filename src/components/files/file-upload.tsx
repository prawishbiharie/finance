"use client";

import { Paperclip, Upload, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { FilePreview, FileThumbnail } from "@/components/files/file-preview";
import { useFormat } from "@/components/format";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { deleteUploadedFile, formatBytes, uploadFile, uploadRules, type UploadedFile } from "@/lib/files";
import { cn } from "@/lib/utils";

type Pending = { key: string; name: string; error?: string };

/**
 * Drop zone + list for receipts and documents. Files upload as soon as
 * they are picked; `onChange` receives the uploaded files, whose ids the form saves.
 * Removing a file that is not saved yet deletes it from storage (`deleteOnRemove`).
 */
export function FileUpload({
  value,
  onChange,
  onUploading,
  disabled,
  enabled = true,
  deleteOnRemove = true,
  className,
}: {
  value: UploadedFile[];
  onChange: (files: UploadedFile[]) => void;
  /** Whether files are still on their way, so a form can wait for them. */
  onUploading?: (uploading: boolean) => void;
  disabled?: boolean;
  /** False when storage is not configured on the server. */
  enabled?: boolean;
  deleteOnRemove?: boolean;
  className?: string;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const format = useFormat();
  const [pending, setPending] = useState<Pending[]>([]);
  const [dragging, setDragging] = useState(false);
  // Latest list, so parallel uploads append to each other instead of to a stale copy.
  const filesRef = useRef(value);
  useEffect(() => {
    filesRef.current = value;
  }, [value]);

  const uploading = pending.some((item) => !item.error);
  useEffect(() => onUploading?.(uploading), [uploading, onUploading]);

  if (!enabled) {
    return (
      <p className={cn("rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground", className)}>
        Attaching files is switched off on this server.
      </p>
    );
  }

  async function add(list: FileList | null) {
    if (!list?.length) return;
    // All listed at once, so the form knows about the ones still waiting their turn.
    const picked = Array.from(list, (file) => ({ file, key: `${file.name}-${crypto.randomUUID()}` }));
    setPending((items) => [...items, ...picked.map(({ file, key }) => ({ key, name: file.name }))]);
    for (const { file, key } of picked) {
      try {
        const uploaded = await uploadFile(file);
        filesRef.current = [...filesRef.current, uploaded];
        onChange(filesRef.current);
        setPending((items) => items.filter((item) => item.key !== key));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Upload failed";
        setPending((items) => items.map((item) => (item.key === key ? { ...item, error: message } : item)));
      }
    }
  }

  function remove(file: UploadedFile) {
    onChange(value.filter((item) => item.id !== file.id));
    if (deleteOnRemove) void deleteUploadedFile(file.id).catch(() => undefined);
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <label
        htmlFor={inputId}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!disabled) void add(event.dataTransfer.files);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-1 rounded-md border border-dashed border-border px-4 py-5 text-center text-sm text-muted-foreground transition-colors hover:bg-accent/50",
          dragging && "border-primary bg-accent/50",
          disabled && "pointer-events-none opacity-50",
        )}
      >
        <Upload className="size-4" aria-hidden="true" />
        <span>
          <span className="font-medium text-foreground">Add files</span> or drop them here
        </span>
        <span className="text-xs">Images or PDF, up to {formatBytes(uploadRules.maxBytes, format)}</span>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple
          accept={uploadRules.accept.join(",")}
          disabled={disabled}
          className="sr-only"
          onChange={(event) => {
            void add(event.target.files);
            event.target.value = "";
          }}
        />
      </label>

      {(value.length > 0 || pending.length > 0) && (
        <ul className="flex flex-col gap-1">
          {value.map((file) => (
            <FileRow key={file.id} file={file} onRemove={disabled ? undefined : () => remove(file)} />
          ))}
          {pending.map((item) => (
            <li
              key={item.key}
              className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
              aria-live="polite"
            >
              {item.error ? <Paperclip className="size-4 text-destructive" /> : <Spinner className="size-4" />}
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              {item.error ? (
                <>
                  <span className="text-xs text-destructive">{item.error}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Dismiss"
                    onClick={() => setPending((items) => items.filter((p) => p.key !== item.key))}
                    className="-my-1 -mr-1.5 size-8 text-muted-foreground"
                  >
                    <X className="size-4" />
                  </Button>
                </>
              ) : (
                <span className="text-xs text-muted-foreground">Uploading…</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One stored file: opens in a new tab; optional remove button. */
export function FileRow({ file, onRemove }: { file: UploadedFile; onRemove?: () => void }) {
  const format = useFormat();
  const [previewing, setPreviewing] = useState(false);
  return (
    <li className="flex items-center gap-3 rounded-md border border-border p-1.5 text-sm">
      <button
        type="button"
        onClick={() => setPreviewing(true)}
        aria-label={`Preview ${file.name}`}
        className="group flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <FileThumbnail file={file} />
        {/* The size sits under the name: beside it, a narrow card left room for a few letters. */}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate group-hover:underline">{file.name}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{formatBytes(file.size, format)}</span>
        </span>
      </button>
      <FilePreview file={file} open={previewing} onOpenChange={setPreviewing} />
      {onRemove && (
        <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${file.name}`} onClick={onRemove} className="size-8 text-muted-foreground">
          <X className="size-4" />
        </Button>
      )}
    </li>
  );
}
