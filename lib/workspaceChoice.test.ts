import { describe, expect, it } from 'vitest';
import { addressWithWorkspace, chooseWorkspace } from './workspaceChoice';

const two = [{ id: 'T_ACME' }, { id: 'T_ZEBRA' }];

describe('chooseWorkspace', () => {
  it('opens the workspace in the address, whatever is remembered', () => {
    expect(chooseWorkspace(two, 'T_ACME', 'T_ZEBRA')).toBe('T_ACME');
  });

  it('opens the remembered one when the address names none', () => {
    expect(chooseWorkspace(two, undefined, 'T_ZEBRA')).toBe('T_ZEBRA');
  });

  it('opens the remembered one when the address names one they cannot see', () => {
    expect(chooseWorkspace(two, 'T_OTHER', 'T_ZEBRA')).toBe('T_ZEBRA');
  });

  it('falls back to the first when nothing is remembered', () => {
    expect(chooseWorkspace(two, undefined, undefined)).toBe('T_ACME');
    expect(chooseWorkspace(two, '', '')).toBe('T_ACME');
  });

  it('never opens a remembered workspace the person has left', () => {
    expect(chooseWorkspace(two, undefined, 'T_LEFT')).toBe('T_ACME');
  });

  it('is null for a person with no workspace', () => {
    expect(chooseWorkspace([], 'T_ACME', 'T_ACME')).toBeNull();
  });
});

describe('addressWithWorkspace', () => {
  it('adds the workspace and keeps the rest of the address', () => {
    expect(addressWithWorkspace('/office-hours', { wk: '2027-01-04', u: 'U1', w: undefined }, 'T_ZEBRA', 2)).toBe(
      '/office-hours?w=T_ZEBRA&wk=2027-01-04&u=U1',
    );
  });

  it('replaces a workspace the person cannot see', () => {
    expect(addressWithWorkspace('/', { w: 'T_OTHER' }, 'T_ZEBRA', 2)).toBe('/?w=T_ZEBRA');
  });

  it('leaves an address that already names it, so it cannot loop', () => {
    expect(addressWithWorkspace('/', { w: 'T_ZEBRA', d: '2027-01-01' }, 'T_ZEBRA', 2)).toBeNull();
  });

  it('settles on one value when the address repeats w', () => {
    expect(addressWithWorkspace('/', { w: ['T_ACME', 'T_ZEBRA'] }, 'T_ACME', 2)).toBe('/?w=T_ACME');
  });

  it('leaves the address alone for a person with one workspace', () => {
    expect(addressWithWorkspace('/', {}, 'T_ACME', 1)).toBeNull();
  });
});
