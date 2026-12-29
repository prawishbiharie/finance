"use client";

import { ArrowLeftRight, SearchX } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { AppPage } from "@/components/layout/app-page";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { goToWorkspace, useWorkspace } from "@/components/workspace";
import { WorkspaceMark } from "@/components/workspace-mark";
import { findElsewhere } from "@/server/workspace-actions";
import type { WorkspaceLook } from "@/lib/workspaces";

type Found = { id: string } & WorkspaceLook;

/**
 * A page that isn't there. It may be in another of the person's workspaces: an address doesn't say
 * which one it belongs to, so that is looked up, and the way there offered.
 */
export function NotHere() {
  const open = useWorkspace();
  /** `null` once it is nowhere. */
  const [found, setFound] = useState<Found | null>();

  useEffect(() => {
    let gone = false;
    findElsewhere(window.location.pathname + window.location.search).then(
      (result) => !gone && setFound((result.ok && result.data) || null),
      () => !gone && setFound(null),
    );
    return () => {
      gone = true;
    };
  }, []);

  if (found === undefined) {
    return (
      <AppPage title="Page not found">
        <Skeleton className="h-56 w-full rounded-xl" />
      </AppPage>
    );
  }
  if (!found) {
    return (
      <AppPage title="Page not found">
        <EmptyState
          icon={<SearchX className="size-5" />}
          title="This page doesn’t exist"
          description="It may have been deleted, or the link is out of date."
          action={<Button render={<Link href="/dashboard" />}>Back to the dashboard</Button>}
        />
      </AppPage>
    );
  }
  return (
    <AppPage title="In another workspace">
      <EmptyState
        icon={<ArrowLeftRight className="size-5" />}
        title={`This is in ${found.name}`}
        description={open ? `You have ${open.name} open now.` : undefined}
        action={
          <Button onClick={() => goToWorkspace(found.id, window.location.pathname + window.location.search)}>
            <WorkspaceMark workspace={found} className="size-5 rounded text-[9px]" />
            Open in {found.name}
          </Button>
        }
      />
    </AppPage>
  );
}
