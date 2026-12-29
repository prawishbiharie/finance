"use client";

/**
 * First stop for keyboard users: jumps past the header buttons and sidebar to the element with
 * id `target` (the layout's page column: title row and actions first). Hidden until focused.
 * Focuses the target directly so the address keeps no hash; without JavaScript the plain anchor
 * does the same.
 */
export function SkipLink({ target }: { target: string }) {
  return (
    <a
      href={`#${target}`}
      onClick={(event) => {
        const element = document.getElementById(target);
        if (!element) return;
        event.preventDefault();
        element.focus();
      }}
      className="fixed left-3 top-3 z-50 -translate-y-20 rounded-md bg-background px-3 py-2 text-sm font-medium shadow-lg outline-none ring-2 ring-ring transition-transform focus:translate-y-0 motion-reduce:transition-none"
    >
      Skip to content
    </a>
  );
}
