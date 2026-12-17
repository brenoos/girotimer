import { describe, expect, it } from 'vitest';

import { partnerStoreShown } from './partner';

describe('partner store', () => {
  it('is shown to a device set to Brazil, wherever its clock is', () => {
    expect(partnerStoreShown('BR', 'Europe/Lisbon')).toBe(true);
    expect(partnerStoreShown('br', null)).toBe(true);
  });

  it('is shown to a device in a Brazilian time zone, whatever its region', () => {
    expect(partnerStoreShown('US', 'America/Sao_Paulo')).toBe(true);
    expect(partnerStoreShown(null, 'America/Manaus')).toBe(true);
    expect(partnerStoreShown('PT', 'Brazil/East')).toBe(true);
  });

  it('is hidden everywhere else, and when nothing is known', () => {
    expect(partnerStoreShown('US', 'America/New_York')).toBe(false);
    expect(partnerStoreShown('PT', 'Europe/Lisbon')).toBe(false);
    expect(partnerStoreShown('AR', 'America/Argentina/Buenos_Aires')).toBe(false);
    expect(partnerStoreShown(null, null)).toBe(false);
    expect(partnerStoreShown(undefined, undefined)).toBe(false);
  });
});
