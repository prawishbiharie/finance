import { Detail, DetailList } from "@/components/detail-page";
import { BaseCurrencyForm } from "@/components/settings/base-currency-form";
import { DeleteWorkspaceCard } from "@/components/settings/delete-workspace-card";
import { WorkspaceForm } from "@/components/settings/workspace-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireFinance } from "@/server/queries";
import { openWorkspace } from "@/server/workspaces";

export const metadata = { title: "General" };

/** What applies to the whole workspace: its name, picture or colour, its time zone and the currency totals are shown in. Only its owner changes it. */
export default async function GeneralPage() {
  const { settings, role, user } = await requireFinance();
  const { name, timeZone, baseCurrency, color } = settings;
  const picture = (await openWorkspace(user.id))?.picture;

  if (role !== "owner") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Workspace</CardTitle>
          <CardDescription>Only its owner can change this.</CardDescription>
        </CardHeader>
        <CardContent>
          <DetailList className="-my-2.5">
            <Detail label="Name">{name}</Detail>
            <Detail label="Time zone">{timeZone.replaceAll("_", " ")}</Detail>
            <Detail label="Base currency">{baseCurrency}</Detail>
          </DetailList>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Workspace</CardTitle>
        </CardHeader>
        <CardContent>
          <WorkspaceForm key={picture} defaults={{ name, timeZone, color }} picture={picture} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Currency</CardTitle>
          <CardDescription>Amounts stay in their own currency; totals are shown in the base currency.</CardDescription>
        </CardHeader>
        <CardContent>
          <BaseCurrencyForm key={baseCurrency} baseCurrency={baseCurrency} />
        </CardContent>
      </Card>

      <DeleteWorkspaceCard name={name} />
    </>
  );
}
