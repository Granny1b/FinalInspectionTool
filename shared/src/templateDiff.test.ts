import { describe, expect, it } from 'vitest';
import type { Item, Section } from './schemas';
import {
  diffTemplates,
  diffWords,
  mergedOrder,
  movedIds,
  type DiffDocument,
  type RowDiff,
} from './templateDiff';

const item = (id: string, text: string, more: Partial<Item> = {}): Item => ({ id, text, ...more });
const section = (id: string, title: string, items: Item[]): Section => ({ id, title, items });
const final = (sections: Section[]): DiffDocument => ({
  kind: 'final',
  name: 'RigiMill',
  sections,
});

/** "a:changed", "b:same+moved"… in the order shown. */
const rows = (list: RowDiff[]) =>
  list.map((row) => `${row.id}:${row.change}${row.moved ? '+moved' : ''}`);

describe('mergedOrder', () => {
  it('keeps the newer order and puts what is gone where it stood', () => {
    expect(mergedOrder(['a', 'b', 'c', 'd'], ['a', 'c', 'e'])).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(mergedOrder(['x', 'a', 'b'], ['a', 'n'])).toEqual(['x', 'a', 'b', 'n']);
    expect(mergedOrder(['a', 'b'], [])).toEqual(['a', 'b']);
    expect(mergedOrder([], ['a', 'b'])).toEqual(['a', 'b']);
  });

  it('follows the newer order when rows changed places', () => {
    expect(mergedOrder(['a', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'a', 'b']);
    expect(mergedOrder(['a', 'x', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'a', 'x', 'b']);
  });
});

describe('movedIds', () => {
  it('marks the row that moved, not the rows it passed', () => {
    expect([...movedIds(['a', 'b', 'c', 'd'], ['b', 'c', 'd', 'a'])]).toEqual(['a']);
    expect([...movedIds(['a', 'b', 'c', 'd'], ['d', 'a', 'b', 'c'])]).toEqual(['d']);
  });

  it('marks nothing when rows were only added or removed', () => {
    expect(movedIds(['a', 'b', 'c'], ['a', 'x', 'c', 'y']).size).toBe(0);
    expect(movedIds([], ['a']).size).toBe(0);
  });
});

describe('diffTemplates', () => {
  it('finds nothing in two equal documents', () => {
    const sections = [section('s1', 'Frame', [item('a', 'Bolts'), item('b', 'Paint')])];
    const diff = diffTemplates(
      final(sections),
      final(JSON.parse(JSON.stringify(sections)) as Section[]),
    );
    expect(diff.identical).toBe(true);
    expect(diff.sections.map((entry) => entry.change)).toEqual(['same']);
    expect(rows(diff.sections[0]!.rows)).toEqual(['a:same', 'b:same']);
    expect(diff.counts).toEqual({
      changed: 0,
      added: 0,
      removed: 0,
      moved: 0,
      sectionsAdded: 0,
      sectionsRemoved: 0,
      sectionsRenamed: 0,
    });
  });

  it('tells changed, added and removed rows apart, each with its number on its side', () => {
    const before = final([
      section('s1', 'Frame', [item('a', 'Bolts'), item('b', 'Paint'), item('c', 'Labels')]),
    ]);
    const after = final([
      section('s1', 'Frame', [
        item('a', 'Bolts torqued'),
        item('n', 'Covers'),
        item('c', 'Labels'),
      ]),
    ]);
    const diff = diffTemplates(before, after);
    const [frame] = diff.sections;
    expect(frame!.change).toBe('changed');
    expect(rows(frame!.rows)).toEqual(['a:changed', 'b:removed', 'n:added', 'c:same']);
    expect(frame!.rows[0]!.fields).toEqual([
      {
        key: 'text',
        label: 'Checkpoint',
        list: false,
        before: ['Bolts'],
        after: ['Bolts torqued'],
        changed: true,
      },
    ]);
    // "Labels" was 1.c and is still 1.c; the removed row keeps the number it had.
    expect(frame!.rows[1]!.before?.ref).toBe('1.b');
    expect(frame!.rows[1]!.after).toBeUndefined();
    expect(frame!.rows[2]!.after?.ref).toBe('1.b');
    expect(diff.counts).toMatchObject({ changed: 1, added: 1, removed: 1, moved: 0 });
    expect(diff.identical).toBe(false);
  });

  it('marks a row that changed places, and one that came from another section', () => {
    const before = final([
      section('s1', 'Frame', [item('a', 'A'), item('b', 'B'), item('c', 'C')]),
      section('s2', 'Cabinet', [item('d', 'D')]),
    ]);
    const after = final([
      section('s1', 'Frame', [item('c', 'C'), item('a', 'A')]),
      section('s2', 'Cabinet', [item('d', 'D'), item('b', 'B reworded')]),
    ]);
    const diff = diffTemplates(before, after);
    expect(rows(diff.sections[0]!.rows)).toEqual(['c:same+moved', 'a:same']);
    expect(rows(diff.sections[1]!.rows)).toEqual(['d:same', 'b:changed+moved']);
    const moved = diff.sections[1]!.rows[1]!;
    expect(moved.movedFrom).toBe('Frame');
    expect(moved.before?.ref).toBe('1.b');
    expect(moved.after?.ref).toBe('2.b');
    // It is not also listed as removed where it was.
    expect(diff.counts).toMatchObject({ changed: 1, added: 0, removed: 0, moved: 2 });
  });

  it('shows added, removed, renamed and moved sections', () => {
    const before = final([
      section('s1', 'Frame', [item('a', 'A')]),
      section('s2', 'Cabinet', [item('b', 'B')]),
      section('s3', 'Hydraulics', [item('c', 'C')]),
    ]);
    const after = final([
      section('s3', 'Hydraulics', [item('c', 'C')]),
      section('s1', 'Frame and base', [item('a', 'A')]),
      section('s4', 'Electrical', [item('e', 'E')]),
    ]);
    const diff = diffTemplates(before, after);
    expect(
      diff.sections.map(
        (entry) =>
          `${entry.id}:${entry.change}${entry.moved ? '+moved' : ''}${entry.titleChanged ? '+renamed' : ''}`,
      ),
    ).toEqual(['s3:changed+moved', 's1:changed+renamed', 's2:removed', 's4:added']);
    expect(diff.sections[1]!.before).toEqual({ number: 1, title: 'Frame' });
    expect(diff.sections[1]!.after).toEqual({ number: 2, title: 'Frame and base' });
    expect(rows(diff.sections[2]!.rows)).toEqual(['b:removed']);
    expect(rows(diff.sections[3]!.rows)).toEqual(['e:added']);
    expect(diff.counts).toMatchObject({
      added: 1,
      removed: 1,
      sectionsAdded: 1,
      sectionsRemoved: 1,
      sectionsRenamed: 1,
    });
  });

  it('treats everything as new when nothing was published before', () => {
    const diff = diffTemplates(null, final([section('s1', 'Frame', [item('a', 'A')])]));
    expect(diff.sections.map((entry) => entry.change)).toEqual(['added']);
    expect(rows(diff.sections[0]!.rows)).toEqual(['a:added']);
    expect(diff.identical).toBe(false);
  });

  it("compares a quality check's row and front page field by field", () => {
    const before: DiffDocument = {
      kind: 'quality',
      name: 'Quality check – Pre start up',
      quality: { name: 'Pre start up', department: 'Quality' },
      sections: [
        section('s1', 'Guards', [
          item('a', 'Door switch', {
            how: 'Open the door',
            references: ['ISO 12100'],
            timeHours: 0.5,
          }),
        ]),
      ],
    };
    const after: DiffDocument = {
      kind: 'quality',
      name: 'Quality check – Pre start-up',
      quality: { name: 'Pre start-up', department: 'Quality' },
      sections: [
        section('s1', 'Guards', [
          item('a', 'Door switch', {
            how: 'Open the door',
            references: ['ISO 12100', 'ISO 13849'],
            timeHours: 1,
            guide: { description: 'Both doors', images: [] },
          }),
        ]),
      ],
    };
    const diff = diffTemplates(before, after);
    expect(diff.front).toEqual([
      {
        key: 'name',
        label: 'Name',
        list: false,
        before: ['Pre start up'],
        after: ['Pre start-up'],
        changed: true,
      },
      {
        key: 'department',
        label: 'Department',
        list: false,
        before: ['Quality'],
        after: ['Quality'],
        changed: false,
      },
    ]);
    const [row] = diff.sections[0]!.rows;
    expect(row!.change).toBe('changed');
    expect(row!.fields.map((field) => `${field.label}${field.changed ? '*' : ''}`)).toEqual([
      'What to check',
      'How',
      'References*',
      'Time*',
      'More information*',
    ]);
    expect(row!.fields[3]).toMatchObject({ before: ['0.5 h'], after: ['1.0 h'] });
  });

  it("compares an assembly step's bolts, parts and documents, and numbers steps 1.1", () => {
    const step = (assembly: Item['assembly']) => item('a', 'Mount the base', { assembly });
    const before: DiffDocument = {
      kind: 'assembly',
      name: 'HHV-3',
      sections: [
        section('t1', 'Base', [
          step({
            department: 'Mechanics',
            minutes: 30,
            fasteners: [{ quantity: 8, designation: 'MC6S M8x25' }],
            partNumbers: ['82265'],
          }),
        ]),
      ],
    };
    const after: DiffDocument = {
      kind: 'assembly',
      name: 'HHV-3 24 tools',
      sections: [
        section('t1', 'Base', [
          step({
            department: 'Mechanics',
            minutes: 45,
            fromPreAssembly: true,
            fasteners: [{ quantity: 8, designation: 'MC6S M8x30' }],
            partNumbers: ['82265'],
            documents: [{ target: 'https://example.com/a.pdf' }],
          }),
        ]),
      ],
    };
    const diff = diffTemplates(before, after);
    expect(diff.front[0]).toMatchObject({ label: 'Name', changed: true });
    const [row] = diff.sections[0]!.rows;
    expect(row!.before?.ref).toBe('1.1');
    expect(row!.fields.map((field) => `${field.label}${field.changed ? '*' : ''}`)).toEqual([
      'Step',
      'Time*',
      'Department',
      'From pre-assembly*',
      'Bolts*',
      'Part numbers',
      'Documents*',
    ]);
    expect(row!.fields[4]).toMatchObject({
      list: true,
      before: ['8 pcs MC6S M8x25'],
      after: ['8 pcs MC6S M8x30'],
    });
  });

  it('compares pictures by image: added, removed, and what changed about one', () => {
    const image = (imageId: string, more: object = {}) => ({
      imageId,
      annotations: [],
      verdict: 'good' as const,
      ...more,
    });
    const before = final([
      section('s1', 'Frame', [
        item('a', 'A', { guide: { images: [image('p1'), image('p2'), image('p3')] } }),
      ]),
    ]);
    const after = final([
      section('s1', 'Frame', [
        item('a', 'A', {
          guide: {
            images: [
              image('p3'),
              image('p1', {
                verdict: 'bad',
                annotations: [{ kind: 'arrow', points: [0, 0, 1, 1], color: '#E02424' }],
              }),
              image('p4'),
            ],
          },
        }),
      ]),
    ]);
    const [row] = diffTemplates(before, after).sections[0]!.rows;
    expect(row!.change).toBe('changed');
    expect(
      row!.images.map((entry) => `${entry.imageId}:${entry.change}:${entry.what.join('+')}`),
    ).toEqual(['p3:changed:order', 'p1:changed:verdict+markup', 'p4:added:', 'p2:removed:']);
  });

  it('does not call a blank field or an empty guide a change', () => {
    const before = final([section('s1', 'Frame', [item('a', 'A')])]);
    const after = final([
      section('s1', 'Frame', [
        item('a', 'A', { how: '  ', references: [], guide: { images: [] } }),
      ]),
    ]);
    expect(diffTemplates(before, after).identical).toBe(true);
  });
});

describe('diffWords', () => {
  const marked = (parts: { text: string; changed: boolean }[]) =>
    parts.map((part) => (part.changed ? `[${part.text}]` : part.text)).join('');

  it('marks the words only one side has', () => {
    const diff = diffWords('Tighten the eight bolts', 'Tighten the ten bolts to 25 Nm');
    expect(marked(diff.before)).toBe('Tighten the [eight] bolts');
    expect(marked(diff.after)).toBe('Tighten the [ten] bolts[ to 25 Nm]');
  });

  it('marks neighbouring changed words as one run', () => {
    const diff = diffWords('Check both red doors', 'Check all blue doors');
    expect(marked(diff.before)).toBe('Check [both red] doors');
    expect(marked(diff.after)).toBe('Check [all blue] doors');
  });

  it('handles equal, empty and wholly different texts', () => {
    expect(diffWords('Same', 'Same')).toEqual({
      before: [{ text: 'Same', changed: false }],
      after: [{ text: 'Same', changed: false }],
    });
    expect(diffWords('', 'New')).toEqual({ before: [], after: [{ text: 'New', changed: true }] });
    expect(diffWords('Old', '')).toEqual({ before: [{ text: 'Old', changed: true }], after: [] });
    expect(diffWords('', '')).toEqual({ before: [], after: [] });
  });

  it('keeps every character of both texts', () => {
    const before = 'M8x25, 12.9 (Loctite 243)\nSecond line';
    const after = 'M8x30, 12.9 (Loctite 270)\n\nSecond line!';
    const diff = diffWords(before, after);
    expect(diff.before.map((part) => part.text).join('')).toBe(before);
    expect(diff.after.map((part) => part.text).join('')).toBe(after);
  });
});
