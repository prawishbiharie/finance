import { unstable_isUnrecognizedActionError } from "next/navigation";

/**
 * What to say when a request got no answer: the connection was gone, or the page is from before an
 * update of the app. Undefined for any other error.
 */
export function noAnswer(error: unknown) {
  if (unstable_isUnrecognizedActionError(error)) {
    return { title: "The app has been updated", description: "Nothing was saved. Reload the page and try again." };
  }
  // What fetch rejects with, in Chrome, Safari and Firefox.
  if (error instanceof TypeError && /fetch|load failed|network/i.test(error.message)) {
    return { title: "No answer from the server", description: "Check your connection. If you were saving something, look whether it is there before you try again." };
  }
  return undefined;
}
