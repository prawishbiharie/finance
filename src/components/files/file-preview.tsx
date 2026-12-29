"use client";

import { Download, ExternalLink, FileText, ImageIcon } from "lucide-react";
import { useState } from "react";

import { useFormat } from "@/components/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { fileUrl, formatBytes, type UploadedFile } from "@/lib/files";

const isImage = (file: UploadedFile) => file.contentType.startsWith("image/");

/** A small picture of an image; an icon for a PDF, or an image this browser can't draw (HEIC). */
export function FileThumbnail({ file }: { file: UploadedFile }) {
  const [broken, setBroken] = useState(false);
  const Icon = isImage(file) ? ImageIcon : FileText;
  return (
    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
      {isImage(file) && !broken ? (
        // A private file behind a session: the image optimizer could not fetch it.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={fileUrl(file.id)} alt="" loading="lazy" onError={() => setBroken(true)} className="size-full object-cover" />
      ) : (
        <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
      )}
    </span>
  );
}

/**
 * Phone browsers show a framed PDF's first page or nothing at all, so only a computer with a
 * built-in PDF viewer gets one. Read while the dialog is open, so always in the browser.
 */
const framesPdfs = () => navigator.pdfViewerEnabled !== false && !window.matchMedia("(pointer: coarse)").matches;

function Preview({ file }: { file: UploadedFile }) {
  const [broken, setBroken] = useState(false);
  if (isImage(file) && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={fileUrl(file.id)} alt={file.name} onError={() => setBroken(true)} className="mx-auto max-h-[65dvh] max-w-full rounded-md object-contain" />
    );
  }
  if (file.contentType === "application/pdf" && framesPdfs()) {
    return <iframe src={fileUrl(file.id)} title={file.name} className="h-[65dvh] w-full rounded-md border border-border bg-muted" />;
  }
  return (
    <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
      This browser can’t show the file here. Open or download it instead.
    </p>
  );
}

/** A file over the page, with ways to get it out. */
export function FilePreview({ file, open, onOpenChange }: { file: UploadedFile; open: boolean; onOpenChange: (open: boolean) => void }) {
  const format = useFormat();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogTitle className="truncate pr-8 leading-6">{file.name}</DialogTitle>
        <DialogDescription>{formatBytes(file.size, format)}</DialogDescription>
        <div className="mt-4">
          <Preview file={file} />
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" render={<a href={fileUrl(file.id)} target="_blank" rel="noreferrer" />} nativeButton={false}>
            <ExternalLink className="size-4" /> Open in new tab
          </Button>
          <Button variant="outline" render={<a href={`${fileUrl(file.id)}?download=1`} download={file.name} />} nativeButton={false}>
            <Download className="size-4" /> Download
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
