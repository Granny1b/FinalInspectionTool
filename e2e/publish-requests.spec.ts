/**
 * The three roles, and what a contributor writes: a contributor edits drafts like an admin but
 * cannot publish or delete; "Request publish" asks an admin, who sees the draft beside the latest
 * revision on the Compare page and publishes it or sends it back with a comment. Compare also
 * sets any two published revisions side by side.
 */
import { newId, type Template } from '@modig/shared';
import { expect, test as base, type Page } from '@playwright/test';
import { signIn } from './support/auth';
import {
  createQualityCheck,
  createTemplate,
  deleteQualityChecks,
  deleteTemplate,
  publishRevision,
} from './support/storage';

const ADMIN = 'anna.andersson@modig.se';
const CONTRIBUTOR = 'elin.berg@modig.se';
const INSPECTOR = 'sam.andersson@modig.se';

type Machine = { template: Template; check: Template };

/**
 * A throwaway machine template with its published "Quality check – Pre start up" (two rows, Rev
 * 1): what a test writes and asks for goes with them.
 */
const test = base.extend<{ machine: Machine }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixtures take an object pattern first
  machine: async ({}, use, testInfo) => {
    const template = await createTemplate(`E2E sign-off – ${testInfo.title}`, true);
    const check = await createQualityCheck(template, true);
    await use({ template, check });
    await deleteQualityChecks(template.id);
    await deleteTemplate(template.id);
  },
});

const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const editorUrl = ({ template, check }: Machine) =>
  `/templates/${template.id}/quality-checks/${check.id}`;

/** A document's card on the Publish requests page: the one whose links lead to it. */
const requestCard = (page: Page, check: Template) =>
  page.getByRole('listitem').filter({ has: page.locator(`a[href*="${check.id}"]`) });

/** The draft as the signed-in user saves it over the API, with the first row reworded. */
async function rewordFirstRow(page: Page, check: Template, text: string): Promise<void> {
  const loaded = await page.request.get(`/api/templates/${check.id}`);
  expect(loaded.status()).toBe(200);
  const { draft } = (await loaded.json()) as { draft: Template };
  const [first, ...rest] = draft.sections[0]!.items;
  const saved = await page.request.put(`/api/templates/${check.id}`, {
    headers: { 'If-Match': loaded.headers().etag! },
    data: {
      name: draft.name,
      modelCode: draft.modelCode,
      quality: draft.quality,
      sections: [{ ...draft.sections[0]!, items: [{ ...first!, text }, ...rest] }],
    },
  });
  expect(saved.status()).toBe(200);
}

/** Asks, over the API, for the draft as it is to be published. */
async function requestPublish(page: Page, check: Template, changeNote: string): Promise<void> {
  const loaded = await page.request.get(`/api/templates/${check.id}`);
  const asked = await page.request.post(`/api/templates/${check.id}/publish/request`, {
    headers: { 'If-Match': loaded.headers().etag! },
    data: { changeNote },
  });
  expect(asked.status()).toBe(200);
}

test('a contributor writes and asks to publish; an admin compares and publishes it', async ({
  page,
  context,
  browser,
  machine,
}) => {
  test.setTimeout(120_000);
  const { check } = machine;
  await signIn(context, CONTRIBUTOR, ['contributor']);
  await page.goto(editorUrl(machine));

  // The editor, as an admin has it, but nothing in it publishes or deletes.
  const what = page.getByLabel('Row 1.a what to check');
  await what.fill('Check the safety decals on both balancing tubes.');
  await expect(page.getByText('Unpublished changes')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Quality check actions' }).click();
  await expect(page.getByRole('menuitem', { name: /Delete/ })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Compare versions' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Request publish: a note for the admin, and it waits.
  await page.getByRole('button', { name: 'Request publish' }).click();
  const ask = page.getByRole('dialog', { name: 'Request publish of revision 2' });
  await ask.getByRole('textbox').fill('Both tubes carry a decal now.');
  await ask.getByRole('button', { name: 'Send for sign-off' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sent for sign-off.' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Waiting for sign-off.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Request publish' })).toBeDisabled();
  // Nothing was published: readers still get revision 1.
  await expect(page.getByText('Published Rev 1')).toBeVisible();

  // The API holds the same line: a contributor neither publishes nor deletes.
  const ifMatch = { 'If-Match': '"0x0"' };
  for (const refused of [
    await page.request.post(`/api/templates/${check.id}/publish`, { headers: ifMatch, data: {} }),
    await page.request.delete(`/api/templates/${check.id}`, { headers: ifMatch }),
    await page.request.post(`/api/templates/${check.id}/publish/return`, {
      data: { comment: 'x' },
    }),
    await page.request.get('/api/users'),
  ]) {
    expect(refused.status()).toBe(403);
  }

  // The contributor's menu: the documents' review pages, not the admin's.
  await expect(mainNav(page).getByRole('list', { name: 'Review' }).getByRole('link')).toHaveText([
    /^Change requests/,
    /^Publish requests/,
    'Compare',
  ]);
  await expect(mainNav(page).getByRole('link', { name: /Insights|Settings/ })).toHaveCount(0);

  // The admin: a count in the sidebar, the request with its note, and what it would change.
  const office = await browser.newContext();
  await signIn(office, ADMIN, ['admin']);
  const admin = await office.newPage();
  await admin.goto('/machines');
  await mainNav(admin)
    .getByRole('link', { name: /Publish requests\s*\d+ waiting/ })
    .click();
  await expect(admin.getByRole('heading', { level: 1, name: 'Publish requests' })).toBeVisible();
  const card = requestCard(admin, check);
  await expect(card).toContainText('Both tubes carry a decal now.');
  await expect(card).toContainText('Rev 1 → Rev 2');
  await card.getByRole('link', { name: 'Review changes' }).click();

  await expect(admin).toHaveURL(new RegExp(`/compare/${check.id}\\?from=1&to=draft`));
  await expect(admin.getByLabel('Older version')).toHaveValue('1');
  await expect(admin.getByLabel('Newer version')).toHaveValue('draft');
  await expect(admin.getByText('1 row changed', { exact: true })).toBeVisible();
  // Only what changed, the old words struck out on the left and the new ones on the right.
  const row = (change: string, side: 'before' | 'after') =>
    admin.locator(`[data-compare-row="${change}"][data-side="${side}"]`);
  await expect(row('changed', 'before')).toHaveCount(1);
  await expect(row('changed', 'before').locator('del').first()).toContainText('and verify');
  await expect(row('changed', 'after').locator('ins').first()).toContainText('the');
  await expect(row('same', 'after')).toHaveCount(0);
  await admin.getByLabel('Show what did not change').check();
  await expect(row('same', 'after')).toHaveCount(1);

  // Publish, from where the changes are shown: the contributor's note is the change note.
  await admin.getByRole('button', { name: 'Publish', exact: true }).click();
  const publish = admin.getByRole('dialog', { name: 'Publish revision 2' });
  await expect(publish.getByRole('textbox')).toHaveValue('Both tubes carry a decal now.');
  await publish.getByRole('button', { name: 'Publish revision 2' }).click();
  await expect(
    admin.getByRole('status').filter({ hasText: 'Published revision 2.' }),
  ).toBeVisible();
  await expect(admin.getByLabel('Newer version')).toHaveValue('2');
  await expect(admin.getByText('Published Rev 2')).toBeVisible();
  // Answered: nothing waits any more.
  await admin.goto('/publish-requests');
  await expect(admin.getByRole('heading', { level: 1, name: 'Publish requests' })).toBeVisible();
  await expect(requestCard(admin, check)).toHaveCount(0);
  await office.close();

  // The contributor's editor: published, and the history says who asked.
  await page.reload();
  await expect(page.getByText('Published Rev 2')).toBeVisible();
  await expect(page.getByText('Waiting for sign-off')).toHaveCount(0);
  const history = page.getByRole('region', { name: 'Revision history' });
  await expect(history).toContainText('Requested by');
  await expect(history).toContainText('Both tubes carry a decal now.');
});

test('an admin sends a request back; the contributor sees why and asks again', async ({
  page,
  context,
  browser,
  machine,
}) => {
  test.setTimeout(120_000);
  const { check } = machine;
  await signIn(context, CONTRIBUTOR, ['contributor']);
  await page.goto('/machines');
  await rewordFirstRow(page, check, 'Check the decals.');
  await requestPublish(page, check, 'Shorter wording');

  // The admin, on the draft itself: the request across the page, and Send back needs a reason.
  const office = await browser.newContext();
  await signIn(office, ADMIN, ['admin']);
  const admin = await office.newPage();
  await admin.goto(editorUrl(machine));
  const banner = admin
    .getByRole('status')
    .filter({ hasText: 'asks to publish this as revision 2' });
  await expect(banner).toContainText('Shorter wording');
  await banner.getByRole('button', { name: 'Send back' }).click();
  const dialog = admin.getByRole('dialog', { name: 'Send back' });
  await dialog.getByRole('button', { name: 'Send back' }).click();
  await expect(dialog.getByText('Say what needs to change.')).toBeVisible();
  await dialog.getByLabel('What needs to change').fill('Say which decals: the safety decals.');
  await dialog.getByRole('button', { name: 'Send back' }).click();
  await expect(admin.getByRole('status').filter({ hasText: 'Sent back by' })).toBeVisible();
  await expect(admin.getByText('Published Rev 1')).toBeVisible();
  await office.close();

  // The contributor: one waits for them in the sidebar, with the admin's words on the list…
  await page.reload();
  await mainNav(page)
    .getByRole('link', { name: /Publish requests\s*\d+ waiting/ })
    .click();
  const card = requestCard(page, check);
  await expect(card).toContainText('Sent back');
  await expect(card).toContainText('Say which decals: the safety decals.');
  await card.getByRole('link', { name: 'Open the draft' }).click();

  // …and on the draft, where it is changed and asked for again.
  await expect(page).toHaveURL(new RegExp(`${editorUrl(machine)}$`));
  await expect(page.getByRole('status').filter({ hasText: 'Sent back by' })).toContainText(
    'Say which decals: the safety decals.',
  );
  await page.getByLabel('Row 1.a what to check').fill('Check the safety decals.');
  await page.getByRole('button', { name: 'Request publish' }).click();
  const ask = page.getByRole('dialog', { name: 'Request publish of revision 2' });
  await ask.getByRole('button', { name: 'Send for sign-off' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Waiting for sign-off.' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Sent back by' })).toHaveCount(0);

  // Withdrawn again: nothing waits, the draft is as it was written.
  await page.getByRole('button', { name: 'Withdraw request' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Waiting for sign-off.' })).toHaveCount(
    0,
  );
  await expect(page.getByRole('button', { name: 'Request publish' })).toBeEnabled();
  await expect(page.getByLabel('Row 1.a what to check')).toHaveValue('Check the safety decals.');
});

test('Compare sets two revisions, or the draft, side by side', async ({
  page,
  context,
  machine,
}) => {
  const { check } = machine;
  // Revision 2: the second row reworded, a third added. Then a draft that takes the first away.
  const [first, second] = check.sections[0]!.items;
  const added = { id: newId(), text: 'Emergency stop reachable from the operator side.' };
  const two = await publishRevision({ ...check, revision: 2 }, 2, [
    {
      ...check.sections[0]!,
      items: [
        first!,
        { ...second!, text: 'Warning signs inside both electrical cabinets.' },
        added,
      ],
    },
  ]);
  await signIn(context, CONTRIBUTOR, ['contributor']);
  await page.goto('/machines');
  const loaded = await page.request.get(`/api/templates/${check.id}`);
  const saved = await page.request.put(`/api/templates/${check.id}`, {
    headers: { 'If-Match': loaded.headers().etag! },
    data: {
      name: two.name,
      modelCode: two.modelCode,
      quality: two.quality,
      sections: [{ ...two.sections[0]!, items: two.sections[0]!.items.slice(1) }],
    },
  });
  expect(saved.status()).toBe(200);

  // From the menu: pick the document; the draft is beside the latest revision.
  await mainNav(page).getByRole('link', { name: 'Compare' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Compare' })).toBeVisible();
  await expect(page.getByText('Choose a document to compare')).toBeVisible();
  await page.getByLabel('Document').selectOption(check.id);
  await expect(page).toHaveURL(new RegExp(`/compare/${check.id}$`));
  await expect(page.getByLabel('Older version')).toHaveValue('2');
  await expect(page.getByLabel('Newer version')).toHaveValue('draft');
  await expect(page.getByText('1 row removed', { exact: true })).toBeVisible();
  await expect(page.locator('[data-compare-row="removed"]')).toContainText('safety decals');
  // A contributor reads it; publishing is the admin's.
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);

  // Two published revisions.
  await page.getByLabel('Newer version').selectOption('2');
  await expect(page).toHaveURL(/to=2$/);
  await page.getByLabel('Older version').selectOption('1');
  await expect(page).toHaveURL(/from=1&to=2$/);
  await expect(page.getByText('1 row changed · 1 row added', { exact: true })).toBeVisible();
  await expect(page.locator('[data-compare-row="changed"][data-side="after"] ins')).toContainText([
    'both',
    'cabinets',
  ]);
  await expect(page.locator('[data-compare-row="added"]')).toContainText('Emergency stop');
  // The same version twice: nothing differs.
  await page.getByLabel('Older version').selectOption('2');
  await expect(page.getByText('No differences')).toBeVisible();

  // From the editor's history, too.
  await page.goto(editorUrl(machine));
  await page
    .getByRole('region', { name: 'Revision history' })
    .getByRole('link', { name: 'Compare' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/compare/${check.id}`));

  // Not an inspector's page, nor their API.
  await context.clearCookies();
  await signIn(context, INSPECTOR, ['inspector']);
  await page.goto(`/compare/${check.id}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Contributors and admins only' }),
  ).toBeVisible();
  await expect(mainNav(page).getByRole('link', { name: /Compare|Publish requests/ })).toHaveCount(
    0,
  );
  expect((await page.request.get('/api/publish-requests')).status()).toBe(403);
  expect((await page.request.get(`/api/templates/${check.id}`)).status()).toBe(403);
});
