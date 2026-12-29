/**
 * Whether the desktop sidebar is folded into an icon rail. The choice lives in localStorage and
 * shows as `data-sidebar="collapsed"` on <html>, which the `collapsed:` variant styles. The root
 * layout runs `sidebarScript` in <head>, so a folded sidebar is folded from the first paint
 * instead of opening and then closing (see Next's "Preventing flash before hydration" guide).
 *
 * Kept apart from the client hook: a Server Component importing a string from a "use client"
 * module gets a client reference, not the string.
 */
export const SIDEBAR_STORAGE_KEY = "finance:sidebar";

export const sidebarScript = `(function(){try{if(localStorage.getItem(${JSON.stringify(
  SIDEBAR_STORAGE_KEY,
)})==="collapsed")document.documentElement.dataset.sidebar="collapsed"}catch(e){}})()`;
