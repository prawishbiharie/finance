import { Badge } from "@/components/ui/badge";
import { documentStatuses } from "@/lib/labels";
import type { DocumentWithStatus } from "@/server/queries";

export function StatusBadge({ status }: { status: DocumentWithStatus["status"] }) {
  const { label, variant } = documentStatuses[status];
  return <Badge variant={variant}>{label}</Badge>;
}
