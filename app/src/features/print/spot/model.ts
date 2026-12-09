/**
 * What a spot check prints: its findings as cards, each with its photos and room to note what was
 * done about it, under a short header that says which machine, when, by whom and what was looked
 * at. It is a quality check's "only deviations" printout in a spot check's words, laid out by the
 * same code. Pure, so the rules are unit-tested.
 */
import type { Inspection } from '@modig/shared';
import { SEPARATOR } from '../model';
import {
  qualityCheckPrint,
  type QualityPrintContext,
  type QualityPrintModel,
} from '../quality/model';

/** A spot check has no title of its own: every one is called this. */
const TITLE = 'Spot check';

export function spotCheckPrint(
  inspection: Inspection,
  context: QualityPrintContext,
): QualityPrintModel {
  const base = qualityCheckPrint(inspection, 'deviations', context);
  const { front, number } = inspection;
  const machineId = front.machineName.trim();
  const about = front.about?.trim() ?? '';
  const finalised = inspection.state === 'finalised';
  const cards =
    base.deviations.kind === 'cards'
      ? // A finding belongs to no section of a checklist: the card says nothing in its place.
        base.deviations.cards.map((card) => ({ ...card, place: '' }))
      : [];
  const open = cards.filter((card) => !card.closed).length;
  return {
    ...base,
    front: { ...base.front, title: TITLE },
    header: [
      ...base.header
        // The same facts about the machine; who did it is not "Checked by" a checklist.
        .filter(({ label }) => label !== 'Deviations')
        .map((field) => (field.label === 'Checked by' ? { ...field, label: 'Done by' } : field)),
      {
        label: 'Findings',
        // "3 · 1 open" once some are closed: the paper at the machine shows what is left.
        value:
          open === cards.length ? String(cards.length) : `${cards.length}${SEPARATOR}${open} open`,
      },
      ...(about ? [{ label: 'What was looked at', value: about }] : []),
    ],
    deviations: { kind: 'cards', cards },
    words: {
      deviations: 'Findings',
      empty: 'No findings: nothing was found.',
      closing: 'All findings closed',
    },
    // No checklist, so no revision to name.
    revisionLabel: '',
    subject: [number, TITLE, machineId, context.modelLabel].filter(Boolean).join(SEPARATOR),
    fileName: `${[number, machineId, context.modelLabel].filter(Boolean).join(' ')} – ${
      finalised ? TITLE : `Draft ${TITLE.toLowerCase()}`
    }`,
  };
}
