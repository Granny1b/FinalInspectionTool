import { useState } from 'react';

/** What the hook reads of a query's result. */
type Loaded = { data: unknown; isFetchedAfterMount: boolean; isError: boolean };

/**
 * Whether a document may be opened in an editor: only once it has arrived after this page asked
 * for it, never from the cache.
 *
 * An editor copies the document and its ETag into its own state when it opens, and saves from
 * there. A copy that was already in the cache can be behind those saves: the answer to Create or
 * Start that the page was opened from (kept for minutes, whatever `gcTime` its query asks for
 * later), or what the page before this one loaded when both read the same document (a check's
 * page and its Edit checklist page hand the query to each other, so it is never dropped). Opened
 * from such a copy, the editor shows the work as it was, and its first save is refused (412) as
 * if someone else had changed the document. So the query refetches on every mount
 * (`refetchOnMount: 'always'`) and the editor waits for that answer.
 *
 * Once open it stays open, also when a later refetch fails: it may hold unsaved work. `key` is
 * the document, so another one on the same page waits for its own answer.
 */
export function useLoadedAfresh(key: string, query: Loaded): boolean {
  const [opened, setOpened] = useState<string | null>(null);
  // A refetch that failed counts as fetched too, and leaves the cached copy as the data.
  const afresh = query.data !== undefined && query.isFetchedAfterMount && !query.isError;
  if (afresh && opened !== key) setOpened(key);
  return afresh || opened === key;
}
