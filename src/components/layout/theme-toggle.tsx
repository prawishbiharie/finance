"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useRef } from "react";

import { Button } from "@/components/ui/button";
import { Menu, MenuContent, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu";
import type { PositionerProps } from "@/components/ui/styles";

const TRANSITION_MS = 350;

/**
 * The chosen theme ("light", "dark" or "system"; undefined until mounted) and a setter that
 * cross-fades the colours (unless reduced motion is on).
 */
export function useThemeChange() {
  const { theme, setTheme } = useTheme();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function change(next: string) {
    const root = document.documentElement;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!reduceMotion) {
      // Enables the colour cross-fade defined in globals.css for a short moment.
      root.classList.add("theme-transition");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => root.classList.remove("theme-transition"), TRANSITION_MS + 50);
    }
    setTheme(next);
  }

  return { theme, change };
}

/** The light / dark / system choices, for the theme button. */
function ThemeMenuItems({ theme, onChange }: { theme: string | undefined; onChange: (next: string) => void }) {
  return (
    <MenuRadioGroup value={theme ?? "system"} onValueChange={(value) => onChange(String(value))}>
      <MenuRadioItem value="light">
        <Sun className="size-4" /> Light
      </MenuRadioItem>
      <MenuRadioItem value="dark">
        <Moon className="size-4" /> Dark
      </MenuRadioItem>
      <MenuRadioItem value="system">
        <Monitor className="size-4" /> System
      </MenuRadioItem>
    </MenuRadioGroup>
  );
}

/** Light / dark / system button for the signed-out and setup pages. `side` and `align` place the menu (default: below, right-aligned). */
export function ThemeToggle({ side, align = "end" }: Pick<PositionerProps, "side" | "align">) {
  const { theme, change } = useThemeChange();

  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            aria-label="Change theme"
            className="group relative overflow-hidden rounded-full transition-transform duration-200 hover:scale-105 active:scale-95"
          />
        }
      >
        {/* Sun and moon sit on top of each other and rotate/scale into place. */}
        <Sun
          data-theme-icon
          className="absolute size-4 rotate-0 scale-100 transition-all duration-500 ease-out group-hover:rotate-45 motion-reduce:transition-none dark:-rotate-90 dark:scale-0 dark:group-hover:-rotate-90"
        />
        <Moon
          data-theme-icon
          className="absolute size-4 rotate-90 scale-0 transition-all duration-500 ease-out motion-reduce:transition-none dark:rotate-0 dark:scale-100 dark:group-hover:-rotate-12"
        />
      </MenuTrigger>
      <MenuContent side={side} align={align} className="min-w-36">
        <ThemeMenuItems theme={theme} onChange={change} />
      </MenuContent>
    </Menu>
  );
}
