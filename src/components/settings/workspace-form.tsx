"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Upload, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";

import { ColorPicker } from "@/components/form/color-picker";
import { FormError, SelectField, TextField } from "@/components/form/fields";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { WorkspaceMark } from "@/components/workspace-mark";
import { workspaceSchema, type WorkspaceInput } from "@/lib/schemas";
import { readPicture, squarePicture } from "@/lib/square-picture";
import { timeZoneItems } from "@/lib/time-zones";
import { workspaceColorKeys, workspaceColors } from "@/lib/workspaces";
import { updateWorkspace } from "@/server/actions";

const colorOptions = workspaceColorKeys.map((value) => ({ value, label: workspaceColors[value].label, dot: workspaceColors[value].mark }));

/** The workspace's name, how it looks in the menu and its time zone, the same for everyone in it. */
export function WorkspaceForm({ defaults, picture: saved }: { defaults: WorkspaceInput; /** The address of the picture it has. */ picture?: string }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [serverError, setServerError] = useState<string>();
  const {
    control,
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<WorkspaceInput>({ resolver: zodResolver(workspaceSchema) as Resolver<WorkspaceInput>, defaultValues: defaults });
  const [name, color, chosen] = useWatch({ control, name: ["name", "color", "picture"] });
  // Not touched: the one it has. Empty: taken away.
  const picture = chosen ?? saved;
  const timeZones = useMemo(() => timeZoneItems(defaults.timeZone), [defaults.timeZone]);

  async function onSubmit(values: WorkspaceInput) {
    setServerError(undefined);
    const result = await updateWorkspace(values);
    if (!result.ok) return setServerError(result.error);
    toast.success("Workspace updated");
    reset(values); // the saved values become the new baseline for `isDirty`
  }

  async function choose(file: File) {
    try {
      setValue("picture", await squarePicture(await readPicture(file)), { shouldDirty: true });
    } catch {
      toast.error("That file isn't a picture this browser can read.");
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
      <TextField label="Name" autoComplete="off" error={errors.name?.message} {...register("name")} />
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Picture</span>
        <div className="flex flex-wrap items-center gap-2">
          <WorkspaceMark workspace={{ name, color, picture }} className="mr-1 size-12 rounded-xl text-base" />
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="Picture file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void choose(file);
            }}
          />
          <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>
            <Upload className="size-4" /> Upload
          </Button>
          {picture && (
            <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Remove picture" title="Remove picture" onClick={() => setValue("picture", "", { shouldDirty: true })}>
              <X className="size-4" />
            </Button>
          )}
        </div>
      </div>
      {/* Behind the initials, so not for one with a picture. */}
      {!picture && (
        <ColorPicker options={colorOptions} value={color} onChange={(value) => setValue("color", value, { shouldDirty: true })} className="grid-cols-9 justify-items-start sm:w-fit sm:gap-2" />
      )}
      <SelectField
        control={control}
        name="timeZone"
        label="Time zone"
        description="Decides what “today” and “this month” mean, for everyone in the workspace."
        items={timeZones}
      />
      <FormError message={serverError} />
      <Button type="submit" disabled={isSubmitting || !isDirty} className="w-full">
        {isSubmitting ? "Saving…" : "Update workspace"}
      </Button>
    </form>
  );
}
