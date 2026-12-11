/**
 * What gets printed (brief §6), worked out from the data alone: the front page, one table per
 * section, the deviation pages and the page footer. Pure, so the rules are unit-tested; the
 * components only lay it out.
 */
import {
  DEFAULT_COMPANY_NAME,
  DEFAULT_SEVERITY,
  deriveDeviations,
  deviationNumber,
  finalInspectionTitle,
  inspectionProgress,
  rowRef,
  sectionNumber,
  STATUS_LABELS,
  type AnnotatedImage,
  type Inspection,
  type InspectionDeviation,
  type RowResult,
  type Section,
  type Severity,
  type Status,
  type Template,
} from '@modig/shared';
import { formatDateTime } from '../../lib/format';
import { formatCalendarDate } from '../inspections/dates';
import { appendixEntries, appendixImageIds, type AppendixEntry } from './appendix';

/** `blank`: the checklist to fill in by hand. `report`: what was recorded. */
export const PRINT_MODES = ['blank', 'report'] as const;
export type PrintMode = (typeof PRINT_MODES)[number];
/** How the print toolbar and the preview dialog name each mode. */
export const PRINT_MODE_LABELS: Record<PrintMode, string> = {
  blank: 'Blank checklist',
  report: 'Report',
};

/**
 * What an inspection's print page offers: the checklist's two modes, and the board sheet
 * (board/model.ts), another document.
 */
export const INSPECTION_PRINT_MODES = [...PRINT_MODES, 'board'] as const;
export type InspectionPrintMode = (typeof INSPECTION_PRINT_MODES)[number];
/** The board sheet's name in the print toolbar, the preview and the Print menu. */
export const BOARD_SHEET_LABEL = 'Board sheet';
export const INSPECTION_PRINT_MODE_LABELS: Record<InspectionPrintMode, string> = {
  ...PRINT_MODE_LABELS,
  board: BOARD_SHEET_LABEL,
};

/**
 * Numbered lines on a blank Deviation Summary: as many as its page holds at the 9.5 mm a line
 * needs for handwriting, with room left for the footer that browsers without margin boxes
 * repeat under the table. Brief §6 asks for about 15, which left the lower half of the sheet
 * empty, where more findings could have been written.
 */
export const BLANK_DEVIATION_LINES = 24;

/** A report's deviation cards per page: two with large photos, or four for long, short-text lists. */
export const DEVIATIONS_PER_PAGE = [2, 4] as const;
export type DeviationsPerPage = (typeof DEVIATIONS_PER_PAGE)[number];
/**
 * Chosen by the Quality department after comparing both sample reports; 4 stays in the toolbar.
 * A report without any photo opens with 4 instead (defaultDeviationsPerPage).
 */
export const DEFAULT_DEVIATIONS_PER_PAGE: DeviationsPerPage = 2;

/** On the front page of a report that is not finalised, so it is never taken for the final one. */
export const NOT_FINALISED_MARKER = 'NOT FINALISED – DRAFT REPORT';

export type PrintRow = {
  /** "3.c" */
  ref: string;
  /** The checkpoint. */
  text: string;
  /** Report mode: the recorded status. Null prints empty boxes (blank, or not yet filled). */
  status: Status | null;
  /** NOK rows only. */
  severity: Severity | null;
  comment: string;
  resp: string;
};

export type PrintSection = {
  /** Section number, 1-based. */
  number: number;
  title: string;
  /**
   * May be empty: a section without rows yet prints its heading over "No checkpoints in this
   * section.", blank or report.
   */
  rows: PrintRow[];
};

export type DeviationPhoto = {
  /** The flattened copy with the annotations when there is one, else the photo itself. */
  imageId: string;
  caption: string;
};

/** One deviation of a report, printed as a card with its photos. */
export type DeviationCard = {
  /** "D-03" */
  number: string;
  /** "4.c"; null for a deviation that is not tied to a row. */
  ref: string | null;
  /** The row's section; empty for a deviation that is not tied to a row. */
  sectionTitle: string;
  /**
   * What the card says where it was found, in place of the section (or "Extra finding"); '' for
   * nothing: a spot check's finding belongs to no checklist.
   */
  place?: string;
  /** Checkpoint text, or the extra deviation's description. */
  text: string;
  comment: string;
  severity: Severity;
  resp: string;
  /** One of the settings' deviation categories; empty when none was chosen. */
  category: string;
  photos: DeviationPhoto[];
  /**
   * Above the section: where the deviation was found when the cards come from many inspections
   * (the printed deviation log): "Magellan#1 · S/N RM-2026-016 · Pre start up".
   */
  context?: string;
  /**
   * Closed in the app (the deviation log): what was done, the day and who, printed where a
   * quality check's card leaves room to write them by hand. Absent while it is open.
   */
  closed?: ClosedDeviation;
};

export type ClosedDeviation = {
  /** '' when nothing was written. */
  action: string;
  /** "YYYY-MM-DD" */
  closedOn: string;
  closedBy: string;
};

/**
 * Blank: the Deviation Summary's numbered lines (D-01…) to fill in by hand. Report: one card per
 * deviation, none when nothing was found.
 */
export type PrintDeviations =
  { kind: 'lines'; numbers: string[] } | { kind: 'cards'; cards: DeviationCard[] };

export type FrontField = { label: string; value: string };

export type ReportState = {
  finalised: boolean;
  /** "Finalised 8 Oct 2026, 14:32 by anna@modig.se", or NOT_FINALISED_MARKER. */
  text: string;
  /** "90 checkpoints: 82 OK · 6 NOK · 2 N/A · 8 deviations" */
  summary: string;
};

export type FrontPage = {
  companyName: string;
  /** "FI-2026-0042" when printing an inspection. */
  number: string | null;
  /** Machine ID, Model, Serial number, Participants, Location, Date (brief §6). */
  fields: FrontField[];
  photoId: string | undefined;
  /** Bottom right, like the workbook's "Rev: 2"; "Draft – Rev 3" for a template's draft. */
  revision: string;
  /** Report mode only. */
  report: ReportState | null;
};

export type PrintModel = {
  /** A final inspection's (or a template's) checklist; a quality check's report is another. */
  document: 'checklist';
  mode: PrintMode;
  front: FrontPage;
  /** Above the first section: "Final inspection – RigiMill MG · Rev 2". */
  checklistTitle: string;
  /** The title's two parts, for the toolbar, which may cut the name but never the revision. */
  checklistName: string;
  /** "Rev 2", or "Draft – Rev 3" for a template's draft: in the title and the footer alike. */
  revisionLabel: string;
  sections: PrintSection[];
  deviations: PrintDeviations;
  /**
   * The rows with reference images, for the optional appendix (brief §6). Always worked out, so
   * the toolbar knows whether there is anything to include; printed only when asked for.
   */
  appendix: AppendixEntry[];
  /** Bottom left of every page. */
  footer: string;
  /** The document title, which Chrome offers as the PDF's file name. */
  fileName: string;
};

/** What the settings add to every printout. */
export type PrintContext = {
  /** From the settings; blank falls back to DEFAULT_COMPANY_NAME. */
  companyName: string;
  /** "RigiMill MG" for the model code. */
  modelLabel: string;
  /** The name for a stored email ("finalised by"), from the people list; else the email. */
  personName?: (email: string) => string;
};

export const SEPARATOR = ' · ';

/**
 * The machine as the footer names it: a long name is cut (the front page has it whole), so the
 * footer stays clear of "Page X of Y" and the paper's edge.
 */
export const FOOTER_MACHINE_LENGTH = 60;

export function clip(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text;
}

/** A blank checklist or the report of one inspection, from its frozen checklist. */
export function inspectionPrint(
  inspection: Inspection,
  mode: PrintMode,
  context: PrintContext,
): PrintModel {
  const { front, number, templateSnapshot, templateRevision } = inspection;
  const companyName = company(context);
  const machine = front.machineName.trim();
  const finalised = inspection.state === 'finalised';
  const report = mode === 'report';
  const deviations = deriveDeviations(inspection);
  const revisionLabel = `Rev ${templateRevision}`;

  return {
    document: 'checklist',
    mode,
    front: {
      companyName,
      number,
      fields: frontFields({
        machineName: machine,
        model: context.modelLabel,
        serialNumber: front.serialNumber.trim(),
        participants: front.participants.join(', '),
        location: front.location.trim(),
        date: formatCalendarDate(front.date),
      }),
      photoId: front.photoId,
      revision: `Rev: ${templateRevision}`,
      report: report ? reportState(inspection, deviations.length, context) : null,
    },
    checklistTitle: `${templateSnapshot.name}${SEPARATOR}${revisionLabel}`,
    checklistName: templateSnapshot.name,
    revisionLabel,
    sections: printSections(templateSnapshot.sections, report ? inspection.results : {}),
    deviations: report
      ? { kind: 'cards', cards: deviations.map(deviationCard) }
      : blankDeviationLines(),
    // The frozen guides, as the inspection's checklist had them when it was created.
    appendix: appendixEntries(templateSnapshot.sections),
    footer: [
      companyName,
      number,
      clip(machine, FOOTER_MACHINE_LENGTH) || '—',
      `S/N ${front.serialNumber.trim() || '—'}`,
      revisionLabel,
      // A page of a draft report must not pass for the final one, even on its own.
      ...(report && !finalised ? ['Not finalised'] : []),
    ].join(SEPARATOR),
    fileName: `${number}${machine ? ` ${machine}` : ''} – ${
      !report ? 'Blank checklist' : finalised ? 'Inspection report' : 'Draft report'
    }`,
  };
}

/**
 * A template's checklist as it will print for a new inspection: blank, the front page empty
 * except for the model. `draft` marks an admin's unpublished draft.
 */
export function templatePrint(
  template: Template,
  { draft, ...context }: PrintContext & { draft: boolean },
): PrintModel {
  const companyName = company(context);
  // A final inspection is called after its machine template.
  const name = finalInspectionTitle(template.name);
  const revision = draft ? `Draft – Rev ${template.revision}` : `Rev ${template.revision}`;
  return {
    document: 'checklist',
    mode: 'blank',
    front: {
      companyName,
      number: null,
      fields: frontFields({
        machineName: '',
        model: context.modelLabel,
        serialNumber: '',
        participants: '',
        location: '',
        date: '',
      }),
      photoId: template.coverImageId,
      revision: draft ? revision : `Rev: ${template.revision}`,
      report: null,
    },
    checklistTitle: `${name}${SEPARATOR}${revision}`,
    checklistName: name,
    revisionLabel: revision,
    sections: printSections(template.sections, {}),
    deviations: blankDeviationLines(),
    appendix: appendixEntries(template.sections),
    // The revision as the front page and the checklist's heading name it, so a page never calls
    // a draft two different things.
    footer: [companyName, name, revision].join(SEPARATOR),
    fileName: `${name} – ${revision} – Checklist preview`,
  };
}

export function company({ companyName }: PrintContext): string {
  return companyName.trim() || DEFAULT_COMPANY_NAME;
}

function frontFields(values: {
  machineName: string;
  model: string;
  serialNumber: string;
  participants: string;
  location: string;
  date: string;
}): FrontField[] {
  return [
    // The machine's ID in the ERP (Monitor), "Magellan#1"; stored as `machineName`.
    { label: 'Machine ID', value: values.machineName },
    { label: 'Model', value: values.model },
    { label: 'Serial number', value: values.serialNumber },
    { label: 'Participants', value: values.participants },
    { label: 'Location', value: values.location },
    { label: 'Date', value: values.date },
  ];
}

function reportState(
  inspection: Inspection,
  deviationCount: number,
  { personName = (email) => email }: PrintContext,
): ReportState {
  const { total, filled, ok, nok } = inspectionProgress(inspection);
  const open = total - filled;
  // For the customer: what was found, status by status, not how far the form was filled in.
  const summary = `${plural(total, 'checkpoint')}: ${[
    `${ok} ${STATUS_LABELS.OK}`,
    `${nok} ${STATUS_LABELS.NOK}`,
    `${filled - ok - nok} ${STATUS_LABELS.NA}`,
    ...(open > 0 ? [`${open} not checked`] : []),
    plural(deviationCount, 'deviation'),
  ].join(SEPARATOR)}`;
  if (inspection.state !== 'finalised') {
    return { finalised: false, text: NOT_FINALISED_MARKER, summary };
  }
  const when = inspection.finalisedAt ? ` ${formatDateTime(inspection.finalisedAt)}` : '';
  const who = inspection.finalisedBy ? ` by ${personName(inspection.finalisedBy)}` : '';
  return { finalised: true, text: `Finalised${when}${who}`, summary };
}

/**
 * Every checkpoint of every section; a report's with what was recorded (`results`), a blank
 * checklist's with nothing (no results). Findings that belong to no row are written on the
 * Deviation Summary's lines, or are extra deviations in a report.
 */
function printSections(
  sections: readonly Section[],
  results: Record<string, RowResult>,
): PrintSection[] {
  return sections.map((section, sectionIndex) => ({
    number: sectionNumber(sectionIndex),
    title: section.title.trim(),
    rows: section.items.map((item, rowIndex) => {
      const result = results[item.id];
      const status = result?.status ?? null;
      return {
        ref: rowRef(sectionIndex, rowIndex),
        text: item.text,
        status,
        severity: status === 'NOK' ? (result?.severity ?? DEFAULT_SEVERITY) : null,
        comment: result?.comment?.trim() ?? '',
        resp: result?.resp?.trim() ?? '',
      };
    }),
  }));
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function blankDeviationLines(): PrintDeviations {
  return {
    kind: 'lines',
    numbers: Array.from({ length: BLANK_DEVIATION_LINES }, (_, index) => deviationNumber(index)),
  };
}

export function deviationCard(deviation: InspectionDeviation): DeviationCard {
  return {
    number: deviation.number,
    ref: deviation.kind === 'row' ? deviation.ref : null,
    sectionTitle: deviation.sectionTitle.trim(),
    text: deviation.text.trim(),
    comment: deviation.comment.trim(),
    severity: deviation.severity,
    resp: deviation.resp.trim(),
    category: deviation.category.trim(),
    photos: deviation.photos.map(printedPhoto),
  };
}

function printedPhoto(photo: AnnotatedImage): DeviationPhoto {
  return { imageId: photo.renderedImageId ?? photo.imageId, caption: photo.caption?.trim() ?? '' };
}

/**
 * The layout a report opens with when the address names none: two to a page, for large photos
 * (DEFAULT_DEVIATIONS_PER_PAGE); four when no deviation has a photo, because two cards without
 * one left three quarters of every page to empty sketch frames.
 */
export function defaultDeviationsPerPage(model: {
  deviations: PrintModel['deviations'] | { kind: 'none' };
}): DeviationsPerPage {
  const { deviations } = model;
  const photos = deviations.kind === 'cards' && deviations.cards.some((card) => card.photos.length);
  return photos ? DEFAULT_DEVIATIONS_PER_PAGE : 4;
}

/**
 * The report's cards on pages: `perPage` to a page while they fit, fewer when the cards' natural
 * heights (in mm, from the laid-out page) add up to more than `room`, the page height left for
 * cards. A card taller than that gets a page of its own. Never splits or reorders a card.
 *
 * `first` is what a block above the first page's cards takes of its room (a quality check's
 * deviations printed on their own start under a short header); 0 for none.
 */
export function packCards<T>(
  cards: readonly T[],
  heights: readonly number[],
  { perPage, room, first = 0 }: { perPage: DeviationsPerPage; room: number; first?: number },
): T[][] {
  const pages: T[][] = [];
  let used = 0;
  cards.forEach((card, index) => {
    const height = heights[index] ?? 0;
    const page = pages.at(-1);
    if (page && page.length < perPage && used + height <= room) {
      page.push(card);
      used += height;
    } else {
      pages.push([card]);
      used = (pages.length === 1 ? first : 0) + height;
    }
  });
  return pages;
}

/**
 * Whether a block `closing` mm tall (its gap included) fits under the cards of the last page,
 * whose heights are `heights`, in the `room` that page has: a quality check's "All deviations
 * closed" sign-off. When it doesn't, it takes a page of its own rather than push a card off.
 */
export function closingFits(heights: readonly number[], room: number, closing: number): boolean {
  return heights.reduce((sum, height) => sum + height, 0) + closing <= room;
}

/**
 * A page whose one card is taller than `room` (packCards gave it a page of its own). It prints
 * without the empty slots of a page with fewer cards, whose gaps would push it past the page,
 * and full width, so that with 4 to a page its text is not squeezed into a narrow column.
 */
export function isOversizedPage(
  page: readonly DeviationCard[],
  heights: ReadonlyMap<string, number>,
  room: number,
): boolean {
  return page.length === 1 && (heights.get(page[0]!.number) ?? 0) > room;
}

/**
 * Every uploaded image the document shows (the logo aside), each once: their URLs load first.
 * The appendix's images only when it is printed.
 */
export function printedImageIds(model: PrintModel, { appendix }: { appendix: boolean }): string[] {
  const photos =
    model.deviations.kind === 'cards' ? model.deviations.cards.flatMap((card) => card.photos) : [];
  const ids = [
    model.front.photoId,
    ...photos.map((photo) => photo.imageId),
    ...(appendix ? appendixImageIds(model.appendix) : []),
  ];
  return [...new Set(ids.filter((id) => id !== undefined))];
}
