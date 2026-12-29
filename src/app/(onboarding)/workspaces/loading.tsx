import { Skeleton } from "@/components/ui/skeleton";

/** The card with the choices while they load. */
export default function WorkspacesLoading() {
  return <Skeleton aria-busy="true" aria-label="Loading" className="h-64 w-full rounded-xl" />;
}
