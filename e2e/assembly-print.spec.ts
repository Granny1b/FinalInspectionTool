/**
 * An assembly instruction on paper: the entire instruction or only the tasks ticked in the print
 * preview, with or without its cover. Every page says which revision it is and that it is
 * uncontrolled when printed. Printed from where it is read (the latest revision, or an older
 * one) and previewed from where it is written (the draft, marked as one). Tests print a real PDF
 * with `page.pdf` and read it back.
 */
import { newId, TemplateListSchema, type Section } from '@modig/shared';
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { signIn } from './support/auth';
import { compact, footerTexts, pageText, readPdf, type PdfPage } from './support/pdf';
import { testPhoto, uploadPhoto } from './support/photos';
import { deleteTemplate } from './support/storage';

const ADMIN = 'anna.andersson@modig.se';
const INSPECTOR = 'sam.andersson@modig.se';

/** The instructions a test made, deleted after it (their pictures with them). */
const test = base.extend<{ made: string[] }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixtures take an object pattern first
  made: async ({}, use) => {
    const ids: string[] = [];
    await use(ids);
    await Promise.all(ids.map((id) => deleteTemplate(id)));
  },
});

/** Three tasks: the first with everything a step can have, pictures included. */
function tasks(photoId: string): Section[] {
  return [
    {
      id: newId(),
      title: 'Base',
      items: [
        {
          id: newId(),
          text: 'Mount Pan 80069',
          guide: {
            description: 'Use four M8 screws.\nTighten crosswise.',
            images: [
              { imageId: photoId, annotations: [], verdict: 'good', caption: 'From the front' },
              { imageId: photoId, annotations: [], verdict: 'bad' },
            ],
          },
          assembly: {
            department: 'Mechanics',
            minutes: 30,
            fasteners: [{ quantity: 4, designation: 'MC6S M8x25' }],
            partNumbers: ['80069'],
            assyNumber: '82265',
            assyName: 'Base, HHV3',
            documents: [{ label: 'Assembly drawing', target: '\\\\SRV102\\Drawings\\82265.pdf' }],
          },
        },
        { id: newId(), text: 'Mount Coolant pipes in base', assembly: { minutes: 45 } },
      ],
    },
    {
      id: newId(),
      title: 'Cabinet',
      items: [{ id: newId(), text: 'Lift the cabinet into place', assembly: { minutes: 20 } }],
    },
    {
      id: newId(),
      title: 'Covers',
      items: [{ id: newId(), text: 'Fit the side covers', assembly: { fromPreAssembly: true } }],
    },
  ];
}

/** An assembly instruction for RigiMill MG with `sections`, published as Rev 1 through the API. */
async function publishInstruction(page: Page, name: string, sections: Section[]): Promise<string> {
  const created = await page.request.post('/api/templates', {
    data: { kind: 'assembly', name, modelCode: 'RMMG' },
  });
  expect(created.status()).toBe(201);
  const id = (await created.json()).draft.id as string;
  const saved = await page.request.put(`/api/templates/${id}`, {
    headers: { 'If-Match': created.headers().etag! },
    data: { name, modelCode: 'RMMG', sections },
  });
  expect(saved.status()).toBe(200);
  const published = await page.request.post(`/api/templates/${id}/publish`, {
    headers: { 'If-Match': saved.headers().etag! },
    data: {},
  });
  expect(published.status()).toBe(200);
  return id;
}

async function photo(page: Page): Promise<string> {
  const jpeg = await testPhoto(page.context().browser()!, {
    width: 800,
    height: 600,
    label: 'Pan 80069',
  });
  return uploadPhoto(page.request, jpeg);
}

/** Waits until the printout says everything is in (data, images, fonts). */
async function expectReady(root: Locator): Promise<void> {
  await expect(root).toHaveAttribute('data-print-ready', 'true', { timeout: 30_000 });
}

/** Prints the page as Chrome's "Save as PDF" would, kept in the test's output folder. */
async function printPdf(page: Page, name: string): Promise<PdfPage[]> {
  await expectReady(page.locator('[data-print-root]'));
  const pdf = await page.pdf({
    path: test.info().outputPath(`${name}.pdf`),
    format: 'A4',
    preferCSSPageSize: true,
    printBackground: true,
  });
  return readPdf(pdf);
}

/** Every page A4, with what the copy is and "Page X of Y" in the bottom margin. */
function expectFooters(pages: PdfPage[], footer: string): void {
  for (const page of pages) {
    const where = `page ${page.number} of ${pages.length}`;
    expect([Math.round(page.width), Math.round(page.height)], where).toEqual([595, 842]);
    expect(
      footerTexts(page)
        .map((text) => text.text)
        .sort(),
      where,
    ).toEqual([footer, `Page ${page.number} of ${pages.length}`].sort());
  }
}

test('an instruction prints entire or as chosen tasks; every page says its revision and that it is uncontrolled', async ({
  page,
  context,
  made,
}, testInfo) => {
  test.setTimeout(120_000);
  await signIn(context, ADMIN, ['admin']);
  await page.goto('/');
  const name = `E2E print ${testInfo.workerIndex}-${Date.now()}`;
  const id = await publishInstruction(page, name, tasks(await photo(page)));
  made.push(id);

  // From where it is read: the revision shown there, also for an admin (whose own is the draft).
  await page.goto(`/assembly/${id}`);
  await page.getByRole('link', { name: 'Print', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/templates/${id}/print\\?revision=1$`));
  const root = page.locator('[data-print-root]');
  await expect(root).toHaveAttribute('data-print-document', 'assembly');
  await expectReady(root);
  const toolbar = page.locator('header').first();
  await expect(toolbar.getByRole('heading', { level: 1, name: 'Print preview' })).toBeVisible();
  await expect(toolbar).toContainText(`${name} · Rev 1`);
  await expect(page.getByRole('link', { name: 'Back to the instruction' })).toHaveAttribute(
    'href',
    `/assembly/${id}`,
  );
  const taskButton = page.locator('[data-print-tasks]');
  await expect(taskButton).toHaveText('All 3 tasks');
  await expect(page.getByLabel('Cover page')).toBeChecked();

  // The cover: what the copy is, loud; then the same in one line where the work starts.
  const uncontrolled = root.locator('[data-print-uncontrolled]');
  await expect(uncontrolled).toContainText('UNCONTROLLED WHEN PRINTED · Rev 1');
  await expect(uncontrolled).toContainText(/This copy is Rev 1, printed \d{4}-\d{2}-\d{2}\./);
  const control = root.locator('[data-print-control]');
  await expect(control).toHaveText(
    /^Rev 1 · Uncontrolled when printed · Printed \d{4}-\d{2}-\d{2}$/,
  );
  const printedOn = /Printed (\d{4}-\d{2}-\d{2})/.exec((await control.textContent())!)![1]!;
  await expect(root).not.toContainText('NOT PUBLISHED');
  await expect(page).toHaveTitle(`${name} – Rev 1 – Assembly instruction`);

  const entire = await printPdf(page, 'assembly-entire');
  expect(entire.length).toBeGreaterThanOrEqual(2);
  expectFooters(entire, `${name} · Rev 1 · Uncontrolled when printed · Printed ${printedOn}`);
  const cover = pageText(entire[0]!);
  for (const text of [
    'Assembly instruction',
    name,
    'UNCONTROLLED WHEN PRINTED',
    'Machine model',
    'RigiMill MG',
    'Revision',
    'Published',
    '3 tasks · 4 steps · 1 h 35 min',
    'The entire instruction',
    'Contents',
    'Cabinet',
  ]) {
    expect(cover, text).toContain(compact(text));
  }
  const body = entire.slice(1).map(pageText).join('');
  for (const text of [
    'Rev 1 · Uncontrolled when printed',
    '1.1',
    'Mount Pan 80069',
    'Use four M8 screws.',
    'Tighten crosswise.',
    'Mechanics',
    '4 pcs MC6S M8x25',
    '80069',
    '82265 Base, HHV3',
    'Assembly drawing',
    'From the front',
    '1.2',
    'Mount Coolant pipes in base',
    '2.1',
    'Lift the cabinet into place',
    '3.1',
    'Fit the side covers',
    'From pre-assembly',
  ]) {
    expect(body, text).toContain(compact(text));
  }
  // Both pictures of step 1.1 are in.
  await expect(root.locator('[data-row-ref="1.1"] img')).toHaveCount(2);

  // Only the first and the third task: each keeps its number.
  await taskButton.click();
  const dialog = page.getByRole('dialog', { name: 'Tasks to print' });
  await expect(dialog.getByRole('checkbox')).toHaveCount(3);
  await expect(dialog).toContainText('3 of 3 chosen');
  await dialog.getByRole('button', { name: 'Clear' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Tick at least one task.');
  await expect(dialog.getByRole('button', { name: 'Show these tasks' })).toBeDisabled();
  await dialog.getByRole('checkbox', { name: /Base/ }).check();
  await dialog.getByRole('checkbox', { name: /Covers/ }).check();
  await dialog.getByRole('button', { name: 'Show these tasks' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]tasks=1%2C3(&|$)/);
  await expect(page).toHaveURL(/[?&]revision=1(&|$)/);
  await expect(taskButton).toHaveText('Tasks 1, 3 of 3');
  await expectReady(root);
  await expect(root.locator('[data-section-ref]')).toHaveCount(2);
  await expect(root.locator('[data-section-ref="2"]')).toHaveCount(0);
  await expect(root.locator('[data-row-ref="3.1"]')).toContainText('Fit the side covers');
  await expect(control).toContainText('Uncontrolled when printed');
  await expect(control).toContainText('Tasks 1, 3 of 3');
  await expect(page).toHaveTitle(`${name} – Rev 1 – Tasks 1, 3 of 3 – Assembly instruction`);

  const extract = await printPdf(page, 'assembly-extract');
  expectFooters(
    extract,
    `${name} · Rev 1 · Tasks 1, 3 of 3 · Uncontrolled when printed · Printed ${printedOn}`,
  );
  const extractCover = pageText(extract[0]!);
  expect(extractCover).toContain(compact('In this printout: Tasks 1, 3 of 3'));
  expect(extractCover).toContain(compact('Tasks 1, 3 of 3 (an extract)'));
  const extractBody = extract.slice(1).map(pageText).join('');
  expect(extractBody).toContain(compact('Fit the side covers'));
  expect(extractBody).not.toContain(compact('Lift the cabinet into place'));

  // One task, without the cover: its first page still says what the copy is.
  await taskButton.click();
  await dialog.getByRole('checkbox', { name: /Base/ }).uncheck();
  await dialog.getByRole('button', { name: 'Show these tasks' }).click();
  await expect(taskButton).toHaveText('Task 3 of 3');
  // The address answers a moment after the click: clicked, then awaited.
  await page.getByLabel('Cover page').click();
  await expect(page).toHaveURL(/[?&]cover=0(&|$)/);
  await expect(page.getByLabel('Cover page')).not.toBeChecked();
  await expect(uncontrolled).toHaveCount(0);
  const single = await printPdf(page, 'assembly-one-task');
  expect(single).toHaveLength(1);
  expectFooters(
    single,
    `${name} · Rev 1 · Task 3 of 3 · Uncontrolled when printed · Printed ${printedOn}`,
  );
  const sheet = pageText(single[0]!);
  expect(sheet).toContain(compact(`Rev 1 · Uncontrolled when printed · Printed ${printedOn}`));
  expect(sheet).toContain(compact('3.1Fit the side covers'));
  expect(sheet).not.toContain(compact('Mount Pan 80069'));

  // The address is the printout: a reload shows the same; everything again is the plain address.
  await page.reload();
  await expect(taskButton).toHaveText('Task 3 of 3');
  await expect(page.getByLabel('Cover page')).not.toBeChecked();
  await taskButton.click();
  await dialog.getByRole('button', { name: 'Select all' }).click();
  await dialog.getByRole('button', { name: 'Show the entire instruction' }).click();
  await expect(taskButton).toHaveText('All 3 tasks');
  await expect(page).not.toHaveURL(/tasks=/);
});

test('the editor previews the draft, marked as one; an inspector prints what is published', async ({
  page,
  context,
  browser,
  made,
}, testInfo) => {
  test.setTimeout(120_000);
  await signIn(context, ADMIN, ['admin']);
  await page.goto('/');
  const name = `E2E draft print ${testInfo.workerIndex}-${Date.now()}`;
  const sections = tasks(await photo(page));
  const id = await publishInstruction(page, name, sections);
  made.push(id);
  // The draft moves on: Rev 2, with a step nobody builds from yet.
  const draft = await page.request.get(`/api/templates/${id}`);
  const edited = structuredClone(sections);
  edited[1]!.items[0]!.text = 'Lift the cabinet with the crane';
  const saved = await page.request.put(`/api/templates/${id}`, {
    headers: { 'If-Match': draft.headers().etag! },
    data: { name, modelCode: 'RMMG', sections: edited },
  });
  expect(saved.status()).toBe(200);

  const list = TemplateListSchema.parse(await (await page.request.get('/api/templates')).json());
  const machine = list.find((entry) => entry.kind === 'machine' && entry.modelCode === 'RMMG')!;
  const editor = `/templates/${machine.id}/assembly/${id}`;
  await page.goto(editor);
  await page.getByRole('link', { name: 'Print preview' }).click();
  await expect(page).toHaveURL(new RegExp(`/templates/${id}/print$`));
  const root = page.locator('[data-print-root]');
  await expectReady(root);
  await expect(page.locator('header').first()).toContainText(`${name} · Draft – Rev 2`);
  await expect(root).toContainText('DRAFT – NOT PUBLISHED');
  await expect(root.locator('[data-print-uncontrolled]')).toContainText(
    'UNCONTROLLED WHEN PRINTED · Draft – Rev 2',
  );
  await expect(root.locator('[data-print-uncontrolled]')).toContainText('Do not build from it.');
  await expect(root.locator('[data-row-ref="2.1"]')).toContainText(
    'Lift the cabinet with the crane',
  );
  const pages = await printPdf(page, 'assembly-draft');
  for (const pdfPage of pages) {
    const footer = footerTexts(pdfPage).map((text) => text.text);
    expect(
      footer.some((text) =>
        text.startsWith(`${name} · Draft – Rev 2 · Uncontrolled when printed · Printed `),
      ),
      `page ${pdfPage.number}`,
    ).toBe(true);
  }
  // The tasks are chosen in the preview from the editor too; the way back is the editor.
  await expect(page.locator('[data-print-tasks]')).toHaveText('All 3 tasks');
  await page.getByRole('link', { name: 'Back to the editor' }).click();
  await expect(page).toHaveURL(new RegExp(`${editor}$`));

  // A published revision's own page prints that revision.
  await page.goto(`/assembly/${id}/revisions/1`);
  await expect(page.getByRole('link', { name: 'Print', exact: true })).toHaveAttribute(
    'href',
    `/templates/${id}/print?revision=1`,
  );

  // An inspector has no draft: the same address is the latest revision.
  const reader = await browser.newContext();
  await signIn(reader, INSPECTOR, ['inspector']);
  const read = await reader.newPage();
  await read.goto(`/templates/${id}/print?tasks=2`);
  const published = read.locator('[data-print-root]');
  await expectReady(published);
  await expect(read.locator('header').first()).toContainText(`${name} · Rev 1`);
  await expect(published).not.toContainText('NOT PUBLISHED');
  await expect(published.locator('[data-row-ref="2.1"]')).toContainText(
    'Lift the cabinet into place',
  );
  await expect(published.locator('[data-section-ref]')).toHaveCount(1);
  await expect(read.getByRole('link', { name: 'Back to the instruction' })).toHaveAttribute(
    'href',
    `/assembly/${id}`,
  );
  await reader.close();
});
