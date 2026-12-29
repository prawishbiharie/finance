"use client";

import { Globe, Upload, X } from "lucide-react";
import { useRef, useState } from "react";

import { PayeeAvatar } from "@/components/payee-avatar";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { websiteOf } from "@/lib/payee-picture";
import { readPicture, squarePicture } from "@/lib/square-picture";
import { fetchPayeeLogo } from "@/server/logo-actions";

/** A payee's picture in its form: upload one, or get the icon of its website. */
export function PayeePictureField({ name, website, value, onChange }: { name: string; website: string; value: string; onChange: (picture: string) => void }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [fetching, setFetching] = useState(false);

  async function choose(source: Promise<string>) {
    try {
      onChange(await squarePicture(await source));
    } catch {
      toast.error("That file isn't a picture this browser can read.");
    }
  }

  async function fetchLogo() {
    setFetching(true);
    const result = await fetchPayeeLogo(website).finally(() => setFetching(false));
    if (!result.ok) return toast.error(result.error);
    await choose(Promise.resolve(result.data!));
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">Picture</span>
      <div className="flex flex-wrap items-center gap-2">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- a data URL, already sized
          <img src={value} alt="" className="size-12 rounded-full border border-border object-cover" />
        ) : (
          <PayeeAvatar name={name || "?"} className="size-12 text-base" />
        )}
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label="Picture file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void choose(readPicture(file));
          }}
        />
        <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
          <Upload className="size-4" /> Upload
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={fetchLogo} disabled={fetching || !websiteOf(website)}>
          <Globe className="size-4" /> {fetching ? "Fetching…" : "Fetch from website"}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Remove picture" title="Remove picture" onClick={() => onChange("")}>
            <X className="size-4" />
          </Button>
        )}
      </div>
      {!websiteOf(website) && <p className="text-xs text-muted-foreground">To fetch a logo, enter the website below.</p>}
    </div>
  );
}
