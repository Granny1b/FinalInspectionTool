/**
 * The board sheet: what is left to do on a machine after a check, for the board at the machine.
 * Only the deviations still open, grouped by who is responsible, each with a box to tick and room
 * to sign, under a header read from a step away. Its deviation cards (the pages with the photos)
 * can follow it. Worked out from the data alone, so the rules are unit-tested; the components
 * only lay it out.
 */
import {
  deriveDeviations,
  SEVERITIES,
  type FollowUp,
  type Inspection,
  type InspectionDeviation,
  type Severity,
} from '@modig/shared';
import { formatDateTime } from '../../../lib/format';
import { LOG_PATHS } from '../../deviationLog/model';
import { inspectionHref } from '../../inspections/listFilter';
import {
  BOARD_SHEET_LABEL,
  clip,
  company,
  deviationCard,
  FOOTER_MACHINE_LENGTH,
  SEPARATOR,
  type DeviationCard,
  type PrintContext,
} from '../model';

/** One open deviation: a row to tick off. */
export type BoardRow = {
  /** "D-03", as on its card. */
  number: string;
  /** "7.b"; null for a finding that belongs to no row. */
  ref: string | null;
  severity: Severity;
  /** What is wrong: the comment, or the checkpoint when nothing was written. */
  wrong: string;
  /** Under it, small: the checkpoint the comment is about ('' when `wrong` is the checkpoint). */
  checkpoint: string;
};

/** The open deviations of one responsible, most severe first. */
export type BoardGroup = {
  /** "Mekanik", or NO_RESPONSIBLE. */
  resp: string;
  /** Nobody is responsible yet: last, so someone picks them up. */
  unassigned: boolean;
  rows: BoardRow[];
};

/** The choice that adds the open deviations' cards, photos included, after the sheet. */
export const WITH_DEVIATION_PAGES = 'With deviation pages';

/** Over the deviations nobody is responsible for. */
export const NO_RESPONSIBLE = 'No responsible yet';

export type BoardSheetModel = {
  /** Tells it from the other printouts. */
  document: 'board';
  /** One way to print it (the print machinery keys its readiness on a document's mode). */
  mode: 'board';
  /** How its cards are signed off: a final inspection's line, or a quality check's lines. */
  kind: 'final' | 'quality';
  companyName: string;
  /** Over the machine: "Action list · Final inspection – Mill-Ex". */
  kicker: string;
  /** The heading, read from a step away: the Machine ID, or the check's number without one. */
  machine: string;
  /** Under it: model, serial number, the check's number and revision. */
  facts: string;
  /** Deviations still open, and all of the check's. */
  open: number;
  total: number;
  /** How many each responsible has, in the groups' order: "El" 3. */
  counts: { label: string; value: number }[];
  /** "2026-12-11 14:32": paper goes stale. */
  printed: string;
  groups: BoardGroup[];
  /** What the QR code opens, and what it says beside it; null without an address to give. */
  link: { url: string; label: string } | null;
  /** The open deviations' cards after the sheet, when asked for. */
  deviations: { kind: 'cards'; cards: DeviationCard[] } | { kind: 'none' };
  /** Under "Print preview". */
  subject: string;
  /** Bottom left of every page. */
  footer: string;
  /** The document title, which Chrome offers as the PDF's file name. */
  fileName: string;
};

export type BoardSheetContext = PrintContext & {
  /**
   * The check's follow-ups by deviation key (the deviation log): a closed deviation is left out.
   * Left out, every deviation counts as open.
   */
  followUps?: Readonly<Record<string, FollowUp>>;
  /** When it is printed. */
  printedAt: Date;
  /** The app's address ("https://…"), for the QR code; without it there is none. */
  origin?: string;
  /** Also print the open deviations' cards, photos included. */
  cards: boolean;
};

/** The board sheet of a final inspection or a quality check. */
export function boardSheet(
  inspection: Inspection,
  kind: 'final' | 'quality',
  context: BoardSheetContext,
): BoardSheetModel {
  const { front, number, templateSnapshot, templateRevision } = inspection;
  const machineId = front.machineName.trim();
  const serialNumber = front.serialNumber.trim();
  const title = templateSnapshot.name.trim();
  const deviations = deriveDeviations(inspection);
  const open = deviations.filter(
    (deviation) => context.followUps?.[deviation.key]?.status !== 'closed',
  );
  const groups = grouped(open);
  const revisionLabel = `Rev ${templateRevision}`;

  return {
    document: 'board',
    mode: 'board',
    kind,
    companyName: company(context),
    kicker: ['Action list', title].filter(Boolean).join(SEPARATOR),
    machine: machineId || number,
    facts: [
      context.modelLabel,
      serialNumber && `S/N ${serialNumber}`,
      // The heading has the number when there is no Machine ID.
      machineId && number,
      revisionLabel,
    ]
      .filter(Boolean)
      .join(SEPARATOR),
    open: open.length,
    total: deviations.length,
    counts: groups.map((group) => ({
      label: group.unassigned ? 'No resp.' : group.resp,
      value: group.rows.length,
    })),
    printed: formatDateTime(context.printedAt.toISOString()),
    groups,
    link: link(inspection, kind, context.origin),
    deviations: context.cards
      ? { kind: 'cards', cards: open.map(deviationCard) }
      : { kind: 'none' },
    subject: [number, title, machineId].filter(Boolean).join(SEPARATOR),
    footer: [
      company(context),
      number,
      clip(machineId, FOOTER_MACHINE_LENGTH),
      `S/N ${serialNumber || '—'}`,
      revisionLabel,
      BOARD_SHEET_LABEL,
    ]
      .filter(Boolean)
      .join(SEPARATOR),
    fileName: `${[number, machineId].filter(Boolean).join(' ')} – ${BOARD_SHEET_LABEL}`,
  };
}

/**
 * By responsible, in alphabetical order, those without one last; within each the most severe
 * first, then as the check numbers them.
 */
function grouped(deviations: readonly InspectionDeviation[]): BoardGroup[] {
  const byResp = new Map<string, InspectionDeviation[]>();
  for (const deviation of deviations) {
    const resp = deviation.resp.trim();
    byResp.set(resp, [...(byResp.get(resp) ?? []), deviation]);
  }
  return [...byResp.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'sv')))
    .map(([resp, found]) => ({
      resp: resp || NO_RESPONSIBLE,
      unassigned: resp === '',
      rows: [...found].sort((a, b) => rank(a.severity) - rank(b.severity)).map(boardRow),
    }));
}

/** Critical first. */
function rank(severity: Severity): number {
  return SEVERITIES.length - SEVERITIES.indexOf(severity);
}

function boardRow(deviation: InspectionDeviation): BoardRow {
  const text = deviation.text.trim();
  const comment = deviation.comment.trim();
  // A row's comment says what is wrong with its checkpoint; an extra finding's description is
  // what is wrong, and its comment adds to it.
  const [wrong, checkpoint] = deviation.kind === 'row' ? [comment, text] : [text, comment];
  return {
    number: deviation.number,
    ref: deviation.kind === 'row' ? deviation.ref : null,
    severity: deviation.severity,
    wrong: wrong || checkpoint,
    checkpoint: wrong ? checkpoint : '',
  };
}

/**
 * Where the photos are and a deviation is closed: the machine's open deviations in the log, or
 * the check itself when it is linked to no machine.
 */
function link(
  inspection: Inspection,
  kind: 'final' | 'quality',
  origin: string | undefined,
): BoardSheetModel['link'] {
  if (!origin) return null;
  return inspection.machineRef
    ? {
        url: `${origin}${LOG_PATHS[kind]}?machine=${encodeURIComponent(inspection.machineRef)}`,
        label: 'Scan to open this machine’s deviations',
      }
    : {
        url: `${origin}${inspectionHref(kind, inspection.id)}`,
        label: kind === 'final' ? 'Scan to open this inspection' : 'Scan to open this check',
      };
}

/** Every uploaded image the document shows (the logo aside), each once: its cards' photos. */
export function boardImageIds(model: BoardSheetModel): string[] {
  const photos =
    model.deviations.kind === 'cards'
      ? model.deviations.cards.flatMap((card) => card.photos.map((photo) => photo.imageId))
      : [];
  return [...new Set(photos)];
}
