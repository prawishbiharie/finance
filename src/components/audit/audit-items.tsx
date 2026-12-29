import Link from "next/link";
import { use } from "react";

import { Detail, DetailList } from "@/components/detail-page";
import { itemTypes, type AuditItem, type AuditLine } from "@/lib/audit-describe";
import { getFormat } from "@/server/format";

const pages: Partial<Record<AuditItem["type"], string>> = {
  transaction: "/transactions",
  account: "/accounts",
  category: "/categories",
  recurring: "/recurring",
  goal: "/goals",
  tag: "/tags",
};
const whats = { added: "Added", changed: "Changed", deleted: "Deleted" };

/** "SRD 100.00 → SRD 120.00"; the old value is struck through, or stands alone when nothing replaced it. */
export function ChangedValue({ before, after }: Omit<AuditLine, "label">) {
  return (
    <span className="whitespace-pre-wrap">
      {before !== undefined && (
        <>
          <span className="sr-only">Was </span>
          <del className="text-muted-foreground decoration-muted-foreground/50">{before}</del>
        </>
      )}
      {before !== undefined && after !== undefined && <span className="text-muted-foreground"> → </span>}
      {after}
    </span>
  );
}

function ItemName({ item, existing }: { item: AuditItem; existing: Set<string> }) {
  const page = existing.has(item.id) && pages[item.type];
  return page ? (
    <Link href={`${page}/${item.id}`} className="font-medium underline-offset-4 hover:underline">
      {item.name}
    </Link>
  ) : (
    <span className="font-medium">{item.name}</span>
  );
}

const nothing = (
  <>
    <span aria-hidden="true">—</span>
    <span className="sr-only">Not set</span>
  </>
);

/** What was changed, side by side: the old value recedes, the new one stands out. */
function Comparison({ lines }: { lines: AuditLine[] }) {
  return (
    <table className="mt-2 w-full table-fixed border-t border-border text-left text-sm">
      <thead className="text-xs text-muted-foreground">
        <tr>
          <th scope="col" className="w-1/4 py-2 pr-3 font-normal">
            <span className="sr-only">Field</span>
          </th>
          <th scope="col" className="px-3 py-2 font-medium">
            Before
          </th>
          <th scope="col" className="px-3 py-2 font-medium">
            After
          </th>
        </tr>
      </thead>
      <tbody>
        {lines.map(({ label, before, after }, index) => (
          <tr key={index} className="border-t border-border align-top">
            <th scope="row" className="py-2.5 pr-3 font-normal break-words text-muted-foreground">
              {label}
            </th>
            <td className="px-3 py-2.5 break-words whitespace-pre-wrap text-muted-foreground">{before ?? nothing}</td>
            <td className="bg-muted/60 px-3 py-2.5 font-medium break-words whitespace-pre-wrap">{after ?? nothing}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Everything that changed about each item: how it was, and how it became. */
export function AuditItems({ items, existing }: { items: AuditItem[]; existing: Set<string> }) {
  const format = use(getFormat());
  // The same small change to many things, such as a tag: a line for each.
  if (items.length > 1 && items.every((item) => item.what === "changed" && item.lines.length === 1)) {
    return (
      <ul className="-my-2.5 divide-y divide-border text-sm">
        {items.map((item) => (
          <li key={`${item.type} ${item.id}`} className="grid gap-x-6 gap-y-0.5 py-2.5 sm:grid-cols-2">
            <span className="min-w-0 break-words">
              <ItemName item={item} existing={existing} />
              {item.date && <span className="text-muted-foreground"> · {format.date(item.date)}</span>}
            </span>
            <span className="min-w-0 break-words">
              <span className="text-muted-foreground">{item.lines[0].label}: </span>
              <ChangedValue before={item.lines[0].before} after={item.lines[0].after} />
            </span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="flex flex-col gap-6">
      {items.map((item) => (
        <li key={`${item.type} ${item.id} ${item.name}`}>
          <p className="text-sm">
            <ItemName item={item} existing={existing} />
            <span className="text-muted-foreground">
              {" "}
              · {itemTypes[item.type].label}
              {item.what === "changed" && item.date && ` of ${format.date(item.date)}`} · {whats[item.what]}
            </span>
          </p>
          {item.lines.length > 0 &&
            (item.what === "changed" ? (
              <Comparison lines={item.lines} />
            ) : (
              <DetailList className="mt-2 border-t border-border">
                {item.lines.map(({ label, before, after }, index) => (
                  <Detail key={index} label={label}>
                    <span className="whitespace-pre-wrap">{after ?? before}</span>
                  </Detail>
                ))}
              </DetailList>
            ))}
        </li>
      ))}
    </ul>
  );
}
