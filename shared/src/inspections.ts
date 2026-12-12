/**
 * Inspection contract (brief §4, §5.1, §5.3, §8): request/response shapes for the inspection
 * endpoints and the pure rules both sides share — deviation derivation (D-01, D-02…), progress,
 * what must hold before finalising, and the frozen template snapshot.
 */
import { z } from 'zod';
import { deviationNumber, indexItems } from './numbering';
import { finalInspectionTitle } from './qualityChecks';
import {
  DEFAULT_SEVERITY,
  ExtraDeviationSchema,
  IdSchema,
  InspectionFrontSchema,
  InspectionKindSchema,
  InspectionStateSchema,
  MAX_EXTRA_DEVIATIONS,
  MAX_PARTICIPANTS,
  MAX_SPOT_CHECK_ABOUT,
  ModelCodeSchema,
  RequestDateSchema,
  RowResultSchema,
  SPOT_CHECK_TEMPLATE_ID,
  type AnnotatedImage,
  type ChecklistKind,
  type Inspection,
  type InspectionKind,
  type Severity,
  type Template,
} from './schemas';

const IsoDateTime = z.iso.datetime({ offset: true });

/**
 * Whether it follows a checklist: a final inspection or a quality check. A spot check doesn't.
 * Narrows, so `checks.filter(hasChecklist)` are the checks the lists and start pages know.
 */
export function hasChecklist<T extends { kind: InspectionKind }>(
  check: T,
): check is T & { kind: ChecklistKind } {
  return check.kind !== 'spot';
}

/** What people call one of each kind: "Finalise the inspection", "Delete this quality check". */
export const INSPECTION_NOUNS: Record<InspectionKind, string> = {
  final: 'inspection',
  quality: 'quality check',
  spot: 'spot check',
};

/** Front-page fields people fill in. The model comes from the template and never changes. */
export const InspectionFrontInputSchema = InspectionFrontSchema.omit({ modelCode: true }).extend({
  /** In 2000–2099, as the date field allows: a stored date is read as it is, a sent one is held to it. */
  date: RequestDateSchema,
  participants: InspectionFrontSchema.shape.participants.max(MAX_PARTICIPANTS),
});
export type InspectionFrontInput = z.infer<typeof InspectionFrontInputSchema>;

/**
 * The machine's ID as the ERP (Monitor) knows it, "Magellan#1": what people call the machine, on
 * a final inspection and a quality check alike. Stored as `front.machineName`, the field's name
 * from before it was called Machine ID.
 */
export const MachineIdSchema = z.string().trim().min(1, 'Machine ID is required').max(200);
export const SerialNumberSchema = z.string().trim().min(1, 'Serial number is required').max(100);

/** POST /api/inspections — start from the template's latest published revision. */
export const CreateInspectionRequestSchema = z.object({
  templateId: IdSchema,
  front: InspectionFrontInputSchema.extend({
    machineName: MachineIdSchema,
    serialNumber: SerialNumberSchema,
  }),
});
export type CreateInspectionRequest = z.infer<typeof CreateInspectionRequestSchema>;

/**
 * POST /api/inspections from a quality check: a check along the build has a shorter front page
 * (no location or photo). The machine is its Machine ID, of the quality check's model, with its
 * serial number. The template's kind decides which of the two requests applies.
 */
export const StartQualityCheckRequestSchema = z.object({
  templateId: IdSchema,
  front: z.object({
    machineName: MachineIdSchema,
    serialNumber: SerialNumberSchema,
    /** Who did the check ("Checked by"), as participants are on a final inspection. */
    participants: InspectionFrontSchema.shape.participants.max(MAX_PARTICIPANTS),
    date: RequestDateSchema,
  }),
});
export type StartQualityCheckRequest = z.infer<typeof StartQualityCheckRequestSchema>;

/**
 * POST /api/inspections for a spot check: an inspection made on the fly on a machine. It has no
 * template and no checklist; its front page is the machine's, with today's date and whoever
 * starts it. `kind` tells it from the other two requests, which name a template.
 */
export const StartSpotCheckRequestSchema = z.object({
  kind: z.literal('spot'),
  /** The machine it is done on. */
  machineId: IdSchema,
  /** What was looked at, when it is known from the start. */
  about: z.string().trim().max(MAX_SPOT_CHECK_ABOUT).optional(),
});
export type StartSpotCheckRequest = z.infer<typeof StartSpotCheckRequestSchema>;

/** The name a spot check has where the other kinds have their checklist's. */
export const SPOT_CHECK_TITLE = 'Spot check';

/**
 * What a spot check keeps where the other kinds keep a frozen copy of their template: nothing to
 * tick off, only its name. Its findings are its extra deviations.
 */
export function spotCheckSnapshot(): Inspection['templateSnapshot'] {
  return { name: SPOT_CHECK_TITLE, sections: [] };
}

/** A spot check is copied from no template: it carries these in their place. */
export const SPOT_CHECK_TEMPLATE = { templateId: SPOT_CHECK_TEMPLATE_ID, templateRevision: 1 };

/**
 * PUT /api/inspections/{id} — the only fields a client may change. Number, template snapshot,
 * state and audit fields are owned by the server.
 */
export const InspectionDraftInputSchema = z.object({
  front: InspectionFrontInputSchema,
  results: z.record(IdSchema, RowResultSchema),
  extraDeviations: z.array(ExtraDeviationSchema).max(MAX_EXTRA_DEVIATIONS),
});
export type InspectionDraftInput = z.infer<typeof InspectionDraftInputSchema>;

/** How many of a spot check's photos its summary names (the thumbnails beside it in a list). */
export const SPOT_SUMMARY_PHOTOS = 4;

/** GET /api/inspections — one entry per inspection (brief §5.1 table). */
export const InspectionSummarySchema = z.object({
  id: IdSchema,
  /** Summaries stored before quality checks could be done have none: final inspections. */
  kind: InspectionKindSchema.default('final'),
  number: z.string(),
  machineName: z.string(),
  serialNumber: z.string(),
  modelCode: ModelCodeSchema,
  /** "YYYY-MM-DD" from the front page. */
  date: z.string(),
  state: InspectionStateSchema,
  /** Rows marked NOK (the list's #NOK column). */
  nokCount: z.number().int().min(0),
  /** Rows marked OK (with nokCount and filled, the first-pass rate in Insights). */
  okCount: z.number().int().min(0),
  filled: z.number().int().min(0),
  total: z.number().int().min(0),
  /** The template and published revision it was made from (which rows its checklist has). */
  templateId: IdSchema,
  templateRevision: z.number().int().min(1),
  /**
   * The checklist's name as frozen in it: a quality check's title, "Quality check – Pre start
   * up". '' in summaries stored before it was kept (final inspections, which never show it).
   */
  templateName: z.string().default(''),
  /** The machine it was done on, if any (summaries stored before machines existed have none). */
  machineRef: IdSchema.optional(),
  /** A spot check's: what was looked at, and how much it found (none on the other kinds). */
  spot: z
    .object({
      about: z.string(),
      /** Its findings, each a deviation. */
      findings: z.number().int().min(0),
      /** Its first photos, as they are shown (marked up where they are): at most four ids. */
      photos: z.array(IdSchema).max(SPOT_SUMMARY_PHOTOS),
      /** When it was started, and by whom (an email). */
      createdAt: IsoDateTime,
      createdBy: z.string(),
    })
    .optional(),
  updatedAt: IsoDateTime,
});
export type InspectionSummary = z.infer<typeof InspectionSummarySchema>;
export const InspectionListSchema = z.array(InspectionSummarySchema);

/**
 * Started: in progress or finalised. A machine's check that is not started yet has no number and
 * nothing filled in; the lists, Insights and the deviation log leave it out.
 */
export function isStarted(inspection: Pick<InspectionSummary, 'state'>): boolean {
  return inspection.state !== 'not_started';
}

/**
 * Each kind's own number series: FI- for final inspections, QC- for quality checks, SC- for spot
 * checks.
 */
export const INSPECTION_NUMBER_PREFIXES: Record<InspectionKind, string> = {
  final: 'FI',
  quality: 'QC',
  spot: 'SC',
};

const KIND_OF_PREFIX = new Map(
  Object.entries(INSPECTION_NUMBER_PREFIXES).map(([kind, prefix]) => [
    prefix,
    kind as InspectionKind,
  ]),
);

/**
 * "FI-2026-0042" (brief §4), "QC-2026-0007" for a quality check or "SC-2026-0003" for a spot
 * check. Each series restarts every year.
 */
export function formatInspectionNumber(
  year: number,
  sequence: number,
  kind: InspectionKind = 'final',
): string {
  return `${INSPECTION_NUMBER_PREFIXES[kind]}-${year}-${String(sequence).padStart(4, '0')}`;
}

/** "QC-2026-0007" → its kind, year and sequence; null for anything else. */
export function parseInspectionNumber(
  number: string,
): { kind: InspectionKind; year: number; sequence: number } | null {
  const match = /^([A-Z]{2})-(\d{4})-(\d+)$/.exec(number);
  const kind = match && KIND_OF_PREFIX.get(match[1] ?? '');
  if (!match || !kind) return null;
  return { kind, year: Number(match[2]), sequence: Number(match[3]) };
}

/**
 * Newest first: "FI-2027-0001" before "FI-2026-0100" before "FI-2026-0099"; the series by the
 * same rule, by their letters on a tie ("FI-2026-0003" before "QC-2026-0003"). A number that
 * can't be read ('' of a check not started) comes last.
 */
export function compareNumbersDescending(a: string, b: string): number {
  const [left, right] = [parseInspectionNumber(a), parseInspectionNumber(b)];
  return (
    (right?.year ?? 0) - (left?.year ?? 0) ||
    (right?.sequence ?? 0) - (left?.sequence ?? 0) ||
    a.localeCompare(b)
  );
}

/**
 * The frozen copy an inspection keeps of its template revision: the name and checklist, and a
 * quality check's front page. A final inspection is called by its name ("Final inspection –
 * RigiMill MG", "Final inspection – Start-up"); a quality check has its own title. A deep copy, so later edits to
 * the template — or to this object — never leak between the two.
 */
export function snapshotTemplate(revision: Template): Inspection['templateSnapshot'] {
  const snapshot: Inspection['templateSnapshot'] = {
    name: revision.kind === 'final' ? finalInspectionTitle(revision.name) : revision.name,
    sections: revision.sections,
    ...(revision.kind === 'quality' && revision.quality && { quality: revision.quality }),
  };
  // Plain JSON data, so a JSON round trip is a complete deep copy.
  return JSON.parse(JSON.stringify(snapshot)) as Inspection['templateSnapshot'];
}

// ---------------------------------------------------------------------------------------------
// Deviations
// ---------------------------------------------------------------------------------------------

/** Ref shown for deviations that are not tied to a checklist row. */
export const EXTRA_DEVIATION_REF = '—';

export type InspectionDeviation = {
  /** "D-01", in order of appearance: NOK rows in checklist order, then extra deviations. */
  number: string;
  kind: 'row' | 'extra';
  /** Item.id for row deviations, ExtraDeviation.id for extra ones (stable; Table RowKey suffix). */
  key: string;
  /** Item.id for row deviations, null for extra ones. */
  itemId: string | null;
  /** An extra finding's section, while the checklist still has it; absent for a general one. */
  sectionId?: string;
  /** The row's section; an extra finding's when it has one, else ''. */
  sectionTitle: string;
  /** "3.c", or EXTRA_DEVIATION_REF for extra deviations. */
  ref: string;
  /** Checkpoint text, or the extra deviation's description. */
  text: string;
  comment: string;
  severity: Severity;
  resp: string;
  /** One of the settings' deviation categories, or '' when none was chosen. */
  category: string;
  /** Annotated evidence photos (rendered copies are what print shows). */
  photos: AnnotatedImage[];
};

/**
 * Where an extra finding was found, for a card or a list: "Extra finding · Electrical cabinet",
 * or "Extra finding" for a general one.
 */
export function extraFindingPlace(sectionTitle: string): string {
  const title = sectionTitle.trim();
  return title ? `Extra finding · ${title}` : 'Extra finding';
}

type DeviationSource = Pick<Inspection, 'templateSnapshot' | 'results' | 'extraDeviations'>;

/** Every NOK row plus every extra deviation, numbered D-01, D-02… (brief §4, §5.3). */
export function deriveDeviations(inspection: DeviationSource): InspectionDeviation[] {
  const rows = indexItems(inspection.templateSnapshot.sections).flatMap((item) => {
    const result = inspection.results[item.itemId];
    if (result?.status !== 'NOK') return [];
    return [
      {
        kind: 'row' as const,
        key: item.itemId,
        itemId: item.itemId,
        sectionTitle: item.sectionTitle,
        ref: item.ref,
        text: item.text,
        comment: result.comment ?? '',
        severity: result.severity ?? DEFAULT_SEVERITY,
        resp: result.resp ?? '',
        category: result.category ?? '',
        photos: result.photos ?? [],
      },
    ];
  });
  const sections = new Map(
    inspection.templateSnapshot.sections.map((section) => [section.id, section]),
  );
  const extras = inspection.extraDeviations.map((extra) => {
    const section = extra.sectionId === undefined ? undefined : sections.get(extra.sectionId);
    return {
      kind: 'extra' as const,
      key: extra.id,
      itemId: null,
      ...(section && { sectionId: section.id }),
      sectionTitle: section?.title ?? '',
      ref: EXTRA_DEVIATION_REF,
      text: extra.description,
      comment: extra.comment ?? '',
      severity: extra.severity,
      resp: extra.resp ?? '',
      category: extra.category ?? '',
      photos: extra.photos ?? [],
    };
  });
  return [...rows, ...extras].map((deviation, index) => ({
    number: deviationNumber(index),
    ...deviation,
  }));
}

export type InspectionProgress = {
  /** Checklist rows in the snapshot. */
  total: number;
  /** Rows that have a status. */
  filled: number;
  /** Rows marked OK. */
  ok: number;
  /** Rows marked NOK. */
  nok: number;
};

/** For "87 / 104 rows filled · 6 NOK" (brief §5.3). */
export function inspectionProgress(
  inspection: Pick<Inspection, 'templateSnapshot' | 'results'>,
): InspectionProgress {
  let total = 0;
  let filled = 0;
  let ok = 0;
  let nok = 0;
  for (const section of inspection.templateSnapshot.sections) {
    for (const item of section.items) {
      total += 1;
      const status = inspection.results[item.id]?.status;
      if (status) filled += 1;
      if (status === 'OK') ok += 1;
      if (status === 'NOK') nok += 1;
    }
  }
  return { total, filled, ok, nok };
}

// ---------------------------------------------------------------------------------------------
// Finalise rules
// ---------------------------------------------------------------------------------------------

/** One problem; a 400 from …/finalise carries the list in `details`. */
export const FinaliseIssueSchema = z.object({
  /** Where the problem is, so the page can link to it. */
  target: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('front'), field: z.enum(['machineName', 'serialNumber']) }),
    z.object({ kind: z.literal('row'), sectionId: z.string(), itemId: z.string() }),
    z.object({ kind: z.literal('extra'), extraId: z.string() }),
  ]),
  message: z.string(),
});
export type FinaliseIssue = z.infer<typeof FinaliseIssueSchema>;

/**
 * What must hold before an inspection is locked (brief §5.3: every row has a status). A report
 * also needs to say which machine it is about (its Machine ID and serial number, on a quality
 * check too), and every extra deviation needs a description. A spot check has no rows: only its
 * findings need their titles, and one with no findings can be finalised (it found nothing).
 */
export function validateForFinalise(
  inspection: Pick<Inspection, 'front' | 'templateSnapshot' | 'results' | 'extraDeviations'> & {
    kind?: InspectionKind;
  },
): FinaliseIssue[] {
  const issues: FinaliseIssue[] = [];
  // A spot check's machine is the one it was made on: there is no front page to fill in.
  const spot = inspection.kind === 'spot';
  if (!spot && !inspection.front.machineName.trim()) {
    issues.push({
      target: { kind: 'front', field: 'machineName' },
      message: 'The front page needs a Machine ID.',
    });
  }
  if (!spot && !inspection.front.serialNumber.trim()) {
    issues.push({
      target: { kind: 'front', field: 'serialNumber' },
      message: 'The front page needs a serial number.',
    });
  }
  for (const item of indexItems(inspection.templateSnapshot.sections)) {
    if (!inspection.results[item.itemId]?.status) {
      issues.push({
        target: { kind: 'row', sectionId: item.sectionId, itemId: item.itemId },
        message: `Row ${item.ref} has no status.`,
      });
    }
  }
  // A spot check's finding is headed by its title, which is what the other kinds call an extra
  // deviation's description.
  const what = spot ? 'Finding' : 'Deviation';
  const needs = spot ? 'a title' : 'a description';
  for (const deviation of deriveDeviations(inspection)) {
    if (deviation.kind === 'extra' && !deviation.text.trim()) {
      issues.push({
        target: { kind: 'extra', extraId: deviation.key },
        message: `${what} ${deviation.number} needs ${needs}.`,
      });
    }
  }
  return issues;
}
