/**
 * Assembly instructions: written by admins on the Assembly page (tasks of steps, each with its
 * instructions, department, time, parts, bolts and documents), published, exported and imported
 * as JSON, several files at once; read by everyone, with a search and the documents' paths to
 * copy. The Instructions page lists the machines that have them, as a list or as cards, and a
 * machine opens its instructions.
 */
import { readFile } from 'node:fs/promises';
import {
  ASSEMBLY_EXPORT_FORMAT,
  AssemblyExportSchema,
  newId,
  TemplateDetailSchema,
  TemplateListSchema,
  type AssemblyExportInput,
} from '@modig/shared';
import { expect, test as base, type Page } from '@playwright/test';
import { signIn } from './support/auth';
import { deleteTemplate } from './support/storage';

const ADMIN = 'anna.andersson@modig.se';
const INSPECTOR = 'sam.andersson@modig.se';

/** The instructions a test made (by their address), deleted after it. */
const test = base.extend<{ made: string[] }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixtures take an object pattern first
  made: async ({}, use) => {
    const ids: string[] = [];
    await use(ids);
    await Promise.all(ids.map((id) => deleteTemplate(id)));
  },
});

const saveStatus = (page: Page) => page.locator('main header [role="status"]');

function file(name: string): AssemblyExportInput {
  return {
    format: ASSEMBLY_EXPORT_FORMAT,
    version: 1,
    instruction: {
      name,
      modelCode: 'RMMG',
      tasks: [
        {
          title: 'Task 1',
          steps: [
            { text: 'Mount Pan 80069', fasteners: ['4 pcs - MC6S M10x25'], minutes: 10 },
            { text: 'Mount Coolant pipes in base', department: 'Media', minutes: 90 },
          ],
        },
      ],
    },
  };
}

/** The machine template of RigiMill MG (seeded): its instructions are written under it. */
async function machineTemplate(page: Page): Promise<string> {
  const list = TemplateListSchema.parse(await (await page.request.get('/api/templates')).json());
  const template = list.find((entry) => entry.kind === 'machine' && entry.modelCode === 'RMMG');
  expect(template, 'the seeded RigiMill MG template').toBeDefined();
  return template!.id;
}

const upload = (name: string, content: unknown) => ({
  name,
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(content)),
});

test('an admin writes an assembly instruction and publishes it; an inspector reads it', async ({
  page,
  context,
  browser,
  made,
}, testInfo) => {
  test.setTimeout(120_000);
  await signIn(context, ADMIN, ['admin']);
  const name = `E2E build ${testInfo.workerIndex}-${Date.now()}`;
  // Instructions are written under the model's machine template, on its Assembly tab; the
  // sidebar's Assembly is where the published ones are read, and sends an admin there.
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Instructions' })
    .click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Assembly instructions' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'New instruction' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Write or edit in Templates' })).toBeVisible();

  const machine = await machineTemplate(page);
  await page.goto(`/templates/${machine}/overview`);
  await page
    .getByRole('navigation', { name: 'Machine template', exact: true })
    .getByRole('link', { name: /^Assembly/ })
    .click();
  await page.getByRole('button', { name: 'New instruction' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New assembly instruction' });
  // The model is the machine template's: only the name is asked.
  await expect(dialog.getByLabel('Machine model')).toHaveCount(0);
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Create instruction' }).click();
  await page.waitForURL(new RegExp(`/templates/${machine}/assembly/[A-Za-z0-9]{16}$`));
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link')).toHaveText([
    'Templates',
    'RigiMill MG',
    'Assembly',
  ]);
  const id = page.url().split('/').at(-1)!;
  made.push(id);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

  // A task, then its steps from the keyboard: Enter in the title starts them, Enter in a step
  // adds the next.
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByLabel('Task 1 title')).toBeFocused();
  await page.keyboard.type('Base');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Step 1.1', { exact: true })).toBeFocused();
  await page.keyboard.type('Mount Base tend 80065 & 82053');
  await page.getByLabel('Step 1.1 instructions').fill('Tighten crosswise.');

  // A new step's details are open: a pasted bolt list and a server path are read as typed.
  const first = page.locator('li', { has: page.getByLabel('Step 1.1', { exact: true }) });
  await first.getByLabel('Department').selectOption('Mechanical');
  await first.getByLabel('Estimated time (min)').fill('1,5 h');
  await first.getByLabel('Part numbers').fill('80065, 82053');
  await first.getByLabel('Bolts').fill('8 pcs - M6S M8x25\n8 pcs - TBRSB M8 FZB\n');
  await first.getByLabel('Documents').fill('"\\\\SRV102\\share\\Base assy.pdf"');
  await first.getByLabel('Documents').blur();
  await expect(first.getByLabel('Bolts')).toHaveValue('8 pcs M6S M8x25\n8 pcs TBRSB M8 FZB');
  await expect(first.getByLabel('Estimated time (min)')).toHaveValue('90');
  await expect(first.getByLabel('Documents')).toHaveValue('\\\\SRV102\\share\\Base assy.pdf');

  await page.getByLabel('Step 1.1', { exact: true }).press('End');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Step 1.2', { exact: true })).toBeFocused();
  await page.keyboard.type('Mount Pan 80069');
  await expect(page.getByText('2 steps · 1 h 30 min', { exact: true })).toBeVisible();
  await expect(saveStatus(page)).toHaveText(/Saved/);

  const stored = TemplateDetailSchema.parse(
    await (await page.request.get(`/api/templates/${id}`)).json(),
  ).draft;
  expect(stored.kind).toBe('assembly');
  expect(stored.sections[0]?.items[0]).toMatchObject({
    text: 'Mount Base tend 80065 & 82053',
    guide: { description: 'Tighten crosswise.' },
    assembly: {
      department: 'Mechanical',
      minutes: 90,
      partNumbers: ['80065', '82053'],
      fasteners: [
        { quantity: 8, designation: 'M6S M8x25' },
        { quantity: 8, designation: 'TBRSB M8 FZB' },
      ],
      documents: [{ target: '\\\\SRV102\\share\\Base assy.pdf' }],
    },
  });

  // Export JSON writes the draft as an assembly instruction file.
  await page.getByRole('button', { name: 'Instruction actions' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Export JSON' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`${name} – RigiMill MG.json`);
  const exported = AssemblyExportSchema.parse(
    JSON.parse(await readFile(await download.path(), 'utf8')),
  );
  expect(exported.instruction.tasks[0]?.steps.map((step) => step.text)).toEqual([
    'Mount Base tend 80065 & 82053',
    'Mount Pan 80069',
  ]);

  await page.getByRole('button', { name: 'Publish' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Publish/ })
    .click();
  await expect(page.getByText('Published revision 1.')).toBeVisible();

  // An inspector reads it: no inputs, the bolts as a table, the path to copy; a search narrows it.
  const reader = await browser.newContext();
  await signIn(reader, INSPECTOR, ['inspector']);
  const read = await reader.newPage();
  await read.goto('/assembly');
  await expect(read.getByRole('button', { name: 'New instruction' })).toHaveCount(0);
  // The machines first, then the machine's instructions.
  await read.getByRole('row').filter({ hasText: 'RigiMill MG' }).getByRole('link').click();
  await expect(read).toHaveURL(/\/assembly\/models\/RMMG$/);
  await read.getByRole('link', { name }).click();
  await expect(read.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(read.getByRole('textbox', { name: 'Step 1.1' })).toHaveCount(0);
  await expect(read.getByText('Tighten crosswise.')).toBeVisible();
  await expect(read.getByRole('table', { name: 'Bolts of step 1.1' }).getByRole('row')).toHaveText([
    /8 ×\s*M6S M8x25/,
    /8 ×\s*TBRSB M8 FZB/,
  ]);
  await expect(read.getByText('\\\\SRV102\\share\\Base assy.pdf')).toBeVisible();
  await expect(read.getByRole('button', { name: 'Copy the path of Base assy.pdf' })).toBeVisible();
  await read.getByLabel('Search the steps').fill('80069');
  await expect(read.getByText('1 step in 1 task.')).toBeVisible();
  await expect(read.getByText('Mount Base tend 80065 & 82053')).toHaveCount(0);
  // The draft is the admins': the API refuses an inspector.
  expect((await read.request.get(`/api/templates/${id}`)).status()).toBe(403);
  await reader.close();
});

/** A published assembly instruction for RigiMill MG, through the API: one task, two steps. */
async function publishInstruction(page: Page, name: string, task = 'Base'): Promise<string> {
  const created = await page.request.post('/api/templates', {
    data: { kind: 'assembly', name, modelCode: 'RMMG' },
  });
  expect(created.status()).toBe(201);
  const id = (await created.json()).draft.id as string;
  const saved = await page.request.put(`/api/templates/${id}`, {
    headers: { 'If-Match': created.headers().etag! },
    data: {
      name,
      modelCode: 'RMMG',
      sections: [
        {
          id: newId(),
          title: task,
          items: [
            { id: newId(), text: 'Mount Pan 80069', assembly: { minutes: 30 } },
            { id: newId(), text: 'Mount Coolant pipes in base', assembly: { minutes: 45 } },
          ],
        },
      ],
    },
  });
  const published = await page.request.post(`/api/templates/${id}/publish`, {
    headers: { 'If-Match': saved.headers().etag! },
    data: {},
  });
  expect(published.status()).toBe(200);
  return id;
}

test('the Instructions page lists the machines, as a list or as cards; a machine opens its instructions', async ({
  page,
  context,
  made,
}) => {
  await signIn(context, ADMIN, ['admin']);
  await page.goto('/assembly');
  const name = `E2E machines ${Date.now()}`;
  const id = await publishInstruction(page, name);
  made.push(id);
  await page.reload();

  // As the Templates page: a list first, a row per machine with what there is to read.
  const views = page.getByRole('group', { name: 'Show machines as' });
  await expect(views.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('main').getByRole('columnheader')).toHaveText([
    'Machine',
    'Machine model',
    'Instructions',
    'Steps',
    'Time',
    'Last edited',
  ]);
  const row = page.getByRole('row').filter({ hasText: 'RigiMill MG' });
  await expect(row.getByRole('cell').nth(1)).toHaveText('RigiMill MG');
  await expect(row.getByRole('cell').nth(2)).toContainText(name);
  // The instruction itself is a step further in: only machines are listed here.
  await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0);

  // Or cards with the machines' pictures; the choice is remembered, and is the Templates page's.
  await views.getByRole('button', { name: 'Cards' }).click();
  await expect(page.getByRole('main').getByRole('table')).toHaveCount(0);
  const machine = page.getByRole('main').getByRole('listitem').filter({ hasText: 'RigiMill MG' });
  await expect(machine).toContainText(/\d+ instructions?/);
  await expect(machine).toContainText(name);
  await page.reload();
  await expect(views.getByRole('button', { name: 'Cards' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.goto('/templates');
  await expect(
    page.getByRole('group', { name: 'Show templates as' }).getByRole('button', { name: 'Cards' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();

  // The machine: its instructions as a list, a row each, each opening to be read.
  await machine.getByRole('link').click();
  await expect(page).toHaveURL(/\/assembly\/models\/RMMG$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('RigiMill MG');
  await expect(page.getByRole('main').getByRole('columnheader')).toHaveText([
    'Instruction',
    'Revision',
    'Tasks',
    'Steps',
    'Time',
    'Last edited',
  ]);
  const instruction = page
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name, exact: true }) });
  await expect(instruction).toContainText('Rev 1');
  await expect(instruction).toContainText('1 Base');
  await expect(instruction).toContainText('1 h 15 min');
  await instruction.getByRole('link', { name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/assembly/${id}$`));
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

  // And back, a step at a time.
  const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link');
  await expect(crumbs).toHaveText(['Assembly instructions', /RigiMill MG/]);
  await crumbs.nth(1).click();
  await expect(page).toHaveURL(/\/assembly\/models\/RMMG$/);
  // Admins go on to where they are written: the Assembly tab of the machine's template.
  await page.getByRole('link', { name: 'Write or edit in Templates' }).click();
  await expect(page).toHaveURL(new RegExp(`/templates/${await machineTemplate(page)}/assembly$`));

  // A machine without instructions says so.
  await page.goto('/assembly/models/NOSUCH');
  await expect(
    page.getByRole('heading', { name: 'No assembly instructions for NOSUCH' }),
  ).toBeVisible();
});

test('a machine’s instructions are searched by name and by task; the search is kept in the address', async ({
  page,
  context,
  made,
}) => {
  await signIn(context, ADMIN, ['admin']);
  await page.goto('/assembly');
  // Two instructions no other test's search finds: the stamp is in both names.
  const stamp = String(Date.now());
  const frame = `E2E frame ${stamp}`;
  const gantry = `E2E gantry ${stamp}`;
  made.push(await publishInstruction(page, frame, 'Base'));
  const gantryId = await publishInstruction(page, gantry, 'Linear rails');
  made.push(gantryId);

  await page.goto('/assembly/models/RMMG');
  const rows = page.getByRole('main').locator('tbody tr');
  const search = page.getByRole('searchbox', { name: 'Search the instructions' });
  const status = page.getByRole('main').getByRole('status');
  await expect(status).toHaveCount(0);

  // Part of a name, whatever the case: the rows that have it, and how many they are.
  await search.fill(`e2e ${stamp}`);
  await expect(rows).toHaveCount(2);
  await expect(rows.getByRole('link')).toHaveText([frame, gantry]);
  await expect(status).toHaveText(/^2 of \d+ instructions match\.$/);
  await expect(page).toHaveURL(/\/assembly\/models\/RMMG\?q=e2e\+\d+$/);

  // A word of the name and a word of a task: the row names the task that was found.
  await search.fill(`${stamp} RAILS`);
  await expect(rows).toHaveCount(1);
  await expect(rows.getByRole('link')).toHaveText(gantry);
  await expect(rows.getByRole('list', { name: 'Tasks found' }).getByRole('listitem')).toHaveText([
    /1\s*Linear rails/,
  ]);
  await expect(status).toHaveText(/^1 of \d+ instructions matches\. Press Enter to open it\.$/);

  // Enter opens the only one left; coming back finds the search as it was.
  await search.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/assembly/${gantryId}$`));
  await expect(page.getByRole('heading', { level: 1, name: gantry })).toBeVisible();
  await page.goBack();
  await expect(search).toHaveValue(`${stamp} RAILS`);
  await expect(rows).toHaveCount(1);

  // Nothing found says so; clearing brings them all back.
  await search.fill(`${stamp} no-such-task`);
  await expect(page.getByRole('heading', { name: 'No instructions match' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('table')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear the search' }).click();
  await expect(search).toHaveValue('');
  await expect(page).toHaveURL(/\/assembly\/models\/RMMG$/);
  await expect(rows.getByRole('link', { name: frame, exact: true })).toBeVisible();
  await expect(rows.getByRole('link', { name: gantry, exact: true })).toBeVisible();
});

test('an instruction is read across a desktop’s window, with its tasks’ whole names beside the steps', async ({
  page,
  context,
  made,
}, testInfo) => {
  await signIn(context, ADMIN, ['admin']);
  await page.goto('/assembly');
  const task = 'X cable carrier + Absolent + Main electrical cabinet';
  const id = await publishInstruction(page, `E2E wide ${testInfo.workerIndex}-${Date.now()}`, task);
  made.push(id);
  const frame = page.locator('main > div');
  const width = async (of: typeof frame) => (await of.boundingBox())!.width;
  const tasks = page.getByRole('navigation', { name: 'Tasks' });
  const name = tasks.getByRole('link', { name: task }).getByText(task);
  const step = page.locator('li[id^="row-"]').first();
  const cut = () => name.evaluate((element) => element.scrollWidth > element.clientWidth);

  // A desktop: the page takes the window's width, and the task's name is read whole.
  await page.setViewportSize({ width: 1800, height: 900 });
  await page.goto(`/assembly/${id}`);
  await expect(step).toBeVisible();
  expect(await width(frame)).toBeGreaterThan(1500);
  expect(await width(step)).toBeGreaterThan(1000);
  expect(await cut()).toBe(false);
  // Beside the steps, not above them.
  expect((await tasks.boundingBox())!.x).toBeLessThan((await step.boundingBox())!.x);

  // A laptop's narrower sheet cuts the name where the column ends; it is read on hover.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(cut).toBe(true);
  await expect(tasks.getByRole('link', { name: task })).toHaveAttribute('title', task);

  // A tablet: the tasks above the steps, as wide as the sheet.
  await page.setViewportSize({ width: 1024, height: 1366 });
  await expect
    .poll(async () => (await tasks.boundingBox())!.y + (await tasks.boundingBox())!.height)
    .toBeLessThanOrEqual((await step.boundingBox())!.y);

  // Every other page keeps its column: a list is not read across a whole desktop.
  await page.setViewportSize({ width: 1800, height: 900 });
  await page.goto('/assembly/models/RMMG');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await width(frame)).toBeLessThanOrEqual(1152);
});

test('an admin imports several assembly instruction files at once', async ({
  page,
  context,
  made,
}, testInfo) => {
  await signIn(context, ADMIN, ['admin']);
  const stamp = `${testInfo.workerIndex}-${Date.now()}`;
  const machine = await machineTemplate(page);
  await page.goto(`/templates/${machine}/assembly`);
  await expect(page.getByRole('heading', { level: 1, name: 'RigiMill MG' })).toBeVisible();
  await page
    .locator('input[type=file]')
    .setInputFiles([
      upload('one.json', file(`E2E import one ${stamp}`)),
      upload('two.json', file(`E2E import two ${stamp}`)),
      upload('template.json', { format: 'modig-final-inspection/template', version: 1 }),
    ]);
  const dialog = page.getByRole('dialog', { name: 'Import assembly instructions' });
  await expect(dialog).toContainText('becomes a new draft for RigiMill MG');
  await expect(dialog.getByText('“template.json” can’t be imported.')).toBeVisible();
  await expect(dialog.getByText('It is a machine template file.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Import 2 instructions' }).click();
  const links = dialog.getByRole('link');
  await expect(links).toHaveText([`E2E import one ${stamp}`, `E2E import two ${stamp}`]);
  for (const link of await links.all()) {
    made.push((await link.getAttribute('href'))!.split('/').at(-1)!);
  }
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('link', { name: `E2E import two ${stamp}` })).toBeVisible();

  // The imported draft opens in the editor with its bolts read from the file's text.
  await page.getByRole('link', { name: `E2E import one ${stamp}` }).click();
  await expect(page.getByLabel('Step 1.1', { exact: true })).toHaveValue('Mount Pan 80069');
  await page.getByRole('button', { name: 'Details' }).first().click();
  await expect(page.getByLabel('Bolts').first()).toHaveValue('4 pcs MC6S M10x25');
});
