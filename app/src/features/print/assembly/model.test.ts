import type { Section } from '@modig/shared';
import { describe, expect, it } from 'vitest';
import { printoutImageIds } from '../printout';
import {
  assemblyPrint,
  assemblyPrintImageIds,
  assemblyTaskChoices,
  parseTasks,
  selectedTasks,
  taskRanges,
  taskSelectionLabel,
  UNCONTROLLED,
  type AssemblyPrintSource,
} from './model';

const CONTEXT = {
  companyName: 'Modig Machine Tool',
  modelLabel: 'HHV-3',
  personName: (email: string) => (email === 'anna@modig.se' ? 'Anna Andersson' : email),
  printedOn: '2026-12-08',
};

/** 16-character ids, as the schemas want them: "Item000000000007". */
const id = (prefix: string, n: number) => `${prefix}${String(n).padStart(16 - prefix.length, '0')}`;

const SECTIONS: Section[] = [
  {
    id: id('Sect', 1),
    title: ' Base ',
    items: [
      {
        id: id('Item', 1),
        text: ' Mount Pan 80069 ',
        guide: {
          description: ' Use four M8 screws.\nTighten crosswise. ',
          images: [
            {
              imageId: id('Gide', 1),
              renderedImageId: id('Rend', 1),
              annotations: [],
              verdict: 'good',
              caption: ' From the front ',
            },
            { imageId: id('Gide', 2), annotations: [], verdict: 'bad' },
            { imageId: id('Gide', 3), annotations: [], verdict: 'info' },
          ],
        },
        assembly: {
          department: 'Mechanics',
          minutes: 40,
          fromPreAssembly: true,
          fasteners: [{ quantity: 8, designation: 'MC6S M8x25' }, { designation: 'Loctite 243' }],
          partNumbers: ['80069', '80070'],
          assyNumber: '82265',
          assyName: 'Base, HHV3',
          documents: [
            { label: 'Drawing', target: 'https://example.com/82265.pdf' },
            { target: '\\\\SRV102\\Docs\\I 82423-02.pdf' },
          ],
        },
      },
      { id: id('Item', 2), text: 'Mount coolant pipes in base', assembly: { minutes: 50 } },
    ],
  },
  { id: id('Sect', 2), title: 'Cabinet', items: [{ id: id('Item', 3), text: '' }] },
  { id: id('Sect', 3), title: '', items: [] },
  { id: id('Sect', 4), title: 'Covers', items: [{ id: id('Item', 4), text: 'Fit the covers' }] },
];

const SOURCE: AssemblyPrintSource = {
  name: ' HHV-3 24-Tools scheme ',
  sections: SECTIONS,
  revision: 3,
  updatedAt: '2026-11-04T09:30:00.000Z',
  updatedBy: 'anna@modig.se',
};

describe('assemblyPrint', () => {
  it('says which revision it is and that it is uncontrolled when printed', () => {
    const model = assemblyPrint(SOURCE, { ...CONTEXT, draft: false });
    expect(model.revisionLabel).toBe('Rev 3');
    expect(model.control).toBe('Rev 3 · Uncontrolled when printed · Printed 2026-12-08');
    expect(model.notice).toBe(
      'This copy is Rev 3, printed 2026-12-08. It is not updated when the instruction changes: check in the app that Rev 3 is still the latest before working from it.',
    );
    // On every page.
    expect(model.footer).toBe(
      'HHV-3 24-Tools scheme · Rev 3 · Uncontrolled when printed · Printed 2026-12-08',
    );
    expect(model.footer).toContain(UNCONTROLLED);
    expect(model.checklistTitle).toBe('HHV-3 24-Tools scheme · Rev 3');
    expect(model.fileName).toBe('HHV-3 24-Tools scheme – Rev 3 – Assembly instruction');
  });

  it('has the cover’s fields: model, revision, who published it, size and what was printed', () => {
    const model = assemblyPrint(SOURCE, { ...CONTEXT, draft: false });
    expect(model.fields).toEqual([
      { label: 'Machine model', value: 'HHV-3' },
      { label: 'Revision', value: 'Rev 3' },
      { label: 'Published', value: '2026-11-04 by Anna Andersson' },
      { label: 'Size', value: '4 tasks · 4 steps · 1 h 30 min' },
      { label: 'Printed', value: '2026-12-08 · The entire instruction' },
    ]);
    expect(model).toMatchObject({ cover: true, extract: null, draft: false });
    expect(model.companyName).toBe('Modig Machine Tool');
  });

  it('marks a draft, which nobody builds from', () => {
    const model = assemblyPrint(SOURCE, { ...CONTEXT, draft: true });
    expect(model.draft).toBe(true);
    expect(model.revisionLabel).toBe('Draft – Rev 3');
    expect(model.fields[2]).toEqual({ label: 'Status', value: 'Not published' });
    expect(model.notice).toBe(
      'This copy is a draft (Rev 3, not published), printed 2026-12-08. Do not build from it.',
    );
    expect(model.footer).toBe(
      'HHV-3 24-Tools scheme · Draft – Rev 3 · Uncontrolled when printed · Printed 2026-12-08',
    );
  });

  it('prints every task with its steps as the app shows them', () => {
    const { tasks } = assemblyPrint(SOURCE, { ...CONTEXT, draft: false });
    expect(tasks.map(({ number, title, stats }) => ({ number, title, stats }))).toEqual([
      { number: 1, title: 'Base', stats: '2 steps · 1 h 30 min' },
      { number: 2, title: 'Cabinet', stats: '1 step' },
      { number: 3, title: '', stats: 'No steps' },
      { number: 4, title: 'Covers', stats: '1 step' },
    ]);
    expect(tasks[0]!.steps[0]).toEqual({
      ref: '1.1',
      text: 'Mount Pan 80069',
      instructions: 'Use four M8 screws.\nTighten crosswise.',
      time: '40 min',
      department: 'Mechanics',
      fromPreAssembly: true,
      bolts: ['8 pcs MC6S M8x25', 'Loctite 243'],
      partNumbers: ['80069', '80070'],
      assy: '82265 Base, HHV3',
      documents: [
        { name: 'Drawing', target: 'https://example.com/82265.pdf' },
        // Named after its file: the path is still where it is found.
        { name: 'I 82423-02.pdf', target: '\\\\SRV102\\Docs\\I 82423-02.pdf' },
      ],
      pictures: [
        [
          { imageId: id('Rend', 1), verdict: 'good', ref: '1.1', caption: 'From the front' },
          { imageId: id('Gide', 2), verdict: 'bad', ref: '1.1', caption: '' },
        ],
        [{ imageId: id('Gide', 3), verdict: 'info', ref: '1.1', caption: '' }],
      ],
    });
    expect(tasks[0]!.steps[1]).toMatchObject({
      ref: '1.2',
      time: '50 min',
      department: '',
      fromPreAssembly: false,
      bolts: [],
      documents: [],
      pictures: [],
    });
  });

  it('prints only the tasks asked for, each keeping its number', () => {
    const model = assemblyPrint(SOURCE, { ...CONTEXT, draft: false, tasks: [4, 1, 4, 9] });
    expect(model.tasks.map((task) => task.number)).toEqual([1, 4]);
    expect(model.tasks[1]!.steps[0]!.ref).toBe('4.1');
    expect(model.extract).toBe('Tasks 1, 4 of 4');
    // The size is the whole instruction's; what was printed says it is a part.
    expect(model.fields.slice(3)).toEqual([
      { label: 'Size', value: '4 tasks · 4 steps · 1 h 30 min' },
      { label: 'Printed', value: '2026-12-08 · Tasks 1, 4 of 4 (an extract)' },
    ]);
    expect(model.footer).toBe(
      'HHV-3 24-Tools scheme · Rev 3 · Tasks 1, 4 of 4 · Uncontrolled when printed · Printed 2026-12-08',
    );
    expect(model.fileName).toBe(
      'HHV-3 24-Tools scheme – Rev 3 – Tasks 1, 4 of 4 – Assembly instruction',
    );
  });

  it('is the entire instruction when every task, or none it has, is asked for', () => {
    for (const tasks of [[1, 2, 3, 4], [9], [], null]) {
      const model = assemblyPrint(SOURCE, { ...CONTEXT, draft: false, tasks });
      expect(model.extract).toBeNull();
      expect(model.tasks).toHaveLength(4);
    }
  });

  it('can go without its cover; the control line is the model’s either way', () => {
    const model = assemblyPrint(SOURCE, { ...CONTEXT, draft: false, tasks: [2], cover: false });
    expect(model.cover).toBe(false);
    expect(model.control).toContain(UNCONTROLLED);
  });

  it('cuts a long name in the footer, and names an instruction without one', () => {
    const long = assemblyPrint({ ...SOURCE, name: 'A'.repeat(80) }, { ...CONTEXT, draft: false });
    expect(long.footer.startsWith(`${'A'.repeat(47)}… · Rev 3`)).toBe(true);
    expect(long.title).toBe('A'.repeat(80));
    const unnamed = assemblyPrint({ ...SOURCE, name: '  ' }, { ...CONTEXT, draft: false });
    expect(unnamed.title).toBe('Assembly instruction');
  });

  it('lists its pictures once each, the marked-up copy where there is one', () => {
    const model = assemblyPrint(SOURCE, { ...CONTEXT, draft: false });
    const ids = [id('Rend', 1), id('Gide', 2), id('Gide', 3)];
    expect(assemblyPrintImageIds(model)).toEqual(ids);
    expect(printoutImageIds(model, { appendix: false })).toEqual(ids);
    // An extract loads only its own.
    const extract = assemblyPrint(SOURCE, { ...CONTEXT, draft: false, tasks: [2] });
    expect(assemblyPrintImageIds(extract)).toEqual([]);
  });
});

describe('selectedTasks', () => {
  it('keeps the tasks the instruction has, once each, in order', () => {
    expect(selectedTasks([3, 1, 3, 0, 7, 1.5], 5)).toEqual([1, 3]);
  });

  it('is null for all of them, none of them, or no choice', () => {
    expect(selectedTasks([2, 1], 2)).toBeNull();
    expect(selectedTasks([8], 2)).toBeNull();
    expect(selectedTasks(null, 2)).toBeNull();
    expect(selectedTasks([1], 0)).toBeNull();
  });
});

describe('taskRanges', () => {
  it('writes a run of three or more as a range', () => {
    expect(taskRanges([1])).toBe('1');
    expect(taskRanges([1, 2])).toBe('1, 2');
    expect(taskRanges([1, 2, 3])).toBe('1–3');
    expect(taskRanges([1, 3, 4, 5, 6, 9, 10, 12])).toBe('1, 3–6, 9, 10, 12');
  });
});

describe('parseTasks', () => {
  it('reads the numbers of ?tasks=1,3', () => {
    expect(parseTasks('1,3')).toEqual([1, 3]);
    expect(parseTasks('12')).toEqual([12]);
  });

  it('leaves out what is not a task number', () => {
    expect(parseTasks('1,x,03,-2,,4')).toEqual([1, 4]);
    expect(parseTasks('x')).toBeNull();
    expect(parseTasks('')).toBeNull();
    expect(parseTasks(null)).toBeNull();
  });
});

describe('assemblyTaskChoices', () => {
  it('lists every task to choose from, as the printout names them', () => {
    expect(assemblyTaskChoices(SECTIONS)).toEqual([
      { number: 1, title: 'Base', stats: '2 steps · 1 h 30 min' },
      { number: 2, title: 'Cabinet', stats: '1 step' },
      { number: 3, title: '', stats: 'No steps' },
      { number: 4, title: 'Covers', stats: '1 step' },
    ]);
  });
});

describe('taskSelectionLabel', () => {
  it('says what is printed: everything, some tasks or one', () => {
    expect(taskSelectionLabel(null, 12)).toBe('All 12 tasks');
    expect(taskSelectionLabel(null, 1)).toBe('The only task');
    expect(taskSelectionLabel([1, 3, 4, 5], 12)).toBe('Tasks 1, 3–5 of 12');
    expect(taskSelectionLabel([3], 12)).toBe('Task 3 of 12');
  });

  it('names an extract of one task in the footer and the file name', () => {
    const model = assemblyPrint(SOURCE, { ...CONTEXT, draft: false, tasks: [2] });
    expect(model.extract).toBe('Task 2 of 4');
    expect(model.footer).toContain(' · Task 2 of 4 · Uncontrolled when printed · ');
    expect(model.fileName).toBe(
      'HHV-3 24-Tools scheme – Rev 3 – Task 2 of 4 – Assembly instruction',
    );
  });
});
