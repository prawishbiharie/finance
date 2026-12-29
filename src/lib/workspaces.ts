/** Safe to import anywhere; drizzle-kit reads it too, so no `@/` imports. */

/** What someone can do in a workspace. Each one can also do what those below it can. */
export const roles = {
  owner: { label: "Owner", text: "Everything, including members, settings and deleting the workspace." },
  editor: { label: "Can edit", text: "Adds, changes and deletes in the books. Not the members or workspace settings." },
  viewer: { label: "Can view", text: "Sees everything and can download it. Changes nothing." },
} as const;
export type Role = keyof typeof roles;
/** What the owner can give someone. */
export type MemberRole = Exclude<Role, "owner">;
export const memberRoles = ["editor", "viewer"] as const satisfies MemberRole[];

const rank: Record<Role, number> = { viewer: 0, editor: 1, owner: 2 };
/** Whether `role` may do what takes at least `needed`. */
export const allows = (role: Role, needed: Role) => rank[role] >= rank[needed];

/**
 * A workspace's colour, behind its initials. Orange, green, red and amber say something elsewhere
 * in the app, so they are not here. White text reads well on all of them, in both themes.
 */
export const workspaceColors = {
  neutral: { label: "Black and white", mark: "bg-foreground text-background" },
  blue: { label: "Blue", mark: "bg-blue-600 text-white" },
  violet: { label: "Violet", mark: "bg-violet-600 text-white" },
  magenta: { label: "Magenta", mark: "bg-fuchsia-700 text-white" },
  pink: { label: "Pink", mark: "bg-pink-600 text-white" },
  teal: { label: "Teal", mark: "bg-teal-700 text-white" },
  cyan: { label: "Cyan", mark: "bg-cyan-700 text-white" },
  brown: { label: "Brown", mark: "bg-yellow-800 text-white" },
  gray: { label: "Gray", mark: "bg-stone-500 text-white" },
} as const;
export type WorkspaceColor = keyof typeof workspaceColors;
export const workspaceColorKeys = Object.keys(workspaceColors) as [WorkspaceColor, ...WorkspaceColor[]];

/** A colour for a new workspace: any that none of `used` has. */
export function newWorkspaceColor(used: WorkspaceColor[]) {
  const free = workspaceColorKeys.filter((key) => key !== "neutral" && !used.includes(key));
  return free[Math.floor(Math.random() * free.length)] ?? "neutral";
}

/** What a new workspace starts with. */
export const workspaceStarts = {
  personal: { label: "Personal", text: "Categories such as Groceries, Housing and Salary." },
  business: { label: "Business", text: "Categories such as Sales, Wages and Marketing." },
  copy: { label: "A copy", text: "The categories, payees, tags and rules of a workspace you have." },
} as const;
export type WorkspaceStart = keyof typeof workspaceStarts;
export const workspaceStartKeys = Object.keys(workspaceStarts) as [WorkspaceStart, ...WorkspaceStart[]];

/** One workspace someone can open. */
export type WorkspaceLink = {
  id: string;
  name: string;
  role: Role;
  baseCurrency: string;
  color: WorkspaceColor;
  /** The address of its picture, if it has one. */
  picture?: string;
};
/** What its mark is drawn from. */
export type WorkspaceLook = Pick<WorkspaceLink, "name" | "color" | "picture">;

/**
 * The cookie that says which workspace this browser has open. It is only a choice: the server
 * checks on every request that the person may open it. Readable by the page, so each tab can put
 * its own workspace back when it is used again (`components/workspace.tsx`).
 */
export const WORKSPACE_COOKIE = "finance-workspace";
export const workspaceCookie = (id: string, secure: boolean) =>
  `${WORKSPACE_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax${secure ? "; secure" : ""}`;

/** With the first name only: the menu has room for about eighteen letters. */
export const defaultWorkspaceName = (person: string) => `${person.trim().split(/\s+/)[0]}’s workspace`;
