import { beforeEach, describe, expect, it } from 'vitest';
import { buildPrintDocumentHtml, getSamplePrintRecord, setDocumentOperatorName } from '../src/documents/printDocument.js';
import { PRINT_DOCUMENT_KIND_IDS, getDefaultPrintDocumentSettings, normalizePrintDocumentSettings, seedPrintDocumentSettingsFromLegacy } from '../src/documents/printDocumentSettings.js';

const company = { name: 'Firma Testowa', legalName: 'Firma Testowa sp. z o.o.', nip: '5260001246', street: 'Prosta', buildingNumber: '1', postalCode: '00-001', city: 'Warszawa', email: 'biuro@firma.test', phone: '600100200', bankAccount: '12 3456', documentFooter: 'KRS 123' };
const client = { name: 'Jan Kowalski', type: 'Osoba prywatna', street: 'Długa', building_number: '5', postal_code: '00-950', city: 'Warszawa', phone: '600200300', email: 'jan@test.pl' };

const rental = {
  rental_number: 'WYP/001/12/2026',
  client_id: 'c1',
  start_date: '2026-12-01',
  planned_return_date: '2026-12-10',
  rental_type: 'Płatne',
  vat_rate: '23',
  total_deposit: 300,
  clients: client,
  rental_items: [
    { id: 'i1', equipment_id: 'e1', item_type: 'single', name_snapshot: 'Wiertarka', serial_snapshot: 'SN-1', price_day: 50, status: 'returned', condition_in: 'Uszkodzony', damage_notes: 'Pęknięta obudowa', equipment: { name: 'Wiertarka', brand: 'Bosch', model: 'GSB 18V' } },
    { id: 'i2', equipment_id: 'e2', item_type: 'single', name_snapshot: 'Drabina', serial_snapshot: 'SN-2', price_day: 20, status: 'issued' }
  ]
};

const serviceOrder = {
  service_number: 'SER/2026/12/001',
  accepted_date: '2026-12-02',
  completed_date: '2026-12-05',
  customer_device_name: 'Szlifierka',
  customer_device_serial: 'AB-123',
  intake_accessories: 'Walizka',
  fault_description: 'Nie włącza się',
  diagnosis: 'Zużyte szczotki',
  work_performed: 'Wymiana szczotek',
  estimate_items: [{ name: 'Szczotki', amount: 40 }],
  total_cost: 40,
  clients: client
};

const options = { company, settings: getDefaultPrintDocumentSettings() };

describe('dokumenty do druku (wspólny wzór)', () => {
  beforeEach(() => {
    localStorage.clear();
    setDocumentOperatorName('Anna Nowak');
  });

  it('każdy z 6 dokumentów ma ten sam szkielet i nie zawiera kodów {{…}}', () => {
    PRINT_DOCUMENT_KIND_IDS.forEach((kindId) => {
      const html = buildPrintDocumentHtml(kindId, getSamplePrintRecord(kindId), options);
      expect(html).toContain('class="hd"');
      expect(html).toContain('class="sig"');
      expect(html).toContain('class="ft"');
      expect(html).not.toMatch(/\{\{[^}]+\}\}/);
      expect(html).not.toContain('>LOGO<');
      expect(html).not.toContain('Operator');
    });
  });

  it('umowa: dane stron, sprzęt, okres, koszty i NIP firmy z kreskami', () => {
    const html = buildPrintDocumentHtml('rentalAgreement', rental, options);
    expect(html).toContain('WYP/001/12/2026');
    expect(html).toContain('Jan Kowalski');
    expect(html).toContain('Wiertarka');
    expect(html).toContain('01.12.2026');
    expect(html).toContain('10.12.2026');
    expect(html).toContain('NIP 526-000-12-46');
    expect(html).toContain('Razem brutto');
    expect(html).toContain('Wynajmujący');
    expect(html).toContain('Najemca');
  });

  it('protokół zwrotu: stan i uwagi ze zwrotu, sprzęt pozostały u klienta, numer ZW', () => {
    const html = buildPrintDocumentHtml('returnProtocol', rental, options);
    expect(html).toContain('ZW/001/12/2026');
    expect(html).toContain('Uszkodzony');
    expect(html).toContain('Pęknięta obudowa');
    expect(html).toContain('Sprzęt pozostający u klienta');
    expect(html).toContain('Drabina');
    expect(html).toContain('Anna Nowak');
  });

  it('serwis: przyjęcie z akcesoriami, wydanie z diagnozą i kosztem, kosztorys', () => {
    const intake = buildPrintDocumentHtml('serviceIntake', serviceOrder, options);
    const release = buildPrintDocumentHtml('serviceRelease', serviceOrder, options);
    const estimate = buildPrintDocumentHtml('serviceEstimate', serviceOrder, options);
    expect(intake).toContain('Walizka');
    expect(intake).toContain('Nie włącza się');
    expect(intake).toContain('Anna Nowak');
    expect(release).toContain('Zużyte szczotki');
    expect(release).toContain('Wymiana szczotek');
    expect(release).toContain('40,00 zł');
    expect(estimate).toContain('KOS/2026/12/001');
    expect(estimate).toContain('Szczotki');
  });

  it('ustawienia: wyłączona sekcja i własny kolor trafiają na wydruk', () => {
    const settings = normalizePrintDocumentSettings({ look: { accent: '#7f1d1d' }, docs: { rentalAgreement: { sections: { terms: false }, title: 'Umowa najmu' } } });
    const html = buildPrintDocumentHtml('rentalAgreement', rental, { company, settings });
    expect(html).toContain('#7f1d1d');
    expect(html).toContain('Umowa najmu');
    expect(html).not.toContain('Warunki umowy');
  });

  it('przeniesienie starych wzorów: tytuł, warunki i podpisy bez kodów', () => {
    const seeded = seedPrintDocumentSettingsFromLegacy({
      rentalAgreement: { title: 'Umowa Wypożyczenia Sprzętu', termsText: '- Punkt pierwszy.\n- Kwota: {{rentalTotal}}\n- Punkt drugi.', signatureIssuer: 'Wypożyczający', signatureBorrower: 'Biorący do użytkowania' }
    });
    expect(seeded.docs.rentalAgreement.title).toBe('Umowa Wypożyczenia Sprzętu');
    expect(seeded.docs.rentalAgreement.terms).toEqual(['Punkt pierwszy.', 'Punkt drugi.']);
    expect(seeded.docs.rentalAgreement.rightParty).toBe('Biorący do użytkowania');
  });
});
