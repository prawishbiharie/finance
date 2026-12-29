import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import { cache } from "react";

import { formatFor, formatSettings, setCurrentFormat, type Format } from "@/lib/format";
import { getCurrentSession } from "@/lib/session";

type Person = Parameters<typeof formatSettings>[0];

/** How the person who opens the page wants dates and amounts written. For rendering. */
export const getFormat = cache(async () => formatFor(formatSettings((await getCurrentSession())?.user)));

const running = new AsyncLocalStorage<Format>();
setCurrentFormat(() => running.getStore());

/** Messages that `work` makes are written the way this person reads them. */
export const withFormat = <T>(person: Person, work: () => Promise<T>) => running.run(formatFor(formatSettings(person)), work);
