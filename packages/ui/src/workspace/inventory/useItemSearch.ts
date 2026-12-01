import { useEffect, useState } from "react";

export function useDebouncedItemSearch(value: string) {
  const search = value.trim() || undefined;
  const [readySearch, setReadySearch] = useState(search);
  useEffect(() => {
    const handle = setTimeout(() => setReadySearch(search), 250);
    return () => clearTimeout(handle);
  }, [search]);
  return readySearch;
}
