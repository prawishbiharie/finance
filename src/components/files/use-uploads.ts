"use client";

import { useEffect, useRef, useState } from "react";

import { deleteUploadedFile, type UploadedFile } from "@/lib/files";

const discard = (files: UploadedFile[]) => {
  for (const file of files) void deleteUploadedFile(file.id).catch(() => undefined);
};

/**
 * The files picked in a form that isn't saved yet. They are stored as soon as they are picked, so
 * the form has to wait for them (`uploading`) and they go again when it is closed without saving.
 * `field` goes on the FileUpload, `save` around the call that saves the form; `busy` says that
 * something was picked.
 */
export function useUploads() {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const unsaved = useRef<UploadedFile[]>([]);
  const closed = useRef(false);

  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      discard(unsaved.current);
      unsaved.current = [];
    };
  }, []);

  function onChange(next: UploadedFile[]) {
    // An upload that arrives after the form was closed belongs to nothing.
    if (closed.current) return discard(next.filter((file) => !files.some((known) => known.id === file.id)));
    unsaved.current = next;
    setFiles(next);
  }

  async function save<T extends { ok: boolean }>(send: (fileIds: string[]) => Promise<T>) {
    // From here they are the server's, even when the form is closed before it answers.
    unsaved.current = [];
    let saved = false;
    try {
      const result = await send(files.map((file) => file.id));
      saved = result.ok;
      if (saved) setFiles([]);
      return result;
    } finally {
      if (!saved && !closed.current) unsaved.current = files;
    }
  }

  return { uploading, busy: uploading || files.length > 0, save, field: { value: files, onChange, onUploading: setUploading } };
}
