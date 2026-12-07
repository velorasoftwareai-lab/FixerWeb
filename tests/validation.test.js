import { describe, expect, it } from 'vitest';
import { humanizeError, isValidEmail, isValidNip, isValidPhone, isValidPostalCode, isValidRegon, validateClientForm } from '../src/shared/validation.js';

describe('walidacja danych klienta', () => {
  it('sprawdza NIP po sumie kontrolnej', () => {
    expect(isValidNip('526-000-12-46')).toBe(true);
    expect(isValidNip('5260001247')).toBe(false);
    expect(isValidNip('123')).toBe(false);
    expect(isValidNip('')).toBe(true);
  });

  it('sprawdza REGON 9- i 14-cyfrowy', () => {
    expect(isValidRegon('012100784')).toBe(true);
    expect(isValidRegon('012100785')).toBe(false);
    expect(isValidRegon('12345')).toBe(false);
    expect(isValidRegon('')).toBe(true);
  });

  it('sprawdza email, telefon i kod pocztowy', () => {
    expect(isValidEmail('jan@firma.pl')).toBe(true);
    expect(isValidEmail('jan@firma')).toBe(false);
    expect(isValidPhone('+48 600 100 200')).toBe(true);
    expect(isValidPhone('12-34')).toBe(false);
    expect(isValidPostalCode('00-950')).toBe(true);
    expect(isValidPostalCode('00950')).toBe(false);
  });

  it('formularz klienta zwraca błędy tylko dla złych pól', () => {
    expect(validateClientForm({ name: 'Jan', email: 'jan@firma.pl' })).toEqual({});
    const errors = validateClientForm({ name: ' ', email: 'zly', type: 'Firma', nip: '1111111112' });
    expect(Object.keys(errors).sort()).toEqual(['email', 'name', 'nip']);
  });

  it('tłumaczy błędy bazy na zrozumiały komunikat', () => {
    expect(humanizeError({ code: '23503' }, 'client')).toMatch(/Nie można usunąć klienta/);
    expect(humanizeError({ code: '23505' })).toMatch(/już istnieje/);
    expect(humanizeError({ message: 'Coś innego' })).toBe('Coś innego');
    expect(humanizeError(null)).toBe('Wystąpił nieznany błąd.');
  });
});
