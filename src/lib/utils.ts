import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Props of a component, with `className` limited to a plain string so wrappers can merge it. */
export type UIProps<T extends React.ElementType> = Omit<
  React.ComponentProps<T>,
  "className"
> & { className?: string };

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** "Ada Lovelace" → "AL", for an avatar without a picture. */
export function initials(name: string) {
  const letters = name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  return letters || "?";
}
