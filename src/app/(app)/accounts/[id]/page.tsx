import { AccountView } from "@/components/accounts/account-view";
import { itemTitle } from "@/server/page-title";

export async function generateMetadata({ params }: PageProps<"/accounts/[id]">) {
  return itemTitle("account", (await params).id, "Account");
}

export default async function AccountPage({ params, searchParams }: PageProps<"/accounts/[id]">) {
  const { id } = await params;
  const { page, range } = await searchParams;
  return <AccountView id={id} page={page} range={range} base="/accounts" />;
}
