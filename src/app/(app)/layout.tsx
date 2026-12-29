import { Suspense } from "react";

import { AppSidebar } from "@/components/layout/app-sidebar";
import { CommandPalette } from "@/components/layout/command-palette";
import { PageLoading } from "@/components/layout/page-loading";
import { SkipLink } from "@/components/layout/skip-link";
import { WorkspaceFrame, WorkspaceMenu } from "@/components/layout/workspace-frame";
import { NoticeCount, NoticeDot } from "@/components/notifications/notifications";
import { PayeePicturesProvider } from "@/components/payee-pictures";
import { PayeePicturesLoader } from "@/components/payee-pictures-loader";
import { RateSync } from "@/components/rate-sync";
import { AddTransaction } from "@/components/transactions/add-transaction";
import { Skeleton } from "@/components/ui/skeleton";
import { EditOnly } from "@/components/workspace";

/** The page column, where the skip link lands. */
const CONTENT_ID = "content";

/**
 * Signed-in area: header bar and sidebar (or mobile top bar) plus the page, which takes the full
 * width next to the sidebar (or the folded rail), plus what opens from anywhere: the command
 * palette and the add-transaction dialog. The proxy turns away visitors without a session
 * cookie; every page still checks the session itself (`requireFinance()` or `requireSession()`),
 * because layouts and pages render in parallel. `WorkspaceFrame` tells what is inside it which
 * workspace is open and whether the person can change it.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <PayeePicturesProvider>
      <div className="flex min-h-dvh flex-col">
        <SkipLink target={CONTENT_ID} />
        <AppSidebar
          workspace={
            <Suspense fallback={<Skeleton className="h-11 w-full rounded-lg" />}>
              <WorkspaceMenu />
            </Suspense>
          }
          railWorkspace={
            <Suspense fallback={<Skeleton className="size-9 rounded-lg" />}>
              <WorkspaceMenu variant="rail" />
            </Suspense>
          }
          compactWorkspace={
            <Suspense fallback={<Skeleton className="size-9 rounded-lg" />}>
              <WorkspaceMenu variant="compact" />
            </Suspense>
          }
          noticeDot={
            <Suspense fallback={null}>
              <NoticeDot />
            </Suspense>
          }
          noticeCount={
            <Suspense fallback={null}>
              <NoticeCount />
            </Suspense>
          }
        />
        <div
          id={CONTENT_ID}
          tabIndex={-1}
          className="flex min-w-0 flex-1 flex-col outline-none transition-[padding] duration-200 ease-out motion-reduce:transition-none lg:pl-60 lg:collapsed:pl-16"
        >
          <Suspense fallback={<PageLoading />}>
            <WorkspaceFrame>{children}</WorkspaceFrame>
          </Suspense>
        </div>
        <Suspense fallback={null}>
          <WorkspaceFrame>
            <CommandPalette />
            <EditOnly>
              <AddTransaction />
            </EditOnly>
          </WorkspaceFrame>
        </Suspense>
        <Suspense fallback={null}>
          <RateSync />
        </Suspense>
        <Suspense fallback={null}>
          <PayeePicturesLoader />
        </Suspense>
      </div>
    </PayeePicturesProvider>
  );
}
