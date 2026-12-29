import { notFound } from "next/navigation";

import { AppPage } from "@/components/layout/app-page";
import { ApplyRule } from "@/components/settings/apply-rule";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/db";
import { itemTitle } from "@/server/page-title";
import { requireRole } from "@/server/queries";
import { ruleAmounts, ruleChanges } from "@/server/rules";

export async function generateMetadata({ params }: PageProps<"/rules/[id]">) {
  return itemTitle("rule", (await params).id, "Apply rule", (name) => `Apply rule “${name}”`);
}

/** The most shown, and so applied, in one go. */
const LIMIT = 500;

export default async function ApplyRulePage({ params }: PageProps<"/rules/[id]">) {
  const { workspaceId } = await requireRole("editor");
  const { id } = await params;
  const preview = await ruleChanges(db, workspaceId, id, await ruleAmounts(workspaceId));
  if (!preview) notFound();
  const { rule, changes } = preview;

  return (
    <AppPage title="Apply to past transactions" section={{ label: "Rules", href: "/rules" }}>
      <Card>
        <CardContent className="flex flex-col gap-4 pt-5">
          <p className="text-sm text-muted-foreground">
            {rule.type === "expense" ? "Expenses" : "Income"} with “{rule.match}” in the payee or description that this rule
            would change. Refunds, transfers and the categories of split transactions stay as they are.
          </p>
          {!rule.enabled ? (
            <p className="text-sm font-medium">This rule is off. Turn it on in Rules to apply it.</p>
          ) : changes.length === 0 ? (
            <p className="text-sm font-medium">Nothing to change: no past transaction differs from what this rule sets.</p>
          ) : (
            <>
              {changes.length > LIMIT && (
                <p className="text-sm">
                  Showing the newest {LIMIT} of {changes.length}. Apply these, then the next ones appear.
                </p>
              )}
              <ApplyRule
                ruleId={rule.id}
                rows={changes.slice(0, LIMIT).map(({ category, tag, ...change }) => ({
                  ...change,
                  category: category && { from: category.from, to: category.to },
                  tag: tag?.name,
                }))}
              />
            </>
          )}
        </CardContent>
      </Card>
    </AppPage>
  );
}
