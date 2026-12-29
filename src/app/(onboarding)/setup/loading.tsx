import { Skeleton } from "@/components/ui/skeleton";

/** The setup card while the session and settings load. */
export default function SetupLoading() {
  return <Skeleton aria-busy="true" aria-label="Loading" className="h-96 w-full rounded-xl" />;
}
