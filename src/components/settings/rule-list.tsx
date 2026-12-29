"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, GripVertical, ListRestart, MoreHorizontal, Pencil, Plus, Trash2, Workflow } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";

import { HistoryMenuItem } from "@/components/audit/history-link";
import { useFormat } from "@/components/format";
import { useListControls } from "@/components/list-controls";
import { PayeeField } from "@/components/form/payee-field";
import { FormError, SelectField, TextField } from "@/components/form/fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, useDialogForm } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Menu, MenuContent, MenuItem, MenuLinkItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { EditOnly, useCanEdit } from "@/components/workspace";
import { categoryIcon } from "@/lib/accounts";
import type { Format } from "@/lib/format";
import { parseAmount } from "@/lib/money";
import type { PayeeChoice } from "@/lib/payees";
import type { Rule } from "@/lib/rules";
import { ruleSchema, type RuleInput } from "@/lib/schemas";
import { tagDot, type TagOption } from "@/lib/tags";
import { cn } from "@/lib/utils";
import { deleteRule, orderRules, saveRule, setRuleEnabled } from "@/server/actions";

type Category = { id: string; name: string; icon: string | null };
type Options = { categories: Record<"expense" | "income", Category[]>; tags: TagOption[]; payees: PayeeChoice[]; baseCurrency: string };

const amountText = (value: string | null, format: Format) => (value ? format.input(parseAmount(value) ?? 0n) : "");

function RuleForm({ rule, categories, tags, payees, baseCurrency, onDone, onCancel }: Options & { rule?: Rule; onDone: () => void; onCancel: () => void }) {
  const format = useFormat();
  const [serverError, setServerError] = useState<string>();
  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<RuleInput>({
    resolver: zodResolver(ruleSchema) as Resolver<RuleInput>,
    defaultValues: {
      match: rule?.match ?? "",
      type: rule?.type ?? "expense",
      amountOver: amountText(rule?.amountOver ?? null, format),
      categoryId: rule?.categoryId ?? "",
      tagId: rule?.tagId ?? "",
      payee: rule?.payee ?? "",
    },
  });
  useDialogForm({ dirty: isDirty, busy: isSubmitting });
  const type = useWatch({ control, name: "type" });

  async function onSubmit(values: RuleInput) {
    setServerError(undefined);
    const result = await saveRule(values, rule?.id);
    if (!result.ok) return setServerError(result.error);
    onDone();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-4 flex flex-col gap-4">
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-sm font-semibold">If a transaction…</legend>
        <SelectField
          control={control}
          name="type"
          label="Is"
          items={[
            { value: "expense", label: "An expense" },
            { value: "income", label: "Income" },
          ]}
        />
        <TextField label="Has a payee or description containing" autoComplete="off" error={errors.match?.message} {...register("match")} />
        <TextField
          label={`And is over, in ${baseCurrency} (optional)`}
          description="Amounts in other currencies are converted first."
          inputMode="decimal"
          autoComplete="off"
          error={errors.amountOver?.message}
          {...register("amountOver")}
        />
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-sm font-semibold">Then…</legend>
        <SelectField
          control={control}
          name="categoryId"
          label="Set the category"
          placeholder="Leave as it is"
          items={[
            { value: "", label: "Leave as it is" },
            ...categories[type].map((c) => ({ value: c.id, label: `${categoryIcon(c.icon, type)} ${c.name}` })),
          ]}
        />
        {tags.length > 0 && (
          <SelectField
            control={control}
            name="tagId"
            label="Add a tag"
            placeholder="No tag"
            items={[{ value: "", label: "No tag" }, ...tags.map((t) => ({ value: t.id, label: t.name }))]}
          />
        )}
        <PayeeField control={control} name="payee" label="Change the payee to (optional)" payees={payees} />
      </fieldset>
      <FormError message={serverError} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : rule ? "Save changes" : "Add rule"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <Badge variant="secondary" className="max-w-full gap-1 truncate">
      {children}
    </Badge>
  );
}

function RuleDialog({ editing, onClose, ...options }: Options & { editing: Rule | "new" | undefined; onClose: () => void }) {
  const toast = useToast();
  // The title stays as it was while the dialog animates closed.
  const [last, setLast] = useState(editing);
  if (editing && editing !== last) setLast(editing);
  return (
    <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>{(editing ?? last) === "new" ? "Add rule" : "Edit rule"}</DialogTitle>
        <DialogDescription>Applies to transactions you add or import from now on. Past ones only when you ask.</DialogDescription>
        {editing && (
          <RuleForm
            {...options}
            rule={editing === "new" ? undefined : editing}
            onCancel={onClose}
            onDone={() => {
              toast.success(editing === "new" ? "Rule added" : "Rule saved");
              onClose();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** "Add rule" with its dialog. */
export function AddRuleButton(options: Options) {
  const canEdit = useCanEdit();
  const [open, setOpen] = useState(false);
  if (!canEdit) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="size-4" /> Add rule
      </Button>
      <RuleDialog {...options} editing={open ? "new" : undefined} onClose={() => setOpen(false)} />
    </>
  );
}

/** The user's rules in the order they apply: edit, delete and reorder; searched from the header. */
export function RuleList({ rules, categories, tags, payees, baseCurrency }: Options & { rules: Rule[] }) {
  const format = useFormat();
  const canEdit = useCanEdit();
  const toast = useToast();
  const { query: search } = useListControls();
  const [editing, setEditing] = useState<Rule | "new">();
  const [removing, setRemoving] = useState<Rule>();
  // The order shown while a rule is being dragged.
  const [drag, setDrag] = useState<{ id: string; order: Rule[] }>();
  const [, startTransition] = useTransition();
  // A moved rule stays where it was dropped while the new order is saved.
  const [ordered, setOrdered] = useOptimistic(rules);

  const all = [...categories.expense, ...categories.income];
  const categoryName = (rule: Rule) => {
    const category = all.find((c) => c.id === rule.categoryId);
    return category && `${categoryIcon(category.icon, rule.type)} ${category.name}`;
  };
  const needle = search.trim().toLowerCase();
  // A part of the list has no order to change.
  const fixed = Boolean(needle) || !canEdit;
  const shown = (drag?.order ?? ordered).filter((rule) =>
    [rule.match, rule.payee, categoryName(rule), tags.find((t) => t.id === rule.tagId)?.name].some((v) => v?.toLowerCase().includes(needle)),
  );

  function toggle(id: string, enabled: boolean) {
    startTransition(async () => {
      setOrdered(ordered.map((r) => (r.id === id ? { ...r, enabled } : r)));
      const result = await setRuleEnabled(id, enabled);
      if (!result.ok) toast.error(result.error);
    });
  }

  function save(next: Rule[]) {
    startTransition(async () => {
      setOrdered(next);
      const result = await orderRules(next.map((r) => r.id));
      if (!result.ok) toast.error(result.error);
    });
  }

  const moved = (list: Rule[], id: string, to: number) => {
    const from = list.findIndex((r) => r.id === id);
    if (from < 0 || to < 0 || to >= list.length || from === to) return list;
    const next = [...list];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
  };

  // Pointer events, not the browser's drag and drop, so that a finger can drag as well as a mouse.
  function startDrag(id: string) {
    let order = ordered;
    setDrag({ id, order });
    const follow = (event: PointerEvent) => {
      // Near the top or bottom of the window, the page comes along.
      if (event.clientY < 80) window.scrollBy(0, -12);
      else if (event.clientY > window.innerHeight - 40) window.scrollBy(0, 12);
      const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-rule]");
      const over = order.findIndex((r) => r.id === row?.dataset.rule);
      const from = order.findIndex((r) => r.id === id);
      if (!row || over < 0 || over === from) return;
      // Only once past the middle of a row, or two rows of different heights would keep swapping.
      const { top, height } = row.getBoundingClientRect();
      if (over > from ? event.clientY < top + height / 2 : event.clientY > top + height / 2) return;
      order = moved(order, id, over);
      setDrag({ id, order });
    };
    const stop = (event: PointerEvent) => {
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setDrag(undefined);
      if (event.type === "pointerup" && order !== ordered) save(order);
    };
    window.addEventListener("pointermove", follow);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  return (
    <div className="flex flex-col gap-3">
      {rules.length === 0 ? (
        <EmptyState
          icon={<Workflow className="size-5" />}
          title="No rules yet"
          description="For example: when the payee contains “market”, set the category to Groceries."
          action={<AddRuleButton categories={categories} tags={tags} payees={payees} baseCurrency={baseCurrency} />}
          className="border-0 py-8"
        />
      ) : (
        <>
          {shown.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No rules match.</p>}
          <ol className="divide-y divide-border">
            {shown.map((rule) => {
              const index = ordered.indexOf(rule);
              const tag = tags.find((t) => t.id === rule.tagId);
              return (
                <li
                  key={rule.id}
                  data-rule={rule.id}
                  onPointerDown={(event) => {
                    // A mouse can take the row anywhere but on a control; a finger takes the handle, so it can still scroll.
                    const target = event.target as Element;
                    if (fixed || event.button !== 0 || !event.currentTarget.contains(target)) return;
                    const handle = target.closest("[data-handle]");
                    if (!handle && (event.pointerType !== "mouse" || target.closest("button, a, [role=switch], input"))) return;
                    event.preventDefault();
                    startDrag(rule.id);
                  }}
                  className={cn("flex items-center gap-3 py-2", !fixed && "cursor-grab", drag && "cursor-grabbing select-none", drag?.id === rule.id && "bg-accent")}
                >
                  <button
                    type="button"
                    data-handle
                    aria-label={`Move rule “${rule.match}”: drag, or press the up and down arrow keys`}
                    onKeyDown={(event) => {
                      const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
                      if (!step) return;
                      event.preventDefault();
                      const handle = event.currentTarget;
                      const next = moved(ordered, rule.id, index + step);
                      if (next !== ordered) save(next);
                      // Moving the row can drop the focus.
                      requestAnimationFrame(() => handle.focus());
                    }}
                    className={cn(
                      "-mx-1.5 flex h-9 w-7 shrink-0 touch-none items-center justify-center rounded text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      needle && "invisible",
                      !canEdit && "hidden",
                    )}
                  >
                    <GripVertical className="size-4" aria-hidden="true" />
                  </button>
                  <div
                    className={cn(
                      "grid min-w-0 flex-1 gap-2 text-sm md:grid-cols-[1fr_auto_1fr] md:items-center md:gap-4",
                      !rule.enabled && "opacity-50",
                    )}
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      {!rule.enabled && <Badge variant="outline">Off</Badge>}
                      <span className="text-muted-foreground">If {rule.type === "expense" ? "an expense" : "income"} from</span>
                      <Chip>contains “{rule.match}”</Chip>
                      {rule.amountOver && <Chip>over {format.money(rule.amountOver, baseCurrency)}</Chip>}
                    </div>
                    <ArrowRight className="hidden size-4 text-muted-foreground md:block" aria-hidden="true" />
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      {categoryName(rule) && (
                        <>
                          <span className="text-muted-foreground">Categorise as</span>
                          <Chip>{categoryName(rule)}</Chip>
                        </>
                      )}
                      {tag && (
                        <>
                          <span className="text-muted-foreground">Tag</span>
                          <Chip>
                            <span className={cn("size-2 rounded-full", tagDot(tag.color))} aria-hidden="true" />
                            {tag.name}
                          </Chip>
                        </>
                      )}
                      {rule.payee && (
                        <>
                          <span className="text-muted-foreground">Rename to</span>
                          <Chip>{rule.payee}</Chip>
                        </>
                      )}
                      {!categoryName(rule) && !tag && !rule.payee && (
                        <span className="text-muted-foreground">Nothing: what it set was removed or archived.</span>
                      )}
                    </div>
                  </div>
                  <Switch
                    checked={rule.enabled}
                    disabled={!canEdit}
                    onCheckedChange={(enabled) => toggle(rule.id, enabled)}
                    aria-label={`Rule “${rule.match}” on`}
                  />
                  <Menu>
                    <MenuTrigger
                      render={<Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={`Actions for rule “${rule.match}”`} />}
                    >
                      <MoreHorizontal className="size-4" />
                    </MenuTrigger>
                    <MenuContent align="end">
                      <EditOnly>
                        <MenuItem onClick={() => setEditing(rule)}>
                          <Pencil className="size-4" /> Edit
                        </MenuItem>
                      </EditOnly>
                      {canEdit && rule.enabled && (
                        <MenuLinkItem closeOnClick render={<Link href={`/rules/${rule.id}`} />}>
                          <ListRestart className="size-4" /> Apply to past transactions
                        </MenuLinkItem>
                      )}
                      <HistoryMenuItem filters={{ item: rule.id }} />
                      <EditOnly>
                        <MenuSeparator />
                        <MenuItem onClick={() => setRemoving(rule)} className="text-destructive">
                          <Trash2 className="size-4" /> Delete
                        </MenuItem>
                      </EditOnly>
                    </MenuContent>
                  </Menu>
                </li>
              );
            })}
          </ol>
        </>
      )}

      <RuleDialog editing={editing} onClose={() => setEditing(undefined)} categories={categories} tags={tags} payees={payees} baseCurrency={baseCurrency} />

      <ConfirmDialog
        open={Boolean(removing)}
        onOpenChange={(open) => !open && setRemoving(undefined)}
        title={`Delete the rule for “${removing?.match}”?`}
        description="Transactions it already filled in stay as they are."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          const result = await deleteRule(removing!.id);
          if (!result.ok) {
            toast.error(result.error);
            return false;
          }
          toast.success("Rule deleted");
        }}
      />
    </div>
  );
}
