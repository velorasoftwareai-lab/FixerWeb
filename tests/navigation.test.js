import { describe, expect, it } from 'vitest';
import { buildRouteHash, parseRouteHash } from '../src/shared/useRecordRoute.js';
import { CREATE_ACTIONS, getModuleByPath, modules } from '../src/app/navigation.js';
import { countOverdue } from '../src/app/navCounts.js';
import { formatRowCount } from '../src/shared/DataTable.jsx';

describe('adresy stron', () => {
  it('czyta moduł i rekord z adresu', () => {
    expect(parseRouteHash('#/wypozyczenia/abc-1')).toEqual({ path: 'wypozyczenia', key: 'abc-1' });
    expect(parseRouteHash('#/serwis')).toEqual({ path: 'serwis', key: null });
    expect(parseRouteHash('')).toEqual({ path: '', key: null });
    expect(parseRouteHash(buildRouteHash('zadania', 'projekt-1~t 2'))).toEqual({ path: 'zadania', key: 'projekt-1~t 2' });
  });
  it('każdy moduł ma swój adres', () => {
    const paths = modules.map((module) => module.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(getModuleByPath('pulpit')?.id).toBe('dashboard');
  });
  it('szybkie akcje prowadzą do istniejących modułów', () => {
    CREATE_ACTIONS.forEach((action) => expect(modules.some((module) => module.id === action.moduleId)).toBe(true));
  });
});

describe('liczniki i listy', () => {
  it('liczy pozycje po terminie', () => {
    const counts = countOverdue({
      rentals: [{ status: 'active', planned_return_date: '2026-01-01' }, { status: 'returned', planned_return_date: '2026-01-01' }],
      service: [{ status: 'Przyjęte', planned_date: '2026-01-01' }, { status: 'Gotowe do odbioru', planned_date: '2026-01-01' }],
      tasks: [{ status: 'Do zrobienia', due_date: '2026-01-01' }, { status: 'Zakończone', due_date: '2026-01-01' }]
    }, '2026-02-01');
    expect(counts).toEqual({ rentals: 1, service: 1, projects: 1 });
  });
  it('odmienia „pozycja”', () => {
    expect(formatRowCount(1)).toBe('1 pozycja');
    expect(formatRowCount(3)).toBe('3 pozycje');
    expect(formatRowCount(5)).toBe('5 pozycji');
    expect(formatRowCount(12)).toBe('12 pozycji');
    expect(formatRowCount(22)).toBe('22 pozycje');
  });
});
