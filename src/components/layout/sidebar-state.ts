"use client";

import { useSyncExternalStore } from "react";

import { SIDEBAR_STORAGE_KEY } from "./sidebar-script";

const EVENT = "sidebar:change";

function isCollapsed() {
  return document.documentElement.dataset.sidebar === "collapsed";
}

function apply(collapsed: boolean) {
  const root = document.documentElement;
  if (collapsed) root.dataset.sidebar = "collapsed";
  else delete root.dataset.sidebar;
}

function subscribe(onChange: () => void) {
  // Another tab folding or opening its sidebar.
  function onStorage(event: StorageEvent) {
    if (event.key !== SIDEBAR_STORAGE_KEY) return;
    apply(event.newValue === "collapsed");
    onChange();
  }
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Whether the desktop sidebar is folded. Server render and hydration say "open"; the real value
 * follows right after, while CSS (`collapsed:`) already shows the right layout from first paint.
 */
export function useSidebarCollapsed() {
  return useSyncExternalStore(subscribe, isCollapsed, () => false);
}

export function setSidebarCollapsed(collapsed: boolean) {
  apply(collapsed);
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "collapsed" : "open");
  } catch {
    // Private mode or storage full: it still folds for this visit.
  }
  window.dispatchEvent(new Event(EVENT));
}
