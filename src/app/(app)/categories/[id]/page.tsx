import { AccountView } from "@/components/accounts/account-view";
import { itemTitle } from "@/server/page-title";

export async function generateMetadata({ params }: PageProps<"/categories/[id]">) {
  return itemTitle("account", (await params).id, "Category");
}

export default async function CategoryPage({ params, searchParams }: PageProps<"/categories/[id]">) {
  const { id } = await params;
  const { page } = await searchParams;
  return <AccountView id={id} page={page} base="/categories" />;
}
