"use client";

import { useState } from "react";

import { FileRow, FileUpload } from "@/components/files/file-upload";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { useCanEdit } from "@/components/workspace";
import type { UploadedFile } from "@/lib/files";
import { addAttachments, removeAttachment } from "@/server/actions";

/** Files of a saved transaction: new uploads are linked right away, removing deletes the file. */
export function EntryAttachments({
  entryId,
  files,
  storageEnabled,
}: {
  entryId: string;
  files: UploadedFile[];
  storageEnabled: boolean;
}) {
  const canEdit = useCanEdit();
  const toast = useToast();
  const [uploads, setUploads] = useState<UploadedFile[]>([]);
  const [removing, setRemoving] = useState<UploadedFile>();
  const [confirm, setConfirm] = useState(false);

  async function link(next: UploadedFile[]) {
    const added = next.filter((file) => !uploads.some((u) => u.id === file.id));
    setUploads(next);
    if (added.length === 0) return;
    const result = await addAttachments(
      entryId,
      added.map((file) => file.id),
    );
    if (!result.ok) toast.error(result.error);
    // The refreshed page lists the linked files; clear them from the upload list.
    else setUploads((current) => current.filter((file) => !added.some((a) => a.id === file.id)));
  }

  async function remove(file: UploadedFile) {
    const result = await removeAttachment(entryId, file.id);
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    toast.success(`${file.name} removed`);
  }

  return (
    <div className="flex flex-col gap-3">
      {files.length > 0 && (
        <ul className="flex flex-col gap-1">
          {files.map((file) => (
            <FileRow
              key={file.id}
              file={file}
              onRemove={
                canEdit
                  ? () => {
                      setRemoving(file);
                      setConfirm(true);
                    }
                  : undefined
              }
            />
          ))}
        </ul>
      )}
      {canEdit && <FileUpload value={uploads} onChange={(next) => void link(next)} enabled={storageEnabled} />}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Remove ${removing?.name}?`}
        description="You can restore it from the audit log for up to 30 days."
        confirmLabel="Remove"
        destructive
        onConfirm={() => removing && remove(removing)}
      />
    </div>
  );
}
