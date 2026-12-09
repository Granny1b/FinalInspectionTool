/**
 * Spot checks: an inspection made on the fly on a machine, started from the machine's page. It
 * has no checklist, only findings (a title, a description, photos to draw on), each a deviation
 * that is followed up like any other: on the machine, in a log of its own and on paper. The test
 * has a machine model of its own, and deletes its machine, template and spot checks afterwards.
 */
import { InspectionSchema, MachineDetailSchema, type MachineDetail } from '@modig/shared';
import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test';
import { signIn } from './support/auth';
import { testPhoto } from './support/photos';
import {
  createTemplate,
  deleteInspectionsOf,
  deleteMachines,
  deleteSpotChecksOf,
  deleteTemplate,
  deviationRows,
  uniqueMachineId,
} from './support/storage';

const ADMIN = 'anna.andersson@modig.se';
const INSPECTOR = 'sam.andersson@modig.se';

type Fixtures = { machine: MachineDetail };

/** A machine of a throwaway model, with the model's final inspection not started. */
const test = base.extend<Fixtures>({
  machine: async ({ context, page }, use, testInfo) => {
    const letters = Array.from({ length: 6 }, () =>
      String.fromCharCode(65 + Math.floor(Math.random() * 26)),
    );
    const code = `SPT${letters.join('')}`;
    const final = await createTemplate(`E2E spot check – ${testInfo.title}`, true, undefined, code);
    await signIn(context, INSPECTOR, ['inspector']);
    await page.goto('/machines');
    const response = await page.request.post('/api/machines', {
      data: {
        machineName: uniqueMachineId('E2E-Spot'),
        modelCode: code,
        serialNumber: 'SPT-2027',
        templateIds: [final.id],
      },
    });
    expect(response.status()).toBe(201);
    const machine = MachineDetailSchema.parse(await response.json());
    await use(machine);
    await deleteSpotChecksOf([machine.machine.id]);
    await deleteInspectionsOf([final.id]);
    await deleteMachines([machine.machine.id]);
    await deleteTemplate(final.id);
  },
});

const editor = (page: Page) => page.locator('dialog[data-annotation-editor]');

async function stored(request: APIRequestContext, id: string) {
  return InspectionSchema.parse(await (await request.get(`/api/inspections/${id}`)).json());
}

test('a spot check is started on a machine, filled in with findings and followed up', async ({
  page,
  browser,
  machine,
}) => {
  test.setTimeout(150_000);
  const { id: machineId, machineName } = machine.machine;

  // The machine's page has no spot check yet; the button in its header starts one.
  await page.goto(`/machines/${machineId}`);
  const section = page.getByRole('region', { name: /^Spot checks/ });
  await expect(section).toContainText('No spot checks on this machine.');
  await page.getByRole('button', { name: 'New spot check' }).first().click();
  await expect(page).toHaveURL(/\/spot-checks\/[A-Za-z0-9]+$/);
  const id = page.url().split('/').at(-1)!;
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText(/^Spot check SC-\d{4}-\d{4}/);
  const number = (await heading.innerText()).match(/SC-\d{4}-\d{4}/)![0];
  await expect(page.getByRole('main')).toContainText('In progress');
  await expect(page.getByRole('main')).toContainText(machineName);

  // What was looked at, and a finding: a title, a description over two lines and a photo to
  // draw on, as on a check's deviation.
  await page.getByLabel(/What was looked at/).fill('Cable routing behind the cabinet');
  await page.getByRole('button', { name: 'Add finding' }).first().click();
  await page
    .getByRole('textbox', { name: 'Title, D-01' })
    .fill('Coolant hose chafes against the cable chain');
  await page
    .getByRole('textbox', { name: 'Description, D-01' })
    .fill('Where the chain turns.\nThe sleeve is worn through.');
  await page.getByLabel('Severity, D-01').selectOption('major');
  const first = page.locator('article[data-deviation="D-01"]');
  await expect(first).toContainText('Finding');
  await first.locator('[data-photo-input]').setInputFiles({
    name: 'hose.jpg',
    mimeType: 'image/jpeg',
    buffer: await testPhoto(browser, { width: 1200, height: 900, label: 'Hose' }),
  });
  const canvas = editor(page).locator('[data-annotation-canvas]');
  await expect(canvas).toBeVisible({ timeout: 20_000 });
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.35);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.6, { steps: 8 });
  await page.mouse.up();
  await expect(canvas).toHaveAttribute('aria-label', 'Photo with 1 mark');
  await editor(page).getByRole('button', { name: 'Save' }).click();
  await expect(editor(page)).toBeHidden({ timeout: 30_000 });
  await expect(first).toContainText('1 / 4');

  // Autosaved as an inspection of its own kind on the machine, the finding with its marked photo.
  await expect
    .poll(async () => (await stored(page.request, id)).extraDeviations[0]?.photos?.length ?? 0, {
      timeout: 20_000,
    })
    .toBe(1);
  const saved = await stored(page.request, id);
  expect(saved).toMatchObject({
    kind: 'spot',
    number,
    state: 'in_progress',
    machineRef: machineId,
    templateSnapshot: { name: 'Spot check', sections: [] },
  });
  expect(saved.front).toMatchObject({ machineName, about: 'Cable routing behind the cabinet' });
  expect(saved.extraDeviations[0]).toMatchObject({
    description: 'Coolant hose chafes against the cable chain',
    comment: 'Where the chain turns.\nThe sleeve is worn through.',
    severity: 'major',
  });
  expect(saved.extraDeviations[0]!.photos![0]!.annotations).toHaveLength(1);
  expect(saved.extraDeviations[0]!.photos![0]!.renderedImageId).toBeTruthy();

  // A finding needs its title before the spot check can be finalised.
  await page.getByRole('button', { name: 'Add finding' }).first().click();
  await page.getByRole('button', { name: 'Finalise' }).click();
  const problems = page.getByRole('dialog', { name: 'Fix one problem before finalising' });
  await expect(problems).toContainText('Finding D-02 needs a title.');
  await problems.getByRole('button', { name: /D-02/ }).click();
  await expect(page.getByRole('textbox', { name: 'Title, D-02' })).toBeFocused();
  await page.getByRole('textbox', { name: 'Title, D-02' }).fill('Screw missing in the lower cover');

  await page.getByRole('button', { name: 'Finalise' }).click();
  const finalise = page.getByRole('dialog', { name: `Finalise ${number}?` });
  await expect(finalise).toContainText('2 findings.');
  await finalise.getByRole('button', { name: 'Finalise' }).click();
  await expect(page.getByRole('main')).toContainText('Finalised.');
  // Locked: what was found is read, not edited; only an admin reopens it.
  await expect(page.getByRole('textbox', { name: 'Title, D-01' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add finding' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reopen', exact: true })).toHaveCount(0);
  await expect(first).toContainText('Coolant hose chafes against the cable chain');
  await expect(page.getByRole('main')).toContainText(
    'What was looked at: Cable routing behind the cabinet',
  );

  // Its findings are deviations of kind spot, open until they are closed.
  const rows = await deviationRows(id);
  expect(rows.map((row) => [row.kind, row.deviationNumber, row.status, row.finalised])).toEqual(
    expect.arrayContaining([
      ['spot', 'D-01', 'open', true],
      ['spot', 'D-02', 'open', true],
    ]),
  );
  expect(rows).toHaveLength(2);

  // One is closed where it was found.
  const second = page.locator('article[data-deviation="D-02"]');
  await second.getByRole('button', { name: 'Close…' }).click();
  const close = page.getByRole('dialog', { name: `Close ${number} · D-02` });
  await close.getByRole('textbox', { name: /Action taken/ }).fill('Screw fitted.');
  await close.getByRole('button', { name: 'Close deviation' }).click();
  await expect(second).toContainText('Closed');
  await expect(second).toContainText('Action: Screw fitted.');

  // The machine lists it under its final inspection: what was looked at, its photo, what is open.
  // No step of the build: the machine is where its checks put it.
  await page.getByRole('link', { name: 'Spot checks' }).click();
  await expect(page).toHaveURL(new RegExp(`/machines/${machineId}#machine-spot-checks$`));
  await expect(section).toContainText('1 · 1 open deviation');
  const row = section.getByRole('listitem').filter({ hasText: number });
  await expect(row).toContainText('Finalised');
  await expect(row).toContainText('Cable routing behind the cabinet');
  await expect(row).toContainText('2 findings');
  await expect(row).toContainText('1 open');
  await expect(row.locator('img')).toHaveCount(1);
  await expect(page.getByRole('main')).toContainText('Ready for final inspection');

  // The deviation log has a tab of its own for them, grouped under the machine.
  await page.goto(`/deviations/spot?status=all&machine=${machineId}`);
  const tabs = page.getByRole('navigation', { name: 'Deviations of' });
  await expect(tabs.getByRole('link', { name: 'Spot checks' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const log = page.getByRole('main');
  await expect(log).toContainText('Everything found in spot checks');
  await expect(log).toContainText(`${number} · D-01`);
  await expect(log).toContainText('Coolant hose chafes against the cable chain');
  await expect(log).toContainText(`${number} · D-02`);
  await expect(log).toContainText('Action: Screw fitted.');
  // Neither of the other logs has them.
  await page.goto(`/deviations/final?status=all&machine=${machineId}`);
  await expect(tabs.getByRole('link', { name: 'Final inspection' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('main')).toContainText('found in final inspections');
  await expect(page.getByRole('main')).not.toContainText(number);

  // On paper: the findings as cards under the machine's facts, in the spot check's words.
  await page.goto(`/spot-checks/${id}/print`);
  const paper = page.locator('[data-print-root]');
  await expect(paper).toContainText('Spot check', { timeout: 30_000 });
  await expect(paper).toContainText('What was looked at');
  await expect(paper).toContainText('Cable routing behind the cabinet');
  await expect(paper).toContainText('Findings');
  await expect(paper).toContainText('2 · 1 open');
  await expect(paper).toContainText('Coolant hose chafes against the cable chain');
  await expect(paper).toContainText('Screw fitted.');
  await expect(page.getByRole('link', { name: 'Back to the spot check' })).toBeVisible();

  // The search finds it by its number and by what was looked at.
  await page.goto(`/machines/${machineId}`);
  await page.getByRole('button', { name: /^Search/ }).click();
  const search = page.getByRole('dialog', { name: 'Search' });
  await search.getByRole('combobox').fill(number);
  await expect(search.getByRole('option', { name: new RegExp(number) })).toContainText(
    'Spot check · Cable routing behind the cabinet',
  );
});

test('an admin reopens and deletes a spot check; the machine keeps none', async ({
  page,
  context,
  machine,
}) => {
  test.setTimeout(90_000);
  const { id: machineId } = machine.machine;
  // Started by an inspector through the API, with nothing found, and finalised as it is.
  const started = await page.request.post('/api/inspections', {
    data: { kind: 'spot', machineId, about: 'Before the covers went on' },
  });
  expect(started.status()).toBe(201);
  const spotCheck = InspectionSchema.parse(await started.json());
  expect(spotCheck.front.about).toBe('Before the covers went on');

  await page.goto(`/spot-checks/${spotCheck.id}`);
  await expect(page.getByRole('heading', { name: 'Findings 0 findings' })).toBeVisible();
  await page.getByRole('button', { name: 'Finalise' }).click();
  const finalise = page.getByRole('dialog', { name: `Finalise ${spotCheck.number}?` });
  await expect(finalise).toContainText('No findings.');
  await finalise.getByRole('button', { name: 'Finalise' }).click();
  await expect(page.getByRole('main')).toContainText('Finalised.');

  // The other pages of a check lead to the spot check's own, or refuse.
  await page.goto(`/inspections/${spotCheck.id}`);
  await expect(page).toHaveURL(new RegExp(`/spot-checks/${spotCheck.id}$`));
  await page.goto('/spot-checks');
  await expect(page).toHaveURL(/\/deviations\/spot$/);

  await signIn(context, ADMIN, ['admin']);
  await page.goto(`/spot-checks/${spotCheck.id}`);
  await page.getByRole('button', { name: 'Reopen', exact: true }).click();
  await page
    .getByRole('dialog', { name: `Reopen ${spotCheck.number}?` })
    .getByRole('button', { name: 'Reopen' })
    .click();
  await expect(page.getByRole('button', { name: 'Finalise' })).toBeVisible();
  await expect(page.getByLabel(/What was looked at/)).toHaveValue('Before the covers went on');

  await page.getByRole('button', { name: 'Spot check actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete spot check' }).click();
  const remove = page.getByRole('dialog', { name: `Delete ${spotCheck.number}?` });
  await remove.getByRole('button', { name: 'Delete spot check' }).click();
  await expect(page).toHaveURL(new RegExp(`/machines/${machineId}`));
  await expect(page.getByRole('region', { name: /^Spot checks/ })).toContainText(
    'No spot checks on this machine.',
  );
  expect((await page.request.get(`/api/inspections/${spotCheck.id}`)).status()).toBe(404);
});
