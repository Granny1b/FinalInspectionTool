/**
 * A general card ("CMM", "Pre-assembly"): a template made against General instead of a machine
 * model. It has Assembly and Quality checks tabs and no final inspections, it is listed under
 * General on the Templates page and as a card of its own under Assembly, and any machine may be
 * given its instructions, though a new machine is not given them unless they are ticked.
 */
import { MachineDetailSchema, newId, TemplateDetailSchema } from '@modig/shared';
import { expect, test as base, type Page } from '@playwright/test';
import { signIn } from './support/auth';
import { deleteMachines, deleteTemplate, uniqueMachineId } from './support/storage';

const ADMIN = 'anna.andersson@modig.se';

type Fixtures = { made: { machines: string[]; templates: string[] } };

/** The machine, the card and its documents a test made, deleted after it. */
const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixtures take an object pattern first
  made: async ({}, use) => {
    const made = { machines: [] as string[], templates: [] as string[] };
    await use(made);
    await deleteMachines(made.machines);
    await Promise.all(made.templates.map((id) => deleteTemplate(id)));
  },
});

/** A published assembly instruction of the card: one task, one step. */
async function publishInstruction(page: Page, cardId: string, name: string): Promise<string> {
  const created = await page.request.post('/api/templates', {
    data: { kind: 'assembly', parentId: cardId, name },
  });
  expect(created.status()).toBe(201);
  const id = TemplateDetailSchema.parse(await created.json()).draft.id;
  const saved = await page.request.put(`/api/templates/${id}`, {
    headers: { 'If-Match': created.headers().etag! },
    data: {
      name,
      sections: [
        {
          id: newId(),
          title: 'Calibrate',
          items: [{ id: newId(), text: 'Mount the probe', assembly: { minutes: 15 } }],
        },
      ],
    },
  });
  expect(saved.status()).toBe(200);
  const published = await page.request.post(`/api/templates/${id}/publish`, {
    headers: { 'If-Match': saved.headers().etag! },
    data: {},
  });
  expect(published.status()).toBe(200);
  return id;
}

test('a general card is made from New template, and any machine can be given its instructions', async ({
  page,
  context,
  made,
}) => {
  test.setTimeout(120_000);
  await signIn(context, ADMIN, ['admin']);
  const name = `E2E CMM ${Date.now()}`;

  // Made against General: the name is typed, and it has no Final inspections tab.
  await page.goto('/templates');
  await page.getByRole('button', { name: 'New template' }).click();
  const dialog = page.getByRole('dialog', { name: 'New template' });
  await dialog.getByLabel('Machine model').selectOption({ label: 'General' });
  await expect(dialog.getByText('Not bound to a machine model')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Create template' })).toBeDisabled();
  await dialog.getByLabel('Template name').fill(name);
  await dialog.getByRole('button', { name: 'Create template' }).click();
  await expect(page).toHaveURL(/\/templates\/[^/]+\/overview$/);
  const cardId = /\/templates\/([^/]+)\/overview$/.exec(page.url())![1]!;
  made.templates.push(cardId);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByText('General · assembly and quality checks')).toBeVisible();
  const tabs = page.getByRole('navigation', { name: 'Machine template', exact: true });
  await expect(tabs.getByRole('link')).toHaveText(['Overview', /^Assembly/, /^Quality checks/]);

  // Listed under General on the Templates page.
  await page.goto('/templates');
  const general = page.getByRole('region', { name: 'General' });
  await expect(general.getByRole('link', { name: new RegExp(name) })).toBeVisible();

  // Its published instruction: a card of its own under Assembly, labelled General.
  const instruction = `E2E probe calibration ${Date.now()}`;
  made.templates.push(await publishInstruction(page, cardId, instruction));
  await page.goto('/assembly');
  await page
    .getByRole('link', { name: new RegExp(name) })
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/assembly/general/${cardId}$`));
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByRole('link', { name: new RegExp(instruction) })).toBeVisible();

  // A new machine lists it, not ticked; on the machine's page it can be added.
  await page.goto('/machines/new?model=RMMG');
  const pick = page.getByRole('checkbox', { name: new RegExp(instruction) });
  await expect(pick).toBeVisible();
  await expect(pick).not.toBeChecked();
  const created = await page.request.post('/api/machines', {
    data: {
      machineName: uniqueMachineId('E2E-GEN'),
      modelCode: 'RMMG',
      serialNumber: '1001',
      templateIds: [],
    },
  });
  expect(created.status()).toBe(201);
  const machineId = MachineDetailSchema.parse(await created.json()).machine.id;
  made.machines.push(machineId);
  await page.goto(`/machines/${machineId}`);
  const section = page.getByRole('region', { name: 'Assembly' });
  await section.getByRole('button', { name: 'Add instruction' }).click();
  const add = page.getByRole('dialog', { name: 'Add assembly instruction' });
  await add.getByLabel('Instruction').selectOption({ label: `${instruction} (${name})` });
  await add.getByRole('button', { name: 'Add to machine' }).click();
  await expect(section.getByRole('link', { name: instruction })).toBeVisible();
  await expect(section.getByText('0 of 1 steps signed')).toBeVisible();

  // Deleting the card deletes its instruction, after saying so; the machine keeps its copy.
  await page.goto(`/templates/${cardId}/overview`);
  await page.getByRole('button', { name: 'Template actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete template' }).click();
  const confirm = page.getByRole('dialog', { name: `Delete “${name}”?` });
  await expect(confirm).toContainText(`Its assembly instruction “${instruction}” is deleted too.`);
  await expect(confirm).not.toContainText('kept: still read under Assembly');
  await confirm.getByRole('button', { name: 'Delete template' }).click();
  await page.waitForURL(/\/templates$/);
  await expect(
    page.getByRole('status').filter({ hasText: 'Its assembly instruction was deleted too.' }),
  ).toBeVisible();
  await page.goto(`/machines/${machineId}`);
  await expect(section.getByRole('link', { name: instruction })).toBeVisible();
});
