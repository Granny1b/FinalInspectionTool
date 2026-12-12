/**
 * The data model (brief §4) as zod schemas. Types are inferred from the schemas so the
 * frontend, the API and the seed script validate against exactly the same shapes.
 *
 * Schemas are deliberately permissive about *content* (empty strings are allowed in drafts)
 * and strict about *structure*. Stricter rules (e.g. "every row needs text before publishing")
 * belong to the specific action that needs them.
 *
 * Objects strip keys they don't know (zod's default; never `.strict()`), so data stored by an
 * earlier version still parses after a field is removed: templates, inspections and template
 * files from before spare lines were removed carry `printSettings` and `Section.spareRows`, and
 * parse without them.
 */
import { z } from 'zod';
import { DEFAULT_DEVIATION_CATEGORIES, DEFAULT_RESPONSIBLES } from './constants';
import { ID_PATTERN } from './ids';
import { ROLES } from './roles';

export const IdSchema = z.string().regex(ID_PATTERN, 'Invalid id');
const IsoDateTime = z.iso.datetime({ offset: true });
/** Calendar date, "YYYY-MM-DD". */
const IsoDate = z.iso.date();

/** The first and the last date a request may carry: a typo like year 0026 or 9999 is refused. */
export const EARLIEST_DATE = '2000-01-01';
export const LATEST_DATE = '2099-12-31';
/** Whether a "YYYY-MM-DD" date is in 2000–2099. */
export const isPlausibleDate = (date: string) => date >= EARLIEST_DATE && date <= LATEST_DATE;
/**
 * "YYYY-MM-DD" in 2000–2099: every date a request carries (a front page's date, a filter's ends).
 * Stored documents are read with the plain date, so one written before this bound stays readable.
 */
export const RequestDateSchema = IsoDate.refine(isPlausibleDate, 'Pick a date in 2000–2099');

// ---------------------------------------------------------------------------------------------
// Machine models & settings
// ---------------------------------------------------------------------------------------------

/** Letters and digits only: see ModelCodeSchema. */
export const MODEL_CODE_PATTERN = /^[A-Za-z0-9]+$/;

/**
 * Machine model short code ("RMMG"). It is the deviations table's PartitionKey, which rejects
 * `/`, `\`, `#`, `?` and control characters: letters and digits only, wherever it appears.
 */
export const ModelCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(MODEL_CODE_PATTERN, 'Model code must be letters and digits');

export const MachineModelSchema = z.object({
  code: ModelCodeSchema,
  name: z.string().trim().min(1).max(100),
});
export type MachineModel = z.infer<typeof MachineModelSchema>;

/** One entry of an admin-managed pick list (Responsible, deviation category). */
export const ListEntrySchema = z.string().trim().min(1).max(100);

/** `config/settings.json` — admin-managed app settings (brief §5.6). */
export const SettingsSchema = z.object({
  machineModels: z.array(MachineModelSchema),
  defaultLocation: z.string().max(200),
  companyName: z.string().max(200),
  logoImageId: IdSchema.optional(),
  /**
   * The "Resp" choices on a deviation (responsible department), in the order shown. Settings
   * written before the list existed get the defaults.
   */
  responsibles: z.array(ListEntrySchema).default(() => [...DEFAULT_RESPONSIBLES]),
  /** The category choices on a deviation, in the order shown; defaults as for `responsibles`. */
  deviationCategories: z.array(ListEntrySchema).default(() => [...DEFAULT_DEVIATION_CATEGORIES]),
  /**
   * Whether Assembly is shown: its group in the menu, and on a machine's page its stage and
   * section; off, a new machine is given no instructions either. Nothing is deleted: instructions
   * are still written under Templates and opened by their links, and what machines already have
   * is back with the switch. Settings written before the switch existed show it.
   */
  showAssembly: z.boolean().default(true),
  updatedAt: IsoDateTime,
  updatedBy: z.string(),
});
export type Settings = z.infer<typeof SettingsSchema>;

// ---------------------------------------------------------------------------------------------
// Guides & annotations (brief §5.4)
// ---------------------------------------------------------------------------------------------

/** Coordinates are fractions (0–1) of image width/height so they survive resizing. */
const Fraction = z.number();
const Color = z.string().min(1).max(32);

const ArrowAnnotationSchema = z.object({
  kind: z.literal('arrow'),
  points: z.array(Fraction),
  color: Color,
});
/**
 * Degrees clockwise, -180 to 180: a box or ellipse turns about its centre, a label about its
 * top-left corner (`x`, `y`). Left out when the mark isn't turned, as marks drawn before it were.
 */
const Rotation = z.number().min(-180).max(180).optional();
/** `x`, `y`, `w`, `h`: the box as drawn before it is turned. */
const BoxShape = {
  x: Fraction,
  y: Fraction,
  w: Fraction,
  h: Fraction,
  color: Color,
  rotation: Rotation,
};
const RectAnnotationSchema = z.object({ kind: z.literal('rect'), ...BoxShape });
const EllipseAnnotationSchema = z.object({ kind: z.literal('ellipse'), ...BoxShape });
const TextAnnotationSchema = z.object({
  kind: z.literal('text'),
  x: Fraction,
  y: Fraction,
  text: z.string().max(500),
  color: Color,
  size: z.number().positive(),
  rotation: Rotation,
});
const FreehandAnnotationSchema = z.object({
  kind: z.literal('freehand'),
  points: z.array(Fraction),
  color: Color,
});

export const AnnotationSchema = z.discriminatedUnion('kind', [
  ArrowAnnotationSchema,
  RectAnnotationSchema,
  EllipseAnnotationSchema,
  TextAnnotationSchema,
  FreehandAnnotationSchema,
]);
export type Annotation = z.infer<typeof AnnotationSchema>;

/** The annotation colours: brief §5.4's red, Modig cyan, yellow and white, plus green. */
export const ANNOTATION_COLORS = {
  red: '#E02424',
  green: '#22C55E',
  cyan: '#29ABE2',
  yellow: '#FACC15',
  white: '#FFFFFF',
} as const;

/**
 * A photo with vector annotations drawn on it (arrows, boxes, text…). The vectors stay editable;
 * `renderedImageId` is a flattened copy (photo + annotations) used for thumbnails and print.
 * Used for deviation photos and, from phase 5, guide images.
 */
export const AnnotatedImageSchema = z.object({
  imageId: IdSchema,
  caption: z.string().max(500).optional(),
  annotations: z.array(AnnotationSchema),
  renderedImageId: IdSchema.optional(),
});
export type AnnotatedImage = z.infer<typeof AnnotatedImageSchema>;

/** Verdict badge on a guide image (brief §5.4: Good ✓ / Bad ✗ / Info). */
export const GUIDE_VERDICTS = ['good', 'bad', 'info'] as const;
export type GuideVerdict = (typeof GUIDE_VERDICTS)[number];
export const GUIDE_VERDICT_LABELS: Record<GuideVerdict, string> = {
  good: 'Good',
  bad: 'Bad',
  info: 'Info',
};
/**
 * The same verdicts as quality checks word them: a picture shows how the checkpoint should, or
 * should not, look. The stored values stay `good`, `bad` and `info`.
 */
export const QUALITY_VERDICT_LABELS: Record<GuideVerdict, string> = {
  good: 'Should look like this',
  bad: 'Should not look like this',
  info: 'Info',
};
/** Enough for good/bad pairs from a few angles; small enough for the print appendix. */
export const MAX_GUIDE_IMAGES = 6;

export const GuideImageSchema = AnnotatedImageSchema.extend({
  verdict: z.enum(GUIDE_VERDICTS),
});
export type GuideImage = z.infer<typeof GuideImageSchema>;

export const GuideSchema = z.object({
  description: z.string().max(5000).optional(),
  images: z.array(GuideImageSchema).max(MAX_GUIDE_IMAGES),
});
export type Guide = z.infer<typeof GuideSchema>;

// ---------------------------------------------------------------------------------------------
// Templates (brief §4, §5.2)
// ---------------------------------------------------------------------------------------------

/** One reference of a quality check's row, such as "ISO 12100". */
export const ReferenceSchema = z.string().trim().min(1).max(100);
/** At most this many references on a row. */
export const MAX_REFERENCES = 20;
/** The most hours a row's time may say. */
export const MAX_ROW_HOURS = 999;

// Assembly instructions: what a step needs besides its text and pictures.

/** At most this many fasteners, part numbers and documents on a step. */
export const MAX_FASTENERS = 60;
export const MAX_PART_NUMBERS = 50;
export const MAX_STEP_DOCUMENTS = 20;
/** The most minutes a step's estimated time may say. */
export const MAX_STEP_MINUTES = 99_999;

/** One line of a step's bolt list: "8 pcs MC6S M8x25". */
export const FastenerSchema = z.object({
  quantity: z.number().int().min(1).max(9999).optional(),
  /** "MC6S M8x25", with whatever else belongs to it ("12.9", "Loctite 243"). */
  designation: z.string().trim().min(1).max(200),
});
export type Fastener = z.infer<typeof FastenerSchema>;

/**
 * A document a step points to: an instruction or an assembly drawing. `target` is a web address
 * (opened as a link) or a path on the file server, "\\SRV102\…\82423-02.pdf" (browsers
 * don't open those from a web page, so it is shown to be copied).
 */
export const StepDocumentSchema = z.object({
  label: z.string().trim().max(200).optional(),
  target: z.string().trim().min(1).max(1000),
});
export type StepDocument = z.infer<typeof StepDocumentSchema>;

export const PartNumberSchema = z.string().trim().min(1).max(100);

/** An assembly instruction's step: each field is left out when empty. */
export const AssemblyStepSchema = z.object({
  /** Who does the step, e.g. "Mechanics" (from the Responsible list). */
  department: z.string().max(200).optional(),
  /** The estimated time, in minutes. */
  minutes: z.number().int().min(0).max(MAX_STEP_MINUTES).optional(),
  /** The parts come ready from pre-assembly. */
  fromPreAssembly: z.boolean().optional(),
  fasteners: z.array(FastenerSchema).max(MAX_FASTENERS).optional(),
  partNumbers: z.array(PartNumberSchema).max(MAX_PART_NUMBERS).optional(),
  /** The assembly the parts are found in: its number ("82265") and name ("Base, HHV3"). */
  assyNumber: z.string().max(100).optional(),
  assyName: z.string().max(200).optional(),
  documents: z.array(StepDocumentSchema).max(MAX_STEP_DOCUMENTS).optional(),
});
export type AssemblyStep = z.infer<typeof AssemblyStepSchema>;

export const ItemSchema = z.object({
  /** STABLE forever – survives renumbering, rewording and new revisions. KPIs group by it. */
  id: IdSchema,
  /**
   * "Lifting columns - Marked screws, blue/red/yellow". May be empty while a draft is edited. A
   * quality check's row calls it "What".
   */
  text: z.string().max(1000),
  /**
   * Pictures and more information. A quality check's row shows its images as how the checkpoint
   * should (good) or should not (bad) look, and its description as "More information".
   */
  guide: GuideSchema.optional(),
  /** Quality checks only: how to check it. Machine templates leave it out. */
  how: z.string().max(2000).optional(),
  /** Quality checks only: standards and documents, e.g. "ISO 12100". */
  references: z.array(ReferenceSchema).max(MAX_REFERENCES).optional(),
  /** Quality checks only: the time the check takes, in hours (one decimal). */
  timeHours: z.number().min(0).max(MAX_ROW_HOURS).optional(),
  /**
   * Assembly instructions only: who does the step, in how long, with which bolts, parts and
   * documents. The step itself is `text`, its pictures and further instructions the `guide`.
   */
  assembly: AssemblyStepSchema.optional(),
});
export type Item = z.infer<typeof ItemSchema>;

/** Order of sections and items = array order. Display numbers are derived (see numbering.ts). */
export const SectionSchema = z.object({
  id: IdSchema,
  title: z.string().max(200),
  items: z.array(ItemSchema),
});
export type Section = z.infer<typeof SectionSchema>;

/**
 * How much one request may carry. The stored schemas have no such bounds, so a document is
 * always readable; a request is held to them, so that one save cannot write tens of thousands of
 * deviation rows or a checklist too large to compare. All are far above what a real document has
 * (the largest assembly instruction is some 360 steps in 14 tasks).
 */
export const MAX_SECTIONS = 500;
export const MAX_ITEMS_PER_SECTION = 2000;
export const MAX_EXTRA_DEVIATIONS = 500;
export const MAX_PARTICIPANTS = 50;

/** A checklist's sections as a request carries them: `SectionSchema`, held to the bounds above. */
export const SectionsInputSchema = z
  .array(SectionSchema.extend({ items: SectionSchema.shape.items.max(MAX_ITEMS_PER_SECTION) }))
  .max(MAX_SECTIONS);

export const TemplateStatusSchema = z.enum(['draft', 'published']);
export type TemplateStatus = z.infer<typeof TemplateStatusSchema>;

/**
 * What a document in the `templates` container is:
 * - `machine`: a **machine template**, the holder of a machine model's documents: its name, its
 *   model and its picture, and nothing else. It is never published; it is in effect as saved.
 *   One without a model is a **general card** ("CMM", "Pre-assembly"): the holder of documents
 *   that are no model's own. It has quality checks and assembly instructions, no final
 *   inspections, and any number of them may exist.
 * - `final`: a final inspection kept under a machine template (`parentId`), which may have
 *   several ("Final inspection – Start-up").
 * - `quality`: one of its quality checks (in-process checks along the build, such as "Quality
 *   check – Pre start up"), under the machine template too.
 * - `assembly`: an assembly instruction for the model (its build as tasks of steps, "HHV-3
 *   24-Tools scheme"). It belongs to its model (`modelCode`), not to a machine template: a model
 *   is built before anyone sets up its template. A general card's belongs to the card
 *   (`parentId`) and has no model.
 */
export const TEMPLATE_KINDS = ['machine', 'final', 'quality', 'assembly'] as const;
export const TemplateKindSchema = z.enum(TEMPLATE_KINDS);
export type TemplateKind = z.infer<typeof TemplateKindSchema>;

/**
 * A quality check's front page. Empty strings while it is being written. Its document control is
 * the template's, as for final inspections: the revision, who published it and when. Front pages
 * written before that also had a typed document number, made by and date: they are dropped when
 * read (and when such a file is imported).
 */
/** The longest name a document may be given: a final inspection's, a quality check's front page's. */
export const MAX_NAME = 200;
/**
 * The longest title a document is stored with. A title is its name behind a prefix ("Final
 * inspection – ", "Quality check – "), so it needs more room than the name: with the same bound
 * a name of the full length made a document that was written and could never be read again.
 */
export const MAX_TITLE = MAX_NAME + 40;

export const QualityFrontSchema = z.object({
  /** The in-process check, "Pre start up": the quality check is called after it. Required to publish. */
  name: z.string().max(MAX_NAME),
  /** The department that owns the check, e.g. "Quality" (from the Responsible list). */
  department: z.string().max(200),
});
export type QualityFront = z.infer<typeof QualityFrontSchema>;

/**
 * One document in the `templates` container (see TEMPLATE_KINDS). A machine template (kind
 * `machine`) is the one holder a machine model has; its final inspections and quality checks name
 * it as their `parentId`, its assembly instructions share its model. A machine template needs
 * none of them to exist, and its `sections` are always empty.
 *
 * A machine template and its final inspection used to be one document: kind `final` (or none)
 * without a `parentId`, with the final inspection's checklist as its `sections`. The API splits
 * one it meets into the two (api/src/lib/templateSplit.ts): such a document keeps its id, its
 * checklist and its revisions and becomes the final inspection, under a new machine template.
 */
export const TemplateSchema = z.object({
  id: IdSchema,
  /** Templates stored before quality checks existed have no kind: see above. */
  kind: TemplateKindSchema.default('final'),
  /**
   * A final inspection's or a quality check's machine template; a general card's assembly
   * instruction's card.
   */
  parentId: IdSchema.optional(),
  /**
   * A machine template's own name ("RigiMill MG"). A final inspection's own name ("Start-up"):
   * it is called "Final inspection – {name}" (`finalInspectionTitle`). A quality check's is
   * "Quality check – {its front page's name}", kept in step with the front page. The room past
   * the 200 characters a name may be typed with is for that prefix (`MAX_TITLE`).
   */
  name: z.string().max(MAX_TITLE),
  /**
   * A final inspection and a quality check have their machine template's code, copied when they
   * are created; where it matters (a machine's checks) the machine template's own is read.
   * Left out for a general card and its documents: they are no model's (`isGeneral`).
   */
  modelCode: ModelCodeSchema.optional(),
  /** Published revision number; a draft carries last published + 1. */
  revision: z.number().int().min(1),
  status: TemplateStatusSchema,
  coverImageId: IdSchema.optional(),
  /** Quality checks only: the front page. */
  quality: QualityFrontSchema.optional(),
  sections: z.array(SectionSchema),
  /** Optional note written when a revision is published (shown in revision history). */
  changeNote: z.string().max(1000).optional(),
  /**
   * Published revisions only: the contributor who asked for it to be published, when an admin
   * signed it off (`updatedBy` is then the admin). Left out when an admin published their own.
   */
  requestedBy: z.string().optional(),
  updatedAt: IsoDateTime,
  updatedBy: z.string(),
});
export type Template = z.infer<typeof TemplateSchema>;

// ---------------------------------------------------------------------------------------------
// Inspections (brief §4, §5.3)
// ---------------------------------------------------------------------------------------------

export const STATUSES = ['OK', 'NOK', 'NA'] as const;
export const StatusSchema = z.enum(STATUSES);
export type Status = z.infer<typeof StatusSchema>;
/** How a status is shown to people (the stored value for N/A is "NA"). */
export const STATUS_LABELS: Record<Status, string> = { OK: 'OK', NOK: 'NOK', NA: 'N/A' };

export const SEVERITIES = ['minor', 'major', 'critical'] as const;
export const SeveritySchema = z.enum(SEVERITIES);
export type Severity = z.infer<typeof SeveritySchema>;
export const DEFAULT_SEVERITY: Severity = 'minor';
/**
 * Photos per deviation. Two keep every photo on the printed deviation card in both the
 * 2-per-page and 4-per-page layouts (typically an overview and a close-up).
 */
export const MAX_PHOTOS_PER_DEVIATION = 2;
/**
 * An extra finding takes more: it has no checkpoint to say what is meant, so its pictures do.
 */
export const MAX_PHOTOS_PER_EXTRA_FINDING = 4;
/** How a severity is shown to people (inspection page, deviation summary, print). */
export const SEVERITY_LABELS: Record<Severity, string> = {
  minor: 'Minor',
  major: 'Major',
  critical: 'Critical',
};

export const RowResultSchema = z.object({
  status: StatusSchema.optional(),
  comment: z.string().max(2000).optional(),
  /**
   * Responsible department ("Resp."), picked from the settings' `responsibles`. Stored as text, so
   * a value removed from the list since (or typed before the list existed) is kept.
   */
  resp: z.string().max(200).optional(),
  /** Only meaningful when status is NOK; defaults to "minor". */
  severity: SeveritySchema.optional(),
  /** What kind of deviation (one of the settings' `deviationCategories`); only when NOK. */
  category: ListEntrySchema.optional(),
  /** Annotated evidence photos of a deviation (printed on the deviation pages). */
  photos: z.array(AnnotatedImageSchema).max(MAX_PHOTOS_PER_DEVIATION).optional(),
});
export type RowResult = z.infer<typeof RowResultSchema>;

/**
 * An extra finding: a deviation that is not tied to a checklist row, found while checking and
 * added on the spot (from a section of the checklist, or from the Deviation Summary).
 * The brief references this type without defining it; this is the smallest shape that
 * fills the summary columns (D-nn | ref | checkpoint/description | comment | severity | resp).
 */
export const ExtraDeviationSchema = z.object({
  id: IdSchema,
  /**
   * The section of the checklist it was found in, when it was added from one. Without it, or
   * once that section is gone from the check's checklist, it is a general finding.
   */
  sectionId: IdSchema.optional(),
  description: z.string().max(1000),
  comment: z.string().max(2000).optional(),
  resp: z.string().max(200).optional(),
  severity: SeveritySchema,
  /** As on a row result. */
  category: ListEntrySchema.optional(),
  photos: z.array(AnnotatedImageSchema).max(MAX_PHOTOS_PER_EXTRA_FINDING).optional(),
});
export type ExtraDeviation = z.infer<typeof ExtraDeviationSchema>;

/** The longest "what was looked at" of a spot check. */
export const MAX_SPOT_CHECK_ABOUT = 200;

export const InspectionFrontSchema = z.object({
  /**
   * The Machine ID, as the ERP (Monitor) knows the machine: "Magellan#1". Called the machine name
   * until quality checks got one too; the field kept its name, so nothing stored changes.
   */
  machineName: z.string().max(200),
  /** Known from the start: an inspection is always created from a template. */
  modelCode: ModelCodeSchema,
  serialNumber: z.string().max(100),
  participants: z.array(z.string().max(200)),
  location: z.string().max(200),
  /** "YYYY-MM-DD" */
  date: IsoDate,
  photoId: IdSchema.optional(),
  /** Spot checks only: what was looked at, in a line ("Cable routing behind the cabinet"). */
  about: z.string().max(MAX_SPOT_CHECK_ABOUT).optional(),
});
export type InspectionFront = z.infer<typeof InspectionFrontSchema>;

/**
 * `not_started`: a machine's check, copied from its template when the machine was made (or the
 * check added to it), that nobody has started yet. It has no number until it is started, and the
 * lists, Insights and the deviation log leave it out. Inspections stored before machines existed
 * are always in progress or finalised.
 */
export const InspectionStateSchema = z.enum(['not_started', 'in_progress', 'finalised']);
export type InspectionState = z.infer<typeof InspectionStateSchema>;

/**
 * What was done: a final inspection before delivery, a quality check along the build, or a spot
 * check: an inspection made on the fly on a machine, with no checklist, only what was found. The
 * first two are the kind of the template they were made from. Inspections stored before quality
 * checks could be done have none: they are final inspections.
 */
export const INSPECTION_KINDS = ['final', 'quality', 'spot'] as const;
export const InspectionKindSchema = z.enum(INSPECTION_KINDS);
export type InspectionKind = (typeof INSPECTION_KINDS)[number];

/**
 * The kinds that follow a checklist, made from a template: what the lists of inspections and of
 * quality checks, the start pages and Insights are about. A spot check is none of them.
 */
export const CHECKLIST_KINDS = ['final', 'quality'] as const;
export const ChecklistKindSchema = z.enum(CHECKLIST_KINDS);
export type ChecklistKind = (typeof CHECKLIST_KINDS)[number];

/**
 * What a spot check has in place of a template: it is copied from none. No template can have
 * this id (theirs are 16 random characters).
 */
export const SPOT_CHECK_TEMPLATE_ID = 'spotcheck';

/**
 * "FI-2026-0042" for a final inspection, "QC-2026-0007" for a quality check, "SC-2026-0003" for
 * a spot check.
 */
export const INSPECTION_NUMBER_PATTERN = /^(FI|QC|SC)-\d{4}-\d{4,}$/;

/**
 * A started inspection's number, or '' for a machine's check that is not started yet: numbers are
 * taken when a check starts, so checks that are never done use none.
 */
export const InspectionNumberSchema = z.union([
  z.literal(''),
  z.string().regex(INSPECTION_NUMBER_PATTERN),
]);

export const InspectionSchema = z.object({
  id: IdSchema,
  /** Defaulted, so every inspection stored before quality checks could be done is final. */
  kind: InspectionKindSchema.default('final'),
  number: InspectionNumberSchema,
  /**
   * The template it was copied from and the published revision it was copied from. For a
   * machine's check this is also where the copy stands: "Update to latest template" merges the
   * template's changes since this revision and then moves it on to the revision merged.
   */
  templateId: IdSchema,
  templateRevision: z.number().int().min(1),
  /**
   * The machine it was done on (`machines/{id}.json`): set for a machine's checks, and for an
   * older inspection an admin linked to one. Inspections stored before machines existed have none
   * and work as before.
   */
  machineRef: IdSchema.optional(),
  /**
   * FROZEN copy at creation – template edits never change existing inspections. Besides the
   * sections (a quality check's rows with their how, references, time and pictures) it keeps the
   * template's name and a quality check's front page, so showing or printing it never depends on
   * the live template, which may since have changed or been deleted. A machine's check is the
   * machine's own copy: admins may add, change, move and delete its rows and sections (for that
   * machine only), and update it to a newer revision of its template.
   */
  templateSnapshot: z.object({
    /** The document's title: "Final inspection – {name}", so longer than a name (`MAX_TITLE`). */
    name: z.string().max(MAX_TITLE),
    sections: z.array(SectionSchema),
    /** Quality checks only: the quality check's front page (name, department). */
    quality: QualityFrontSchema.optional(),
  }),
  front: InspectionFrontSchema,
  /** Keyed by Item.id */
  results: z.record(IdSchema, RowResultSchema),
  extraDeviations: z.array(ExtraDeviationSchema),
  state: InspectionStateSchema,
  finalisedAt: IsoDateTime.optional(),
  finalisedBy: z.string().optional(),
  /** Server-owned audit fields (emails), shown in the list and used for the deviation rows. */
  createdAt: IsoDateTime,
  createdBy: z.string(),
  updatedAt: IsoDateTime,
  updatedBy: z.string(),
});
export type Inspection = z.infer<typeof InspectionSchema>;

/**
 * `config/inspection-counter.json` (final inspections), `config/quality-check-counter.json`
 * (quality checks) and `config/spot-check-counter.json` (spot checks) — the last number given
 * out this year.
 */
export const InspectionCounterSchema = z.object({
  year: z.number().int(),
  last: z.number().int().min(0),
});
export type InspectionCounter = z.infer<typeof InspectionCounterSchema>;

// ---------------------------------------------------------------------------------------------
// Deviation table row (Azure Table Storage, KPI source — brief §4)
// ---------------------------------------------------------------------------------------------

/**
 * One row per deviation, denormalised so KPI queries need no joins.
 * PartitionKey = modelCode, RowKey = `{inspectionId}_{itemId or extraId}` (see storage.ts).
 * For extra deviations `itemId` is empty and `displayRef` is "—".
 */
export const DeviationRowSchema = z.object({
  /**
   * A final inspection's deviation, a quality check's or a spot check's. Rows written before
   * quality checks could be done have none: they are final inspections'. Insights counts final
   * inspections and quality checks apart, and spot checks not at all.
   */
  kind: InspectionKindSchema.default('final'),
  inspectionId: IdSchema,
  inspectionNumber: z.string(),
  serialNumber: z.string(),
  machineName: z.string(),
  modelCode: ModelCodeSchema,
  templateId: IdSchema,
  templateRevision: z.number().int(),
  itemId: z.string(),
  sectionTitle: z.string(),
  displayRef: z.string(),
  checkpointText: z.string(),
  comment: z.string(),
  resp: z.string(),
  severity: SeveritySchema,
  /** '' when none was chosen (and on rows written before categories existed). */
  category: z.string().default(''),
  /** "YYYY-MM-DD" */
  inspectionDate: z.string(),
  finalised: z.boolean(),
  createdAt: IsoDateTime,
  /**
   * The name of the checklist it was found with, as frozen in the inspection: "Quality check –
   * Pre start up" ('' on rows written before quality checks could be done).
   */
  checkName: z.string().default(''),
});
export type DeviationRow = z.infer<typeof DeviationRowSchema>;

// ---------------------------------------------------------------------------------------------
// Current user (GET /api/me)
// ---------------------------------------------------------------------------------------------

export const MeSchema = z.object({
  name: z.string(),
  email: z.string(),
  roles: z.array(z.enum(ROLES)),
});
export type Me = z.infer<typeof MeSchema>;

// ---------------------------------------------------------------------------------------------
// API errors
// ---------------------------------------------------------------------------------------------

export const API_ERROR_CODES = [
  'bad_request',
  'unauthorized',
  'forbidden',
  'not_found',
  'conflict',
  'precondition_failed',
  'internal',
  /** 503: a storage step failed and nothing was changed, so the same request can be retried. */
  'unavailable',
] as const;
export const ApiErrorSchema = z.object({
  error: z.enum(API_ERROR_CODES),
  message: z.string(),
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

/** User-facing text for an ETag mismatch (HTTP 412) — brief §3. */
export const CONFLICT_MESSAGE = 'Someone else changed this – reload to see the latest version.';
