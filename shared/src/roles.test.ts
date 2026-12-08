import { describe, expect, it } from 'vitest';
import { appRoles, hasRole, highestRole, isRole } from './roles';

describe('roles', () => {
  it('admin implies contributor and inspector', () => {
    expect(hasRole(['authenticated', 'admin'], 'inspector')).toBe(true);
    expect(hasRole(['authenticated', 'admin'], 'contributor')).toBe(true);
    expect(hasRole(['authenticated', 'admin'], 'admin')).toBe(true);
  });

  it('contributor implies inspector, not admin', () => {
    expect(hasRole(['contributor'], 'inspector')).toBe(true);
    expect(hasRole(['contributor'], 'contributor')).toBe(true);
    expect(hasRole(['contributor'], 'admin')).toBe(false);
  });

  it('inspector is neither contributor nor admin', () => {
    expect(hasRole(['inspector'], 'inspector')).toBe(true);
    expect(hasRole(['inspector'], 'contributor')).toBe(false);
    expect(hasRole(['inspector'], 'admin')).toBe(false);
  });

  it('built-in SWA roles grant nothing', () => {
    expect(hasRole(['anonymous', 'authenticated'], 'inspector')).toBe(false);
    expect(appRoles(['anonymous', 'authenticated', 'admin'])).toEqual(['admin']);
  });

  it('recognises app roles only', () => {
    expect(isRole('admin')).toBe(true);
    expect(isRole('contributor')).toBe(true);
    expect(isRole('authenticated')).toBe(false);
  });

  it('names the highest role held', () => {
    expect(highestRole(['authenticated'])).toBeNull();
    expect(highestRole(['admin', 'inspector'])).toBe('admin');
    expect(highestRole(['inspector', 'contributor'])).toBe('contributor');
  });
});
