import { describe, expect, it } from 'vitest';
import {
  formatHours,
  newQualityFront,
  parseHours,
  qualityCheckShortName,
  finalInspectionTitle,
  machineTemplateName,
  qualityCheckTitle,
  rowHasContent,
  rowsHours,
  totalHours,
} from './qualityChecks';

describe('qualityCheckShortName', () => {
  it('is the title without "Quality check –", or the title when that is all it says', () => {
    expect(qualityCheckShortName('Quality check – Pre start up')).toBe('Pre start up');
    expect(qualityCheckShortName('quality check - Frame')).toBe('Frame');
    expect(qualityCheckShortName('Frame check')).toBe('Frame check');
    expect(qualityCheckShortName('Quality check')).toBe('Quality check');
  });
});

describe('qualityCheckTitle', () => {
  it('is "Quality check – " and the name, or nothing while the name is blank', () => {
    expect(qualityCheckTitle({ name: ' Pre start up ' })).toBe('Quality check – Pre start up');
    expect(qualityCheckTitle({ name: ' ' })).toBe('');
  });

  it('does not say "Quality check" twice', () => {
    expect(qualityCheckTitle({ name: 'Quality check – Frame' })).toBe('Quality check – Frame');
    expect(qualityCheckTitle({ name: 'quality check frame' })).toBe('quality check frame');
  });
});

describe('finalInspectionTitle', () => {
  it('names a final inspection after its machine template', () => {
    expect(finalInspectionTitle(' Mill-Ex2 ')).toBe('Final inspection – Mill-Ex2');
    expect(finalInspectionTitle('RigiMill MG')).toBe('Final inspection – RigiMill MG');
  });

  it('does not say "Final inspection" twice, and stands alone without a name', () => {
    expect(finalInspectionTitle('Final inspection – RigiMill MG')).toBe(
      'Final inspection – RigiMill MG',
    );
    expect(finalInspectionTitle('final inspection HHV')).toBe('final inspection HHV');
    expect(finalInspectionTitle('  ')).toBe('Final inspection');
  });
});

describe('machineTemplateName', () => {
  it('is the template’s name, without the "Final inspection –" of an older template', () => {
    expect(machineTemplateName(' Mill-Ex2 ')).toBe('Mill-Ex2');
    expect(machineTemplateName('Final inspection – RigiMill MG')).toBe('RigiMill MG');
    expect(machineTemplateName('final inspection - HHV')).toBe('HHV');
    expect(machineTemplateName('Final inspection: HHV')).toBe('HHV');
    expect(machineTemplateName('Final inspection HHV')).toBe('HHV');
  });

  it('is blank when that is all the name says, and leaves other names alone', () => {
    expect(machineTemplateName('Final inspection')).toBe('');
    expect(machineTemplateName('  ')).toBe('');
    expect(machineTemplateName('Final inspections RM')).toBe('Final inspections RM');
    expect(machineTemplateName('RM – Final inspection')).toBe('RM – Final inspection');
  });
});

describe('newQualityFront', () => {
  it('starts with the name and the Quality department', () => {
    expect(newQualityFront({ name: ' Frame ' })).toEqual({
      name: 'Frame',
      department: 'Quality',
    });
  });
});

describe('hours', () => {
  it('adds up to one decimal, without float noise', () => {
    expect(rowsHours([{ timeHours: 0.1 }, { timeHours: 0.2 }, {}])).toBe(0.3);
    expect(totalHours([{ items: [{ timeHours: 0.1 }] }, { items: [{ timeHours: 0.2 }] }])).toBe(
      0.3,
    );
    expect(totalHours([])).toBe(0);
  });

  it('shows one decimal', () => {
    expect(formatHours(0)).toBe('0.0 h');
    expect(formatHours(0.8)).toBe('0.8 h');
    expect(formatHours(12)).toBe('12.0 h');
    expect(formatHours(0.30000000000000004)).toBe('0.3 h');
  });

  it('reads hours as typed, with a decimal comma too', () => {
    expect(parseHours('0.5', 999)).toBe(0.5);
    expect(parseHours('0,5', 999)).toBe(0.5);
    expect(parseHours(' 2 ', 999)).toBe(2);
    expect(parseHours('.5', 999)).toBe(0.5);
    expect(parseHours('1.25', 999)).toBe(1.3);
    expect(parseHours('', 999)).toBeUndefined();
    expect(parseHours('  ', 999)).toBeUndefined();
    expect(parseHours('-1', 999)).toBeNull();
    expect(parseHours('abc', 999)).toBeNull();
    expect(parseHours('.', 999)).toBeNull();
    expect(parseHours('1000', 999)).toBeNull();
  });
});

describe('rowHasContent', () => {
  it('is false only for a row with nothing in it', () => {
    expect(rowHasContent({ id: 'a', text: ' ' })).toBe(false);
    expect(rowHasContent({ id: 'a', text: '', how: ' ', references: [] })).toBe(false);
    expect(rowHasContent({ id: 'a', text: 'x' })).toBe(true);
    expect(rowHasContent({ id: 'a', text: '', how: 'x' })).toBe(true);
    expect(rowHasContent({ id: 'a', text: '', references: ['ISO 1'] })).toBe(true);
    expect(rowHasContent({ id: 'a', text: '', timeHours: 0 })).toBe(true);
    expect(rowHasContent({ id: 'a', text: '', guide: { images: [] } })).toBe(true);
  });
});
