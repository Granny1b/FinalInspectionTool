/**
 * The machines' dashboard: the Machines page's second tab, where every machine is a row with its
 * progress as one bar (steps signed and checklist rows filled in, of everything it has), and a
 * row opens the machine over nearly the whole window with its assembly instructions task by
 * task, its checks and its open deviations. The test has a machine model of its own, and deletes
 * its machines, templates and inspections afterwards.
 */
import {
  InspectionSchema,
  MachineAssemblyListSchema,
  MachineDetailSchema,
  type MachineDetail,
  type Template,
} from '@modig/shared';
import { expect, test as base, type APIRequestContext } from '@playwright/test';
import { signIn } from './support/auth';
import {
  createAssemblyInstruction,
  createQualityCheck,
  createTemplate,
  deleteInspectionsOf,
  deleteMachines,
  deleteQualityChecks,
  deleteTemplate,
  uniqueMachineId,
} from './support/storage';

const ADMIN = 'anna.andersson@modig.se';
const INSPECTOR = 'sam.andersson@modig.se';

type Model = { code: string; final: Template; preStart: Template };
type Fixtures = { model: Model; made: { machines: string[]; templates: string[] } };

/**
 * A throwaway machine model: its published final inspection template (six rows) and one
 * published quality check, "Pre start up" (two rows).
 */
const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixtures take an object pattern first
  model: async ({}, use, testInfo) => {
    const letters = Array.from({ length: 6 }, () =>
      String.fromCharCode(65 + Math.floor(Math.random() * 26)),
    );
    const code = `DSH${letters.join('')}`;
    const final = await createTemplate(`E2E dashboard – ${testInfo.title}`, true, undefined, code);
    const preStart = await createQualityCheck(final, true);
    await use({ code, final, preStart });
    await deleteInspectionsOf([final.id, preStart.id]);
    await deleteQualityChecks(final.id);
    await deleteTemplate(final.id);
  },
  // eslint-disable-next-line no-empty-pattern -- Playwright fixtures take an object pattern first
  made: async ({}, use) => {
    const made = { machines: [] as string[], templates: [] as string[] };
    await use(made);
    await deleteMachines(made.machines);
    await Promise.all(made.templates.map((id) => deleteTemplate(id)));
  },
});

async function makeMachine(
  request: APIRequestContext,
  prefix: string,
  model: Model,
  templates: Template[],
  assemblyTemplateIds: string[] = [],
): Promise<MachineDetail> {
  const response = await request.post('/api/machines', {
    data: {
      machineName: uniqueMachineId(prefix),
      modelCode: model.code,
      serialNumber: 'DSH-016',
      templateIds: templates.map((template) => template.id),
      assemblyTemplateIds,
    },
  });
  expect(response.status()).toBe(201);
  return MachineDetailSchema.parse(await response.json());
}

test('the dashboard shows how far each machine has come, and a row opens the machine', async ({
  page,
  context,
  browser,
  model,
  made,
}) => {
  test.setTimeout(120_000);
  await signIn(context, ADMIN, ['admin']);
  await page.goto('/machines');
  const instruction = `E2E dashboard build ${Date.now()}`;
  const instructionId = (await createAssemblyInstruction(instruction, model.code)).id;
  made.templates.push(instructionId);

  // One machine in work: its instruction (3 steps), a quality check (2 rows) and the final
  // inspection (6 rows). Another with nothing done on its only check.
  const { request } = page;
  const busy = await makeMachine(
    request,
    'E2E-Dash-Busy',
    model,
    [model.preStart, model.final],
    [instructionId],
  );
  const idle = await makeMachine(request, 'E2E-Dash-Idle', model, [model.preStart]);
  made.machines.push(busy.machine.id, idle.machine.id);

  // The whole first task is signed: 2 of 3 steps.
  const assemblies = MachineAssemblyListSchema.parse(
    await (await request.get(`/api/machines/${busy.machine.id}/assemblies`)).json(),
  );
  const assemblyId = assemblies[0]!.id;
  const detail = await (
    await request.get(`/api/machines/${busy.machine.id}/assemblies/${assemblyId}`)
  ).json();
  const firstTask = (detail.assembly.sections[0].items as { id: string }[]).map((item) => item.id);
  const signed = await request.post(
    `/api/machines/${busy.machine.id}/assemblies/${assemblyId}/sign`,
    { data: { itemIds: firstTask, initials: 'AA' } },
  );
  expect(signed.status()).toBe(200);

  // Its quality check is started, with its first row NOK: 1 of 2 rows, one open deviation.
  const check = busy.checks.find((entry) => entry.kind === 'quality')!;
  const started = await request.post(`/api/inspections/${check.id}/start`, { data: {} });
  expect(started.status()).toBe(200);
  const inspection = InspectionSchema.parse(await started.json());
  const { modelCode: _model, ...front } = inspection.front;
  const firstRow = inspection.templateSnapshot.sections[0]!.items[0]!;
  const saved = await request.put(`/api/inspections/${check.id}`, {
    headers: { 'If-Match': started.headers()['etag']! },
    data: {
      front,
      results: { [firstRow.id]: { status: 'NOK', comment: 'Decal turned inward' } },
      extraDeviations: [],
    },
  });
  expect(saved.status()).toBe(200);

  // The Machines page's second tab.
  await page.reload();
  const tabs = page.getByRole('navigation', { name: 'Machine views' });
  await expect(tabs.getByRole('link', { name: /^List/ })).toHaveAttribute('aria-current', 'page');
  await tabs.getByRole('link', { name: 'Dashboard' }).click();
  await expect(page).toHaveURL(/\/machines\/dashboard$/);
  await expect(tabs.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
    'aria-current',
    'page',
  );

  // Only this test's machines: the headline numbers are theirs.
  await page.getByLabel('Machine model').selectOption(model.code);
  await expect(page).toHaveURL(new RegExp(`model=${model.code}`));
  await expect(page.getByRole('status')).toHaveText(/^2 of \d+ machines$/);
  const tiles = page.getByLabel('All machines shown');
  await expect(tiles).toContainText('Machines in work2 of 2');
  await expect(tiles).toContainText('Assembly66 %2 of 3 steps signed');
  await expect(tiles).toContainText('Quality checks0 / 2finalised · 1 in progress');
  await expect(tiles).toContainText('Open deviations1on 1 machine');

  // 2 steps signed and 1 row filled in, of 3 steps and 8 rows: 27 %, red (under a third). The
  // machine nothing was done on is first: least done first.
  const table = page.getByRole('table');
  const rows = table.getByRole('row');
  await expect(rows.nth(1)).toContainText(idle.machine.machineName);
  await expect(rows.nth(1)).toContainText('0%');
  await expect(rows.nth(1)).toContainText('Not started');
  const row = rows.filter({ hasText: busy.machine.machineName });
  await expect(row).toContainText('27%');
  await expect(row).toContainText('66%');
  await expect(row).toContainText('Today');
  const bar = row.getByRole('progressbar', { name: `Progress of ${busy.machine.machineName}` });
  await expect(bar).toHaveAttribute('aria-valuenow', '3');
  await expect(bar).toHaveAttribute('aria-valuemax', '11');
  await expect(bar.locator('div')).toHaveClass(/bg-heat-low/);
  await expect(row.getByText('Pre start up in progress')).toBeAttached();

  // Most done first: the order is in the address, and the busy machine leads.
  await page.getByLabel('Order').selectOption({ label: 'Most done first' });
  await expect(page).toHaveURL(/sort=most/);
  await expect(rows.nth(1)).toContainText(busy.machine.machineName);

  // A row opens the machine over the page: everything of it, to read.
  await row.getByRole('link', { name: busy.machine.machineName }).click();
  const opened = page.getByRole('dialog', { name: busy.machine.machineName });
  await expect(opened).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`machine=${busy.machine.id}`));
  await expect(opened).toContainText('1 of 2');
  await expect(opened).toContainText('27%');
  await expect(opened).toContainText('In build · QC 0/1');
  const instructions = opened.getByRole('region', { name: /Assembly instructions/ });
  await expect(instructions.getByRole('link', { name: instruction })).toBeVisible();
  await expect(instructions).toContainText('1 of 2 tasks · 2 of 3 steps · signed last by AA today');
  await expect(instructions.getByRole('listitem').filter({ hasText: 'Base' })).toContainText('2/2');
  await expect(instructions.getByRole('listitem').filter({ hasText: 'Measuring' })).toContainText(
    '0/1',
  );
  const checks = opened.getByRole('region', { name: 'Quality checks and final inspection' });
  const preStart = checks.getByRole('listitem').filter({ hasText: 'Pre start up' });
  await expect(preStart).toContainText(`In progress · ${inspection.number}`);
  await expect(preStart).toContainText('1 of 2 rows filled · 1 NOK');
  await expect(preStart).toContainText('1 open');
  await expect(checks.getByRole('listitem').filter({ hasText: 'Final inspection' })).toContainText(
    'Not started',
  );
  const deviations = opened.getByRole('region', { name: /Open deviations/ });
  await expect(deviations.getByRole('listitem')).toHaveCount(1);
  await expect(deviations.getByRole('listitem')).toContainText(firstRow.text);
  await expect(deviations.getByRole('listitem')).toContainText('Decal turned inward');
  await expect(deviations.getByRole('link', { name: 'Quality check log' })).toHaveAttribute(
    'href',
    `/deviations/quality?status=all&machine=${busy.machine.id}`,
  );

  // The arrows go through the machines shown, in their order; the ends stop.
  await expect(opened.getByRole('button', { name: 'Previous machine' })).toBeDisabled();
  await opened.getByRole('button', { name: 'Next machine' }).click();
  const next = page.getByRole('dialog', { name: idle.machine.machineName });
  await expect(next).toContainText('2 of 2');
  await expect(next).toContainText('No assembly instruction is bound to this machine.');
  await expect(next).toContainText('No open deviations.');
  await expect(next.getByRole('button', { name: 'Next machine' })).toBeDisabled();
  // The arrow that was pressed is switched off at the end: focus goes to Close, not nowhere.
  await expect(next.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(opened).toBeVisible();
  // The same from a link further down, which goes with its machine: the keys keep working.
  await instructions.getByRole('link', { name: instruction }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(next).toContainText('2 of 2');
  await expect(next.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(opened).toBeVisible();

  // Escape closes it: the list is where it was, filters and order kept.
  await page.keyboard.press('Escape');
  await expect(opened).toBeHidden();
  await expect(page).not.toHaveURL(/machine=/);
  await expect(page).toHaveURL(/sort=most/);
  await expect(rows.nth(1)).toContainText(busy.machine.machineName);

  // A deviation in the opened machine leads to its check's Deviations tab; Back returns to it.
  await row.getByRole('link', { name: busy.machine.machineName }).click();
  await opened.getByRole('link', { name: new RegExp(firstRow.text.slice(0, 20)) }).click();
  await expect(page).toHaveURL(new RegExp(`/quality-checks/${check.id}\\?tab=deviations`));
  await page.goBack();
  await expect(opened).toBeVisible();
  await opened.getByRole('button', { name: 'Close' }).click();
  await expect(opened).toBeHidden();

  // An inspector reads it too.
  const other = await browser.newContext();
  await signIn(other, INSPECTOR, ['inspector']);
  const second = await other.newPage();
  await second.goto(`/machines/dashboard?model=${model.code}&machine=${busy.machine.id}`);
  await expect(second.getByRole('dialog', { name: busy.machine.machineName })).toContainText('27%');
  await other.close();
});

test('on a phone each machine is a card with its bar, and opens the same way', async ({
  page,
  context,
  model,
  made,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(context, ADMIN, ['admin']);
  await page.goto('/machines');
  const machine = await makeMachine(page.request, 'E2E-Dash-Phone', model, [model.preStart]);
  made.machines.push(machine.machine.id);
  await page.goto(`/machines/dashboard?model=${model.code}`);
  await expect(page.getByRole('table')).toBeHidden();
  const card = page.getByRole('listitem').filter({ hasText: machine.machine.machineName });
  await expect(card.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '2');
  await expect(card).toContainText('In build · QC 0/1');
  await card.getByRole('link', { name: machine.machine.machineName }).click();
  const opened = page.getByRole('dialog', { name: machine.machine.machineName });
  await expect(opened).toContainText('Quality checks and final inspection');
  // Nothing of it is wider than the phone.
  const overflow = await opened.evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
