"use client";

import { createContext, useContext, useEffect, useState } from "react";

/** Which payees have a picture: lower-case name to a version. Every payee circle reads it. */
type Pictures = Record<string, number>;

type Known = { workspaceId: string; pictures: Pictures };

const PicturesContext = createContext<{ known?: Known; set: (known: Known) => void }>({ set: () => {} });

export function PayeePicturesProvider({ children }: { children: React.ReactNode }) {
  const [known, set] = useState<Known>();
  return <PicturesContext value={{ known, set }}>{children}</PicturesContext>;
}

/** Hands the server's list to the provider, and again whenever a change refreshes the layout. */
export function SetPayeePictures({ workspaceId, pictures }: Known) {
  const { set } = useContext(PicturesContext);
  useEffect(() => set({ workspaceId, pictures }), [workspaceId, pictures, set]);
  return null;
}

/** The address of a payee's picture, if it has one. */
export function usePayeePicture(name: string) {
  const { known } = useContext(PicturesContext);
  const version = known?.pictures[name.trim().toLowerCase()];
  return version === undefined ? undefined : `/api/payees/picture?workspace=${known!.workspaceId}&name=${encodeURIComponent(name.trim())}&v=${version}`;
}
