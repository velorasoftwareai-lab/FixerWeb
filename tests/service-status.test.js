import { describe, expect, it } from 'vitest';
import { getServiceOverdueDays, isClosedServiceOrder } from '../src/features/service/serviceStatus.js';

describe('serviceStatus', () => {
  const today = '2026-12-07';
  it('liczy dni po terminie dla zleceń w realizacji', () => {
    expect(getServiceOverdueDays({ status: 'W naprawie', planned_date: '2026-12-04' }, today)).toBe(3);
  });
  it('nie liczy zamkniętych ani gotowych do odbioru', () => {
    expect(getServiceOverdueDays({ status: 'Wydane', planned_date: '2026-12-01' }, today)).toBe(0);
    expect(getServiceOverdueDays({ status: 'Anulowane', planned_date: '2026-12-01' }, today)).toBe(0);
    expect(getServiceOverdueDays({ status: 'Gotowe do odbioru', planned_date: '2026-12-01' }, today)).toBe(0);
  });
  it('rozpoznaje zamknięte zlecenia', () => {
    expect(isClosedServiceOrder({ status: 'Anulowane' })).toBe(true);
    expect(isClosedServiceOrder({ status: 'Przyjęte' })).toBe(false);
  });
});
