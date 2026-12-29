"use client";

import "react-grid-layout/css/styles.css";

import { ArrowDown, ArrowUp, Check, LayoutGrid, Plus, Settings2, SlidersHorizontal, X } from "lucide-react";
import { createContext, use, useState, useTransition } from "react";
import GridLayout, { useContainerWidth, type Layout } from "react-grid-layout";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  balanceMetrics,
  compact,
  defaultLayout,
  freeSpot,
  GRID_COLUMNS,
  GRID_GAP,
  inReadingOrder,
  MAX_WIDGETS,
  metrics,
  moveInList,
  periodOf,
  periods,
  ROW_HEIGHT,
  widgetType,
  widgetTypes,
  type Metric,
  type Period,
  type WidgetItem,
  type WidgetSettings,
  type WidgetTypeId,
} from "@/lib/dashboard";
import { cn } from "@/lib/utils";
import { saveDashboardLayout } from "@/server/dashboard-actions";

type Board = {
  items: WidgetItem[];
  editing: boolean;
  saving: boolean;
  /** Widget types not offered for this user. */
  unavailable: WidgetTypeId[];
  change: (items: WidgetItem[]) => void;
  start: () => void;
  cancel: () => void;
  done: () => void;
};

const BoardContext = createContext<Board | null>(null);

function useBoard() {
  const board = use(BoardContext);
  if (!board) throw new Error("Missing BoardProvider");
  return board;
}

/** Holds the arrangement while the page is open. Every change is saved as it is made. */
export function BoardProvider({
  initial,
  unavailable,
  children,
}: {
  initial: WidgetItem[];
  unavailable: WidgetTypeId[];
  children: React.ReactNode;
}) {
  const toast = useToast();
  const [items, setItems] = useState(initial);
  /** The arrangement when editing began, for Cancel; null when not editing. */
  const [before, setBefore] = useState<WidgetItem[] | null>(null);
  const [saving, startTransition] = useTransition();

  function change(next: WidgetItem[]) {
    setItems(next);
    startTransition(async () => {
      const result = await saveDashboardLayout({ items: next });
      if (!result.ok) toast.error(result.error);
    });
  }

  const board: Board = {
    items,
    editing: before !== null,
    saving,
    unavailable,
    change,
    start: () => setBefore(items),
    cancel: () => {
      if (before && JSON.stringify(before) !== JSON.stringify(items)) change(before);
      setBefore(null);
    },
    done: () => setBefore(null),
  };
  return <BoardContext value={board}>{children}</BoardContext>;
}

/** The header buttons: Customise, and while editing what can be done with the whole board. */
export function BoardActions() {
  const board = useBoard();
  const [adding, setAdding] = useState(false);

  if (!board.editing) {
    return (
      <Button variant="outline" onClick={board.start}>
        <SlidersHorizontal className="size-4" /> Customise
      </Button>
    );
  }
  return (
    <>
      <Button variant="ghost" onClick={() => board.change(defaultLayout.items)}>
        Reset
      </Button>
      <Button variant="outline" onClick={() => setAdding(true)} disabled={board.items.length >= MAX_WIDGETS}>
        <Plus className="size-4" /> Add widget
      </Button>
      <Button variant="outline" onClick={board.cancel}>
        Cancel
      </Button>
      <Button onClick={board.done}>
        <Check className="size-4" /> Done
      </Button>
      <AddWidgetDialog open={adding} onOpenChange={setAdding} />
    </>
  );
}

/**
 * The widgets on screen. The others stay in the arrangement, so that one which can't be offered
 * right now (a hidden getting-started list) is back in its place when it can.
 */
const offeredItems = ({ items, unavailable }: Pick<Board, "items" | "unavailable">) => items.filter((i) => !unavailable.includes(i.type));

/** Tells two widgets of one type apart. */
const newId = (type: WidgetTypeId) => `${type}-${Date.now().toString(36)}`;

function AddWidgetDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const board = useBoard();
  const offered = (Object.keys(widgetTypes) as WidgetTypeId[]).filter(
    (type) => !board.unavailable.includes(type) && !(type === "gettingStarted" && board.items.some((i) => i.type === type)),
  );

  function add(type: WidgetTypeId) {
    const { w, h } = widgetType(type);
    const id = newId(type);
    board.change([...board.items, { id, type, w, h, ...freeSpot(offeredItems(board), w, h), settings: {} }]);
    onOpenChange(false);
    // Once it is on the board, bring it into view.
    setTimeout(() => document.querySelector(`[data-widget="${id}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 100);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogTitle>Add a widget</DialogTitle>
        <DialogDescription>The same widget can be added twice, each with its own settings.</DialogDescription>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {offered.map((type) => (
            <li key={type}>
              <button
                type="button"
                onClick={() => add(type)}
                className="flex h-full w-full cursor-pointer flex-col gap-0.5 rounded-lg border border-border p-3 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="text-sm font-medium">{widgetTypes[type].title}</span>
                <span className="text-xs text-muted-foreground">{widgetTypes[type].description}</span>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

const hasSettings = (item: WidgetItem) => Boolean(widgetType(item.type).periods || widgetType(item.type).accounts || widgetType(item.type).everyday);

/** A widget's name, telling single figures and narrowed widgets apart. */
function nameOf(item: WidgetItem) {
  return item.type === "figure" ? metrics[item.settings.metric ?? "netWorth"] : widgetTypes[item.type].title;
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium">{label}</span>
      <Select items={options} value={value} onValueChange={(next) => next && onChange(next as T)}>
        <SelectTrigger aria-label={label} className="w-52">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function SettingsForm({
  item,
  accounts,
  onSave,
  onClose,
}: {
  item: WidgetItem;
  accounts: { id: string; name: string }[];
  onSave: (settings: WidgetSettings) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(item.settings);
  const spec = widgetType(item.type);
  const metric = draft.metric ?? "netWorth";
  const showPeriod = spec.periods && !(item.type === "figure" && balanceMetrics.includes(metric));
  const picked = draft.accounts ?? [];

  return (
    <>
      <div className="mt-4 flex flex-col gap-4">
        {item.type === "figure" && (
          <Choice
            label="Number"
            value={metric}
            options={(Object.keys(metrics) as Metric[]).map((value) => ({ value, label: metrics[value] }))}
            onChange={(value) => setDraft({ ...draft, metric: value })}
          />
        )}
        {showPeriod && (
          <Choice
            label="Period"
            value={periodOf({ type: item.type, settings: draft })!}
            options={spec.periods!.map((value: Period) => ({ value, label: periods[value] }))}
            onChange={(value) => setDraft({ ...draft, period: value })}
          />
        )}
        {spec.everyday && (
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <Checkbox className="mt-0.5" checked={draft.everyday !== false} onCheckedChange={(checked) => setDraft({ ...draft, everyday: checked ? undefined : false })} />
            <span>
              Include everyday spending
              <span className="block text-xs text-muted-foreground">Your average of the last three months, apart from recurring items and bills.</span>
            </span>
          </label>
        )}
        {spec.accounts && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Accounts</legend>
            <p className="text-xs text-muted-foreground">Tick none to include them all.</p>
            {accounts.map((account) => (
              <label key={account.id} className="flex cursor-pointer items-center gap-2 text-sm">
                <Checkbox
                  checked={picked.includes(account.id)}
                  onCheckedChange={(checked) =>
                    setDraft({ ...draft, accounts: checked ? [...picked, account.id] : picked.filter((id) => id !== account.id) })
                  }
                />
                {account.name}
              </label>
            ))}
          </fieldset>
        )}
      </div>
      <DialogFooter className="mt-4">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          onClick={() => {
            onSave(draft);
            onClose();
          }}
        >
          Apply
        </Button>
      </DialogFooter>
    </>
  );
}

const iconButton = "board-control size-8 bg-background";

/**
 * The widgets on their grid. Read-only it is a plain CSS grid (one column when narrow), so it
 * renders on the server; while editing, wide screens drag and resize, narrow ones reorder.
 */
export function Board({ content, accounts }: { content: Record<string, React.ReactNode>; accounts: { id: string; name: string }[] }) {
  const board = useBoard();
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const { containerRef, width, mounted } = useContainerWidth({ measureBeforeMount: true });
  const offered = offeredItems(board);
  const items = board.editing ? offered : compact(offered);
  /** Moves a widget among those on screen. */
  const move = (id: string, by: -1 | 1) => board.change([...moveInList(offered, id, by), ...board.items.filter((i) => !offered.includes(i))]);
  const wide = mounted && width >= 672;
  const settingsItem = board.items.find((i) => i.id === settingsFor);

  const body = (item: WidgetItem) => content[item.id] ?? <Skeleton className="h-full min-h-32 w-full rounded-xl" />;

  function applyLayout(layout: Layout) {
    const at = new Map(layout.map((l) => [l.i, l]));
    // Rearranging the grid also sets the order widgets stack in on a phone.
    const next = inReadingOrder(
      board.items.map((item) => {
        const { x, y, w, h } = at.get(item.id) ?? item;
        return { ...item, x, y, w, h };
      }),
    );
    if (JSON.stringify(next) !== JSON.stringify(board.items)) board.change(next);
  }

  const editable = (item: WidgetItem, reorder: boolean, index: number) => (
    <div className="relative h-full">
      <div inert className="h-full overflow-hidden [&>*]:h-full [&>*]:overflow-hidden">
        {body(item)}
      </div>
      <div className={cn("absolute inset-0 rounded-xl border-2 border-dashed border-primary/60", !reorder && "cursor-grab active:cursor-grabbing")}>
        <div className="absolute inset-x-0 top-0 flex items-center gap-1 rounded-t-xl border-b border-border bg-background py-1 pr-1 pl-3">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{nameOf(item)}</span>
          {reorder && (
            <>
              <Button variant="ghost" size="icon" className={iconButton} aria-label={`Move ${nameOf(item)} up`} disabled={index === 0} onClick={() => move(item.id, -1)}>
                <ArrowUp className="size-4" />
              </Button>
              <Button variant="ghost" size="icon" className={iconButton} aria-label={`Move ${nameOf(item)} down`} disabled={index === items.length - 1} onClick={() => move(item.id, 1)}>
                <ArrowDown className="size-4" />
              </Button>
            </>
          )}
          {hasSettings(item) && (
            <Button variant="ghost" size="icon" className={iconButton} aria-label={`${nameOf(item)} settings`} onClick={() => setSettingsFor(item.id)}>
              <Settings2 className="size-4" />
            </Button>
          )}
          <Button variant="ghost" size="icon" className={iconButton} aria-label={`Remove ${nameOf(item)}`} onClick={() => board.change(board.items.filter((i) => i.id !== item.id))}>
            <X className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className="@container min-w-0">
      {items.length === 0 ? (
        <EmptyState
          icon={<LayoutGrid className="size-5" />}
          title="Your dashboard is empty"
          description={board.editing ? "Use Add widget to choose what to see." : "Press Customise to add widgets."}
        />
      ) : !board.editing ? (
        <div className="flex flex-col gap-4 @2xl:grid @2xl:grid-cols-12" style={{ gridAutoRows: ROW_HEIGHT }}>
          {items.map((item) => (
            <div
              key={item.id}
              data-widget={item.id}
              className="min-w-0 @2xl:min-h-0 @2xl:[&>*]:h-full @2xl:[&>*]:overflow-y-auto @2xl:[&>*]:[scrollbar-color:var(--color-border)_transparent] @2xl:[&>*]:[scrollbar-width:thin]"
              style={{ gridColumn: `${item.x + 1} / span ${item.w}`, gridRow: `${item.y + 1} / span ${item.h}` }}
            >
              {body(item)}
            </div>
          ))}
        </div>
      ) : wide ? (
        <GridLayout
          width={width}
          layout={items.map((item) => ({
            i: item.id,
            x: item.x,
            y: item.y,
            w: item.w,
            h: item.h,
            minW: widgetType(item.type).minW,
            minH: widgetType(item.type).minH,
          }))}
          gridConfig={{ cols: GRID_COLUMNS, rowHeight: ROW_HEIGHT, margin: [GRID_GAP, GRID_GAP], containerPadding: [0, 0] }}
          dragConfig={{ cancel: ".board-control" }}
          onDragStop={applyLayout}
          onResizeStop={applyLayout}
        >
          {items.map((item, index) => (
            <div key={item.id} data-widget={item.id}>
              {editable(item, false, index)}
            </div>
          ))}
        </GridLayout>
      ) : (
        <div className="flex flex-col gap-4">
          {items.map((item, index) => (
            <div key={item.id} data-widget={item.id} className="h-40">
              {editable(item, true, index)}
            </div>
          ))}
        </div>
      )}
      <Dialog open={settingsItem !== undefined} onOpenChange={(open) => !open && setSettingsFor(null)}>
        <DialogContent>
          {settingsItem && (
            <>
              <DialogTitle>{nameOf(settingsItem)}</DialogTitle>
              <DialogDescription>Settings for this widget only.</DialogDescription>
              <SettingsForm
                item={settingsItem}
                accounts={accounts}
                onClose={() => setSettingsFor(null)}
                onSave={(settings) => board.change(board.items.map((i) => (i.id === settingsItem.id ? { ...i, settings } : i)))}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
