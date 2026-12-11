import { describe, expect, it } from 'vitest';
import { sameFinalInspectionName } from './names';

describe('sameFinalInspectionName', () => {
  it('compares what the final inspections are called, whatever the case', () => {
    expect(sameFinalInspectionName('Start-up', 'start-up')).toBe(true);
    expect(sameFinalInspectionName('Start-up', 'Final inspection – Start-up')).toBe(true);
    expect(sameFinalInspectionName(' RigiMill MG ', 'RigiMill MG')).toBe(true);
    expect(sameFinalInspectionName('Start-up', 'Hand-over')).toBe(false);
  });
});
