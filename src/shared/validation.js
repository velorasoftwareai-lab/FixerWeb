
export function onlyDigits(value) {
  return String(value ?? '').replace(/\D/g, '');
}

export function humanizeError(error, context) {
  if (!error) return 'Wystąpił nieznany błąd.';
  const msg = String(error.message ?? '');
  const code = String(error.code ?? '');
  const isFk = code === '23503' || msg.includes('foreign key') || msg.includes('violates foreign key');
  const isUnique = code === '23505' || msg.includes('duplicate key') || msg.includes('unique constraint');
  const isNotNull = code === '23502' || msg.includes('null value in column') || msg.includes('not-null');
  const isSqlTech = msg.includes('relation ') || msg.includes('column ') || msg.includes('PGRST') || msg.includes('syntax error') || msg.includes('operator') || msg.includes('constraint') || msg.includes('violates') || msg.includes('table "');

  if (isFk) {
    if (context === 'equipment') return 'Nie można usunąć sprzętu, ponieważ posiada on historię wypożyczeń, serwisów lub innych dokumentów.';
    if (context === 'client') return 'Nie można usunąć klienta, ponieważ posiada on wypożyczenia, zlecenia serwisowe lub inne powiązane dokumenty.';
    return 'Nie można usunąć tego elementu, ponieważ jest on powiązany z innymi dokumentami w systemie.';
  }
  if (isUnique) return 'Element o podanej nazwie lub numerze już istnieje w systemie.';
  if (isNotNull) return 'Brakuje wymaganych danych. Sprawdź czy wszystkie pola są wypełnione.';
  if (isSqlTech) return 'Wystąpił błąd bazy danych. Sprawdź konfigurację systemu lub skontaktuj się z administratorem.';
  return msg || 'Nie udało się wykonać operacji.';
}

export function isForeignKeyError(error) {
  if (!error) return false;
  const msg = String(error.message ?? '');
  const code = String(error.code ?? '');
  return code === '23503' || msg.includes('foreign key') || msg.includes('violates foreign key');
}

export function isValidEmail(value) {
  const text = String(value ?? '').trim();
  if (!text) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text);
}

export function isValidPhone(value) {
  const text = String(value ?? '').trim();
  if (!text) return true;
  const digits = onlyDigits(text);
  return /^[+\d\s()-]+$/.test(text) && digits.length >= 7 && digits.length <= 15;
}

export function isValidPostalCode(value) {
  const text = String(value ?? '').trim();
  if (!text) return true;
  return /^\d{2}-\d{3}$/.test(text);
}

export function isValidNip(value) {
  const digits = onlyDigits(value);
  if (!digits) return true;
  if (digits.length !== 10) return false;
  const weights = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  const sum = weights.reduce((total, weight, index) => total + weight * Number(digits[index]), 0);
  return sum % 11 === Number(digits[9]);
}

export function isValidRegon(value) {
  const digits = onlyDigits(value);
  if (!digits) return true;
  const check = (numbers, weights) => {
    const sum = weights.reduce((total, weight, index) => total + weight * Number(numbers[index]), 0);
    const control = sum % 11 === 10 ? 0 : sum % 11;
    return control === Number(numbers[weights.length]);
  };
  if (digits.length === 9) return check(digits, [8, 9, 2, 3, 4, 5, 6, 7]);
  if (digits.length === 14) return check(digits.slice(0, 9), [8, 9, 2, 3, 4, 5, 6, 7]) && check(digits, [2, 4, 8, 5, 0, 9, 7, 3, 6, 1, 2, 4, 8]);
  return false;
}

export function validateClientForm(form) {
  const errors = {};
  if (!String(form.name ?? '').trim()) errors.name = 'Podaj nazwę klienta.';
  if (!isValidEmail(form.email)) errors.email = 'Podaj poprawny adres email.';
  if (!isValidPhone(form.phone)) errors.phone = 'Podaj poprawny numer telefonu.';
  if (!isValidPostalCode(form.postal_code)) errors.postal_code = 'Kod pocztowy wpisz w formacie 00-000.';
  if (form.type === 'Firma' && !isValidNip(form.nip)) errors.nip = 'NIP powinien mieć poprawną sumę kontrolną.';
  if (form.type === 'Firma' && !isValidRegon(form.regon)) errors.regon = 'REGON powinien mieć 9 lub 14 cyfr i poprawną sumę kontrolną.';
  return errors;
}
