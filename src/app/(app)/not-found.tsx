import { NotHere } from "@/components/layout/not-here";

/**
 * `notFound()` in a signed-in page (a transaction, account or goal that doesn't exist, an old
 * link): the message inside the app frame, so the sidebar stays.
 */
export default function NotFound() {
  return <NotHere />;
}
