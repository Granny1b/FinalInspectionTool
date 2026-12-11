/**
 * Change requests: a reader flags a step of an assembly instruction as wrong with a small form;
 * those who write the documents (contributors and admins) see it under Review → Change requests
 * (with a count in the sidebar), open the step in the editor and mark the request fixed. A row of a quality check is flagged the same way while
 * the check is being done.
 */
import { InspectionSchema, newId, type Template } from '@modig/shared';
import { expect, test as base, type Page } from '@playwright/test';
import { signIn } from './support/auth';
import {
  createQualityCheck,
  createTemplate,
  deleteChangeRequestsOf,
  deleteInspectionsOf,
  deleteMachinesOf,
  deleteQualityChecks,
  deleteTemplate,
  uniqueMachineId,
} from './support/storage';

const ADMIN = 'anna.andersson@modig.se';
const INSPECTOR = 'sam.andersson@modig.se';

type Machine = { model: string; template: Template; check: Template };

/**
 * `made`: the instructions a test made, deleted after it with the requests on them. `machine`: a
 * throwaway machine model with a published machine template and its published "Quality check –
 * Pre start up" (two rows); what a test did with them goes with them.
 */
const test = base.extend<{ made: string[]; machine: Machine }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixtures take an object pattern first
  made: async ({}, use) => {
    const ids: string[] = [];
    await use(ids);
    await deleteChangeRequestsOf(ids);
    await Promise.all(ids.map((id) => deleteTemplate(id)));
  },
  // eslint-disable-next-line no-empty-pattern -- as above
  machine: async ({}, use, testInfo) => {
    const letters = Array.from({ length: 6 }, () =>
      String.fromCharCode(65 + Math.floor(Math.random() * 26)),
    );
    const model = `CRQ${letters.join('')}`;
    const template = await createTemplate(
      `E2E flagged – ${testInfo.title}`,
      true,
      undefined,
      model,
    );
    const check = await createQualityCheck(template, true);
    await use({ model, template, check });
    await deleteChangeRequestsOf([check.id]);
    await deleteInspectionsOf([template.id, check.id]);
    await deleteMachinesOf([model]);
    await deleteQualityChecks(template);
    await deleteTemplate(template);
  },
});

/** A published assembly instruction for RigiMill MG: one task, two steps. */
async function publishInstruction(page: Page, name: string): Promise<string> {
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
          title: 'Base',
          items: [
            { id: newId(), text: 'Mount Pan 80069' },
            { id: newId(), text: 'Mount Coolant pipes in base' },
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

test('an inspector flags a step as wrong; an admin opens it and marks it fixed', async ({
  page,
  context,
  browser,
  made,
}) => {
  test.setTimeout(120_000);
  await signIn(context, ADMIN, ['admin']);
  await page.goto('/assembly');
  const name = `E2E flagged ${Date.now()}`;
  const templateId = await publishInstruction(page, name);
  made.push(templateId);
  const message = `The washers are missing ${Date.now()}`;

  // The reader: a small flag on the step, a small form, and a word of thanks.
  const reader = await browser.newContext();
  await signIn(reader, INSPECTOR, ['inspector']);
  const read = await reader.newPage();
  await read.goto(`/assembly/${templateId}`);
  await read.getByRole('button', { name: 'Something is wrong with step 1.2' }).click();
  const form = read.getByRole('dialog', { name: 'Something wrong with step 1.2?' });
  await expect(form).toContainText('Mount Coolant pipes in base');
  await expect(form.getByRole('button', { name: 'Send to the admins' })).toBeDisabled();
  await form.getByLabel('What is wrong?').fill(message);
  await form.getByRole('button', { name: 'Send to the admins' }).click();
  await expect(read.getByText('Sent to the admins. Thank you.')).toBeVisible();
  // The list is for those who write: neither the page nor the API is the inspector's.
  expect((await read.request.get('/api/change-requests')).status()).toBe(403);
  await expect(
    read.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Change requests/ }),
  ).toHaveCount(0);
  await reader.close();

  // The admin: a count in the sidebar, the request with its step and who flagged it.
  await page.reload();
  const link = page.getByRole('navigation', { name: 'Main' }).getByRole('link', {
    name: /Change requests\s*\d+ open/,
  });
  await link.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Change requests' })).toBeVisible();
  const card = page.getByRole('listitem').filter({ hasText: message });
  await expect(card).toContainText('1.2 Mount Coolant pipes in base');
  await expect(card).toContainText(name);
  await expect(card).toContainText('Flagged by');

  // Open the step: the editor, at that step.
  await card.getByRole('link', { name: 'Open the step' }).click();
  await expect(page).toHaveURL(new RegExp(`/assembly/${templateId}#row-`));
  await expect(page.getByLabel('Step 1.2', { exact: true })).toBeFocused();

  // Back, and fixed with a note: it moves to Fixed.
  await page.goto('/change-requests');
  await page
    .getByRole('listitem')
    .filter({ hasText: message })
    .getByRole('button', { name: 'Mark as fixed' })
    .click();
  const fix = page.getByRole('dialog', { name: 'Mark as fixed' });
  await fix.getByLabel(/What was done/).fill('Washers added in rev 2.');
  await fix.getByRole('button', { name: 'Mark as fixed' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: message })).toHaveCount(0);
  await page.getByRole('tab', { name: /Fixed/ }).click();
  const fixed = page.getByRole('listitem').filter({ hasText: message });
  await expect(fixed).toContainText('Washers added in rev 2.');
  await expect(fixed.getByRole('button', { name: 'Reopen' })).toBeVisible();

  // Searchable, open and fixed alike: by what was done, from the Open tab too.
  await page.getByRole('tab', { name: /Open/ }).click();
  const search = page.getByLabel('Search the change requests');
  await search.fill(`washers ADDED ${name.split(' ').at(-1)}`);
  await expect(page.getByRole('tab', { name: /Fixed/ })).toContainText('1');
  await expect(page.getByText('None of them is open')).toBeVisible();
  await page.getByRole('button', { name: 'Show all 1' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: message })).toBeVisible();
  await search.fill('nothing says this zzqq');
  await expect(page.getByRole('heading', { name: 'No change requests match' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear the search' }).click();
  await expect(search).toHaveValue('');
});

test('an inspector flags a row of a quality check while doing it; an admin opens the row and marks it fixed', async ({
  page,
  context,
  browser,
  machine,
}) => {
  test.setTimeout(120_000);
  const message = `The cabinet has no warning signs any more ${Date.now()}`;
  const machineId = uniqueMachineId('Magellan#4');

  // The inspector, doing the check: a small flag on each row's card.
  const doer = await browser.newContext();
  await signIn(doer, INSPECTOR, ['inspector']);
  const doing = await doer.newPage();
  await doing.goto('/quality-checks');
  const created = await doing.request.post('/api/inspections', {
    data: {
      templateId: machine.check.id,
      front: {
        machineName: machineId,
        serialNumber: 'RM-E2E-004',
        participants: ['Sam Andersson'],
        date: '2026-12-07',
      },
    },
  });
  expect(created.status()).toBe(201);
  const inspection = InspectionSchema.parse(await created.json());
  await doing.goto(`/quality-checks/${inspection.id}`);
  const row = (ref: string) =>
    doing.getByRole('group', { name: new RegExp(`^Row ${ref.replace('.', '\\.')} `) });
  await row('1.b').getByRole('button', { name: 'Something is wrong with row 1.b' }).click();
  const form = doing.getByRole('dialog', { name: 'Something wrong with row 1.b?' });
  await expect(form).toContainText('Warning signs inside the electrical cabinet.');
  // About the checklist, not the machine: what is wrong on the machine is a NOK.
  await expect(form).toContainText('Something wrong on the machine is marked NOK instead.');
  await expect(form.getByRole('button', { name: 'Send to the admins' })).toBeDisabled();
  await form.getByLabel('What is wrong?').fill(message);
  await form.getByRole('button', { name: 'Send to the admins' }).click();
  await expect(doing.getByText('Sent to the admins. Thank you.')).toBeVisible();
  await doing.getByRole('button', { name: 'Dismiss' }).click();
  // The check itself is untouched: the row has no status, nothing is a deviation.
  await expect(doing.getByText('0 / 2 rows filled')).toBeVisible();

  // From the keyboard: F on a row's card opens the form, Escape gives the card the focus back,
  // and the inspection's keys still work on it.
  await row('1.a').focus();
  await doing.keyboard.press('f');
  const other = doing.getByRole('dialog', { name: 'Something wrong with row 1.a?' });
  await expect(other.getByLabel('What is wrong?')).toBeFocused();
  await doing.keyboard.press('Escape');
  await expect(other).toHaveCount(0);
  await expect(row('1.a')).toBeFocused();
  await doing.keyboard.press('1');
  await expect(doing.getByText('1 / 2 rows filled')).toBeVisible();
  await doer.close();

  // The admin: the request with the row, the quality check, the machine and the check's number.
  await signIn(context, ADMIN, ['admin']);
  await page.goto('/change-requests');
  const card = page.getByRole('listitem').filter({ hasText: message });
  await expect(card).toContainText('1.b Warning signs inside the electrical cabinet.');
  await expect(card).toContainText('Safety features');
  await expect(card).toContainText('Quality check – Pre start up');
  await expect(card).toContainText(machineId);
  await expect(card.getByRole('link', { name: inspection.number })).toHaveAttribute(
    'href',
    `/quality-checks/${inspection.id}`,
  );
  // Found by the check's number too.
  await page.getByLabel('Search the change requests').fill(inspection.number);
  await expect(card).toBeVisible();

  // Open the row: the quality check's editor, at that row.
  await card.getByRole('link', { name: 'Open the row' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/templates/${machine.template.parentId}/quality-checks/${machine.check.id}#row-`),
  );
  await expect(page.locator('[data-item-text]:focus')).toHaveValue(
    'Warning signs inside the electrical cabinet.',
  );

  // Fixed, as an instruction's.
  await page.goto('/change-requests');
  await page
    .getByRole('listitem')
    .filter({ hasText: message })
    .getByRole('button', { name: 'Mark as fixed' })
    .click();
  const fix = page.getByRole('dialog', { name: 'Mark as fixed' });
  await expect(fix).toContainText('Row 1.b of “Quality check – Pre start up”');
  await fix.getByRole('button', { name: 'Mark as fixed' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: message })).toHaveCount(0);
});
