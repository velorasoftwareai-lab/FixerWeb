import { beforeEach, describe, expect, it } from 'vitest';
import { buildRentalAgreementDocumentHtml, buildServiceOrderDocumentHtml } from '../src/documents/documentRender.js';

const company = { name: 'Firma Testowa', legalName: 'Firma Testowa sp. z o.o.', nip: '5260001246', street: 'Prosta 1', postalCode: '00-001', city: 'Warszawa', email: 'biuro@firma.test', phone: '600100200' };
const client = { name: 'Jan Kowalski', type: 'Osoba prywatna', street: 'Długa 5', postal_code: '00-950', city: 'Warszawa', phone: '600200300', email: 'jan@test.pl' };

const rental = {
  rental_number: 'WYP/001/12/2026',
  start_date: '2026-12-01',
  planned_return_date: '2026-12-10',
  rental_type: 'Płatne',
  vat_rate: '23',
  clients: client,
  rental_items: [{ equipment_id: 'e1', item_type: 'single', name_snapshot: 'Wiertarka', serial_snapshot: 'SN-1', equipment: { name: 'Wiertarka', brand: 'Bosch', model: 'GSB 18V' } }]
};

const serviceOrder = {
  service_number: 'SER/2026/12/001',
  accepted_date: '2026-12-02',
  completed_date: '2026-12-05',
  customer_device_name: 'Szlifierka',
  customer_device_serial: 'AB-123',
  reported_issue: 'Nie włącza się',
  work_performed: 'Wymiana szczotek',
  clients: client
};

describe('dokumenty do druku', () => {
  beforeEach(() => localStorage.clear());

  it('umowa wypożyczenia zawiera dane klienta, sprzętu i okres', () => {
    const html = buildRentalAgreementDocumentHtml(rental, { company });
    expect(html).toContain('WYP/001/12/2026');
    expect(html).toContain('Jan Kowalski');
    expect(html).toContain('Wiertarka');
    expect(html).toMatchSnapshot();
  });

  it('protokół przyjęcia i wydania z serwisu', () => {
    const intake = buildServiceOrderDocumentHtml(serviceOrder, 'acceptance', { company });
    const release = buildServiceOrderDocumentHtml(serviceOrder, 'release', { company });
    expect(intake).toContain('SER/2026/12/001');
    expect(intake).toContain('Szlifierka');
    expect(release).toContain('Wymiana szczotek');
    expect(intake).toMatchSnapshot();
    expect(release).toMatchSnapshot();
  });
});
