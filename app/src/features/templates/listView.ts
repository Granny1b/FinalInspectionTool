/**
 * How the Templates page shows the templates, and the Instructions page its machines: a list
 * (table) or cards with cover photos. Each viewer's own choice, one for both pages, remembered in
 * this browser; without storage it is always the list.
 */
export const TEMPLATE_VIEWS = ['list', 'cards'] as const;
export type TemplateView = (typeof TEMPLATE_VIEWS)[number];

const VIEW_KEY = 'templates.view';

/**
 * Router state for the Templates page (or a machine template's tab): the editor just deleted the
 * template or the document with this name, and with a template this many of the quality checks
 * and final inspections it held.
 */
export type TemplatesPageState = {
  deleted?: string;
  qualityChecks?: number;
  finalInspections?: number;
  /** A general card's assembly instructions, deleted with it. */
  instructions?: number;
};

export function loadTemplateView(): TemplateView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'cards' ? 'cards' : 'list';
  } catch {
    return 'list'; // Storage blocked (a private window, cleared site data).
  }
}

export function saveTemplateView(view: TemplateView): void {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Storage blocked: the choice lasts until the page is left.
  }
}
