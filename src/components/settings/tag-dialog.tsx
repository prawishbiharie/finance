"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm, type Resolver } from "react-hook-form";

import { HistoryButton, HistoryMenuItem } from "@/components/audit/history-link";
import { ColorPicker } from "@/components/form/color-picker";
import { FormError, TextField } from "@/components/form/fields";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger, useDialogForm } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { EditOnly, useCanEdit } from "@/components/workspace";
import { tagSchema, type TagInput } from "@/lib/schemas";
import { tagColorKeys, tagColors, type TagColor, type TagOption } from "@/lib/tags";
import { deleteTag, saveTag } from "@/server/actions";

const colorOptions = tagColorKeys.map((value) => ({ value, ...tagColors[value] }));

/** The dialog body: name and colour. Creates a tag, or edits `tag`. */
function TagForm({
  tag,
  onDone,
  onCancel,
}: {
  tag?: TagOption;
  onDone: (id: string, name: string) => void;
  onCancel: () => void;
}) {
  const [serverError, setServerError] = useState<string>();
  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<TagInput>({
    resolver: zodResolver(tagSchema) as Resolver<TagInput>,
    defaultValues: { name: tag?.name ?? "", color: (tag?.color as TagColor) ?? "blue" },
  });

  useDialogForm({ dirty: isDirty, busy: isSubmitting });

  async function onSubmit(values: TagInput) {
    setServerError(undefined);
    const result = await saveTag(values, tag?.id);
    if (!result.ok) return setServerError(result.error);
    onDone(result.data, values.name.trim());
  }

  return (
    <form
      onSubmit={(event) => {
        // The dialog may open from inside another form (a transaction's): React bubbles submit
        // events through portals, so keep this one from submitting that form too.
        event.stopPropagation();
        return handleSubmit(onSubmit)(event);
      }}
      noValidate
      className="mt-4 flex flex-col gap-4"
    >
      <TextField label="Name" placeholder="Holiday 2027" autoComplete="off" error={errors.name?.message} {...register("name")} />
      <Controller
        control={control}
        name="color"
        render={({ field }) => (
          <ColorPicker options={colorOptions} value={field.value} onChange={field.onChange} className="grid-cols-6 sm:grid-cols-9" />
        )}
      />
      <FormError message={serverError} />
      <DialogFooter className="mt-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : tag ? "Save changes" : "Add tag"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * "Add tag" button with its dialog. `onCreated` hears about the new tag (e.g. to select it).
 * Pass `open` and `onOpenChange` to open it from elsewhere (a menu item); it then has no button.
 */
export function AddTagDialog({
  trigger,
  open: openProp,
  onOpenChange,
  onCreated,
}: {
  trigger?: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onCreated?: (tag: { id: string; name: string }) => void;
}) {
  const canEdit = useCanEdit();
  const toast = useToast();
  const [openState, setOpenState] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : openState;
  const setOpen = (next: boolean) => (controlled ? onOpenChange?.(next) : setOpenState(next));
  if (!canEdit) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!controlled && (
        <DialogTrigger
          render={
            trigger ?? (
              <Button>
                <Plus className="size-4" /> Add tag
              </Button>
            )
          }
        />
      )}
      <DialogContent className="max-w-sm">
        <DialogTitle>Add tag</DialogTitle>
        <DialogDescription>Label transactions across categories, like a trip or a project.</DialogDescription>
        {open && (
          <TagForm
            onCancel={() => setOpen(false)}
            onDone={(id, name) => {
              toast.success(`Tag “${name}” added`);
              setOpen(false);
              onCreated?.({ id, name });
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Edit and delete for one tag: buttons in the header of its own page, a menu in the list. */
export function TagActions({
  tag,
  entries,
  afterDelete,
  compact,
}: {
  tag: TagOption;
  entries: number;
  afterDelete?: string;
  /** A menu, for a row in a list. */
  compact?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <>
      {compact ? (
        <Menu>
          <MenuTrigger
            render={<Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={`Actions for ${tag.name}`} />}
          >
            <MoreHorizontal className="size-4" />
          </MenuTrigger>
          <MenuContent align="end">
            <EditOnly>
              <MenuItem onClick={() => setEditing(true)}>
                <Pencil className="size-4" /> Edit
              </MenuItem>
            </EditOnly>
            <HistoryMenuItem filters={{ item: tag.id }} />
            <EditOnly>
              <MenuSeparator />
              <MenuItem onClick={() => setConfirmDelete(true)} className="text-destructive">
                <Trash2 className="size-4" /> Delete
              </MenuItem>
            </EditOnly>
          </MenuContent>
        </Menu>
      ) : (
        <>
          <HistoryButton filters={{ item: tag.id }} name={tag.name} />
          <EditOnly>
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Edit
            </Button>
            <Button variant="outline" className="text-destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="size-4" /> Delete
            </Button>
          </EditOnly>
        </>
      )}

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Edit tag</DialogTitle>
          {editing && (
            <TagForm
              tag={tag}
              onCancel={() => setEditing(false)}
              onDone={() => {
                toast.success("Tag saved");
                setEditing(false);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete “${tag.name}”?`}
        description={
          entries > 0
            ? `It comes off ${entries} transaction${entries === 1 ? "" : "s"}; the transactions themselves stay.`
            : "No transactions use it."
        }
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          const result = await deleteTag(tag.id);
          if (!result.ok) {
            toast.error(result.error);
            return false;
          }
          toast.success(`Tag “${tag.name}” deleted`);
          if (afterDelete) router.push(afterDelete);
        }}
      />
    </>
  );
}
