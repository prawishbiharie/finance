/** Shared class strings used across the Base UI wrappers. */

export const focusRing =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/** Text is larger on touch screens: iPhones zoom the page in on a field with small text. */
export const fieldBase =
  "w-full rounded-md border border-input bg-transparent px-3 text-sm pointer-coarse:text-base text-foreground shadow-xs placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 data-disabled:cursor-not-allowed data-disabled:opacity-50 data-invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50";

export const popupBase =
  "rounded-lg border border-border bg-popover text-popover-foreground shadow-lg outline-none transition-[opacity,scale] duration-150 origin-(--transform-origin) data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0";

export const positionerBase = "z-50 outline-none";

export const itemBase =
  "relative flex cursor-default select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50";

export const backdropBase =
  "fixed inset-0 z-50 bg-black/40 transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0";

/** More room to press than a small control shows. The control itself has to be positioned (`relative`). */
export const hitArea = "after:absolute after:-inset-2";

/** Icon-only close button pinned to the top-right corner of dialogs and sheets. */
export const closeButton =
  "absolute top-4 right-4 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground " +
  `${hitArea} ${focusRing}`;

/** A row of options with the current one raised: tabs and segmented controls. */
export const segmentedTrack = "relative inline-flex w-fit items-center gap-1 rounded-lg bg-muted p-1";
export const segmentedItem =
  "relative z-10 inline-flex h-7 after:absolute after:inset-x-0 after:-inset-y-1 items-center justify-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground data-disabled:pointer-events-none data-disabled:opacity-50";

/** A white, bordered surface for controls that sit on the page background. */
export const controlSurface = "rounded-lg border border-card-border bg-background p-1 shadow-card";

/** Shared placement props for floating popups (menus, popovers, tooltips…). */
export type PositionerProps = {
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  sideOffset?: number;
};
