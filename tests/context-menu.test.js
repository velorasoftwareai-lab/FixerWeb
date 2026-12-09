import { describe, expect, it } from 'vitest';
import { buildCopyMenuItem, extendBaseDate, shiftIsoDate } from '../src/shared/ContextMenu.jsx';
import { buildWorkQuickItems } from '../src/features/projects/workMenu.js';

describe('menu prawego kliku', () => {
  it('przesuwa datę o dni (czas lokalny, przez koniec miesiąca)', () => {
    expect(shiftIsoDate('2026-12-30', 3)).toBe('2027-01-02');
    expect(shiftIsoDate('2026-03-28', 1)).toBe('2026-03-29');
  });

  it('przedłuża od dziś, gdy termin już minął', () => {
    const today = shiftIsoDate(null, 0);
    expect(extendBaseDate('2000-01-01')).toBe(today);
    expect(extendBaseDate(shiftIsoDate(null, 5))).toBe(shiftIsoDate(null, 5));
    expect(extendBaseDate(null)).toBe(today);
  });

  it('podmenu Kopiuj pomija puste pola', () => {
    const item = buildCopyMenuItem([{ key: 'phone', label: 'Telefon', value: '601' }, { key: 'email', label: 'E-mail', value: '' }]);
    expect(item.items.map((entry) => entry.label)).toEqual(['Telefon']);
    expect(buildCopyMenuItem([{ key: 'x', label: 'X', value: ' ' }])).toBeNull();
  });

  it('szybkie akcje zadania zapisują właściwe pola', () => {
    const patches = [];
    const items = buildWorkQuickItems({ item: { status: 'Do zrobienia', priority: 'Normalny' }, priorities: ['Niski', 'Normalny'], members: [{ id: 'u1', full_name: 'Ola' }], assigneeSupported: true, onPatch: (patch) => patches.push(patch) });
    items[0].onClick();
    items.find((entry) => entry.key === 'work:assignee').items[0].onClick();
    items.find((entry) => entry.key === 'work:priority').items[0].onClick();
    expect(patches).toEqual([{ status: 'Zakończone' }, { assignee_id: 'u1' }, { priority: 'Niski' }]);
    expect(buildWorkQuickItems({ item: { status: 'Zakończone' }, onPatch: () => {} })[0].label).toBe('Przywróć do zrobienia');
    expect(buildWorkQuickItems({ item: {}, canEdit: false, onPatch: () => {} })).toEqual([]);
  });
});
