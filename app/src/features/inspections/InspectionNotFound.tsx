import type { InspectionKind } from '@modig/shared';
import { ArrowLeft, SearchX } from 'lucide-react';
import { ButtonLink } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { PageHeader } from '../../components/PageHeader';
import { LIST_PATHS } from './listFilter';

/** What each kind is called, and where its "not found" page leads back to. */
const WORDS: Record<InspectionKind, { noun: string; back: { to: string; label: string } }> = {
  final: { noun: 'inspection', back: { to: LIST_PATHS.final, label: 'Back to inspections' } },
  quality: {
    noun: 'quality check',
    back: { to: LIST_PATHS.quality, label: 'Back to quality checks' },
  },
  // Spot checks have no list of their own: they are on their machines' pages.
  spot: { noun: 'spot check', back: { to: '/machines', label: 'Back to machines' } },
};

export function InspectionNotFound({ kind = 'final' }: { kind?: InspectionKind }) {
  const { noun, back } = WORDS[kind];
  return (
    <>
      <PageHeader title={`No such ${noun}`} description="There's nothing at this address." />
      <EmptyState
        icon={SearchX}
        title={`This ${noun} doesn’t exist`}
        hint="The link may be mistyped."
        action={
          <ButtonLink to={back.to} variant="secondary">
            <ArrowLeft size={16} aria-hidden="true" />
            {back.label}
          </ButtonLink>
        }
      />
    </>
  );
}
