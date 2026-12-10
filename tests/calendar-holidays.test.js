import { describe, expect, it } from 'vitest';
import { polishHoliday } from '../src/features/calendar/holidays.js';

describe('polskie święta', () => {
  it('stałe i ruchome święta', () => {
    expect(polishHoliday('2026-01-01')).toBe('Nowy Rok');
    expect(polishHoliday('2026-04-05')).toBe('Wielkanoc');
    expect(polishHoliday('2026-04-06')).toBe('Poniedziałek Wielkanocny');
    expect(polishHoliday('2026-06-04')).toBe('Boże Ciało');
    expect(polishHoliday('2027-03-28')).toBe('Wielkanoc');
    expect(polishHoliday('2026-12-24')).toBe('Wigilia');
    expect(polishHoliday('2024-12-24')).toBeNull();
    expect(polishHoliday('2026-12-10')).toBeNull();
  });
});
