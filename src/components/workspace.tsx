"use client";

import { createContext, use, useEffect } from "react";

import { allows, workspaceCookie, type WorkspaceLink } from "@/lib/workspaces";

const WorkspaceContext = createContext<WorkspaceLink | undefined>(undefined);

/** Set once this tab is on its way to another workspace, so it stops asking for the old one. */
let leaving = false;

const choose = (id: string) => {
  document.cookie = workspaceCookie(id, window.location.protocol === "https:");
};

/** Goes to another workspace, to its dashboard unless `to` says otherwise. A full page load: nothing of the one before stays on screen or in memory. */
export function goToWorkspace(id: string, to = "/dashboard") {
  leaving = true;
  choose(id);
  // Not the router: it would keep the old workspace's pages.
  window.location.assign(to);
}

/**
 * The workspace this tab has open, for everything inside the signed-in area. The browser has one
 * cookie for all its tabs, so a tab puts its own workspace back the moment you turn to it: two
 * tabs can have different ones open, and what you do always lands in the one you are looking at.
 */
export function WorkspaceProvider({ workspace, children }: { workspace?: WorkspaceLink; children: React.ReactNode }) {
  const id = workspace?.id;
  useEffect(() => {
    if (!id) return;
    const keep = () => {
      if (!leaving && document.visibilityState === "visible") choose(id);
    };
    // Back to a page the browser kept as it was, from before the switch.
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) leaving = false;
      keep();
    };
    keep();
    const root = document.documentElement;
    window.addEventListener("focus", keep);
    window.addEventListener("pageshow", back);
    document.addEventListener("visibilitychange", keep);
    document.addEventListener("pointerdown", keep, true);
    root.addEventListener("pointerenter", keep);
    return () => {
      window.removeEventListener("focus", keep);
      window.removeEventListener("pageshow", back);
      document.removeEventListener("visibilitychange", keep);
      document.removeEventListener("pointerdown", keep, true);
      root.removeEventListener("pointerenter", keep);
    };
  }, [id]);
  return <WorkspaceContext value={workspace}>{children}</WorkspaceContext>;
}

/** The open workspace, for its name. */
export const useWorkspace = () => use(WorkspaceContext);

/**
 * Whether the person may change this workspace's books. Only decides what is shown: the server
 * checks the role again on every change.
 */
export function useCanEdit() {
  const workspace = use(WorkspaceContext);
  return Boolean(workspace && allows(workspace.role, "editor"));
}

/** Buttons and links that lead to a change, for those who can make one. */
export function EditOnly({ children, fallback = null }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  return useCanEdit() ? children : fallback;
}
