"use client";

import { useEffect, useState } from "react";

/** Fired by the ⌘K palette when it searches the page that is already open. */
export const SEARCH_EVENT = "fixnear:admin-search";

/**
 * A table's search box, pre-filled from `?q=` so the ⌘K palette can open a
 * page already searched. Reads the URL after mount (no Suspense needed) and
 * follows later palette searches on the same page.
 */
export function useUrlSearch() {
  const [search, setSearch] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setSearch(q);
    const onSearch = (e: Event) => setSearch((e as CustomEvent<string>).detail);
    window.addEventListener(SEARCH_EVENT, onSearch);
    return () => window.removeEventListener(SEARCH_EVENT, onSearch);
  }, []);
  return [search, setSearch] as const;
}
