"use client";

import { useState, useSyncExternalStore, useTransition } from "react";

import { setSidebarCollapsed, useSidebarCollapsed } from "@/components/layout/sidebar-state";
import { useThemeChange } from "@/components/layout/theme-toggle";
import { FormatSettingsCard } from "@/components/settings/format-settings";
import { ThemePicker } from "@/components/settings/theme-picker";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { EditOnly } from "@/components/workspace";
import { setGettingStartedHidden } from "@/server/actions";

const subscribeNever = () => () => {};

/** True after hydration; the theme is only known in the browser. */
function useMounted() {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}

/**
 * The theme, the sidebar and the dashboard's getting-started list live in this browser: theme and
 * sidebar in local storage, the list in a cookie (`setupHidden` comes from the server). How dates
 * and amounts are written is kept with the person's account.
 */
export function DisplaySettings({ setupHidden }: { setupHidden: boolean }) {
  // The server's value is only the starting point: the switch keeps its own state after a change.
  const [hidden, setHidden] = useState(setupHidden);
  const [pending, startTransition] = useTransition();
  const mounted = useMounted();
  const { theme, change } = useThemeChange();
  const folded = useSidebarCollapsed();

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>How the app looks on this device.</CardDescription>
        </CardHeader>
        <CardContent className="pt-5">
          <ThemePicker value={mounted ? (theme ?? "system") : undefined} onChange={change} />
        </CardContent>
      </Card>

      <FormatSettingsCard />

      <Card>
        <CardHeader>
          <CardTitle>Sidebar</CardTitle>
          <CardDescription>On wide screens. The button next to the logo does the same.</CardDescription>
        </CardHeader>
        <CardContent>
          <label className="flex items-center justify-between gap-4">
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">Show icons only</span>
              <span className="text-sm text-muted-foreground">Fold the sidebar to a narrow rail; labels show on hover.</span>
            </span>
            <Switch checked={folded} onCheckedChange={(checked) => setSidebarCollapsed(checked)} />
          </label>
        </CardContent>
      </Card>

      <EditOnly>
        <Card>
          <CardHeader>
            <CardTitle>Dashboard</CardTitle>
            <CardDescription>What the dashboard shows on this device.</CardDescription>
          </CardHeader>
          <CardContent>
            <label className="flex items-center justify-between gap-4">
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">Show getting started</span>
                <span className="text-sm text-muted-foreground">The first-steps list, until every step is done.</span>
              </span>
              <Switch
                checked={!hidden}
                disabled={pending}
                onCheckedChange={(checked) => {
                  setHidden(!checked);
                  startTransition(async () => {
                    await setGettingStartedHidden(!checked);
                  });
                }}
              />
            </label>
          </CardContent>
        </Card>
      </EditOnly>
    </>
  );
}
