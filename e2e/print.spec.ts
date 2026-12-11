import {
  DEFAULT_COMPANY_NAME,
  deviationNumber,
  GUIDE_VERDICT_LABELS,
  InspectionSchema,
  newId,
  rowLetter,
  type AnnotatedImage,
  type ExtraDeviation,
  type GuideImage,
  type Inspection,
  type RowResult,
  type Section,
  type Template,
} from '@modig/shared';
import {
  expect,
  test as base,
  type APIRequestContext,
  type Browser,
  type Page,
  type Route,
} from '@playwright/test';
import JSZip from 'jszip';
import { readFile } from 'node:fs/promises';
import { signIn } from './support/auth';
import { compact, footerTexts, MM, pageText, readPdf, type PdfPage } from './support/pdf';
import { testPhoto, uploadPhoto } from './support/photos';
import {
  createTemplate,
  deleteImages,
  deleteInspection,
  deleteTemplate,
  findSeededRevision,
} from './support/storage';

/**
 * Brief §6 and §10 phase 4: the print routes, printed to real PDFs with Chromium's own
 * `page.pdf` (A4, the page's @page rule, background graphics on as in the print dialog) and
 * measured with pdfjs. The tests print a copy of the seeded 90-row RigiMill MG checklist, made
 * into a throwaway template (model E2E), so local edits to the seeded one never change a page
 * count; the long-text test a six-row one. Templates, inspections and photos are deleted
 * afterwards.
 */

const INSPECTOR = 'erik.lund@modig.se';
const ADMIN = 'anna.andersson@modig.se';

type Cleanup = {
  template: (id: string) => void;
  inspection: (id: string) => void;
  images: (ids: string[]) => void;
};

const test = base.extend<{
  /** A published copy of the seeded checklist. */
  copyOfSeeded: (name: string) => Promise<Template>;
  cleanup: Cleanup;
  /** The inspector's page in a browser of its own that keeps download names (see below). */
  downloadingPage: Page;
}>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixtures take an object pattern first
  copyOfSeeded: async ({}, use) => {
    const ids: string[] = [];
    const seeded = await findSeededRevision();
    await use(async (name) => {
      expect(seeded?.revision.sections.flatMap((section) => section.items)).toHaveLength(90);
      const template = await createTemplate(name, true, { sections: seeded!.revision.sections });
      ids.push(template.id);
      return template;
    });
    await Promise.all(ids.map(deleteTemplate));
  },
  // eslint-disable-next-line no-empty-pattern -- as above
  cleanup: async ({}, use) => {
    const templates: string[] = [];
    const inspections: string[] = [];
    const images: string[] = [];
    await use({
      template: (id) => templates.push(id),
      inspection: (id) => inspections.push(id),
      images: (ids) => images.push(...ids),
    });
    await Promise.all([...inspections.map(deleteInspection), ...templates.map(deleteTemplate)]);
    await deleteImages(images);
  },
  // Chromium on Linux names a download "download" when its name has characters (–, ö) that the
  // system locale can't write, as in a bare POSIX locale: this browser runs with a UTF-8 one.
  downloadingPage: async ({ playwright, baseURL }, use) => {
    const env = Object.entries(process.env).filter(
      (entry): entry is [string, string] => !!entry[1],
    );
    const browser = await playwright.chromium.launch({
      env: { ...Object.fromEntries(env), LC_ALL: 'C.UTF-8' },
    });
    const context = await browser.newContext({ baseURL });
    await signIn(context, INSPECTOR, ['inspector']);
    await use(await context.newPage());
    await browser.close();
  },
});

// -------------------------------------------------------------------------------------------
// Printing
// -------------------------------------------------------------------------------------------

/** Waits until the print route says everything is in (data, images, fonts) and no image failed. */
async function expectReady(page: Page): Promise<void> {
  const root = page.locator('[data-print-root]');
  // A cold load through the dev server, with photos: allow more than the default 10 s.
  await expect(root).toHaveAttribute('data-print-ready', 'true', { timeout: 30_000 });
  const broken = await root
    .locator('img')
    .evaluateAll((images) =>
      (images as HTMLImageElement[])
        .filter((image) => !image.complete || image.naturalWidth === 0)
        .map((image) => image.alt),
    );
  expect(broken, 'images that did not load').toEqual([]);
}

/**
 * Prints the page as Chrome's "Save as PDF" would. The PDF is kept in the test's output folder
 * (test-results/, which CI uploads when a test fails), to look at.
 */
async function printPdf(page: Page, name: string): Promise<PdfPage[]> {
  await expectReady(page);
  const pdf = await page.pdf({
    path: test.info().outputPath(`${name}.pdf`),
    format: 'A4',
    preferCSSPageSize: true,
    printBackground: true,
  });
  return readPdf(pdf);
}

// -------------------------------------------------------------------------------------------
// What the PDF must show
// -------------------------------------------------------------------------------------------

/** A row ref ("3.c", "5.aa") in the No. column, which starts 12 mm from the left edge. */
const refsOn = (page: PdfPage) =>
  page.texts.filter((text) => /^\d+\.[a-z]+$/.test(text.text) && text.x < 18 * MM);

/** The deviation pages start with this heading (13 pt), the checklist with "Checklist". */
const isDeviationPage = (page: PdfPage) =>
  page.texts.some((text) => text.text === 'Deviation Summary' && text.size > 12);

/**
 * Every page: A4 portrait, the document's footer bottom left and "Page X of Y" bottom right with
 * the right total (and nothing else in the bottom margin), and no text past the right margin.
 */
function expectPages(pages: PdfPage[], footer: string): void {
  for (const page of pages) {
    const where = `page ${page.number} of ${pages.length}`;
    expect([Math.round(page.width), Math.round(page.height)], where).toEqual([595, 842]);
    expect(
      footerTexts(page)
        .map((text) => text.text)
        .sort(),
      where,
    ).toEqual([footer, `Page ${page.number} of ${pages.length}`].sort());
    const rightEdge = page.width - 12 * MM;
    const past = page.texts.filter((text) => text.right > rightEdge);
    expect(
      past.map((text) => `${text.text} ends at ${(text.right / MM).toFixed(2)} mm`),
      where,
    ).toEqual([]);
  }
}

/** Page 1 is the front page: the title, and no checklist row. */
function expectFrontPage(page: PdfPage, texts: (string | RegExp)[]): void {
  expect(page.texts.find((text) => text.text === 'Final Inspection')?.size).toBeCloseTo(28);
  expect(page.texts.map((text) => text.text)).toEqual(
    expect.arrayContaining(
      texts.map((text) => (typeof text === 'string' ? text : expect.stringMatching(text))),
    ),
  );
  expect(refsOn(page)).toEqual([]);
}

/**
 * The checklist pages (after the front page, before the deviations): every row in order, each
 * whole on the one page that has its ref, and no other row; no section title is left at the foot
 * of a page without a row of its section after it. For sections that all have rows.
 */
function expectChecklist(pages: PdfPage[], sections: Section[]): { checklistPages: PdfPage[] } {
  const firstDeviationPage = pages.findIndex(isDeviationPage);
  expect(firstDeviationPage).toBeGreaterThan(1);
  const checklistPages = pages.slice(1, firstDeviationPage);
  expect(checklistPages[0]!.texts.some((text) => text.text === 'Checklist')).toBe(true);

  const expected = sections.flatMap((section, index) =>
    section.items.map((item, row) => ({ ref: `${index + 1}.${rowLetter(row)}`, text: item.text })),
  );
  const printed = checklistPages.flatMap((page) =>
    refsOn(page).map((ref) => ({ ref: ref.text, page })),
  );
  expect(printed.map(({ ref }) => ref)).toEqual(expected.map(({ ref }) => ref));
  expected.forEach(({ ref, text }, index) => {
    expect(pageText(printed[index]!.page), `row ${ref} whole on its page`).toContain(compact(text));
  });

  const titled = new Set<number>();
  for (const page of checklistPages) {
    for (const title of page.texts.filter((text) => text.size > 9.5 && text.size < 10.5)) {
      const section = sections.findIndex((candidate) => candidate.title.trim() === title.text);
      if (section < 0) continue;
      titled.add(section);
      const rowsAfter = refsOn(page).filter(
        (ref) => ref.text.startsWith(`${section + 1}.`) && ref.y > title.y,
      );
      expect(rowsAfter.length, `section ${section + 1} on page ${page.number}`).toBeGreaterThan(0);
    }
  }
  // Every section's title was found (and checked) at least once.
  expect(titled.size).toBe(sections.length);
  return { checklistPages };
}

/** Distance between the refs of neighbouring rows of one section on one page: the row pitch. */
function smallestRowPitch(pages: PdfPage[]): number {
  let smallest = Infinity;
  for (const page of pages) {
    const refs = refsOn(page);
    for (let index = 1; index < refs.length; index += 1) {
      const [above, below] = [refs[index - 1]!, refs[index]!];
      if (above.text.split('.')[0] === below.text.split('.')[0]) {
        smallest = Math.min(smallest, below.y - above.y);
      }
    }
  }
  if (smallest === Infinity) throw new Error('No neighbouring rows to measure');
  return smallest;
}

/** A blank Deviation Summary fills its page with lines to write in: D-01…D-24. */
const BLANK_DEVIATION_LINES = 24;

/** The blank Deviation Summary: the last page, on its own, with lines D-01…D-24. */
function expectBlankDeviationTable(pages: PdfPage[]): void {
  const summary = pages.filter(isDeviationPage);
  expect(summary.map((page) => page.number)).toEqual([pages.length]);
  expect(pageText(summary[0]!)).toContain(
    compact('No.RefDescriptionSeverityCategoryRespClosed (sign/date)'),
  );
  const lines = summary[0]!.texts.filter((text) => /^D-\d{2}$/.test(text.text));
  expect(lines.map((text) => text.text)).toEqual(
    Array.from({ length: BLANK_DEVIATION_LINES }, (_, index) => deviationNumber(index)),
  );
  expect(refsOn(summary[0]!)).toEqual([]);
}

type ExpectedCard = {
  number: string;
  text: string;
  comment: string;
  /** The Category and Responsible lines, "—" for none. */
  details: string;
  photos: number;
};

/** Card numbers in pages of `perPage`: the layout when every card fits its share. */
const pagesOf = (cards: ExpectedCard[], perPage: number) =>
  Array.from({ length: Math.ceil(cards.length / perPage) }, (_, index) =>
    cards.slice(index * perPage, (index + 1) * perPage).map((card) => card.number),
  );

/**
 * The report's deviation pages, after the checklist, hold the cards as `layout` says (card
 * numbers per page). Each page is headed with the inspection and its range of cards; each card is
 * whole on its page (number, text, comment, category, Resp and its Closed line) with its photos
 * painted there.
 */
function expectCards(
  pages: PdfPage[],
  cards: ExpectedCard[],
  layout: string[][],
  inspectionNumber: string,
): void {
  const deviationPages = pages.slice(pages.findIndex(isDeviationPage));
  expect(deviationPages.every(isDeviationPage)).toBe(true);
  const heads = deviationPages.map((page) =>
    page.texts
      .filter((text) => text.size > 10.5 && /^D-\d{2,}( ·)?$/.test(text.text))
      .map((text) => text.text.replace(' ·', '')),
  );
  expect(heads).toEqual(layout);

  deviationPages.forEach((page, index) => {
    const onPage = cards.filter((card) => layout[index]!.includes(card.number));
    const where = `deviation page ${page.number}`;
    const range = [onPage[0]!.number, onPage.at(-1)!.number];
    expect(
      page.texts.map((text) => text.text),
      where,
    ).toContain(`${inspectionNumber} · ${range[0] === range[1] ? range[0] : range.join('–')}`);
    expect(
      page.texts.filter((text) => text.text === 'Closed'),
      where,
    ).toHaveLength(onPage.length);
    for (const card of onPage) {
      expect(pageText(page), `${card.number} whole on ${where}`).toContain(
        compact(card.text + card.comment + card.details),
      );
    }
    expect(page.images, `photos on ${where}`).toBe(
      onPage.reduce((sum, card) => sum + card.photos, 0),
    );
  });
}

// -------------------------------------------------------------------------------------------
// Test data
// -------------------------------------------------------------------------------------------

async function companyName(request: APIRequestContext): Promise<string> {
  const settings = (await (await request.get('/api/settings')).json()) as { companyName: string };
  return settings.companyName.trim() || DEFAULT_COMPANY_NAME;
}

const FRONT = {
  serialNumber: 'RM-2026-031',
  participants: ['Erik Lund', 'Anna Andersson', 'Johan Berg'],
  location: 'Kalmar, Sweden',
  date: '2026-10-07',
};

async function createInspection(
  request: APIRequestContext,
  template: Template,
  machineName: string,
  photoId?: string,
): Promise<{ inspection: Inspection; etag: string }> {
  const response = await request.post('/api/inspections', {
    data: { templateId: template.id, front: { ...FRONT, machineName, photoId } },
  });
  expect(response.status()).toBe(201);
  return {
    inspection: InspectionSchema.parse(await response.json()),
    etag: response.headers()['etag']!,
  };
}

/** The footer bottom left of every page of an inspection's printout. */
const inspectionFooter = (company: string, inspection: Inspection) =>
  `${company} · ${inspection.number} · ${inspection.front.machineName} · S/N ${FRONT.serialNumber} · Rev 1`;

/** Saves results and extra deviations as the page's autosave would; returns the new ETag. */
async function save(
  request: APIRequestContext,
  { inspection, etag }: { inspection: Inspection; etag: string },
  results: Record<string, RowResult>,
  extraDeviations: ExtraDeviation[],
): Promise<string> {
  const { modelCode: _model, ...front } = inspection.front;
  const saved = await request.put(`/api/inspections/${inspection.id}`, {
    headers: { 'If-Match': etag },
    data: { front, results, extraDeviations },
  });
  expect(saved.status()).toBe(200);
  return saved.headers()['etag']!;
}

/** What a deviation's card must print, D-01 first: NOK rows in checklist order, then extras. */
function expectedCards(
  noks: { text: string; result: RowResult }[],
  extras: ExtraDeviation[],
): ExpectedCard[] {
  return [
    ...noks.map(({ text, result }) => ({ text, ...result })),
    ...extras.map((extra) => ({ text: extra.description, ...extra })),
  ].map((card, index) => ({
    number: deviationNumber(index),
    text: card.text,
    comment: card.comment ?? '',
    details: `Category${card.category || '—'}Responsible${card.resp || '—'}`,
    photos: card.photos?.length ?? 0,
  }));
}

const LONG_COMMENTS = [
  'Two of the four M12 screws on the left lifting column have no torque mark. Torque checked ' +
    'to 85 Nm and marked blue; the other two were already marked. Check all four again after ' +
    'transport, because the column is lifted off for shipping and the screws are loosened. ' +
    'Photo of the screws is attached to the deviation; part no. 4711-0815-ABCDEFGHIJKLMNOPQRS ' +
    '(long unbroken identifier) is the screw kit to order if one is damaged.',
  'The chip conveyor runs noisy at full speed: a rattle from the drive end every few seconds, ' +
    'louder under load. The chain tension is within its limits, so the likely cause is a worn ' +
    'guide rail or a loose cover plate. Check both before delivery and run the conveyor for 30 ' +
    'minutes afterwards; replace guide rail kit 4711-2207 if it shows wear.',
];

/**
 * A finalised report of the 90-row checklist: five NOK rows (two long comments, every severity,
 * photos with and without a marked-up copy, some without photos), three N/A rows and two extra
 * deviations: seven deviation cards. Each four of them fit a page of four.
 */
async function createReport(
  request: APIRequestContext,
  template: Template,
  photos: { machine: string; plain: string[]; marked: string[] },
): Promise<{ inspection: Inspection; cards: ExpectedCard[] }> {
  const created = await createInspection(
    request,
    template,
    'RigiMill MG – Scania Södertälje',
    photos.machine,
  );
  const sections = created.inspection.templateSnapshot.sections;
  const item = (section: number, row: number) => sections[section - 1]!.items[row]!;
  const photo = (index: number, caption?: string, marked = true): AnnotatedImage => ({
    imageId: photos.plain[index]!,
    caption,
    annotations: marked ? [{ kind: 'rect', x: 0.2, y: 0.2, w: 0.3, h: 0.3, color: '#E02424' }] : [],
    renderedImageId: marked ? photos.marked[index] : undefined,
  });

  const noks: { id: string; text: string; result: RowResult }[] = [
    {
      ...item(1, 3),
      result: {
        comment: LONG_COMMENTS[0],
        resp: 'Montage',
        severity: 'major',
        category: 'Loose or wrong torque',
        photos: [photo(0, 'Left lifting column, upper screws'), photo(1, 'The same screws', false)],
      },
    },
    {
      ...item(2, 6),
      result: {
        comment: 'Tool door lock does not engage on the first try; adjust the striker plate.',
        resp: 'Mekanik',
        severity: 'critical',
        photos: [photo(2, 'Tool door, lock side')],
      },
    },
    { ...item(3, 4), result: { comment: 'Two cables on terminal row X2 have no labels.' } },
    {
      ...item(5, 10),
      result: {
        comment: 'Two air bubbles in the wrapping near the left edge; rewrap before shipping.',
        resp: 'Montage',
        photos: [photo(3)],
      },
    },
    { ...item(6, 16), result: { comment: LONG_COMMENTS[1], resp: 'Mekanik', severity: 'major' } },
  ];
  const notApplicable = [item(1, 7), item(2, 2), item(6, 1)];
  const results: Record<string, RowResult> = {};
  for (const section of sections) {
    for (const { id } of section.items) results[id] = { status: 'OK' };
  }
  for (const { id, result } of noks) results[id] = { status: 'NOK', ...result };
  for (const { id } of notApplicable) {
    results[id] = { status: 'NA', comment: 'Option not ordered by the customer.' };
  }
  const extras: ExtraDeviation[] = [
    {
      id: 'E2eExtra00000001',
      description: 'Paint damage on the right-hand door, a 3 cm scratch near the handle',
      comment: 'Touch up before shipping.',
      resp: 'Lackering',
      severity: 'minor',
      category: 'Damage & scratches',
      photos: [photo(4, 'Right-hand door')],
    },
    {
      id: 'E2eExtra00000002',
      description: 'Operator manual missing from the electrical cabinet',
      resp: 'Dokumentation',
      severity: 'major',
    },
  ];

  const etag = await save(request, created, results, extras);
  const finalised = await request.post(`/api/inspections/${created.inspection.id}/finalise`, {
    headers: { 'If-Match': etag },
  });
  expect(finalised.status()).toBe(200);
  return {
    inspection: InspectionSchema.parse(await finalised.json()),
    cards: expectedCards(noks, extras),
  };
}

// -------------------------------------------------------------------------------------------
// Reference images (the appendix) and the Word export
// -------------------------------------------------------------------------------------------

const APPENDIX_TITLE = 'Appendix · Reference images';

/** The appendix starts on a page of its own with this heading (13 pt). */
const isAppendixPage = (page: PdfPage) =>
  page.texts.some((text) => text.text === APPENDIX_TITLE && text.size > 12);

/** The comment of the guided report's one NOK row, 1.b. */
const NOK_COMMENT = 'Pallet changer stops halfway.';

/** ✓ Good, ✗ Bad, ⓘ Info: the Word file writes the symbols as text. */
const VERDICT_SYMBOLS = { good: '✓', bad: '✗', info: 'ⓘ' } as const;

/** A guide with images, as the appendix prints it: one entry per row, in checklist order. */
type GuidedRow = { ref: string; text: string; description: string; images: GuideImage[] };

/** "1.a · Good": the bold start of an image's caption. */
const captionOf = (ref: string, image: GuideImage) =>
  `${ref} · ${GUIDE_VERDICT_LABELS[image.verdict]}`;

/**
 * A finalised report of a six-row checklist whose guides hold eight images on three rows: 1.a
 * three (the first marked up, so its flattened copy prints), 1.c one (portrait), 2.b four. 2.a has
 * a guide with a description only, which the appendix skips. One NOK row, without photos.
 */
async function createGuidedReport(
  request: APIRequestContext,
  browser: Browser,
  cleanup: Cleanup,
): Promise<{ inspection: Inspection; rows: GuidedRow[]; imageIds: string[] }> {
  const upload = async (label: string, width = 1200, height = 900) =>
    uploadPhoto(request, await testPhoto(browser, { width, height, label }));
  const [marked, ...ids] = await Promise.all([
    upload('1.a marked'),
    upload('1.a good'),
    upload('1.a bad'),
    upload('1.a info'),
    upload('1.c portrait', 900, 1200),
    ...[1, 2, 3, 4].map((index) => upload(`2.b ${index}`)),
  ]);
  const image = (imageId: string, verdict: GuideImage['verdict'], caption?: string) => ({
    imageId,
    verdict,
    caption,
    annotations: [],
  });
  const guides = {
    '1.a': {
      description: 'Every screw has an unbroken paint mark from head to plate.',
      images: [
        {
          ...image(ids[0]!, 'good', 'All four screws marked'),
          annotations: [
            { kind: 'rect' as const, x: 0.5, y: 0.25, w: 0.3, h: 0.3, color: '#E02424' },
          ],
          renderedImageId: marked,
        },
        image(ids[1]!, 'bad', 'Top screw unmarked'),
        image(ids[2]!, 'info'),
      ],
    },
    '1.c': { images: [image(ids[3]!, 'bad', 'Fence open at the bottom')] },
    '2.a': { description: 'Pockets free of chips and coolant.', images: [] },
    '2.b': {
      description: 'The gripper closes centred on the tool holder.',
      images: [
        image(ids[4]!, 'good', 'Centred'),
        image(ids[5]!, 'bad', 'Offset to the left'),
        image(ids[6]!, 'bad', 'Offset to the right'),
        image(ids[7]!, 'info', 'Gauge used for the check'),
      ],
    },
  };
  const texts = [
    ['Lifting columns - Marked screws, blue/red/yellow', 'Pallet changer - Smooth movement'],
    ['Tool magazine - All pockets clean', 'Tool changer - Gripper aligned'],
  ];
  const sections: Section[] = texts.map((rows, section) => ({
    id: newId(),
    title: section === 0 ? 'Loading area' : 'Tool arena',
    items: [...rows, 'Safety fence - Undamaged and closed'].map((text, row) => {
      const guide = guides[`${section + 1}.${rowLetter(row)}` as keyof typeof guides];
      return { id: newId(), text, ...(guide && { guide }) };
    }),
  }));
  const template = await createTemplate('E2E print – reference images', true, { sections });
  cleanup.template(template.id);

  const created = await createInspection(request, template, 'RigiMill MG – Volvo Cars Skövde');
  cleanup.inspection(created.inspection.id);
  const items = sections.flatMap((section) => section.items);
  const results: Record<string, RowResult> = Object.fromEntries(
    items.map(({ id }) => [id, { status: 'OK' }]),
  );
  results[items[1]!.id] = { status: 'NOK', comment: NOK_COMMENT };
  const etag = await save(request, created, results, []);
  const finalised = await request.post(`/api/inspections/${created.inspection.id}/finalise`, {
    headers: { 'If-Match': etag },
  });
  expect(finalised.status()).toBe(200);

  const rows = sections.flatMap((section, sectionIndex) =>
    section.items.flatMap((item, rowIndex) =>
      item.guide?.images.length
        ? [
            {
              ref: `${sectionIndex + 1}.${rowLetter(rowIndex)}`,
              text: item.text,
              description: item.guide.description ?? '',
              images: item.guide.images,
            },
          ]
        : [],
    ),
  );
  return {
    inspection: InspectionSchema.parse(await finalised.json()),
    rows,
    imageIds: [marked!, ...ids],
  };
}

/** Pairs: [1, 2, 3] → [[1, 2], [3]]. */
const inTwos = <T>(items: T[]) =>
  Array.from({ length: Math.ceil(items.length / 2) }, (_, index) =>
    items.slice(index * 2, index * 2 + 2),
  );

/**
 * The appendix pages: every guide image of `rows` in checklist order, two to a row (side by side
 * on one baseline), each captioned "1.a · Good". An image never parts from its caption (each page
 * paints as many images as it has captions), and a row's heading always has its first images
 * below it on the same page.
 */
function expectAppendix(pages: PdfPage[], rows: GuidedRow[]): void {
  expect(pages[0]!.texts.find((text) => text.text === APPENDIX_TITLE)?.size).toBeGreaterThan(12);
  const printedRows: { page: number; captions: string[]; x: number[] }[] = [];
  for (const page of pages) {
    const where = `appendix page ${page.number}`;
    const captions: { text: string; x: number; y: number }[] = [];
    page.texts.forEach((text, index) => {
      // "1.a ·", then the verdict's word (the symbol between them is drawn, not text).
      const ref = /^(\d+\.[a-z]+) ·(?: (\w+))?$/.exec(text.text);
      if (!ref) return;
      const verdict = ref[2] ?? page.texts[index + 1]?.text;
      captions.push({ text: `${ref[1]} · ${verdict}`, x: text.x, y: text.y });
    });
    expect(page.images, `images on ${where}`).toBe(captions.length);
    for (const { text, y } of captions) {
      const line = captions.filter((other) => Math.abs(other.y - y) < 1);
      if (line[0]!.text !== text) continue;
      printedRows.push({
        page: page.number,
        captions: line.map((caption) => caption.text),
        x: line.map((caption) => caption.x),
      });
    }
    // Each heading on the page ("1.a" left in the margin column) has a caption of its row below.
    for (const heading of page.texts.filter(
      (text) => rows.some((row) => row.ref === text.text) && text.x < 18 * MM,
    )) {
      expect(
        captions.some(({ text, y }) => text.startsWith(`${heading.text} ·`) && y > heading.y),
        `heading ${heading.text} on ${where} has its images`,
      ).toBe(true);
    }
  }
  expect(printedRows.map((row) => row.captions)).toEqual(
    rows.flatMap((row) => inTwos(row.images.map((image) => captionOf(row.ref, image)))),
  );
  // Side by side: the left one first, in the left half of the page.
  for (const { x } of printedRows) {
    expect(x[0]!).toBeLessThan(105 * MM);
    if (x[1] !== undefined) expect(x[1]).toBeGreaterThan(105 * MM);
  }
}

/** What a downloaded .docx says: its whole text, and its XML parts. */
async function readDocx(
  path: string,
): Promise<{ document: string; text: string; footers: string[] }> {
  const zip = await JSZip.loadAsync(await readFile(path));
  const document = await zip.file('word/document.xml')!.async('string');
  const footers = await Promise.all(
    zip.file(/^word\/footer\d*\.xml$/).map((file) => file.async('string')),
  );
  const decode = (xml: string) =>
    xml.replace(/&(lt|gt|quot|apos|amp);/g, (_, name: string) => ENTITIES[name]!);
  const text = [...document.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)]
    .map((match) => decode(match[1]!))
    .join('');
  return { document, text, footers };
}

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };

/** Clicks the toolbar's Word export and saves the download in the test's output folder. */
async function exportWord(page: Page, name: string) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export to Word (.docx)' }).click(),
  ]);
  const path = test.info().outputPath(`${name}.docx`);
  await download.saveAs(path);
  return { fileName: download.suggestedFilename(), ...(await readDocx(path)) };
}

// -------------------------------------------------------------------------------------------
// Tests
// -------------------------------------------------------------------------------------------

test('a blank checklist of the 90-row RigiMill MG prints on A4 with room to write', async ({
  page,
  context,
  copyOfSeeded,
  cleanup,
}) => {
  await signIn(context, INSPECTOR, ['inspector']);
  const template = await copyOfSeeded('E2E print – blank checklist');
  const { inspection } = await createInspection(
    page.request,
    template,
    'RigiMill MG – Volvo Cars Skövde',
  );
  cleanup.inspection(inspection.id);

  await page.goto(`/inspections/${inspection.id}/print?mode=blank`);
  const pages = await printPdf(page, 'blank-checklist');
  await expect(page.locator('[data-print-root]')).toHaveAttribute('data-print-mode', 'blank');
  // A row per checkpoint, and no blank lines after them.
  await expect(page.locator('tr[data-row-ref]')).toHaveCount(90);
  // The seeded checklist has no guides: no reference images to include.
  const appendix = page.getByRole('checkbox', { name: 'Include reference images' });
  await expect(appendix).toBeDisabled();
  await expect(appendix).toHaveAccessibleDescription('No reference images in this checklist');

  // 90 checkpoints, each at least 9 mm: 810 mm, more than 3 of the 267 mm content pages, so at
  // least 4; most checkpoints take two lines, so 5 is likely. With the front page and the
  // Deviation Summary: 6 or 7, and one page more is allowed.
  expect(pages.length).toBeGreaterThanOrEqual(6);
  expect(pages.length).toBeLessThanOrEqual(8);
  expectPages(pages, inspectionFooter(await companyName(page.request), inspection));
  expectFrontPage(pages[0]!, [inspection.number, 'Rev: 1', 'Inspected by', 'Signature']);
  const { checklistPages } = expectChecklist(pages, inspection.templateSnapshot.sections);
  expect(smallestRowPitch(checklistPages) / MM).toBeGreaterThanOrEqual(9);
  expectBlankDeviationTable(pages);
});

for (const perPage of [2, 4] as const) {
  test(`a finalised report prints its deviations as cards with photos, ${perPage} per page`, async ({
    page,
    context,
    browser,
    copyOfSeeded,
    cleanup,
  }) => {
    await signIn(context, INSPECTOR, ['inspector']);
    const template = await copyOfSeeded(`E2E print – report ${perPage} per page`);
    const upload = async (label: string, width = 1200, height = 900) =>
      uploadPhoto(page.request, await testPhoto(browser, { width, height, label }));
    const photos = {
      machine: await upload('Machine', 1400, 700),
      plain: await Promise.all([0, 1, 2, 3, 4].map((index) => upload(`Photo ${index + 1}`))),
      marked: await Promise.all([0, 1, 2, 3, 4].map((index) => upload(`Marked ${index + 1}`))),
    };
    cleanup.images([photos.machine, ...photos.plain, ...photos.marked]);
    const { inspection, cards } = await createReport(page.request, template, photos);
    cleanup.inspection(inspection.id);

    await page.goto(`/inspections/${inspection.id}/print?mode=report`);
    if (perPage === 4) {
      // Chosen in the toolbar: the address keeps it, and the page waits for the photos again.
      await expectReady(page);
      await page
        .getByRole('group', { name: 'Deviations' })
        .getByRole('button', { name: '4 per page' })
        .click();
      await expect(page).toHaveURL(/[?&]deviationsPerPage=4/);
    }
    // 2 per page is the default when a deviation has photos.
    const section = page.locator(`section[data-deviations-per-page="${perPage}"]`);
    await expect(section).toBeVisible();
    await expect(section.locator('article[data-deviation-card]')).toHaveCount(7);
    // A marked-up photo prints its flattened copy, the others the photo itself.
    await expect(section.locator('[data-deviation-card="D-01"] img')).toHaveCount(2);
    await expect(section.locator('[data-deviation-card="D-01"] img').first()).toHaveAttribute(
      'src',
      new RegExp(`/images/${photos.marked[0]}\\.jpg\\?`),
    );
    await expect(section.locator('[data-deviation-card="D-01"] img').nth(1)).toHaveAttribute(
      'src',
      new RegExp(`/images/${photos.plain[1]}\\.jpg\\?`),
    );
    // The status in words in its column: three rows N/A.
    await expect(page.locator('tr[data-row-ref] .paper-mark', { hasText: 'N/A' })).toHaveCount(3);
    const pdf = await printPdf(page, `report-${perPage}-per-page`);

    // Report rows are at least 7 mm: 90 × 7 mm = 630 mm, at least 3 checklist pages; measured 5
    // (two-line checkpoints, long comments), and one more is allowed. Then the front page, and
    // the cards on exactly ⌈7 / perPage⌉ pages (expectCards).
    const checklistPages = pdf.length - 1 - Math.ceil(cards.length / perPage);
    expect(checklistPages).toBeGreaterThanOrEqual(3);
    expect(checklistPages).toBeLessThanOrEqual(6);
    expectPages(pdf, inspectionFooter(await companyName(page.request), inspection));
    expectFrontPage(pdf[0]!, [
      inspection.number,
      new RegExp(`^Finalised .+ by ${INSPECTOR.replaceAll('.', '\\.')}$`),
      '90 checkpoints: 82 OK · 5 NOK · 3 N/A · 7 deviations',
    ]);
    // The front page shows the logo and the machine photo.
    expect(pdf[0]!.images).toBe(2);
    expectChecklist(pdf, inspection.templateSnapshot.sections);
    expectCards(pdf, cards, pagesOf(cards, perPage), inspection.number);
  });
}

test('a page holds fewer cards when their text needs the room; no card is ever split', async ({
  page,
  context,
  browser,
  cleanup,
}) => {
  await signIn(context, INSPECTOR, ['inspector']);
  const template = await createTemplate('E2E print – long deviations', true);
  cleanup.template(template.id);
  const created = await createInspection(page.request, template, 'RigiMill MG – Sandvik Gimo');
  cleanup.inspection(created.inspection.id);
  const photo = await uploadPhoto(
    page.request,
    await testPhoto(browser, { width: 1200, height: 900, label: 'Photo' }),
  );
  cleanup.images([photo]);

  // Five NOK rows of six, the first three with a very long comment; still in progress.
  const items = created.inspection.templateSnapshot.sections.flatMap((section) => section.items);
  const veryLong = LONG_COMMENTS.join(' ');
  const noks = items.slice(0, 5).map(({ id, text }, index) => ({
    id,
    text,
    result: {
      status: 'NOK' as const,
      comment: index < 3 ? veryLong : 'Needs adjustment before delivery.',
      resp: 'Montage',
      photos: index === 0 ? [{ imageId: photo, annotations: [] }] : undefined,
    },
  }));
  await save(
    page.request,
    created,
    Object.fromEntries(noks.map(({ id, result }) => [id, result])),
    [],
  );
  const { inspection } = created;

  await page.goto(`/inspections/${inspection.id}/print?mode=report&deviationsPerPage=4`);
  const pdf = await printPdf(page, 'report-long-deviations');

  // Two long cards fill a page of four; the third moves on, whole, with the two short ones.
  expectPages(
    pdf,
    `${inspectionFooter(await companyName(page.request), inspection)} · Not finalised`,
  );
  expectFrontPage(pdf[0]!, [inspection.number, 'NOT FINALISED – DRAFT REPORT']);
  expectChecklist(pdf, inspection.templateSnapshot.sections);
  expectCards(
    pdf,
    expectedCards(noks, []),
    [
      ['D-01', 'D-02'],
      ['D-03', 'D-04', 'D-05'],
    ],
    inspection.number,
  );
});

test('a deviation too tall to share a page of four has one of its own, full width and whole', async ({
  page,
  context,
  browser,
  cleanup,
}) => {
  await signIn(context, INSPECTOR, ['inspector']);
  const template = await createTemplate('E2E print – oversized deviation', true);
  cleanup.template(template.id);
  const created = await createInspection(page.request, template, 'RigiMill MG – Sandvik Gimo');
  cleanup.inspection(created.inspection.id);
  const photos = await Promise.all(
    [1, 2].map(async (index) =>
      uploadPhoto(
        page.request,
        await testPhoto(browser, { width: 1200, height: 900, label: `Photo ${index}` }),
      ),
    ),
  );
  cleanup.images(photos);

  // Two short NOK rows, then an extra deviation with every field at its longest (the schema's
  // limits) and two photos, then a short one.
  const longest = (length: number) =>
    LONG_COMMENTS.join(' ')
      .repeat(Math.ceil(length / 400))
      .slice(0, length)
      .trim();
  const items = created.inspection.templateSnapshot.sections.flatMap((section) => section.items);
  const noks = items.slice(0, 2).map(({ id, text }) => ({
    id,
    text,
    result: {
      status: 'NOK' as const,
      comment: 'Needs adjustment before delivery.',
      resp: 'Montage',
    },
  }));
  const extras: ExtraDeviation[] = [
    {
      id: 'E2eLongest000001',
      description: longest(1000),
      comment: longest(2000),
      resp: longest(200),
      severity: 'critical',
      photos: photos.map((imageId) => ({ imageId, caption: longest(500), annotations: [] })),
    },
    {
      id: 'E2eExtra00000003',
      description: 'Operator manual missing from the electrical cabinet',
      resp: 'Dokumentation',
      severity: 'major',
    },
  ];
  await save(
    page.request,
    created,
    Object.fromEntries(noks.map(({ id, result }) => [id, result])),
    extras,
  );
  const { inspection } = created;

  await page.goto(`/inspections/${inspection.id}/print?mode=report&deviationsPerPage=4`);
  const pdf = await printPdf(page, 'report-oversized-deviation');

  // D-03 is laid out full width (text above its photos) without the empty slots of a page of
  // four, whose gaps used to push it past the page: an empty extra page, or the card split.
  await expect(page.locator('[data-deviation-card][data-wide]')).toHaveCount(1);
  await expect(page.locator('[data-deviation-card="D-03"]')).toHaveAttribute('data-wide', 'true');
  // Front page, checklist, three pages of cards: no blank page.
  expect(pdf).toHaveLength(5);
  expectPages(
    pdf,
    `${inspectionFooter(await companyName(page.request), inspection)} · Not finalised`,
  );
  expectChecklist(pdf, inspection.templateSnapshot.sections);
  expectCards(
    pdf,
    expectedCards(noks, extras),
    [['D-01', 'D-02'], ['D-03'], ['D-04']],
    inspection.number,
  );
});

test('the board sheet lists an inspection’s open deviations by responsible, to tick off at the machine', async ({
  page,
  context,
  cleanup,
}) => {
  await signIn(context, INSPECTOR, ['inspector']);
  const template = await createTemplate('E2E print – board sheet', true);
  cleanup.template(template.id);
  const created = await createInspection(page.request, template, 'Magellan#7');
  cleanup.inspection(created.inspection.id);
  const { inspection } = created;

  // Four NOK rows, still in progress: two for El, one for Mekanik, one nobody has yet.
  const items = inspection.templateSnapshot.sections.flatMap((section) => section.items);
  const results: Record<string, RowResult> = {
    [items[0]!.id]: { status: 'NOK', comment: 'Sensor cable not labelled.', resp: 'El' },
    [items[1]!.id]: { status: 'NOK', comment: 'Chain too slack.', resp: 'Mekanik' },
    [items[2]!.id]: {
      status: 'NOK',
      comment: 'No labels on terminal row X2.',
      resp: 'El',
      severity: 'critical',
    },
    [items[3]!.id]: { status: 'NOK', severity: 'major' },
  };
  await save(page.request, created, results, []);
  // D-02 is closed in the deviation log: it is not on the board.
  const closed = await page.request.put(
    `/api/inspections/${inspection.id}/follow-ups/${items[1]!.id}`,
    { data: { status: 'closed', action: 'Tensioned.', closedOn: '2026-10-07' } },
  );
  expect(closed.status()).toBe(200);

  await page.goto(`/inspections/${inspection.id}/print?mode=board`);
  const pages = await printPdf(page, 'board-sheet');
  const root = page.locator('[data-print-root]');
  await expect(root).toHaveAttribute('data-print-mode', 'board');
  // It is a way to print the inspection beside the other two; it has no Word export.
  const modes = page.getByRole('group', { name: 'What to print' }).getByRole('button');
  await expect(modes).toHaveText(['Blank checklist', 'Report', 'Board sheet']);
  await expect(page.getByRole('button', { name: /Export to Word/ })).toHaveCount(0);

  await expect(root.locator('.board-machine')).toHaveText('Magellan#7');
  await expect(root.locator('.board-facts')).toContainText(inspection.number);
  await expect(root.locator('[data-board-count="Open"] dd')).toHaveText('3 of 4');
  await expect(root.getByRole('img', { name: 'Scan to open this inspection' })).toBeVisible();
  const groups = root.locator('[data-board-group]');
  await expect(groups).toHaveCount(2);
  await expect(groups.nth(0)).toHaveAttribute('data-board-group', 'El');
  await expect(groups.nth(1)).toHaveAttribute('data-board-group', 'No responsible yet');
  // The most severe first; the checkpoint under what was written about it.
  const rows = groups.nth(0).locator('[data-board-row]');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute('data-board-row', 'D-03');
  await expect(rows.nth(0).locator('.paper-pill')).toHaveText('Critical');
  await expect(rows.nth(0)).toContainText('No labels on terminal row X2.');
  await expect(rows.nth(0)).toContainText(items[2]!.text);
  await expect(rows.nth(1)).toHaveAttribute('data-board-row', 'D-01');
  // Nothing was written about D-04: its checkpoint is what is wrong.
  await expect(root.locator('[data-board-row="D-04"] .board-wrong')).toHaveText(items[3]!.text);
  await expect(root.locator('[data-board-row="D-02"]')).toHaveCount(0);

  // One A4 page, footed as the inspection's other printouts and saying what it is.
  expect(pages).toHaveLength(1);
  expectPages(
    pages,
    `${inspectionFooter(await companyName(page.request), inspection)} · Board sheet`,
  );
  const text = pageText(pages[0]!);
  for (const column of ['Done', 'What is wrong', 'Severity', 'Sign', 'Date']) {
    expect(text).toContain(compact(column));
  }

  // With the deviation pages: the three open deviations' cards follow the sheet.
  // Ticked by the address it changes, a moment after the click.
  const withPages = page.getByRole('checkbox', { name: 'With deviation pages' });
  await withPages.click();
  await expect(withPages).toBeChecked();
  await expect(page).toHaveURL(/cards=1/);
  const withCards = await printPdf(page, 'board-sheet-cards');
  await expect(root.locator('[data-deviation-card]')).toHaveCount(3);
  await expect(root.locator('[data-deviation-card="D-02"]')).toHaveCount(0);
  expect(withCards.length).toBeGreaterThan(1);
  expect(withCards.slice(1).every(isDeviationPage)).toBe(true);

  // And from the inspection's own Print menu.
  await page.goto(`/inspections/${inspection.id}`);
  await page.getByRole('button', { name: 'Print / Save PDF' }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['Blank checklist', 'Report', 'Board sheet']);
});

test('a template preview prints the draft as a blank checklist', async ({
  page,
  context,
  copyOfSeeded,
}) => {
  await signIn(context, ADMIN, ['admin']);
  const template = await copyOfSeeded('E2E print – template preview');

  await page.goto(`/templates/${template.id}/print`);
  const pages = await printPdf(page, 'template-preview');
  // A row per checkpoint, and no blank lines after them: section 5's 22 rows end at 5.v. (Refs
  // past z, on real rows, are in "long front-page values and a section past z".)
  await expect(page.locator('tr[data-row-ref]')).toHaveCount(90);
  await expect(page.locator('tr[data-row-ref="5.v"]')).toHaveCount(1);
  await expect(page.locator('tr[data-row-ref="5.w"]')).toHaveCount(0);

  // As the blank checklist: 90 checkpoints at 9 mm or more, at least 4 content pages, 5 likely.
  // With the front page and the Deviation Summary: 6 or 7, and one page more is allowed.
  expect(pages.length).toBeGreaterThanOrEqual(6);
  expect(pages.length).toBeLessThanOrEqual(8);
  expectPages(
    pages,
    `${await companyName(page.request)} · Final inspection – ${template.name} · Draft – Rev 2`,
  );
  expectFrontPage(pages[0]!, ['Draft – Rev 2', 'Inspected by']);
  const { checklistPages } = expectChecklist(pages, template.sections);
  expect(smallestRowPitch(checklistPages) / MM).toBeGreaterThanOrEqual(9);
  expectBlankDeviationTable(pages);
});

test('a section without checkpoints prints its heading and one line saying so, blank or report', async ({
  page,
  context,
  cleanup,
}) => {
  await signIn(context, INSPECTOR, ['inspector']);
  // Section 2 was published as a heading for checkpoints still to be written.
  const checkpoints = (section: number) =>
    [1, 2].map((row) => ({ id: newId(), text: `Checkpoint ${section}-${row} - In order` }));
  const sections: Section[] = [
    { id: newId(), title: 'Loading area', items: checkpoints(1) },
    { id: newId(), title: 'Electrical cabinet', items: [] },
    { id: newId(), title: 'Tool arena', items: checkpoints(3) },
  ];
  const template = await createTemplate('E2E print – empty section', true, { sections });
  cleanup.template(template.id);
  const { inspection } = await createInspection(page.request, template, 'RigiMill MG – Empty');
  cleanup.inspection(inspection.id);
  const footer = inspectionFooter(await companyName(page.request), inspection);

  // Blank and report alike: the heading and one line saying so, on the page of its heading; no
  // row refs, and section 3 keeps its number.
  for (const mode of ['blank', 'report'] as const) {
    await page.goto(`/inspections/${inspection.id}/print?mode=${mode}`);
    const pdf = await printPdf(page, `empty-section-${mode}`);
    expectPages(pdf, mode === 'report' ? `${footer} · Not finalised` : footer);
    const refs = pdf.flatMap(refsOn).map((ref) => ref.text);
    expect(refs, mode).toEqual(['1.a', '1.b', '3.a', '3.b']);
    const headed = pdf.filter((pdfPage) =>
      pdfPage.texts.some((text) => text.text === 'Electrical cabinet' && text.size > 9.5),
    );
    expect(headed, mode).toHaveLength(1);
    expect(pageText(headed[0]!), mode).toContain(
      compact(
        'Electrical cabinet No. Checkpoint Comment OK NOK N/A Resp No checkpoints in this section.',
      ),
    );
    // Counted as before: the empty section adds no checkpoint.
    if (mode === 'report') {
      expect(pageText(pdf[0]!)).toContain(compact('4 checkpoints: 0 OK · 0 NOK · 0 N/A'));
    }
  }
});

test('long front-page values and a section past z still print cleanly', async ({
  page,
  context,
  cleanup,
}) => {
  await signIn(context, INSPECTOR, ['inspector']);
  // Ten sections, the tenth lettered past z up to 10.an (which, like 10.am, is a wide ref).
  const sections: Section[] = Array.from({ length: 10 }, (_, index) => ({
    id: newId(),
    title: `Section ${index + 1}`,
    items: Array.from({ length: index === 9 ? 40 : 2 }, (_, row) => ({
      id: newId(),
      text: `Checkpoint ${index + 1}-${row + 1} - In order`,
    })),
  }));
  const template = await createTemplate('E2E print – long values', true, { sections });
  cleanup.template(template.id);
  // Every front-page value long, thirty participants: more than a front page holds.
  const response = await page.request.post('/api/inspections', {
    data: {
      templateId: template.id,
      front: {
        ...FRONT,
        machineName: `RigiMill MG – ${'Volvo Cars Skövde, hall 4 '.repeat(8)}`.slice(0, 200),
        location: 'Kalmar, Sweden, assembly hall 2, bay 7, '.repeat(5).slice(0, 200),
        participants: Array.from({ length: 30 }, (_, n) => `Participant ${n + 1} Lastname`),
      },
    },
  });
  expect(response.status()).toBe(201);
  const inspection = InspectionSchema.parse(await response.json());
  cleanup.inspection(inspection.id);

  // The draft report: its state and summary lines take room too.
  await page.goto(`/inspections/${inspection.id}/print?mode=report`);
  const pages = await printPdf(page, 'report-long-values');

  // The front page runs on: its signatures and revision start the next page together, which the
  // checklist doesn't share (it used to print over its first rows).
  const has = (pdfPage: PdfPage, text: string) => pdfPage.texts.some((t) => t.text === text);
  const checklist = pages.findIndex((pdfPage) => has(pdfPage, 'Checklist'));
  const signed = pages.findIndex((pdfPage) => has(pdfPage, 'Inspected by'));
  expect(has(pages[0]!, 'Final Inspection')).toBe(true);
  expect(signed).toBeGreaterThanOrEqual(0);
  expect(signed).toBeLessThan(checklist);
  expect(has(pages[signed]!, 'Rev: 1')).toBe(true);
  expect(pages.slice(checklist).some((pdfPage) => has(pdfPage, 'Rev: 1'))).toBe(false);

  // Refs past z in section 10 end before the rule between No. and Checkpoint (the checkpoint's
  // text starts 1.5 mm after it), on the same line.
  const refs = pages.flatMap((pdfPage) =>
    refsOn(pdfPage)
      .filter((ref) => ref.text.startsWith('10.'))
      .map((ref) => ({ ref, pdfPage })),
  );
  expect(refs.map(({ ref }) => ref.text)).toEqual(
    Array.from({ length: 40 }, (_, row) => `10.${rowLetter(row)}`),
  );
  for (const { ref, pdfPage } of refs) {
    const checkpoint = pdfPage.texts.find(
      (text) => text.text.startsWith('Checkpoint 10-') && Math.abs(text.y - ref.y) < 1,
    );
    expect(checkpoint, `checkpoint of ${ref.text}`).toBeDefined();
    expect(ref.right, `${ref.text} inside its column`).toBeLessThanOrEqual(
      checkpoint!.x - 1.5 * MM,
    );
  }
});

test('two to a page, a photo is never smaller than 50 mm, however long the text', async ({
  page,
  context,
  browser,
  cleanup,
}) => {
  await signIn(context, INSPECTOR, ['inspector']);
  const template = await createTemplate('E2E print – large photos', true);
  cleanup.template(template.id);
  const created = await createInspection(page.request, template, 'RigiMill MG – Sandvik Gimo');
  cleanup.inspection(created.inspection.id);
  const photos = await Promise.all(
    [1, 2].map(async (index) =>
      uploadPhoto(
        page.request,
        await testPhoto(browser, { width: 1200, height: 900, label: `Photo ${index}` }),
      ),
    ),
  );
  cleanup.images(photos);

  // Two NOK rows with the longest comment and a photo each.
  const comment = LONG_COMMENTS.join(' ').repeat(3).slice(0, 2000).trim();
  const items = created.inspection.templateSnapshot.sections.flatMap((section) => section.items);
  const noks = items.slice(0, 2).map(({ id, text }, index) => ({
    id,
    text,
    result: {
      status: 'NOK' as const,
      comment,
      resp: 'Montage',
      photos: [{ imageId: photos[index]!, annotations: [] }],
    },
  }));
  await save(
    page.request,
    created,
    Object.fromEntries(noks.map(({ id, result }) => [id, result])),
    [],
  );
  const { inspection } = created;

  await page.goto(`/inspections/${inspection.id}/print?mode=report`);
  const pdf = await printPdf(page, 'report-large-photos');
  // Each card has a page of its own, its photo at least 50 mm tall (it used to be squeezed to
  // 24 mm, smaller than four to a page prints it).
  expectCards(pdf, expectedCards(noks, []), [['D-01'], ['D-02']], inspection.number);
  const heights = await page
    .locator('[data-deviation-card] .paper-card-image')
    .evaluateAll((boxes) => boxes.map((box) => box.getBoundingClientRect().height));
  expect(heights).toHaveLength(2);
  for (const height of heights) expect(height / (96 / 25.4)).toBeGreaterThanOrEqual(49.5);
});

test('reference images print in an appendix, two to a row, captioned with ref and verdict', async ({
  page,
  context,
  browser,
  cleanup,
}) => {
  await signIn(context, INSPECTOR, ['inspector']);
  const { inspection, rows, imageIds } = await createGuidedReport(page.request, browser, cleanup);
  cleanup.images(imageIds);
  const root = page.locator('[data-print-root]');

  await page.goto(`/inspections/${inspection.id}/print?mode=report`);
  await expectReady(page);
  await expect(root.locator('[data-appendix]')).toHaveCount(0);

  // Turned on in the toolbar: the appendix's images are fetched only now, and the page is not
  // ready (nor printable) until they are in. They are held back here to see that.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const requested = new Set<string>();
  await page.route(
    (url) => imageIds.some((id) => url.pathname.endsWith(`/images/${id}.jpg`)),
    async (route: Route) => {
      requested.add(new URL(route.request().url()).pathname);
      await held;
      await route.continue();
    },
  );
  const toggle = page.getByRole('checkbox', { name: 'Include reference images' });
  // Ticked by the address it changes, a moment after the click.
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(page).toHaveURL(/[?&]appendix=1/);
  // Eight images, the marked-up one as its flattened copy (not its original, imageIds[1]).
  await expect.poll(() => requested.size).toBe(imageIds.length - 1);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await expect(root).toHaveAttribute('data-print-ready', 'false');
  await expect(page.getByRole('button', { name: 'Preparing…' })).toBeDisabled();
  release();

  const all = await printPdf(page, 'report-with-appendix');
  expect([...requested].filter((path) => path.endsWith(`/images/${imageIds[1]}.jpg`))).toEqual([]);
  const appendix = root.locator('section[data-appendix]');
  await expect(appendix.locator('section[data-guide-ref]')).toHaveCount(rows.length);
  expect(
    await appendix
      .locator('section[data-guide-ref]')
      .evaluateAll((sections) => sections.map((section) => section.getAttribute('data-guide-ref'))),
  ).toEqual(rows.map((row) => row.ref));
  await expect(appendix.locator('figure[data-guide-image]')).toHaveCount(8);
  await expect(appendix.locator('[data-guide-ref="1.a"] figure').first()).toHaveAttribute(
    'data-verdict',
    'good',
  );
  await expect(appendix.locator('[data-guide-ref="1.a"] figure img').first()).toHaveAttribute(
    'src',
    new RegExp(`/images/${imageIds[0]}\\.jpg\\?`),
  );

  // Front page, checklist and the card, then the appendix: 8 images in 5 rows of about 75 mm,
  // with headings and descriptions at least 2 pages of 265 mm; measured 3, and none more is
  // allowed (it would be a page with a heading alone, or an empty one).
  expectPages(all, inspectionFooter(await companyName(page.request), inspection));
  const first = all.findIndex(isAppendixPage);
  const pages = all.slice(0, first);
  const appendixPages = all.slice(first);
  expect(appendixPages.length).toBeGreaterThanOrEqual(2);
  expect(appendixPages.length).toBeLessThanOrEqual(3);
  expectChecklist(pages, inspection.templateSnapshot.sections);
  const nok = {
    text: inspection.templateSnapshot.sections[0]!.items[1]!.text,
    comment: NOK_COMMENT,
    details: 'Category—Responsible—',
  };
  expectCards(pages, [{ number: 'D-01', ...nok, photos: 0 }], [['D-01']], inspection.number);
  expectAppendix(appendixPages, rows);
});

test('without page margin boxes (Firefox, Safari), every appendix page still names the inspection', async ({
  page,
  context,
  browser,
  cleanup,
}) => {
  await signIn(context, INSPECTOR, ['inspector']);
  const { inspection, rows, imageIds } = await createGuidedReport(page.request, browser, cleanup);
  cleanup.images(imageIds);
  // Chromium is recognised by navigator.userAgentData; without it the app takes the browser for
  // one that prints no margin boxes, and repeats the footer at the foot of each table instead.
  await page.addInitScript(() => {
    delete (Navigator.prototype as { userAgentData?: unknown }).userAgentData;
  });

  await page.goto(`/inspections/${inspection.id}/print?mode=report&appendix=1`);
  const all = await printPdf(page, 'report-appendix-fallback-footer');
  const footer = compact(inspectionFooter(await companyName(page.request), inspection));
  const appendixPages = all.slice(all.findIndex(isAppendixPage));
  expect(appendixPages.length).toBeGreaterThanOrEqual(2);
  for (const pdfPage of appendixPages) {
    expect(pageText(pdfPage), `appendix page ${pdfPage.number}`).toContain(footer);
    expect(pageText(pdfPage)).not.toMatch(/Page\d+of\d+/);
  }
  expectAppendix(appendixPages, rows);
});

test('a report exports to Word: tables per section, the deviations, reference images, page numbers', async ({
  downloadingPage: page,
  cleanup,
}) => {
  const browser = page.context().browser()!;
  const { inspection, rows, imageIds } = await createGuidedReport(page.request, browser, cleanup);
  cleanup.images(imageIds);
  const { sections } = inspection.templateSnapshot;
  const footer = inspectionFooter(await companyName(page.request), inspection);

  await page.goto(`/inspections/${inspection.id}/print?mode=report&appendix=1`);
  await expectReady(page);
  const report = await exportWord(page, 'report');
  expect(report.fileName).toBe(
    `${inspection.number} ${inspection.front.machineName} – Inspection report.docx`,
  );
  // One table per section, each with its title and column labels as two repeating header rows.
  expect(report.document.match(/<w:tblHeader\/>/g)).toHaveLength(2 * sections.length);
  for (const section of sections) {
    expect(report.text).toContain(section.title);
    for (const item of section.items) expect(report.text).toContain(item.text);
  }
  expect(report.text).toContain('No.CheckpointCommentOKNOKN/AResp');
  // The one deviation as a card, then the reference images with their captions.
  expect(report.text).toContain(`D-01 · 1.b · Minor`);
  expect(report.text).toContain(NOK_COMMENT);
  expect(report.text).toContain(APPENDIX_TITLE);
  for (const row of rows) {
    for (const image of row.images) {
      const label = `${VERDICT_SYMBOLS[image.verdict]} ${GUIDE_VERDICT_LABELS[image.verdict]}`;
      expect(report.text).toContain(`${row.ref} · ${label}${image.caption ?? ''}`);
    }
  }
  // The logo and the eight reference images (the inspection has no machine or deviation photo).
  expect(report.document.match(/<pic:pic\b/g)).toHaveLength(1 + 8);
  // The footer: the document bottom left, "Page X of Y" as Word fields.
  const pageFooter = report.footers.find((xml) => xml.includes('NUMPAGES'));
  expect(pageFooter).toBeDefined();
  expect(pageFooter).toMatch(/<w:instrText[^>]*>\s*PAGE\s*<\/w:instrText>/);
  expect(pageFooter).toContain(footer.replaceAll('&', '&amp;'));

  // The blank checklist exports its Deviation Summary to fill in, D-01 to D-24, and without the
  // appendix once it is turned off.
  await page
    .getByRole('group', { name: 'What to print' })
    .getByRole('button', { name: 'Blank checklist' })
    .click();
  await page.getByRole('checkbox', { name: 'Include reference images' }).click();
  await expect(page).not.toHaveURL(/[?&]appendix=1/);
  await expectReady(page);
  const blank = await exportWord(page, 'blank');
  expect(blank.fileName).toBe(
    `${inspection.number} ${inspection.front.machineName} – Blank checklist.docx`,
  );
  for (let line = 0; line < BLANK_DEVIATION_LINES; line += 1) {
    expect(blank.text).toContain(deviationNumber(line));
  }
  expect(blank.text).not.toContain(NOK_COMMENT);
  expect(blank.text).not.toContain(APPENDIX_TITLE);
  expect(blank.document.match(/<pic:pic\b/g)).toHaveLength(1);
});
