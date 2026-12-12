import { useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router';
import { LoadError, PageLoading } from '../components/PageStates';
import { InspectionNotFound } from '../features/inspections/InspectionNotFound';
import { inspectionHref } from '../features/inspections/listFilter';
import { useInspection } from '../features/inspections/queries';
import { SpotCheckEditor } from '../features/spotChecks/SpotCheckEditor';
import { errorMessage, isMissing } from '../lib/api';
import { useLoadedAfresh } from '../lib/useLoadedAfresh';

/**
 * /spot-checks/:id — one spot check: what was looked at and what was found, with photos; finalise
 * and (admins) reopen. A final inspection or a quality check opened here is sent to its own
 * address. The deviation log's links open it at one finding (`?deviation=`).
 */
export function SpotCheckPage() {
  const { id = '' } = useParams();
  const query = useInspection(id);
  const afresh = useLoadedAfresh(id, query);
  const [params] = useSearchParams();
  const initialFinding = params.get('deviation') ?? undefined;
  // Bumped by Reload, so the page starts over from the freshly loaded spot check.
  const [opened, setOpened] = useState(0);

  // Once open, the page stays even if a background refetch fails: it may hold unsaved work.
  if (query.data && afresh) {
    const { kind } = query.data.inspection;
    if (kind !== 'spot') {
      const search = params.toString();
      const href = inspectionHref(kind, id);
      return <Navigate to={search ? `${href}?${search}` : href} replace />;
    }
    return (
      <SpotCheckEditor
        key={`${id}:${opened}`}
        loaded={query.data}
        initialFinding={initialFinding}
        onReload={async () => {
          const result = await query.refetch();
          if (result.isError) return false;
          setOpened((count) => count + 1);
          return true;
        }}
      />
    );
  }
  if (query.isPending || (query.data && !query.isError)) {
    return <PageLoading label="Loading the spot check…" />;
  }
  if (isMissing(query.error)) return <InspectionNotFound kind="spot" />;
  return (
    <LoadError
      title="We couldn't load the spot check"
      message={errorMessage(query.error)}
      onRetry={() => void query.refetch()}
      retrying={query.isFetching}
    />
  );
}
