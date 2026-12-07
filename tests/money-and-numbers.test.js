import { describe, expect, it } from 'vitest';
import { computeRentalFinancialTotals, formatPolishMoneyAmount, parseRentalMoneyInput } from '../src/features/rentals/rentalMoney.js';
import { formatRentalNumber, getNextRentalSequence } from '../src/documents/numbering.js';
import { generateServiceNumber } from '../src/features/service/serviceHelpers.js';
import { buildCsv, escapeHtml, normalizeFileNamePart } from '../src/shared/exportTable.js';

describe('kwoty w wypożyczeniach', () => {
  it('czyta kwoty wpisane po polsku', () => {
    expect(parseRentalMoneyInput('1 234,50')).toBe(1234.5);
    expect(parseRentalMoneyInput('')).toBe(null);
    expect(parseRentalMoneyInput('-5')).toBe(null);
    expect(formatPolishMoneyAmount(1234567.5)).toBe('1 234 567,50');
  });

  it('liczy netto, VAT i brutto', () => {
    const totals = computeRentalFinancialTotals({ equipmentIds: ['a', 'b'], itemPrices: { a: '100', b: '50,50' }, vatRate: '23', deposit: '200' });
    expect(totals).toEqual({ paymentType: 'Płatne', totalNet: 150.5, vatRate: '23', vatAmount: 34.62, totalGross: 185.12, deposit: 200 });
  });

  it('wypożyczenie bezpłatne ma zerowe kwoty', () => {
    const totals = computeRentalFinancialTotals({ equipmentIds: ['a'], itemPrices: { a: '100' }, rentalType: 'Bezpłatne' });
    expect(totals.totalGross).toBe(0);
    expect(totals.paymentType).toBe('Bezpłatne');
  });
});

describe('numeracja dokumentów', () => {
  const settings = { prefix: 'WYP', format: 'PREFIX/NR/MM/YYYY', padding: 3 };

  it('składa numer wypożyczenia', () => {
    expect(formatRentalNumber(settings, 7, new Date(2026, 11, 7))).toBe('WYP/007/12/2026');
  });

  it('bierze kolejny numer po najwyższym istniejącym', () => {
    const rentals = [{ rental_number: 'WYP/004/11/2026' }, { rental_number: 'WYP/012/12/2026' }, { rental_number: 'INNE/099/12/2026' }];
    expect(getNextRentalSequence(rentals, settings)).toBe(13);
  });

  it('nadaje kolejny numer zlecenia serwisowego', () => {
    const first = generateServiceNumber([]);
    const next = generateServiceNumber([{ service_number: first }]);
    expect(first).not.toBe(next);
    expect(next.split('/')).toHaveLength(first.split('/').length);
  });
});

describe('eksport tabel', () => {
  it('buduje CSV ze średnikami i cudzysłowami', () => {
    const csv = buildCsv([{ key: 'name', label: 'Nazwa' }, { key: 'note', label: 'Uwagi' }], [{ name: 'Wiertarka', note: 'a;b "c"' }]);
    expect(csv).toBe('﻿Nazwa;Uwagi\r\nWiertarka;"a;b ""c"""');
  });

  it('zabezpiecza tekst w HTML i nazwy plików', () => {
    expect(escapeHtml('<b>"A&B"</b>')).toBe('&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;');
    expect(normalizeFileNamePart('Wypożyczenia – Łódź')).toBe('wypozyczenia-lodz');
  });
});
