/**
 * What changed between two versions of a document (a final inspection, a quality check or an
 * assembly instruction): two published revisions, or a revision and the draft. Read side by side
 * on the Compare page, where an admin signs off what a contributor asks to publish.
 *
 * Sections and rows are matched by id, which is stable through rewording, reordering and new
 * revisions. The result is in the order of the newer version, with what was removed kept where
 * it stood: one line per row, the older version of it on the left and the newer on the right.
 */
import {
  cleanAssemblyStep,
  formatDocument,
  formatFastener,
  formatMinutes,
  stepRef,
} from './assembly';
import { rowRef } from './numbering';
import { formatHours } from './qualityChecks';
import type { GuideImage, Item, QualityFront, Section, TemplateKind } from './schemas';

/** A row or section is on one side only (`added`, `removed`), or on both and equal or not. */
export type DiffChange = 'same' | 'changed' | 'added' | 'removed';

/** One thing a row says, as text: on the left as it was, on the right as it is. */
export type FieldDiff = {
  key: string;
  label: string;
  /** Entries of a list (bolts, part numbers, references, documents) rather than one text. */
  list: boolean;
  before: string[];
  after: string[];
  changed: boolean;
};

/** What can change about a picture that is on both sides. */
export type ImageChange = 'verdict' | 'markup' | 'caption' | 'order';

export type ImageDiff = {
  imageId: string;
  change: DiffChange;
  before?: GuideImage;
  after?: GuideImage;
  /** For a `changed` picture: what about it. */
  what: ImageChange[];
};

export type RowSide = {
  /** "3.c"; an assembly instruction's step "3.12". */
  ref: string;
  item: Item;
};

export type RowDiff = {
  id: string;
  change: DiffChange;
  /** Its place among the rows of its section changed, or it came from another section. */
  moved: boolean;
  /** The section it was in before, when that is another one. */
  movedFrom?: string;
  before?: RowSide;
  after?: RowSide;
  /** Everything the row says on either side, in the order it is read. */
  fields: FieldDiff[];
  images: ImageDiff[];
};

export type SectionSide = { number: number; title: string };

export type SectionDiff = {
  id: string;
  /** `changed`: its title, its place or any of its rows. */
  change: DiffChange;
  titleChanged: boolean;
  moved: boolean;
  before?: SectionSide;
  after?: SectionSide;
  rows: RowDiff[];
};

export type DiffCounts = {
  /** Rows on both sides that read differently. */
  changed: number;
  added: number;
  removed: number;
  /** Rows on both sides in another place (changed or not). */
  moved: number;
  sectionsAdded: number;
  sectionsRemoved: number;
  sectionsRenamed: number;
};

export type TemplateDiff = {
  kind: TemplateKind;
  /** The front page: a quality check's name and department, an instruction's name. */
  front: FieldDiff[];
  sections: SectionDiff[];
  counts: DiffCounts;
  /** Nothing differs. */
  identical: boolean;
};

/** The part of a document that is compared. */
export type DiffDocument = {
  kind?: TemplateKind | undefined;
  name: string;
  quality?: QualityFront | undefined;
  sections: readonly Section[];
};

const blank = (value: string | undefined): string => (value?.trim() ? value : '');

/** What a row is called per kind: its text, and the text of its guide. */
const WORDING: Record<TemplateKind, { text: string; description: string }> = {
  // A machine template has no rows; it is never compared.
  machine: { text: 'Checkpoint', description: 'Guide description' },
  final: { text: 'Checkpoint', description: 'Guide description' },
  quality: { text: 'What to check', description: 'More information' },
  assembly: { text: 'Step', description: 'Instructions' },
};

type FieldValue = { key: string; label: string; list: boolean; values: string[] };

/** Everything a row says besides its pictures; a field without a value has no entries. */
function fieldsOf(kind: TemplateKind, item: Item | undefined): FieldValue[] {
  const one = (value: string | undefined) => (blank(value) ? [blank(value)] : []);
  const step = cleanAssemblyStep(item?.assembly);
  const assy = [blank(step?.assyNumber), blank(step?.assyName)].filter(Boolean).join(' ');
  return [
    { key: 'text', label: WORDING[kind].text, list: false, values: one(item?.text) },
    { key: 'how', label: 'How', list: false, values: one(item?.how) },
    { key: 'references', label: 'References', list: true, values: item?.references ?? [] },
    {
      key: 'time',
      label: 'Time',
      list: false,
      values: [
        ...(item?.timeHours !== undefined ? [formatHours(item.timeHours)] : []),
        ...(step?.minutes !== undefined ? [formatMinutes(step.minutes)] : []),
      ],
    },
    { key: 'department', label: 'Department', list: false, values: one(step?.department) },
    {
      key: 'preAssembly',
      label: 'From pre-assembly',
      list: false,
      values: step?.fromPreAssembly ? ['Yes'] : [],
    },
    {
      key: 'description',
      label: WORDING[kind].description,
      list: false,
      values: one(item?.guide?.description),
    },
    {
      key: 'fasteners',
      label: 'Bolts',
      list: true,
      values: (step?.fasteners ?? []).map(formatFastener),
    },
    { key: 'partNumbers', label: 'Part numbers', list: true, values: step?.partNumbers ?? [] },
    { key: 'assy', label: 'Assembly', list: false, values: assy ? [assy] : [] },
    {
      key: 'documents',
      label: 'Documents',
      list: true,
      values: (step?.documents ?? []).map(formatDocument),
    },
  ];
}

const sameValues = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

function diffFields(before: FieldValue[], after: FieldValue[]): FieldDiff[] {
  return after.flatMap((field, index) => {
    const was = before[index]?.values ?? [];
    if (was.length === 0 && field.values.length === 0) return [];
    const { key, label, list } = field;
    return [
      {
        key,
        label,
        list,
        before: was,
        after: field.values,
        changed: !sameValues(was, field.values),
      },
    ];
  });
}

/** The pictures of a row on both sides: the newer ones in their order, then the removed ones. */
function diffImages(before: Item | undefined, after: Item | undefined): ImageDiff[] {
  const was = before?.guide?.images ?? [];
  const now = after?.guide?.images ?? [];
  // A row on one side only: its pictures are no change of their own.
  const both = before !== undefined && after !== undefined;
  const moved = both
    ? movedIds(
        was.map((image) => image.imageId),
        now.map((image) => image.imageId),
      )
    : new Set<string>();
  const out: ImageDiff[] = now.map((image) => {
    const earlier = was.find((candidate) => candidate.imageId === image.imageId);
    if (!earlier)
      return { imageId: image.imageId, change: both ? 'added' : 'same', after: image, what: [] };
    const what: ImageChange[] = [];
    if (earlier.verdict !== image.verdict) what.push('verdict');
    if (JSON.stringify(earlier.annotations) !== JSON.stringify(image.annotations))
      what.push('markup');
    if (blank(earlier.caption) !== blank(image.caption)) what.push('caption');
    if (moved.has(image.imageId)) what.push('order');
    return {
      imageId: image.imageId,
      change: what.length > 0 ? 'changed' : 'same',
      before: earlier,
      after: image,
      what,
    };
  });
  for (const image of was) {
    if (now.some((candidate) => candidate.imageId === image.imageId)) continue;
    out.push({
      imageId: image.imageId,
      change: both ? 'removed' : 'same',
      before: image,
      what: [],
    });
  }
  return out;
}

/**
 * Of the ids on both sides, the ones whose place among them changed: all but a longest run that
 * kept its order, so moving one row past ten marks that one row, not the ten.
 */
export function movedIds(before: readonly string[], after: readonly string[]): Set<string> {
  const was = new Map(before.map((id, index) => [id, index]));
  const common = after.filter((id) => was.has(id));
  const places = common.map((id) => was.get(id)!);
  // Longest increasing run of the earlier places, read in the newer order (patience sorting).
  const tails: number[] = [];
  const previous = new Array<number>(places.length).fill(-1);
  places.forEach((place, index) => {
    let low = 0;
    let high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (places[tails[middle]!]! < place) low = middle + 1;
      else high = middle;
    }
    if (low > 0) previous[index] = tails[low - 1]!;
    tails[low] = index;
  });
  const kept = new Set<number>();
  for (let index = tails.at(-1) ?? -1; index >= 0; index = previous[index]!) kept.add(index);
  return new Set(common.filter((_, index) => !kept.has(index)));
}

/**
 * The newer order, with the ids only in the older one kept where they stood: each after the
 * nearest id before it that is still there (first, when there is none). So a row replaced by
 * another reads as the old one, then the new one.
 */
export function mergedOrder(before: readonly string[], after: readonly string[]): string[] {
  const still = new Set(after);
  const first: string[] = [];
  const following = new Map<string, string[]>();
  let anchor: string | null = null;
  for (const id of before) {
    if (still.has(id)) {
      anchor = id;
    } else if (anchor === null) {
      first.push(id);
    } else {
      following.set(anchor, [...(following.get(anchor) ?? []), id]);
    }
  }
  return [...first, ...after.flatMap((id) => [id, ...(following.get(id) ?? [])])];
}

type Placed = { item: Item; ref: string; sectionId: string; sectionTitle: string };

function placeRows(kind: TemplateKind, sections: readonly Section[]): Map<string, Placed> {
  const ref = kind === 'assembly' ? stepRef : rowRef;
  const placed = new Map<string, Placed>();
  sections.forEach((section, sectionIndex) => {
    section.items.forEach((item, rowIndex) => {
      placed.set(item.id, {
        item,
        ref: ref(sectionIndex, rowIndex),
        sectionId: section.id,
        sectionTitle: section.title,
      });
    });
  });
  return placed;
}

function frontFields(kind: TemplateKind, document: DiffDocument | null): FieldValue[] {
  const one = (value: string | undefined) => (blank(value) ? [blank(value)] : []);
  // A machine template's name, model and picture are no part of anything published.
  if (kind === 'machine') return [];
  if (kind === 'quality') {
    return [
      { key: 'name', label: 'Name', list: false, values: one(document?.quality?.name) },
      {
        key: 'department',
        label: 'Department',
        list: false,
        values: one(document?.quality?.department),
      },
    ];
  }
  return [{ key: 'name', label: 'Name', list: false, values: one(document?.name) }];
}

/**
 * `before` is the older version, null when there is none (a draft never published: everything
 * in `after` is new).
 */
export function diffTemplates(before: DiffDocument | null, after: DiffDocument): TemplateDiff {
  const kind = after.kind ?? 'final';
  const wasSections = before?.sections ?? [];
  const nowSections = after.sections;
  const was = placeRows(kind, wasSections);
  const now = placeRows(kind, nowSections);
  const wasById = new Map(wasSections.map((section, index) => [section.id, { section, index }]));
  const nowById = new Map(nowSections.map((section, index) => [section.id, { section, index }]));
  const movedSections = movedIds(
    wasSections.map((section) => section.id),
    nowSections.map((section) => section.id),
  );

  const row = (id: string, sectionId: string, moved: boolean): RowDiff => {
    const earlier = was.get(id);
    const later = now.get(id);
    const fields = diffFields(fieldsOf(kind, earlier?.item), fieldsOf(kind, later?.item));
    const images = diffImages(earlier?.item, later?.item);
    const elsewhere = earlier && later && earlier.sectionId !== sectionId;
    const differs =
      fields.some((field) => field.changed) || images.some((image) => image.change !== 'same');
    return {
      id,
      change: !earlier ? 'added' : !later ? 'removed' : differs ? 'changed' : 'same',
      moved: Boolean(earlier && later) && (moved || Boolean(elsewhere)),
      ...(elsewhere && { movedFrom: earlier.sectionTitle }),
      ...(earlier && { before: { ref: earlier.ref, item: earlier.item } }),
      ...(later && { after: { ref: later.ref, item: later.item } }),
      fields,
      images,
    };
  };

  const sections = mergedOrder(
    wasSections.map((section) => section.id),
    nowSections.map((section) => section.id),
  ).map((id): SectionDiff => {
    const earlier = wasById.get(id);
    const later = nowById.get(id);
    // The rows that were here and are nowhere now stay here, as removed; a row that went to
    // another section is shown there, beside what it was.
    const wasHere = (earlier?.section.items ?? [])
      .map((item) => item.id)
      .filter((itemId) => !now.has(itemId) || now.get(itemId)!.sectionId === id);
    const nowHere = (later?.section.items ?? []).map((item) => item.id);
    const movedRows = movedIds(wasHere, nowHere);
    const rows = mergedOrder(wasHere, nowHere).map((itemId) =>
      row(itemId, id, movedRows.has(itemId)),
    );
    const titleChanged =
      earlier !== undefined && later !== undefined && earlier.section.title !== later.section.title;
    const moved = movedSections.has(id);
    return {
      id,
      change: !earlier
        ? 'added'
        : !later
          ? 'removed'
          : titleChanged || moved || rows.some((entry) => entry.change !== 'same' || entry.moved)
            ? 'changed'
            : 'same',
      titleChanged,
      moved,
      ...(earlier && { before: { number: earlier.index + 1, title: earlier.section.title } }),
      ...(later && { after: { number: later.index + 1, title: later.section.title } }),
      rows,
    };
  });

  const rows = sections.flatMap((section) => section.rows);
  const count = (matches: (entry: RowDiff) => boolean) => rows.filter(matches).length;
  // With nothing to compare against, the front page is just what it is, not a change.
  const front = before
    ? diffFields(frontFields(kind, before), frontFields(kind, after))
    : diffFields(frontFields(kind, after), frontFields(kind, after));
  const counts: DiffCounts = {
    changed: count((entry) => entry.change === 'changed'),
    added: count((entry) => entry.change === 'added'),
    removed: count((entry) => entry.change === 'removed'),
    moved: count((entry) => entry.moved),
    sectionsAdded: sections.filter((section) => section.change === 'added').length,
    sectionsRemoved: sections.filter((section) => section.change === 'removed').length,
    sectionsRenamed: sections.filter((section) => section.titleChanged).length,
  };
  return {
    kind,
    front,
    sections,
    counts,
    identical:
      !front.some((field) => field.changed) &&
      sections.every((section) => section.change === 'same'),
  };
}

// ---------------------------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------------------------

/** A run of a text that is in both versions (`same`) or only in this one (`changed`). */
export type TextPart = { text: string; changed: boolean };

/** Words, the white space between them, and runs of other characters, each a token. */
const TOKEN = /\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]+/gu;

/** Above this many token pairs the texts are shown as replaced whole: a table that large is slow. */
const MAX_PAIRS = 4_000_000;

/**
 * Two versions of a text with the words only one of them has marked: on the left what was taken
 * out, on the right what was put in. A longest common run of words is what stayed.
 */
export function diffWords(
  before: string,
  after: string,
): { before: TextPart[]; after: TextPart[] } {
  if (before === after) {
    const same = before ? [{ text: before, changed: false }] : [];
    return { before: same, after: same };
  }
  const was = before.match(TOKEN) ?? [];
  const now = after.match(TOKEN) ?? [];
  if (was.length === 0 || now.length === 0 || was.length * now.length > MAX_PAIRS) {
    return {
      before: before ? [{ text: before, changed: true }] : [],
      after: after ? [{ text: after, changed: true }] : [],
    };
  }
  // Longest common subsequence: lengths[i][j] is that of was[i..] and now[j..].
  const width = now.length + 1;
  const lengths = new Uint32Array((was.length + 1) * width);
  for (let i = was.length - 1; i >= 0; i -= 1) {
    for (let j = now.length - 1; j >= 0; j -= 1) {
      lengths[i * width + j] =
        was[i] === now[j]
          ? lengths[(i + 1) * width + j + 1]! + 1
          : Math.max(lengths[(i + 1) * width + j]!, lengths[i * width + j + 1]!);
    }
  }
  const left: TextPart[] = [];
  const right: TextPart[] = [];
  const push = (parts: TextPart[], text: string, changed: boolean) => {
    const last = parts.at(-1);
    if (last && last.changed === changed) last.text += text;
    else parts.push({ text, changed });
  };
  let i = 0;
  let j = 0;
  while (i < was.length && j < now.length) {
    if (was[i] === now[j]) {
      push(left, was[i]!, false);
      push(right, now[j]!, false);
      i += 1;
      j += 1;
    } else if (lengths[(i + 1) * width + j]! >= lengths[i * width + j + 1]!) {
      push(left, was[i]!, true);
      i += 1;
    } else {
      push(right, now[j]!, true);
      j += 1;
    }
  }
  for (; i < was.length; i += 1) push(left, was[i]!, true);
  for (; j < now.length; j += 1) push(right, now[j]!, true);
  return { before: bridged(left), after: bridged(right) };
}

/** White space between two changed runs joins them: "old words" is marked as one, not two. */
function bridged(parts: TextPart[]): TextPart[] {
  const out: TextPart[] = [];
  parts.forEach((part, index) => {
    const between =
      !part.changed &&
      /^\s+$/.test(part.text) &&
      parts[index - 1]?.changed === true &&
      parts[index + 1]?.changed === true;
    const changed = part.changed || between;
    const last = out.at(-1);
    if (last && last.changed === changed) last.text += part.text;
    else out.push({ text: part.text, changed });
  });
  return out;
}
