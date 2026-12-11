import { readFile } from 'node:fs/promises';
import {
  checklistIds,
  CONFLICT_MESSAGE,
  MachineModelSchema,
  templateExport,
  TemplateDetailSchema,
  TemplateExportSchema,
  TemplateListSchema,
  type Template,
} from '@modig/shared';
import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test';
import { signIn } from './support/auth';
import {
  createMachineTemplate,
  createTemplate,
  deleteInspection,
  deleteTemplate,
  storedFinalInspections,
} from './support/storage';

const ADMIN = 'anna.andersson@modig.se';

/**
 * Each test gets its own throwaway templates (written straight into the local Azurite and deleted
 * afterwards), so the tests can run in parallel and never depend on the seeded RigiMill MG, which
 * a developer may have edited locally. Each is a final inspection under a machine template of
 * its own with the same name (its `parentId`): `template` is a draft never published; `published`
 * has revision 1 with the same content.
 */
const test = base.extend<{ template: Template; published: Template }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixtures take an object pattern first
  template: async ({}, use, testInfo) => {
    const template = await createTemplate(`E2E – ${testInfo.title}`);
    await use(template);
    await deleteTemplate(template);
  },
  // eslint-disable-next-line no-empty-pattern -- as above
  published: async ({}, use, testInfo) => {
    const template = await createTemplate(`E2E published – ${testInfo.title}`, true);
    await use(template);
    await deleteTemplate(template);
  },
});

/** The draft as the API has saved it, read with the page's sign-in through the SWA CLI. */
async function savedDraft(request: APIRequestContext, id: string): Promise<Template> {
  const response = await request.get(`/api/templates/${id}`);
  expect(response.status()).toBe(200);
  return TemplateDetailSchema.parse(await response.json()).draft;
}

const rowIds = (template: Template) =>
  template.sections.map((section) => section.items.map((item) => item.id));
const rowTexts = (template: Template) =>
  template.sections.map((section) => section.items.map((item) => item.text));
const sectionIds = (template: Template) => template.sections.map((section) => section.id);
const rowText = (page: Page, itemId: string) => page.locator(`[data-item-text="${itemId}"]`);
/** "Saved", "Unsaved changes", "Saving…", "Not saved — Reload" or "Couldn’t save — Retry". */
const saveStatus = (page: Page) => page.locator('main header [role="status"]');
/** The same on a machine template's landing page, which has no document header. */
const overviewStatus = (page: Page) =>
  page
    .getByRole('main')
    .getByRole('status')
    .filter({ hasText: /Saved|Unsaved changes|Saving|save/ });
/** The "Templates" link above a page: "← Templates", or first in the breadcrumbs. */
const backLink = (page: Page) => page.getByRole('main').getByRole('link', { name: 'Templates' });
/** A machine template's tabs: Overview, Assembly, Quality checks, Final inspections. */
const tabs = (page: Page) =>
  page.getByRole('navigation', { name: 'Machine template', exact: true });
/** A final inspection is called after its own name. */
const finalTitle = (template: Template) => `Final inspection – ${template.name}`;
/** Where a final inspection is: under its machine template, on its Final inspections tab. */
const finalHref = (template: Template) =>
  `/templates/${template.parentId}/final-inspections/${template.id}`;
const finalUrl = (template: Template) => new RegExp(`${finalHref(template)}$`);
const finalTabUrl = (template: Template) =>
  new RegExp(`/templates/${template.parentId}/final-inspections$`);
const overviewUrl = (template: Template) => new RegExp(`/templates/${template.parentId}/overview$`);

/** The final inspection's own page: its title, its front page and revisions, its checklist. */
async function openEditor(page: Page, template: Template): Promise<void> {
  await page.goto(finalHref(template));
  await expect(page.getByRole('heading', { level: 1, name: finalTitle(template) })).toBeVisible();
}

/** The landing page of a final inspection's machine template: its name, model and picture. */
async function openOverview(page: Page, template: Template): Promise<void> {
  await page.goto(`/templates/${template.parentId}/overview`);
  await expect(page.getByLabel('Template name')).toHaveValue(template.name);
}

/** Types at the end of a row's text. */
async function appendToRow(page: Page, itemId: string, text: string): Promise<void> {
  await rowText(page, itemId).click();
  await page.keyboard.press('End');
  await page.keyboard.type(text);
}

/** A held key: keydowns at the auto-repeat rate, all but the first with `repeat` set. */
async function holdBackspace(page: Page, keydowns: number): Promise<void> {
  for (let i = 0; i < keydowns; i++) {
    await page.keyboard.down('Backspace');
    await page.waitForTimeout(30);
  }
  await page.keyboard.up('Backspace');
}

/** A 2000 × 1500 PNG drawn in the page. */
async function photo(page: Page) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2000;
    canvas.height = 1500;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#0b7db3';
    context.fillRect(0, 0, 2000, 1500);
    context.fillStyle = '#ffffff';
    context.fillRect(500, 500, 1000, 500);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  return { name: 'machine.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') };
}

test.describe('an admin', () => {
  test.beforeEach(({ context }) => signIn(context, ADMIN, ['admin']));

  test('sees the templates in the list, each with what it holds, and opens one', async ({
    page,
    published,
  }) => {
    await page.goto('/templates');
    const row = page.getByRole('row', { name: published.name });
    // E2E is not in the settings, so the model column shows the code itself. Then what is kept
    // under the template: no instructions, no quality checks, and one final inspection, by name.
    await expect(row.getByRole('cell')).toHaveText([
      published.name,
      'E2E',
      'None',
      'None',
      `1${published.name}`,
      /./,
    ]);
    await expect(page.getByRole('button', { name: 'New template' })).toBeVisible();

    // It opens on the machine template's landing page: its name, model and picture, and what
    // is kept under it. Nothing there is published, so there is nothing to publish.
    await row.getByRole('link', { name: published.name }).click();
    await expect(page).toHaveURL(overviewUrl(published));
    await expect(page.getByLabel('Template name')).toHaveValue(published.name);
    await expect(
      page.getByRole('navigation', { name: 'What this machine template holds' }).getByRole('link'),
    ).toHaveText([
      /Assembly/,
      /Quality checks/,
      /Final inspections.*1 final inspection · 1 published/,
    ]);
    await expect(page.locator('[data-item-text]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);
    await expect(page.getByText(/Draft · Rev|Published Rev/)).toHaveCount(0);

    // The Final inspections tab is laid out as the other two: each document a row of a list.
    await tabs(page).getByRole('link', { name: 'Final inspections' }).click();
    await expect(page).toHaveURL(finalTabUrl(published));
    const listed = page.getByRole('listitem').filter({
      has: page.getByRole('link', { name: finalTitle(published) }),
    });
    await expect(listed).toContainText('Rev 1');
    await expect(listed.getByRole('list', { name: 'Sections' }).getByRole('listitem')).toHaveText(
      published.sections.map((section, index) => new RegExp(`${index + 1}.*${section.title}`)),
    );
    await expect(page.locator('[data-item-text]')).toHaveCount(0);

    // The row opens the final inspection itself, with its own Publish and revisions.
    await listed.getByRole('link', { name: finalTitle(published) }).click();
    await expect(page).toHaveURL(finalUrl(published));
    await expect(
      page.getByRole('heading', { level: 1, name: finalTitle(published) }),
    ).toBeVisible();
    await expect(page.locator('[data-item-text]')).toHaveCount(6);
    await expect(page.getByText('Published Rev 1')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeDisabled();
    // Its breadcrumbs lead back to the tab.
    await page.getByRole('main').getByRole('link', { name: 'Final inspections' }).click();
    await expect(page).toHaveURL(finalTabUrl(published));
  });

  test('addresses from when a template and its final inspection were one still lead there', async ({
    page,
    published,
  }) => {
    // The final inspection kept the id: its old address opens it under its machine template.
    await page.goto(`/templates/${published.id}`);
    await expect(page).toHaveURL(finalUrl(published));
    await expect(
      page.getByRole('heading', { level: 1, name: finalTitle(published) }),
    ).toBeVisible();
    // The tabs it had are its machine template's.
    await page.goto(`/templates/${published.id}/overview`);
    await expect(page).toHaveURL(overviewUrl(published));
    await expect(page.getByLabel('Template name')).toHaveValue(published.name);
    await page.goto(`/templates/${published.id}/final-inspection`);
    await expect(page).toHaveURL(finalTabUrl(published));
    await page.goto(`/templates/${published.id}/quality-checks`);
    await expect(page).toHaveURL(new RegExp(`/templates/${published.parentId}/quality-checks$`));
    await page.goto(`/templates/${published.id}/revisions/1`);
    await expect(page).toHaveURL(new RegExp(`${finalHref(published)}/revisions/1$`));
    await expect(page.getByRole('heading', { level: 2, name: 'Loading area' })).toBeVisible();
  });

  test('renaming a template is saved at once; a final inspection has a name of its own, which is published', async ({
    page,
    published,
  }) => {
    await openOverview(page, published);
    await page.getByLabel('Template name').fill('E2E Mill-Ex2');
    await expect(overviewStatus(page)).toHaveText('Saved');
    expect((await savedDraft(page.request, published.parentId!)).name).toBe('E2E Mill-Ex2');

    // The final inspection under it keeps its own name, and has nothing new to publish.
    await page.goto(finalHref(published));
    await expect(
      page.getByRole('heading', { level: 1, name: finalTitle(published) }),
    ).toBeVisible();
    await expect(page.getByText('Unpublished changes')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeDisabled();
    // Its front page shows the machine template's model and picture read-only, with the way to
    // where they are changed.
    await page.getByRole('main').getByRole('link', { name: 'Change them on Overview' }).click();
    await expect(page).toHaveURL(overviewUrl(published));

    // Its own name is edited on its front page, and is part of what is published.
    await page.goto(finalHref(published));
    await page.getByLabel('Name', { exact: true }).fill('Start-up');
    await expect(page.getByText('It is called “Final inspection – Start-up”.')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Final inspection – Start-up' }),
    ).toBeVisible();
    await expect(saveStatus(page)).toHaveText('Saved');
    await expect(page.getByText('Unpublished changes')).toBeVisible();
    expect((await savedDraft(page.request, published.id)).name).toBe('Start-up');
    // The machine template was not renamed with it.
    expect((await savedDraft(page.request, published.parentId!)).name).toBe('E2E Mill-Ex2');

    // Until it is published, a new inspection is made under the published name.
    const created = await page.request.post('/api/inspections', {
      data: {
        templateId: published.id,
        front: {
          machineName: 'Mill-Ex2 – renamed',
          serialNumber: 'ME-2026-001',
          participants: [],
          location: 'Kalmar, Sweden',
          date: '2026-12-03',
        },
      },
    });
    expect(created.status()).toBe(201);
    const inspection = (await created.json()) as {
      id: string;
      templateRevision: number;
      templateSnapshot: { name: string };
    };
    try {
      expect(inspection.templateRevision).toBe(1);
      expect(inspection.templateSnapshot.name).toBe(finalTitle(published));
    } finally {
      await deleteInspection(inspection.id);
    }
  });

  test('an edited row is autosaved and still there after a reload', async ({ page, template }) => {
    const row = template.sections[0]!.items[0]!;
    const edited = `${row.text} (checked twice)`;
    await openEditor(page, template);
    await expect(saveStatus(page)).toHaveText('Saved');

    await appendToRow(page, row.id, ' (checked twice)');
    await expect(saveStatus(page)).toHaveText('Unsaved changes');
    await expect(saveStatus(page)).toHaveText('Saved');
    expect((await savedDraft(page.request, template.id)).sections[0]!.items[0]!.text).toBe(edited);

    await page.reload();
    await expect(rowText(page, row.id)).toHaveValue(edited);
  });

  test('Enter adds a row below, Backspace on an empty row removes it', async ({
    page,
    template,
  }) => {
    const [a, b, c] = template.sections[0]!.items;
    await openEditor(page, template);

    await rowText(page, a!.id).click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    const added = page.getByRole('textbox', { name: 'Row 1.b text' });
    await expect(added).toBeFocused();
    await expect(page.getByRole('textbox', { name: 'Row 1.c text' })).toHaveValue(b!.text);
    await page.keyboard.type('Hydraulic hoses - No leaks');
    // The new row is saved between 1.a and the old 1.b, which keeps its id.
    await expect
      .poll(async () => (await savedDraft(page.request, template.id)).sections[0]!.items)
      .toEqual([a, { id: expect.any(String), text: 'Hydraulic hoses - No leaks' }, b, c]);

    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.press('Backspace');
    // Empty now: the next Backspace removes the row and goes back to the end of 1.a.
    await page.keyboard.press('Backspace');
    await expect(page.getByRole('textbox', { name: 'Row 1.b text' })).toHaveValue(b!.text);
    await expect(rowText(page, a!.id)).toBeFocused();
    await expect
      .poll(async () => rowIds(await savedDraft(page.request, template.id)))
      .toEqual(rowIds(template));
    await expect(saveStatus(page)).toHaveText('Saved');
  });

  test('holding Backspace empties a row, but never deletes it or the rows above', async ({
    page,
    template,
  }) => {
    const [a, b, c] = template.sections[0]!.items;
    await openEditor(page, template);

    // Held past the point where 1.c is empty: it stays, empty and focused.
    await appendToRow(page, c!.id, '');
    await holdBackspace(page, c!.text.length + 6);
    await expect(rowText(page, c!.id)).toHaveValue('');
    await expect(rowText(page, c!.id)).toBeFocused();

    // A fresh press on the empty row deletes it; the repeats of that press leave 1.b alone.
    await holdBackspace(page, 8);
    await expect(rowText(page, c!.id)).toHaveCount(0);
    await expect(rowText(page, b!.id)).toBeFocused();
    await expect(rowText(page, b!.id)).toHaveValue(b!.text);
    await expect
      .poll(async () => rowTexts(await savedDraft(page.request, template.id))[0])
      .toEqual([a!.text, b!.text]);
  });

  test('a deleted row can be put back with Undo, keeping its id', async ({ page, template }) => {
    const [, b] = template.sections[0]!.items;
    await openEditor(page, template);

    await page.locator(`#row-${b!.id}`).hover();
    await page.getByRole('button', { name: 'Delete row 1.b' }).click();
    await expect(rowText(page, b!.id)).toHaveCount(0);
    const undo = page.getByRole('status').filter({ hasText: 'Row 1.b deleted.' });
    await expect(undo).toBeVisible();
    await expect
      .poll(async () => (await savedDraft(page.request, template.id)).sections[0]!.items.length)
      .toBe(2);

    await undo.getByRole('button', { name: 'Undo' }).click();
    await expect(rowText(page, b!.id)).toBeFocused();
    await expect(rowText(page, b!.id)).toHaveValue(b!.text);
    await expect(undo).toBeHidden();
    await expect
      .poll(async () => rowIds(await savedDraft(page.request, template.id)))
      .toEqual(rowIds(template));
  });

  test('every change can be undone and redone, step by step', async ({ page, template }) => {
    const [a, b] = template.sections[0]!.items;
    const history = page.getByRole('group', { name: 'History' });
    const undoButton = history.getByRole('button', { name: 'Undo' });
    const redoButton = history.getByRole('button', { name: 'Redo' });
    await openEditor(page, template);
    await expect(undoButton).toHaveAttribute('aria-disabled', 'true');
    await expect(redoButton).toHaveAttribute('aria-disabled', 'true');

    // Two steps: typing on in row 1.a (one step, however many letters), then deleting row 1.b.
    await appendToRow(page, a!.id, ' and the bolts');
    await page.locator(`#row-${b!.id}`).hover();
    await page.getByRole('button', { name: 'Delete row 1.b' }).click();
    await expect(rowText(page, b!.id)).toHaveCount(0);
    const deleted = page.getByRole('status').filter({ hasText: 'Row 1.b deleted.' });
    await expect(deleted).toBeVisible();

    // Ctrl+Z puts the row back (and the bar, with nothing left to put back, goes), then takes
    // back the typing, all of it.
    await page.keyboard.press('Control+Z');
    await expect(rowText(page, b!.id)).toHaveValue(b!.text);
    await expect(deleted).toBeHidden();
    await expect(rowText(page, a!.id)).toHaveValue(`${a!.text} and the bolts`);
    await page.keyboard.press('Control+Z');
    await expect(rowText(page, a!.id)).toHaveValue(a!.text);
    await expect(undoButton).toHaveAttribute('aria-disabled', 'true');
    await expect
      .poll(async () => rowTexts(await savedDraft(page.request, template.id)))
      .toEqual(rowTexts(template));

    // Redo, by its button and by Ctrl+Y, does both again.
    await redoButton.click();
    await expect(rowText(page, a!.id)).toHaveValue(`${a!.text} and the bolts`);
    await page.keyboard.press('Control+Y');
    await expect(rowText(page, b!.id)).toHaveCount(0);
    await expect(redoButton).toHaveAttribute('aria-disabled', 'true');
    await expect
      .poll(async () => rowTexts(await savedDraft(page.request, template.id))[0])
      .toEqual([
        `${a!.text} and the bolts`,
        ...template.sections[0]!.items.slice(2).map((item) => item.text),
      ]);

    // The Undo button takes the delete back too.
    await undoButton.click();
    await expect(rowText(page, b!.id)).toHaveValue(b!.text);
  });

  test('a long unbroken word wraps inside its row instead of widening the page', async ({
    page,
    template,
  }) => {
    await page.setViewportSize({ width: 834, height: 1112 });
    await openEditor(page, template);
    const row = rowText(page, template.sections[0]!.items[0]!.id);
    await row.fill(`Spindle - Part ${'X'.repeat(150)}`);
    const [scrollWidth, clientWidth] = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.clientWidth,
    ]);
    expect(scrollWidth).toBe(clientWidth);
    // It grew to several lines instead.
    expect(await row.evaluate((field) => field.scrollHeight)).toBeGreaterThan(60);
  });

  test('a row dragged into another section moves there with its id', async ({ page, template }) => {
    const [one, two] = template.sections;
    const [a1, b1, moved] = one!.items;
    const [a2, b2, c2] = two!.items;
    // Both sections in view, and the pointer far from the edges, where dnd-kit scrolls the page.
    await page.setViewportSize({ width: 1280, height: 1200 });
    await openEditor(page, template);
    await page.locator(`#section-${one!.id}`).evaluate((section) => section.scrollIntoView());

    // Grab 1.c by its handle (shown on hover) and let go below 2.c, over section 2's "Add row":
    // the row ends up last there. That spot stays put while the rows move: section 1 gives up a
    // row and section 2 takes one above it.
    await page.locator(`#row-${moved!.id}`).hover();
    const handle = await page.getByRole('button', { name: 'Move row 1.c' }).boundingBox();
    const end = await page.getByRole('button', { name: 'Add row to section 2' }).boundingBox();
    const x = handle!.x + handle!.width / 2;
    const y = handle!.y + handle!.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 10, { steps: 2 });
    await page.mouse.move(x, end!.y + end!.height / 2, { steps: 20 });
    // The faded placeholder shows where the row will land.
    const placeholder = page.locator(`#section-${two!.id} #row-${moved!.id}`);
    const last = page.locator(`#row-${c2!.id}`);
    await expect
      .poll(async () => {
        const [shown, lastRow] = [await placeholder.boundingBox(), await last.boundingBox()];
        return shown !== null && lastRow !== null && shown.y > lastRow.y;
      })
      .toBe(true);
    await page.mouse.up();

    await expect(
      page.locator(`#section-${two!.id} [data-item-text="${moved!.id}"]`),
    ).toHaveAttribute('aria-label', 'Row 2.d text');
    await expect
      .poll(async () => rowIds(await savedDraft(page.request, template.id)))
      .toEqual([
        [a1!.id, b1!.id],
        [a2!.id, b2!.id, c2!.id, moved!.id],
      ]);
  });

  test('section menu: move, delete asks first when it has rows, an empty one goes at once', async ({
    page,
    template,
  }) => {
    const [one, two] = template.sections;
    await openEditor(page, template);

    await page.getByRole('button', { name: 'Section 1 actions' }).click();
    await page.getByRole('menuitem', { name: 'Move down' }).click();
    await expect(page.getByRole('textbox', { name: 'Section 1 title' })).toHaveValue(two!.title);
    await expect(page.locator(`[data-section-menu="${one!.id}"]`)).toBeFocused();
    await expect
      .poll(async () => sectionIds(await savedDraft(page.request, template.id)))
      .toEqual([two!.id, one!.id]);

    // A section with rows asks first; Cancel keeps it.
    await page.getByRole('button', { name: 'Section 1 actions' }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    const confirm = page.getByRole('dialog', { name: 'Delete section 1?' });
    await expect(confirm).toContainText(`“${two!.title}” and its 3 rows`);
    await confirm.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirm).toBeHidden();
    await expect(page.locator(`#section-${two!.id}`)).toBeVisible();
    await expect(page.locator(`[data-section-menu="${two!.id}"]`)).toBeFocused();

    await page.getByRole('button', { name: 'Section 1 actions' }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await confirm.getByRole('button', { name: 'Delete section' }).click();
    await expect(page.locator(`#section-${two!.id}`)).toHaveCount(0);
    await expect
      .poll(async () => sectionIds(await savedDraft(page.request, template.id)))
      .toEqual([one!.id]);

    // An empty section goes without asking.
    await page.getByRole('button', { name: 'Add section' }).click();
    await page.getByRole('button', { name: 'Section 2 actions' }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Section 2 title' })).toHaveCount(0);
    await expect(saveStatus(page)).toHaveText('Saved');
    expect(sectionIds(await savedDraft(page.request, template.id))).toEqual([one!.id]);
  });

  test('following a link saves first; closing the tab with unsaved changes warns', async ({
    page,
    template,
  }) => {
    const row = template.sections[0]!.items[0]!;
    await openEditor(page, template);
    await appendToRow(page, row.id, ' [left at once]');
    await expect(saveStatus(page)).toHaveText('Unsaved changes');
    // Before the 1 s debounce has run out.
    await backLink(page).click();
    await page.waitForURL(/\/templates$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect((await savedDraft(page.request, template.id)).sections[0]!.items[0]!.text).toBe(
      `${row.text} [left at once]`,
    );

    await openEditor(page, template);
    await appendToRow(page, row.id, '!');
    await expect(saveStatus(page)).toHaveText('Unsaved changes');
    const warning = page.waitForEvent('dialog');
    await page.close({ runBeforeUnload: true });
    const shown = await warning;
    expect(shown.type()).toBe('beforeunload');
    await shown.dismiss();
  });

  test('publishing freezes the draft as a revision with a change note', async ({
    page,
    template,
  }) => {
    const row = template.sections[0]!.items[0]!;
    await openEditor(page, template);
    await expect(page.getByText('Not published', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Publish revision 1' });
    await dialog.getByLabel('Change note (optional)').fill('First release for the new line');
    await dialog.getByRole('button', { name: 'Publish revision 1' }).click();

    // Publish is disabled now (nothing new): the notice takes the keyboard focus.
    const notice = page.getByRole('status').filter({ hasText: 'Published revision 1.' });
    await expect(notice).toBeVisible();
    await expect(page.locator(':focus')).toContainText('Published revision 1.');
    const history = page.getByRole('region', { name: 'Revision history' });
    await expect(history.getByRole('listitem')).toHaveCount(1);
    await expect(history.getByRole('listitem')).toContainText([
      /Rev 1.*Latest.*anna\.andersson@modig\.se.*First release for the new line/,
    ]);
    await expect(page.getByText('Published Rev 1')).toBeVisible();
    await expect(page.getByText('Draft · Rev 2')).toBeVisible();
    await notice.getByRole('button', { name: 'Dismiss' }).click();
    await expect(page.getByRole('heading', { level: 1, name: finalTitle(template) })).toBeFocused();

    // Later edits go into the draft; the published revision stays as it was.
    await appendToRow(page, row.id, ' (changed)');
    await expect(page.getByText('Unpublished changes')).toBeVisible();
    await expect(saveStatus(page)).toHaveText('Saved');
    const revision = await page.request.get(`/api/templates/${template.id}/revisions/1`);
    expect((await revision.json()).sections[0].items[0].text).toBe(row.text);
  });

  test('a section without rows publishes; inspections show it and print its heading', async ({
    page,
    template,
  }) => {
    const [, arena] = template.sections;
    await openEditor(page, template);

    // A new section, kept empty: its rows' place says so and offers Add row.
    await page.getByRole('button', { name: 'Add section' }).click();
    await expect(page.getByRole('textbox', { name: 'Section 3 title' })).toBeFocused();
    await page.keyboard.type('Electrical cabinet');
    await expect(page.getByText('No rows yet.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add row to section 3' })).toHaveCount(1);

    // Moved up between the two others: sections are numbered by position, empty or not.
    await page.getByRole('button', { name: 'Section 3 actions' }).click();
    await page.getByRole('menuitem', { name: 'Move up' }).click();
    await expect(page.getByRole('textbox', { name: 'Section 2 title' })).toHaveValue(
      'Electrical cabinet',
    );
    await expect(page.getByRole('textbox', { name: 'Section 3 title' })).toHaveValue(arena!.title);
    await expect(page.getByRole('textbox', { name: 'Row 3.a text' })).toHaveValue(
      arena!.items[0]!.text,
    );
    await expect
      .poll(async () =>
        (await savedDraft(page.request, template.id)).sections.map((section) => [
          section.title,
          section.items.length,
        ]),
      )
      .toEqual([
        [template.sections[0]!.title, 3],
        ['Electrical cabinet', 0],
        [arena!.title, 3],
      ]);

    // An empty section is no problem when publishing.
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Publish revision 1' });
    await dialog.getByRole('button', { name: 'Publish revision 1' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Published revision 1.' }),
    ).toBeVisible();

    const created = await page.request.post('/api/inspections', {
      data: {
        templateId: template.id,
        front: {
          machineName: 'RigiMill MG – Empty section',
          serialNumber: 'SN-4711',
          participants: ['Anna Andersson'],
          location: 'Kalmar, Sweden',
          date: '2026-11-05',
        },
      },
    });
    expect(created.status()).toBe(201);
    const inspection = (await created.json()) as { id: string };
    try {
      await page.goto(`/inspections/${inspection.id}`);
      // The heading and a quiet line; nothing to set in it, and nothing counted.
      await expect(
        page.getByRole('heading', { level: 3, name: 'Section 2: Electrical cabinet' }),
      ).toBeVisible();
      await expect(page.getByText('No checkpoints in this section yet.')).toBeVisible();
      await expect(
        page.getByRole('button', { name: /Set remaining to OK in section/ }),
      ).toHaveCount(2);
      await expect(
        page.getByRole('button', { name: /Set remaining to OK in section 2/ }),
      ).toHaveCount(0);
      await expect(page.locator('main header').getByText(/rows filled/)).toHaveText(
        '0 / 6 rows filled · 0 NOK',
      );

      // The keyboard goes from 1.c straight on to 3.a.
      await expect(page.getByRole('button', { name: 'Continue at 1.a' })).toBeFocused();
      await page.keyboard.press('Enter');
      await page.keyboard.press('j');
      await page.keyboard.press('j');
      await expect(page.locator(`#row-${template.sections[0]!.items[2]!.id}`)).toBeFocused();
      await page.keyboard.press('j');
      await expect(page.locator(`#row-${arena!.items[0]!.id}`)).toBeFocused();

      // The blank checklist and the report alike print its heading over a line saying it has no
      // checkpoints; section 3 keeps its number.
      const printed = page.locator('table[data-section-ref="2"]');
      for (const mode of ['blank', 'report']) {
        await page.goto(`/inspections/${inspection.id}/print?mode=${mode}`);
        await expect(printed.locator('thead')).toContainText('Electrical cabinet');
        await expect(printed.locator('tbody')).toHaveText('No checkpoints in this section.');
        await expect(printed.locator('tbody tr[data-row-ref]')).toHaveCount(0);
        await expect(page.locator('table[data-section-ref="3"] tbody tr').first()).toHaveAttribute(
          'data-row-ref',
          '3.a',
        );
      }
    } finally {
      await deleteInspection(inspection.id);
    }
  });

  test('two admins on one draft: the outdated save is refused with a reload', async ({
    page,
    browser,
    baseURL,
    template,
  }) => {
    const [a, b] = template.sections[0]!.items;
    const bob = await browser.newContext({ baseURL });
    try {
      await signIn(bob, 'bob.berg@modig.se', ['admin']);
      const bobPage = await bob.newPage();
      await openEditor(page, template);
      await openEditor(bobPage, template);

      await appendToRow(page, a!.id, ' [Anna]');
      await expect(saveStatus(page)).toHaveText('Saved');
      // Bob still edits the draft as he loaded it.
      await appendToRow(bobPage, b!.id, ' [Bob]');
      const banner = bobPage.getByRole('alert').filter({ hasText: CONFLICT_MESSAGE });
      await expect(banner).toBeVisible();
      await expect(banner.getByRole('button', { name: 'Reload' })).toBeVisible();
      // Reload is next to the status too, in case the banner is scrolled out of view.
      await expect(saveStatus(bobPage)).toHaveText(/^Not saved —\s*Reload$/);
      await expect(bobPage.getByRole('button', { name: 'Publish', exact: true })).toBeDisabled();
      const saved = await savedDraft(page.request, template.id);
      expect(saved.sections[0]!.items.map((item) => item.text)).toEqual([
        `${a!.text} [Anna]`,
        b!.text,
        template.sections[0]!.items[2]!.text,
      ]);

      await saveStatus(bobPage).getByRole('button', { name: 'Reload' }).click();
      await bobPage
        .getByRole('dialog', { name: 'Discard your changes?' })
        .getByRole('button', { name: 'Discard and reload' })
        .click();
      await expect(rowText(bobPage, a!.id)).toHaveValue(`${a!.text} [Anna]`);
      await expect(rowText(bobPage, b!.id)).toHaveValue(b!.text);
      await expect(banner).toBeHidden();
      await expect(saveStatus(bobPage)).toHaveText('Saved');
    } finally {
      await bob.close();
    }
  });

  test('a save whose answer is lost is not mistaken for a conflict', async ({ page, template }) => {
    const row = template.sections[0]!.items[0]!;
    await openEditor(page, template);
    // The first save reaches the server and is stored, but its answer never arrives.
    let lost = false;
    await page.route(`**/api/templates/${template.id}`, async (route) => {
      if (route.request().method() !== 'PUT' || lost) return route.continue();
      lost = true;
      await route.fetch();
      await route.abort('connectionreset');
    });

    await appendToRow(page, row.id, ' EDIT-ONE');
    await expect(saveStatus(page)).toHaveText(/Couldn’t save/);
    await page.keyboard.type(' EDIT-TWO');
    // The retry (with the ETag from before) gets a 412, which turns out to be our own save.
    await expect(saveStatus(page)).toHaveText('Saved');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect((await savedDraft(page.request, template.id)).sections[0]!.items[0]!.text).toBe(
      `${row.text} EDIT-ONE EDIT-TWO`,
    );
  });

  test('a save after the session ended keeps the changes and saves once signed in again', async ({
    page,
    context,
    template,
  }) => {
    const row = template.sections[0]!.items[0]!;
    await openEditor(page, template);
    // Signed out in another tab, or the session ran out.
    await context.clearCookies();

    await appendToRow(page, row.id, ' [after sign-out]');
    const banner = page.getByRole('alert').filter({ hasText: 'You were signed out.' });
    await expect(banner).toBeVisible();
    await expect(banner.getByRole('link', { name: /Sign in/ })).toHaveAttribute('target', '_blank');
    await expect(saveStatus(page)).toHaveText(/Couldn’t save/);
    await expect(page).toHaveURL(finalUrl(template));

    await signIn(context, ADMIN, ['admin']);
    await saveStatus(page).getByRole('button', { name: 'Retry' }).click();
    await expect(saveStatus(page)).toHaveText('Saved');
    await expect(banner).toBeHidden();
    expect((await savedDraft(page.request, template.id)).sections[0]!.items[0]!.text).toBe(
      `${row.text} [after sign-out]`,
    );
  });

  test('a cover photo is resized, uploaded and shown', async ({ page, template }) => {
    await openOverview(page, template);
    // The browser scales the 2000 × 1500 photo to 1600 px on the long edge before uploading.
    await page.locator('input[type="file"]').setInputFiles(await photo(page));

    const cover = page.getByRole('img', { name: 'Cover photo' });
    await expect
      .poll(() => cover.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
      .toEqual([1600, 1200]);
    await expect(page.getByRole('button', { name: 'Replace' })).toBeVisible();
    await expect(overviewStatus(page)).toHaveText('Saved');
    // The picture is the machine template's; the final inspection under it shows the same one.
    const { coverImageId } = await savedDraft(page.request, template.parentId!);
    expect(coverImageId).toEqual(expect.any(String));
    expect((await savedDraft(page.request, template.id)).coverImageId).toBe(coverImageId);
  });

  test('leaving while a cover photo uploads waits for it and saves it', async ({
    page,
    template,
  }) => {
    await openOverview(page, template);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/devstoreaccount1/images/**', async (route) => {
      if (route.request().method() === 'PUT') await held;
      await route.continue();
    });

    await page.locator('input[type="file"]').setInputFiles(await photo(page));
    await expect(page.getByText('Uploading…')).toBeVisible();
    await backLink(page).click();
    // Still on the landing page while the photo is on its way.
    await page.waitForTimeout(1000);
    await expect(page).toHaveURL(overviewUrl(template));

    release();
    await page.waitForURL(/\/templates$/);
    // The picture is the machine template's; the final inspection under it shows the same one.
    const { coverImageId } = await savedDraft(page.request, template.parentId!);
    expect(coverImageId).toEqual(expect.any(String));
    expect((await savedDraft(page.request, template.id)).coverImageId).toBe(coverImageId);
  });

  test('the templates can be shown as cards, and stay that way', async ({ page, published }) => {
    await page.goto('/templates');
    const views = page.getByRole('group', { name: 'Show templates as' });
    await expect(views.getByRole('button', { name: 'List' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await views.getByRole('button', { name: 'Cards' }).click();
    await expect(views.getByRole('button', { name: 'Cards' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('main').getByRole('table')).toHaveCount(0);
    const link = page.getByRole('link', { name: published.name, exact: true });
    const card = page.getByRole('listitem').filter({ has: link });
    // E2E is not in the settings, so the code stands for the model's name.
    await expect(card).toContainText('E2E');
    // What it holds: no instructions, no quality checks, one final inspection.
    await expect(card).toContainText('No instructions');
    await expect(card).toContainText('No quality checks');
    await expect(card).toContainText('1 final inspection');

    // Remembered in this browser.
    await page.reload();
    await expect(views.getByRole('button', { name: 'Cards' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await link.click();
    await expect(page.getByLabel('Template name')).toHaveValue(published.name);
  });

  test('deleting a template asks first, keeps its inspections and goes back to the list', async ({
    page,
    published,
  }) => {
    const created = await page.request.post('/api/inspections', {
      data: {
        templateId: published.id,
        front: {
          machineName: 'RigiMill MG – Volvo Cars Skövde',
          serialNumber: 'RM-2026-061',
          participants: [],
          location: 'Kalmar, Sweden',
          date: '2026-11-04',
        },
      },
    });
    expect(created.status()).toBe(201);
    const inspectionId = ((await created.json()) as { id: string }).id;
    try {
      // The template is deleted from its Overview, with everything it holds.
      await openOverview(page, published);
      const menu = page.getByRole('button', { name: 'Template actions' });
      await menu.click();
      await page.getByRole('menuitem', { name: 'Delete template' }).click();
      const confirm = page.getByRole('dialog', { name: `Delete “${published.name}”?` });
      await expect(confirm).toContainText('The machine template will be deleted');
      await expect(confirm).toContainText(
        `Its final inspection “${finalTitle(published)}” is deleted too.`,
      );
      await expect(confirm).toContainText(
        'Machines and inspections already made from what it holds are kept',
      );
      // Cancel keeps it, and the focus goes back to the menu.
      await confirm.getByRole('button', { name: 'Cancel' }).click();
      await expect(confirm).toBeHidden();
      await expect(menu).toBeFocused();

      await menu.click();
      await page.getByRole('menuitem', { name: 'Delete template' }).click();
      await confirm.getByRole('button', { name: 'Delete template' }).click();
      await page.waitForURL(/\/templates$/);
      const status = page.getByRole('status').filter({ hasText: 'was deleted.' });
      await expect(status).toContainText(`“${published.name}” was deleted.`);
      await expect(status).toContainText('Its final inspection was deleted too.');
      await expect(page.getByRole('link', { name: published.name, exact: true })).toHaveCount(0);
      expect((await page.request.get(`/api/templates/${published.parentId}`)).status()).toBe(404);
      expect((await page.request.get(`/api/templates/${published.id}`)).status()).toBe(404);
      expect((await page.request.get(`/api/templates/${published.id}/revisions/1`)).status()).toBe(
        404,
      );
      // The inspection keeps its own copy of the checklist.
      expect((await page.request.get(`/api/inspections/${inspectionId}`)).status()).toBe(200);
    } finally {
      await deleteInspection(inspectionId);
    }
  });

  test('a machine template holds several final inspections, and each is deleted from its own menu', async ({
    page,
    published,
  }) => {
    const created = await page.request.post('/api/inspections', {
      data: {
        templateId: published.id,
        front: {
          machineName: 'RigiMill MG – Scania Södertälje',
          serialNumber: 'RM-2026-077',
          participants: [],
          location: 'Kalmar, Sweden',
          date: '2026-12-11',
        },
      },
    });
    expect(created.status()).toBe(201);
    const inspectionId = ((await created.json()) as { id: string }).id;
    try {
      await page.goto(`/templates/${published.parentId}/final-inspections`);
      const rows = page
        .getByRole('main')
        .getByRole('listitem')
        .filter({
          has: page.getByRole('link', { name: /^Final inspection – / }),
        });
      await expect(rows).toHaveCount(1);

      // Another one beside it: it needs a name of its own.
      await page.getByRole('button', { name: 'New final inspection' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'New final inspection' });
      await expect(dialog.getByLabel('Name')).toHaveValue('');
      await dialog.getByLabel('Name').fill(published.name);
      await expect(dialog).toContainText(
        'This machine template already has a final inspection with this name.',
      );
      await dialog.getByLabel('Name').fill('Start-up');
      await expect(dialog).toContainText('It is called “Final inspection – Start-up”.');
      await dialog.getByRole('button', { name: 'Create final inspection' }).click();
      // It opens in its editor, an empty draft under the same machine template.
      await page.waitForURL(
        new RegExp(`/templates/${published.parentId}/final-inspections/(?!${published.id})\\w+$`),
      );
      await expect(
        page.getByRole('heading', { level: 1, name: 'Final inspection – Start-up' }),
      ).toBeVisible();
      await expect(page.getByText('Draft · Rev 1')).toBeVisible();
      const stored = await storedFinalInspections(published.id);
      expect(stored.map((entry) => entry.name).sort()).toEqual([published.name, 'Start-up'].sort());
      const second = stored.find((entry) => entry.name === 'Start-up')!;
      expect(second).toMatchObject({ kind: 'final', parentId: published.parentId, sections: [] });

      // Both are on the tab, and the Overview and the list count them.
      await page.getByRole('main').getByRole('link', { name: 'Final inspections' }).click();
      await expect(rows).toHaveCount(2);
      await expect(rows.filter({ hasText: 'Final inspection – Start-up' })).toContainText(
        'Not published',
      );
      await tabs(page).getByRole('link', { name: 'Overview' }).click();
      await expect(
        page
          .getByRole('navigation', { name: 'What this machine template holds' })
          .getByRole('link', { name: 'Final inspections' }),
      ).toContainText('2 final inspections · 1 published');

      // A final inspection's own menu exports, compares and deletes it.
      await openEditor(page, published);
      const menu = page.getByRole('button', { name: 'Final inspection actions' });
      await menu.click();
      await expect(page.getByRole('menuitem')).toHaveText([
        'Export JSON',
        'Compare versions',
        'Delete final inspection',
      ]);
      await page.getByRole('menuitem', { name: 'Delete final inspection' }).click();
      const confirm = page.getByRole('dialog', { name: `Delete “${finalTitle(published)}”?` });
      await expect(confirm).toContainText('Its draft and its published revision will be deleted');
      await expect(confirm).toContainText(
        'Its machine template and the other documents under it stay.',
      );
      // Cancel keeps it, and the focus goes back to the menu.
      await confirm.getByRole('button', { name: 'Cancel' }).click();
      await expect(confirm).toBeHidden();
      await expect(menu).toBeFocused();

      await menu.click();
      await page.getByRole('menuitem', { name: 'Delete final inspection' }).click();
      await confirm.getByRole('button', { name: 'Delete final inspection' }).click();
      // Back on the tab, which says so; the other one and the machine template are still there.
      await page.waitForURL(finalTabUrl(published));
      await expect(
        page.getByRole('status').filter({ hasText: `“${finalTitle(published)}” was deleted.` }),
      ).toBeVisible();
      await expect(rows).toHaveCount(1);
      await expect(rows).toContainText('Final inspection – Start-up');
      expect((await page.request.get(`/api/templates/${published.id}`)).status()).toBe(404);
      expect((await page.request.get(`/api/templates/${published.id}/revisions/1`)).status()).toBe(
        404,
      );
      expect((await page.request.get(`/api/templates/${published.parentId}`)).status()).toBe(200);
      expect((await page.request.get(`/api/templates/${second.id}`)).status()).toBe(200);
      // The inspection made from it keeps its own copy of the checklist.
      expect((await page.request.get(`/api/inspections/${inspectionId}`)).status()).toBe(200);
    } finally {
      await deleteInspection(inspectionId);
    }
  });

  test('a new machine model gets a code from its name, checked against the settings', async ({
    page,
  }) => {
    const settings = (await (await page.request.get('/api/settings')).json()) as {
      machineModels: unknown;
    };
    const [existing] = MachineModelSchema.array().parse(settings.machineModels);
    await page.goto('/templates');
    await page.getByRole('button', { name: 'New template' }).click();
    const dialog = page.getByRole('dialog', { name: 'New template' });
    await dialog.getByLabel('Machine model').selectOption({ label: 'New machine model…' });
    await dialog.getByLabel('Model name').fill('Hydra Mill 9 – e2e');
    await expect(dialog.getByLabel('Model code')).toHaveValue('HM92');
    // A template is named after its model until it is renamed.
    await expect(dialog.getByLabel('Template name')).toHaveValue('Hydra Mill 9 – e2e');
    await expect(dialog.getByRole('button', { name: 'Create template' })).toBeEnabled();

    // A code the settings already have, whatever the case, is refused before anything is sent.
    await dialog.getByLabel('Model code').fill(existing!.code.toLowerCase());
    await expect(
      dialog.getByText(`${existing!.code} is already the code of ${existing!.name}.`),
    ).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Create template' })).toBeDisabled();
    // Closed without creating anything: the settings stay as they were.
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
  });

  // Both take the first machine model without a template: one after the other, never together.
  test.describe('for a machine model without a template', () => {
    test.describe.configure({ mode: 'serial' });

    test('a new template needs nothing; a final inspection is started on its tab, where Publish leads to what is missing', async ({
      page,
    }) => {
      await page.goto('/templates');
      await page.getByRole('button', { name: 'New template' }).click();
      const dialog = page.getByRole('dialog', { name: 'New template' });
      // One template per model: models that have one are not offered.
      const list = await page.request.get('/api/templates');
      // A model's machine template takes it; its assembly instructions don't.
      for (const { modelCode, kind } of TemplateListSchema.parse(await list.json())) {
        if (kind !== 'machine') continue;
        await expect(dialog.getByRole('option', { name: `(${modelCode})` })).toHaveCount(0);
      }
      // Delete what the test creates, even if a step after the click fails.
      const created = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/templates',
      );
      await dialog.getByRole('button', { name: 'Create template' }).click();
      let id: string | undefined;
      try {
        id = ((await (await created).json()) as { draft: { id: string } }).draft.id;
        // A new template opens on its landing page and is complete as it is: nothing to publish,
        // nothing said to be missing.
        await page.waitForURL(`**/templates/${id}/overview`);
        await expect(page.getByLabel('Template name')).not.toHaveValue('');
        await expect(overviewStatus(page)).toHaveText('Saved');
        await expect(page.getByRole('button', { name: 'Publish', exact: true })).toHaveCount(0);
        await expect(page.getByText(/Not published|Draft · Rev|problem/)).toHaveCount(0);
        await expect(
          page
            .getByRole('navigation', { name: 'What this machine template holds' })
            .getByRole('link', { name: 'Final inspections' }),
        ).toContainText('No final inspections yet');
        // In the list it is a template without a final inspection, not an unpublished one.
        const name = await page.getByLabel('Template name').inputValue();
        await backLink(page).click();
        await expect(page.getByRole('row', { name }).getByRole('cell').nth(4)).toHaveText('None');
        await page.getByRole('row', { name }).getByRole('link', { name }).click();

        // Its Final inspections tab says there is none yet and starts one, called after the
        // template unless another name is typed.
        await tabs(page).getByRole('link', { name: 'Final inspections' }).click();
        await expect(page.getByRole('heading', { name: 'No final inspections yet' })).toBeVisible();
        await page.getByRole('button', { name: 'New final inspection' }).first().click();
        const naming = page.getByRole('dialog', { name: 'New final inspection' });
        await expect(naming.getByLabel('Name')).toHaveValue(name);
        await naming.getByRole('button', { name: 'Create final inspection' }).click();
        const editor = new RegExp(`/templates/${id}/final-inspections/\\w+$`);
        await page.waitForURL(editor);
        await expect(
          page.getByRole('heading', { level: 1, name: `Final inspection – ${name}` }),
        ).toBeVisible();
        await expect(page.getByRole('heading', { name: 'No sections yet' })).toBeVisible();
        await expect(page.getByText('Draft · Rev 1')).toBeVisible();

        // Publishing the empty checklist names what is missing, and "Go to it" goes to it.
        await page.getByRole('button', { name: 'Publish', exact: true }).click();
        const missing = page.getByRole('dialog', { name: 'Fix one problem before publishing' });
        await missing.getByRole('button', { name: /Add at least one section\./ }).click();
        await expect(missing).toBeHidden();
        await expect(page.getByRole('button', { name: 'Add section' })).toBeFocused();
        await expect(page).toHaveURL(editor);

        await page.getByRole('button', { name: 'Add section' }).click();
        await page.keyboard.type('Doors and guards');
        await page.keyboard.press('Enter');
        await expect(page.getByRole('textbox', { name: 'Row 1.a text' })).toBeFocused();
        await page.keyboard.type('Front door - Interlock stops the spindle');
        await page.keyboard.press('Enter');

        await page.getByRole('button', { name: 'Publish', exact: true }).click();
        const problems = page.getByRole('dialog', { name: 'Fix one problem before publishing' });
        await problems.getByRole('button', { name: /Row 1\.b is empty\./ }).click();
        await expect(problems).toBeHidden();
        const empty = page.getByRole('textbox', { name: 'Row 1.b text' });
        await expect(empty).toBeFocused();
        await expect(empty).toHaveAttribute('aria-invalid', 'true');

        await page.keyboard.type('Rear door - Interlock stops the spindle');
        await expect(empty).not.toHaveAttribute('aria-invalid');
        await expect(saveStatus(page)).toHaveText('Saved');
      } finally {
        if (id) await deleteTemplate(id);
      }
    });

    test('Export JSON downloads the draft as shown; Import JSON makes a new draft of it', async ({
      page,
      template,
    }) => {
      const row = template.sections[0]!.items[0]!;
      await openEditor(page, template);
      // Not saved yet: the file has what the editor shows.
      await appendToRow(page, row.id, ' (exported)');
      const downloading = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Final inspection actions' }).click();
      await page.getByRole('menuitem', { name: 'Export JSON' }).click();
      const download = await downloading;
      expect(download.suggestedFilename()).toBe(`${template.name}.json`);
      const content = await readFile((await download.path())!, 'utf8');
      const file = TemplateExportSchema.parse(JSON.parse(content));
      expect(file.template).toMatchObject({ name: template.name, modelCode: 'E2E' });
      expect(file.template.sections[0]!.items[0]!.text).toBe(`${row.text} (exported)`);
      expect(checklistIds(file.template.sections)).toEqual(checklistIds(template.sections));

      await backLink(page).click();
      await page.waitForURL(/\/templates$/);
      const chooseFile = async (chosen: { name: string; buffer: Buffer }) => {
        const chooser = page.waitForEvent('filechooser');
        await page.getByRole('button', { name: 'Import JSON' }).click();
        await (await chooser).setFiles({ ...chosen, mimeType: 'application/json' });
      };

      // A file that is not a template is explained, and nothing is imported.
      await chooseFile({ name: 'notes.json', buffer: Buffer.from('{"notes":"Bring gloves"}') });
      await expect(page.getByRole('alert')).toContainText(
        '“notes.json” can’t be imported. This is not a template file.',
      );
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await chooseFile({ name: download.suggestedFilename(), buffer: Buffer.from(content) });
      const dialog = page.getByRole('dialog', { name: 'Import template' });
      await expect(dialog).toContainText(
        `From “${download.suggestedFilename()}”: 2 sections, 6 rows.`,
      );
      await expect(dialog.getByLabel('Template name')).toHaveValue(template.name);
      // E2E is not in the settings; the first model without a template takes it.
      await dialog.getByLabel('Machine model').selectOption({ index: 0 });
      await dialog.getByLabel('Template name').fill(`${template.name} (imported)`);
      const imported = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === '/api/templates/import',
      );
      await dialog.getByRole('button', { name: 'Import template' }).click();
      let id: string | undefined;
      try {
        const response = await imported;
        expect(response.status()).toBe(201);
        const body = (await response.json()) as {
          draft: { id: string };
          finalInspectionId: string;
        };
        id = body.draft.id;
        // An imported template opens on its landing page, as a new one.
        await page.waitForURL(`**/templates/${id}/overview`);
        await expect(page.getByLabel('Template name')).toHaveValue(`${template.name} (imported)`);
        // The file's checklist came with it as its first final inspection, a draft.
        await expect(
          page
            .getByRole('navigation', { name: 'What this machine template holds' })
            .getByRole('link', { name: 'Final inspections' }),
        ).toContainText('1 final inspection · 0 published');
        expect(await savedDraft(page.request, id)).toMatchObject({ kind: 'machine', sections: [] });

        const draft = await savedDraft(page.request, body.finalInspectionId);
        expect(draft).toMatchObject({
          kind: 'final',
          parentId: id,
          name: `${template.name} (imported)`,
        });
        expect(draft.sections.map((section) => section.items.map((item) => item.text))).toEqual(
          file.template.sections.map((section) => section.items.map((item) => item.text)),
        );
        // The original still uses its ids, so the copy's sections and rows got new ones.
        const ids = new Set(checklistIds(template.sections));
        expect(checklistIds(draft.sections).filter((itemId) => ids.has(itemId))).toEqual([]);
      } finally {
        if (id) await deleteTemplate(id);
      }
    });

    test('Import JSON on the Final inspections tab adds a file as another final inspection', async ({
      page,
      template,
    }) => {
      // A machine template with nothing under it, and a file from another template.
      const machine = await createMachineTemplate(`${template.name} (machine)`);
      const content = JSON.stringify(
        templateExport(template, 'Somewhere else', new Date().toISOString()),
      );
      const chooseFile = async (chosen: { name: string; buffer: Buffer }) => {
        const chooser = page.waitForEvent('filechooser');
        await page.getByRole('button', { name: 'Import JSON' }).click();
        await (await chooser).setFiles({ ...chosen, mimeType: 'application/json' });
      };
      const importing = () =>
        page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname === '/api/templates/import',
        );
      const editor = new RegExp(`/templates/${machine.id}/final-inspections/\\w+$`);
      try {
        await page.goto(`/templates/${machine.id}/final-inspections`);
        await expect(page.getByText('No final inspections yet')).toBeVisible();

        // A file that is not a template is explained, and nothing is imported.
        await chooseFile({ name: 'notes.json', buffer: Buffer.from('{"notes":"Bring gloves"}') });
        await expect(page.getByRole('alert')).toContainText(
          '“notes.json” can’t be imported. This is not a template file.',
        );
        await expect(page.getByRole('dialog')).toHaveCount(0);

        // It says what comes in, and takes the file's name unless another is typed.
        await chooseFile({ name: 'checklist.json', buffer: Buffer.from(content) });
        const dialog = page.getByRole('dialog', { name: 'Import final inspection' });
        await expect(dialog).toContainText('From “checklist.json”: 2 sections, 6 rows');
        await expect(dialog.getByLabel('Name')).toHaveValue(template.name);
        const first = importing();
        await dialog.getByRole('button', { name: 'Import final inspection' }).click();
        expect((await first).status()).toBe(201);
        // It opens in its editor, a new draft under the machine template.
        await page.waitForURL(editor);
        await expect(
          page.getByRole('heading', { level: 1, name: finalTitle(template) }),
        ).toBeVisible();
        const [draft] = await storedFinalInspections(machine.id);
        expect(draft).toMatchObject({
          kind: 'final',
          parentId: machine.id,
          name: template.name,
          modelCode: 'E2E',
        });
        expect(rowTexts(draft!)).toEqual(rowTexts(template));
        // The other template still uses its ids: these rows are new checkpoints.
        const ids = new Set(checklistIds(template.sections));
        expect(checklistIds(draft!.sections).filter((itemId) => ids.has(itemId))).toEqual([]);

        // Again, now that there is one: it is added beside it, under a name of its own.
        await page.goto(`/templates/${machine.id}/final-inspections`);
        const rows = page
          .getByRole('main')
          .getByRole('listitem')
          .filter({
            has: page.getByRole('link', { name: /^Final inspection – / }),
          });
        await expect(rows).toHaveCount(1);
        await expect(rows).toContainText('Not published');
        const shorter = templateExport(
          { ...template, sections: [template.sections[0]!] },
          undefined,
          new Date().toISOString(),
        );
        await chooseFile({ name: 'shorter.json', buffer: Buffer.from(JSON.stringify(shorter)) });
        await expect(dialog).toContainText('beside the final inspections it has');
        // The file's name is taken, so the name is left to type; the same one again is pointed out.
        await expect(dialog.getByLabel('Name')).toHaveValue('');
        await expect(
          dialog.getByRole('button', { name: 'Import final inspection' }),
        ).toBeDisabled();
        await dialog.getByLabel('Name').fill(template.name);
        await expect(dialog).toContainText(
          'This machine template already has a final inspection with this name.',
        );
        await dialog.getByLabel('Name').fill('Start-up');
        const second = importing();
        await dialog.getByRole('button', { name: 'Import final inspection' }).click();
        expect((await second).status()).toBe(201);
        await page.waitForURL(editor);
        await expect(
          page.getByRole('heading', { level: 1, name: 'Final inspection – Start-up' }),
        ).toBeVisible();

        // The first one is as it was, and both are listed.
        const stored = await storedFinalInspections(machine.id);
        expect(stored).toHaveLength(2);
        expect(rowTexts(stored.find((entry) => entry.id === draft!.id)!)).toEqual(
          rowTexts(template),
        );
        expect(rowTexts(stored.find((entry) => entry.name === 'Start-up')!)).toEqual([
          template.sections[0]!.items.map((item) => item.text),
        ]);
        await page.getByRole('main').getByRole('link', { name: 'Final inspections' }).click();
        await expect(rows).toHaveCount(2);
      } finally {
        await deleteTemplate(machine);
      }
    });
  });
});

test.describe('an inspector', () => {
  test.beforeEach(({ context }) => signIn(context, 'sam.andersson@modig.se', ['inspector']));

  test('sees the published checklist read-only and cannot change drafts', async ({
    page,
    published,
  }) => {
    await page.goto('/templates');
    await expect(page.getByRole('row', { name: published.name })).toBeVisible();
    await expect(page.getByRole('button', { name: /New template|Import JSON/ })).toHaveCount(0);

    await page.getByRole('link', { name: published.name }).click();
    // The landing page, read-only: what the template is and what it holds.
    await expect(page.getByRole('heading', { level: 2, name: 'Machine template' })).toBeVisible();
    await expect(page.getByRole('main')).toContainText(published.name);
    await expect(page.locator('main').locator('input, textarea, select')).toHaveCount(0);
    // The Final inspections tab shows the published one as a row, which opens it; nothing to
    // add or import there for someone who only reads.
    await tabs(page).getByRole('link', { name: 'Final inspections' }).click();
    await expect(
      page.getByRole('button', { name: /Import JSON|New final inspection/ }),
    ).toHaveCount(0);
    await page.getByRole('link', { name: finalTitle(published) }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: finalTitle(published) }),
    ).toBeVisible();
    await expect(page.getByText('Rev 1', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Loading area' })).toBeVisible();
    await expect(page.locator('main').locator('input, textarea, select')).toHaveCount(0);
    await expect(
      page.getByRole('button', {
        name: /Publish|Add row|Add section|Move|Template actions|Final inspection actions/,
      }),
    ).toHaveCount(0);

    // Through the SWA CLI with the inspector's own sign-in: the API refuses every draft call.
    const id = published.id;
    const ifMatch = { 'If-Match': '"0x0"' };
    const refused = [
      await page.request.get(`/api/templates/${id}`),
      await page.request.put(`/api/templates/${id}`, { headers: ifMatch, data: { name: 'x' } }),
      await page.request.post(`/api/templates/${id}/publish`, { headers: ifMatch, data: {} }),
      await page.request.delete(`/api/templates/${id}`, { headers: ifMatch }),
      await page.request.post('/api/templates/import', { data: {} }),
    ];
    for (const response of refused) {
      expect(response.status()).toBe(403);
      expect((await response.json()).error).toBe('forbidden');
    }
  });
});
