import { io } from "next/cache";
import { Suspense } from "react";

import { AppPage } from "@/components/layout/app-page";
import { requireSession } from "@/lib/session";
import { isAppOwner } from "@/server/sign-up";
import { SettingsNav } from "./settings-nav";

/** Settings frame: the section menu's cards on the left, the section's cards across the rest. */
export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return (
    <AppPage title="Settings">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <Suspense fallback={<SettingsNav />}>
          <OwnSettingsNav />
        </Suspense>
        {/* In settings a card's title sits on its own rule, above the content. */}
        <div className="flex min-w-0 flex-1 flex-col gap-6 [&_[data-slot=card-header]]:border-b [&_[data-slot=card-header]]:border-border [&_[data-slot=card-header]+*]:pt-5">
          {children}
        </div>
      </div>
    </AppPage>
  );
}

/** The same menu, with the App group for whoever runs the app. */
async function OwnSettingsNav() {
  const { user } = await requireSession();
  await io();
  return <SettingsNav appOwner={await isAppOwner(user.id)} />;
}
