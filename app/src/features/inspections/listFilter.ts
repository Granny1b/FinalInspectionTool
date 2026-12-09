/**
 * Search and filters of the inspections list (brief §5.1), and of the quality checks list, which
 * works the same way. They live in the URL (?q=&model=&machine=&state=), so coming back from an inspection
 * keeps them, and a filtered list can be shared as a link.
 */
import {
  InspectionStateSchema,
  type ChecklistKind,
  type InspectionKind,
  type InspectionState,
  type InspectionSummary,
} from '@modig/shared';

/**
 * Each kind's list: final inspections, and the quality checks done on machines. Spot checks have
 * no list of their own (they are on their machine's page and in the deviation log), only pages.
 */
export const LIST_PATHS: Record<InspectionKind, string> = {
  final: '/inspections',
  quality: '/quality-checks',
  spot: '/spot-checks',
};

/** One inspection's page, one quality check's or one spot check's. */
export function inspectionHref(kind: InspectionKind, id: string): string {
  return `${LIST_PATHS[kind]}/${id}`;
}

export type InspectionFilter = {
  /**
   * Words that must all appear in the number, Machine ID or serial number (or a quality check's
   * title).
   */
  query: string;
  /** Model code, or '' for every model. */
  model: string;
  /** One machine's id (its linked inspections), or '' for every machine. */
  machine: string;
  state: InspectionState | '';
};

export function filterFromParams(params: URLSearchParams): InspectionFilter {
  const state = InspectionStateSchema.safeParse(params.get('state'));
  return {
    query: params.get('q') ?? '',
    model: params.get('model') ?? '',
    machine: params.get('machine') ?? '',
    state: state.success ? state.data : '',
  };
}

/** Only the filters in use, so an unfiltered list has a clean URL. */
export function filterToParams({
  query,
  model,
  machine,
  state,
}: InspectionFilter): URLSearchParams {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (model) params.set('model', model);
  if (machine) params.set('machine', machine);
  if (state) params.set('state', state);
  return params;
}

/** Each list remembers its own search. */
const LIST_SEARCH_KEYS: Record<ChecklistKind, string> = {
  final: 'inspections.listSearch',
  quality: 'qualityChecks.listSearch',
};

/**
 * Remembers the list's search and filters for this tab (`filterToParams(…).toString()`), so the
 * pages' own links back to the list return to them, as the browser's Back does.
 */
export function rememberListSearch(search: string, kind: ChecklistKind = 'final'): void {
  try {
    sessionStorage.setItem(LIST_SEARCH_KEYS[kind], search);
  } catch {
    // Storage blocked: the links go to the unfiltered list.
  }
}

/**
 * The list as last shown in this tab: `/inspections` (or `/quality-checks`), with its search and
 * filters if any.
 */
export function inspectionsListHref(kind: ChecklistKind = 'final'): string {
  let search: string | null = null;
  try {
    search = sessionStorage.getItem(LIST_SEARCH_KEYS[kind]);
  } catch {
    // Storage blocked.
  }
  return search ? `${LIST_PATHS[kind]}?${search}` : LIST_PATHS[kind];
}

/**
 * Router state for the inspections (or quality checks) list: an admin just deleted the one with
 * this number.
 */
export type InspectionsPageState = { deleted?: string };

export function isFiltered({ query, model, machine, state }: InspectionFilter): boolean {
  return Boolean(query.trim() || model || machine || state);
}

const lower = (text: string) => text.toLocaleLowerCase('sv');

/**
 * The inspections that match, in the order given (the API's: newest first). Search is
 * case-insensitive; "magellan 1042" finds Machine ID "Magellan#1" with serial "1042-7", and "pre
 * 016" a quality check "Quality check – Pre start up" of serial "RM-016".
 */
export function filterInspections(
  inspections: readonly InspectionSummary[],
  { query, model, machine, state }: InspectionFilter,
): InspectionSummary[] {
  const words = lower(query).split(/\s+/).filter(Boolean);
  return inspections.filter((inspection) => {
    if (model && inspection.modelCode !== model) return false;
    if (machine && inspection.machineRef !== machine) return false;
    if (state && inspection.state !== state) return false;
    // A quality check's title says which check it is.
    const check = inspection.kind === 'quality' ? inspection.templateName : '';
    const haystack = lower(
      `${inspection.number} ${inspection.machineName} ${check} ${inspection.serialNumber}`,
    );
    return words.every((word) => haystack.includes(word));
  });
}
