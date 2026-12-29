"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { initials } from "@/lib/utils";
import { setAvatar } from "@/server/avatar-actions";

const size = 256;

/** The middle square of a picture, scaled down, as a small JPEG: what gets uploaded. */
async function squareJpeg(file: File) {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  // JPEG has no transparency: white behind, not black.
  context.fillStyle = "white";
  context.fillRect(0, 0, size, size);
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
}

export function AvatarPicker({ name, image, enabled }: { name: string; image?: string | null; enabled: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);

  async function save(picture?: File) {
    setPending(true);
    const form = new FormData();
    if (picture) {
      const blob = await squareJpeg(picture).catch(() => null);
      if (!blob) {
        setPending(false);
        return toast.error("That file isn't a picture this browser can read.");
      }
      form.set("picture", blob, "picture.jpg");
    }
    const result = await setAvatar(form).finally(() => setPending(false));
    if (!result.ok) return toast.error(result.error);
    toast.success(picture ? "Picture saved" : "Picture removed");
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Avatar className="size-14 bg-muted text-lg text-muted-foreground">
        {image && <AvatarImage src={image} alt="" />}
        <AvatarFallback>{initials(name)}</AvatarFallback>
      </Avatar>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void save(file);
        }}
      />
      <Button variant="outline" disabled={!enabled || pending} onClick={() => input.current?.click()}>
        {pending ? "Saving…" : "Choose picture"}
      </Button>
      {image && (
        <Button variant="ghost" disabled={pending} onClick={() => void save()}>
          Remove
        </Button>
      )}
      {!enabled && <p className="text-sm text-muted-foreground">Pictures need file storage (see .env.example).</p>}
    </div>
  );
}
