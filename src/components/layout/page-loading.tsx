import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { headerInset } from "./app-page";

/**
 * Loading states for pages, in the shape of `AppPage`. Every page reads per-user data at request
 * time, so each page folder has a `loading.tsx` that re-exports one of these: a loading state only
 * covers the page in its own folder, not the routes nested below it.
 */

/** The title row: in the header bar from `lg` up, like `AppPage`'s. */
function HeaderSkeleton() {
  return (
    <div
      className={cn("flex flex-col gap-2 px-4 pt-6 sm:px-6 lg:h-16 lg:flex-row lg:items-center lg:px-8 lg:pt-0", headerInset)}
    >
      <Skeleton className="h-7 w-48 lg:h-6" />
    </div>
  );
}

const body = "flex flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8";

/** Overview and list pages: header, a row of tiles, then a card. */
export function PageLoading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <HeaderSkeleton />
      <div className={body}>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </div>
  );
}

/** Add and edit pages: header, the page's title, then one form card. */
export function FormPageLoading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <HeaderSkeleton />
      <div className={body}>
        <Skeleton className="-mb-2 h-6 w-40" />
        <Skeleton className="h-96 w-full max-w-3xl rounded-xl" />
      </div>
    </div>
  );
}

/** One item's page: a wide main column and a narrow side column. */
export function DetailPageLoading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <HeaderSkeleton />
      <div className={body}>
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-3">
          <Skeleton className="h-96 rounded-xl xl:col-span-2" />
          <Skeleton className="h-52 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/** A section inside a frame that stays on screen (settings): just its cards. */
export function SectionLoading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-6">
      <Skeleton className="h-56 rounded-xl" />
      <Skeleton className="h-40 rounded-xl" />
    </div>
  );
}
