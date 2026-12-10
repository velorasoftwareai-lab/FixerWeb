import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeDb } from './helpers/fakeSupabase.js';
import {
  TOOLS,
  daySummary,
  formatSummary,
  handleRequest,
  handleRpc,
  htmlToText,
  localDate,
  runReminders,
  searchTerm,
  textToHtml,
  toTimestamp
} from '../supabase/functions/fixer-mcp/index.ts';

const SECRET = 'test-secret-1234567890-abcdefgh';
const CLIENT = '11111111-1111-4111-8111-111111111111';
const CLIENT2 = '22222222-2222-4222-8222-222222222222';
const RENTAL = '33333333-3333-4333-8333-333333333333';
const TASK = '44444444-4444-4444-8444-444444444444';
const EQUIP = '55555555-5555-4555-8555-555555555555';

function seed() {
  return createFakeDb({
    clients: [
      { id: CLIENT, name: 'Jan Kowalski', phone: '600100200', type: 'Osoba prywatna' },
      { id: CLIENT2, name: 'Studio Foto Sp. z o.o.', phone: '22 555 00 00', type: 'Firma' }
    ],
    rentals: [
      { id: RENTAL, rental_number: 'WYP/1', client_id: CLIENT, status: 'active', start_date: '2026-12-01', planned_return_date: '2026-12-09', notes: '' },
      { id: 'r2', rental_number: 'WYP/2', client_id: CLIENT2, status: 'active', start_date: '2026-11-20', planned_return_date: '2026-12-05', notes: null },
      { id: 'r3', rental_number: 'WYP/3', client_id: CLIENT2, status: 'returned', start_date: '2026-10-01', planned_return_date: '2026-10-05' }
    ],
    rental_items: [
      { id: 'i1', rental_id: RENTAL, equipment_id: EQUIP, name_snapshot: 'Sony FX6', status: 'issued', planned_return_date: '2026-12-09' },
      { id: 'i2', rental_id: RENTAL, equipment_id: 'e2', name_snapshot: 'Statyw', status: 'returned', planned_return_date: '2026-12-09' }
    ],
    equipment: [
      { id: EQUIP, name: 'Sony FX6', brand: 'Sony', serial: 'S123', status: 'Wypożyczony' },
      { id: 'e3', name: 'Sony A7S III', brand: 'Sony', serial: 'S999', status: 'Dostępny' }
    ],
    service_orders: [
      { id: 'so1', service_number: 'SER/2026/11/26', status: 'Gotowe do odbioru', client_id: CLIENT, planned_date: '2026-12-01', customer_device_name: 'Kamera', created_at: '2026-11-27T08:00:00Z' },
      { id: 'so2', service_number: 'SER/2026/11/25', status: 'W naprawie', client_id: CLIENT2, planned_date: '2026-12-03', customer_device_name: 'Obiektyw', created_at: '2026-11-18T08:00:00Z' },
      { id: 'so3', service_number: 'SER/2026/10/24', status: 'Wydane', client_id: CLIENT2, planned_date: '2026-10-03', created_at: '2026-10-18T08:00:00Z' }
    ],
    service_order_progress: [],
    organizer_tasks: [
      { id: TASK, title: 'Zadzwonić do dostawcy', status: 'Do zrobienia', priority: 'Normalny', due_date: '2026-12-08', archived: false },
      { id: 't2', title: 'Stare zadanie', status: 'Zakończone', due_date: '2026-12-01', archived: false }
    ],
    organizer_task_comments: [],
    project_tasks: [],
    projects: [],
    notes: [{ id: 'n1', title: 'Dostawca', content: '<p>Tel. 500 &amp; mail</p>', updated_at: '2026-12-01' }],
    calendar_events: [{ id: 'ev1', title: 'Spotkanie', start_at: '2026-12-09T09:30:00.000Z', all_day: false }],
    ai_activity_log: [],
    ai_assistant_state: []
  });
}

async function call(db, name, args = {}) {
  const res = await handleRpc(db, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
  const content = res.result.content[0].text;
  return { isError: Boolean(res.result.isError), text: content, data: res.result.isError ? null : JSON.parse(content) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T08:00:00Z')); // 9:00 w Polsce
  process.env.MCP_SECRET = SECRET;
  process.env.CRON_SECRET = 'cron-secret';
  process.env.TELEGRAM_BOT_TOKEN = 'bot-token';
  delete process.env.TELEGRAM_CHAT_ID;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('serwer MCP Fixera — narzędzia', () => {
  it('nie ma żadnego narzędzia do usuwania', () => {
    const names = TOOLS.map((t) => t.name);
    expect(names.some((n) => /usun|delete|kasuj/i.test(n))).toBe(false);
    TOOLS.forEach((t) => expect(t.annotations.destructiveHint).toBe(false));
    expect(new Set(names).size).toBe(names.length);
  });

  it('opisuje narzędzia poprawnym schematem', async () => {
    const res = await handleRpc(seed(), { jsonrpc: '2.0', id: 7, method: 'tools/list' });
    expect(res.result.tools.length).toBe(TOOLS.length);
    res.result.tools.forEach((t) => {
      expect(t.inputSchema.type).toBe('object');
      expect(t.run).toBeUndefined();
      (t.inputSchema.required ?? []).forEach((r) => expect(t.inputSchema.properties[r]).toBeDefined());
    });
  });

  it('robi podsumowanie dnia', async () => {
    const s = await daySummary(seed(), '2026-12-09');
    expect(s.zwroty_dzis.map((r) => r.numer)).toEqual(['WYP/1']);
    expect(s.wypozyczenia_po_terminie[0]).toMatchObject({ numer: 'WYP/2', dni_po_terminie: 4 });
    expect(s.zadania_na_dzis_i_zalegle.map((t) => t.tytul)).toEqual(['Zadzwonić do dostawcy']);
    expect(s.serwis_gotowe_do_odbioru.map((o) => o.numer)).toEqual(['SER/2026/11/26']);
    expect(s.serwis_po_terminie.map((o) => o.numer)).toEqual(['SER/2026/11/25']);
    expect(s.wydarzenia_dzis).toEqual([{ godzina: '10:30', tytul: 'Spotkanie' }]);
    const msg = formatSummary(s);
    expect(msg).toContain('Zwroty dziś (1)');
    expect(msg).toContain('WYP/2 — Studio Foto Sp. z o.o., 4 dni');
  });

  it('dodaje zadanie i zapisuje to w historii', async () => {
    const db = seed();
    const r = await call(db, 'dodaj_zadanie', { tytul: 'Oddzwonić do pana Nowaka', termin: '2026-12-10', przypomnienie: '2026-12-10 08:30' });
    expect(r.isError).toBe(false);
    const task = db.tables.organizer_tasks.at(-1);
    expect(task).toMatchObject({ title: 'Oddzwonić do pana Nowaka', status: 'Do zrobienia', priority: 'Normalny', due_date: '2026-12-10' });
    expect(task.reminder_at).toBe('2026-12-10T07:30:00.000Z');
    expect(db.tables.ai_activity_log).toHaveLength(1);
    expect(db.tables.ai_activity_log[0]).toMatchObject({ tool: 'dodaj_zadanie', action: 'insert', table_name: 'organizer_tasks', actor: 'Asystent AI' });
  });

  it('kończy zadanie i zapamiętuje stan przed zmianą', async () => {
    const db = seed();
    const r = await call(db, 'zmien_zadanie', { id: TASK, status: 'zakończone' });
    expect(r.data.zadanie.status).toBe('Zakończone');
    expect(db.tables.organizer_tasks[0].completed_date).toBe('2026-12-09');
    expect(db.tables.ai_activity_log[0].before_data).toEqual({ status: 'Do zrobienia', completed_date: undefined });
  });

  it('odrzuca złe wartości zamiast zapisywać', async () => {
    const db = seed();
    expect((await call(db, 'zmien_zadanie', { id: TASK, status: 'Skasowane' })).isError).toBe(true);
    expect((await call(db, 'dodaj_zadanie', { tytul: 'X', termin: '10.12.2026' })).isError).toBe(true);
    expect((await call(db, 'zmien_zadanie', { id: 'brak', status: 'W toku' })).isError).toBe(true);
    expect(db.tables.ai_activity_log).toHaveLength(0);
  });

  it('przedłuża wypożyczenie razem z wydanymi pozycjami', async () => {
    const db = seed();
    const r = await call(db, 'przedluz_wypozyczenie', { id_lub_numer: 'WYP/1', nowy_termin: '2026-12-12' });
    expect(r.data.wypozyczenie.termin_zwrotu).toBe('2026-12-12');
    expect(db.tables.rental_items.find((i) => i.id === 'i1').planned_return_date).toBe('2026-12-12');
    expect(db.tables.rental_items.find((i) => i.id === 'i2').planned_return_date).toBe('2026-12-09');
    expect(db.tables.ai_activity_log.map((l) => l.table_name)).toEqual(['rentals', 'rental_items']);
    expect((await call(db, 'przedluz_wypozyczenie', { id_lub_numer: 'WYP/3', nowy_termin: '2026-12-12' })).isError).toBe(true);
    expect((await call(db, 'przedluz_wypozyczenie', { id_lub_numer: 'WYP/1', nowy_termin: '2026-11-01' })).isError).toBe(true);
  });

  it('dopisuje uwagę do wypożyczenia bez kasowania starej', async () => {
    const db = seed();
    db.tables.rentals[0].notes = 'Stara uwaga';
    await call(db, 'dodaj_uwage_do_wypozyczenia', { id_lub_numer: RENTAL, tresc: 'Klient prosi o fakturę' });
    expect(db.tables.rentals[0].notes).toBe('Stara uwaga\n2026-12-09 (Asystent AI): Klient prosi o fakturę');
  });

  it('przyjmuje zlecenie serwisowe z kolejnym numerem', async () => {
    const db = seed();
    const r = await call(db, 'dodaj_zlecenie_serwisowe', { klient_id: CLIENT, urzadzenie: 'Kamera Sony', usterka: 'Nie włącza się' });
    expect(r.data.zlecenie).toMatchObject({ numer: 'SER/2026/12/27', status: 'Przyjęte', klient: 'Jan Kowalski' });
    expect(db.tables.service_order_progress).toHaveLength(1);
    expect((await call(db, 'dodaj_zlecenie_serwisowe', { klient_id: 'zly', urzadzenie: 'A', usterka: 'B' })).isError).toBe(true);
  });

  it('zmienia status zlecenia i dopisuje to do postępu', async () => {
    const db = seed();
    const r = await call(db, 'zmien_status_zlecenia', { id_lub_numer: 'SER/2026/11/25', status: 'Gotowe do odbioru' });
    expect(r.data.zlecenie.status).toBe('Gotowe do odbioru');
    expect(db.tables.service_order_progress[0].entry_text).toBe('Zmiana statusu: W naprawie → Gotowe do odbioru');
  });

  it('nie dubluje klienta o tej samej nazwie', async () => {
    const db = seed();
    const r = await call(db, 'dodaj_klienta', { nazwa: 'jan kowalski', telefon: '1' });
    expect(r.data.zapisano).toBe(false);
    expect(db.tables.clients).toHaveLength(2);
    const r2 = await call(db, 'dodaj_klienta', { nazwa: 'Anna Nowak', telefon: '700' });
    expect(r2.data.zapisano).toBe(true);
    expect(db.tables.clients.at(-1)).toMatchObject({ name: 'Anna Nowak', type: 'Osoba prywatna', client_kind: 'Nowy' });
  });

  it('sprawdza dostępność sprzętu', async () => {
    const r = await call(seed(), 'szukaj_sprzetu', { szukaj: 'sony', data: '2026-12-10' });
    const fx6 = r.data.sprzet.find((e) => e.nazwa === 'Sony FX6');
    expect(fx6.wypozyczony_w).toContain('WYP/1 (Jan Kowalski)');
    expect(fx6.wolny_w_dniu).toBe(true);
    expect(r.data.sprzet.find((e) => e.nazwa === 'Sony A7S III').wolny_w_dniu).toBe(true);
    const r2 = await call(seed(), 'szukaj_sprzetu', { szukaj: 'FX6', data: '2026-12-09' });
    expect(r2.data.sprzet[0].wolny_w_dniu).toBe(false);
  });

  it('szuka wszędzie i w notatkach', async () => {
    const db = seed();
    const r = await call(db, 'szukaj_wszedzie', { szukaj: 'kowal' });
    expect(r.data.klienci[0].nazwa).toBe('Jan Kowalski');
    const n = await call(db, 'szukaj_notatek', { szukaj: 'dostaw' });
    expect(n.data.notatki[0].tresc).toBe('Tel. 500 & mail');
    await call(db, 'dopisz_do_notatki', { id: 'n1', tresc: 'Nowy <numer>' });
    expect(db.tables.notes[0].content).toBe('<p>Tel. 500 &amp; mail</p><p>Nowy &lt;numer&gt;</p>');
  });

  it('pokazuje kalendarz z wypożyczeniami i zadaniami', async () => {
    const r = await call(seed(), 'kalendarz', { od: '2026-12-08', do: '2026-12-09' });
    expect(r.data.pozycje.map((p) => p.rodzaj)).toEqual(['termin zadania', 'zwrot wypożyczenia', 'wydarzenie']);
  });

  it('dodaje wydarzenie w czasie polskim', async () => {
    const db = seed();
    await call(db, 'dodaj_wydarzenie', { tytul: 'Odbiór sprzętu', data: '2026-07-01', godzina: '14:00' });
    expect(db.tables.calendar_events.at(-1)).toMatchObject({ start_at: '2026-07-01T12:00:00.000Z', all_day: false });
  });
});

describe('serwer MCP Fixera — pomocnicze', () => {
  it('przelicza czas polski na UTC (zima i lato)', () => {
    expect(toTimestamp('2026-01-15 10:00')).toBe('2026-01-15T09:00:00.000Z');
    expect(toTimestamp('2026-07-15 10:00')).toBe('2026-07-15T08:00:00.000Z');
    expect(toTimestamp('2026-03-29 03:30')).toBe('2026-03-29T01:30:00.000Z');
    expect(toTimestamp('2026-07-15T10:00:00Z')).toBe('2026-07-15T10:00:00.000Z');
    expect(localDate(new Date('2026-12-09T23:30:00Z'))).toBe('2026-12-10');
  });

  it('czyści tekst wyszukiwania i HTML', () => {
    expect(searchTerm('a,b(c)%d')).toBe('a b c d');
    expect(htmlToText('<p>a</p><p>b&nbsp;c</p>')).toBe('a\nb c');
    expect(textToHtml('x\ny')).toBe('<p>x</p><p>y</p>');
  });
});

describe('serwer MCP Fixera — HTTP i protokół', () => {
  const post = (path, body) => new Request(`https://x.supabase.co/functions/v1/fixer-mcp/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  it('bez właściwego sekretu odpowiada 404', async () => {
    const res = await handleRequest(post('zly-sekret', { jsonrpc: '2.0', id: 1, method: 'ping' }), seed());
    expect(res.status).toBe(404);
  });

  it('nie działa z za krótkim sekretem', async () => {
    process.env.MCP_SECRET = 'krotki';
    const res = await handleRequest(post('krotki', { jsonrpc: '2.0', id: 1, method: 'ping' }), seed());
    expect(res.status).toBe(404);
  });

  it('obsługuje initialize, powiadomienia i paczki', async () => {
    const db = seed();
    const init = await handleRequest(post(SECRET, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }), db);
    const body = await init.json();
    expect(body.result.protocolVersion).toBe('2025-06-18');
    expect(body.result.capabilities.tools).toBeDefined();
    const note = await handleRequest(post(SECRET, { jsonrpc: '2.0', method: 'notifications/initialized' }), db);
    expect(note.status).toBe(202);
    const batch = await handleRequest(post(SECRET, [{ jsonrpc: '2.0', id: 2, method: 'ping' }, { jsonrpc: '2.0', id: 3, method: 'nieznana' }]), db);
    const out = await batch.json();
    expect(out[0].result).toEqual({});
    expect(out[1].error.code).toBe(-32601);
    const get = await handleRequest(new Request(`https://x/functions/v1/fixer-mcp/${SECRET}`), db);
    expect(get.status).toBe(405);
  });
});

describe('przypomnienia na Telegram', () => {
  function stubTelegram(updates = [{ message: { chat: { id: 42, type: 'private' } } }]) {
    const sent = [];
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      const method = String(url).split('/').pop();
      const body = JSON.parse(init.body);
      if (method === 'getUpdates') return new Response(JSON.stringify({ ok: true, result: updates }));
      sent.push(body);
      return new Response(JSON.stringify({ ok: true, result: {} }));
    }));
    return sent;
  }

  it('łączy się z czatem, wysyła poranne podsumowanie raz dziennie', async () => {
    const db = seed();
    const sent = stubTelegram();
    const first = await runReminders(db, new Date('2026-12-09T06:05:00Z')); // 7:05
    expect(first.sent).toBe(1);
    expect(sent[0].text).toContain('połączono');
    expect(sent[1].text).toContain('<b>Fixer — 2026-12-09</b>');
    expect(sent[1].chat_id).toBe('42');
    const again = await runReminders(db, new Date('2026-12-09T06:20:00Z'));
    expect(again.sent).toBe(0);
  });

  it('nie wysyła podsumowania w nocy', async () => {
    const db = seed();
    stubTelegram();
    expect((await runReminders(db, new Date('2026-12-09T02:00:00Z'))).sent).toBe(0);
  });

  it('wysyła przypomnienie z zadania tylko raz i pomija zakończone', async () => {
    const db = seed();
    db.tables.ai_assistant_state.push({ key: 'telegram_chat_id', value: '42' });
    db.tables.organizer_tasks.push({ id: 't9', title: 'Odebrać paczkę', status: 'Do zrobienia', archived: false, reminder_at: '2026-12-09T01:00:00.000Z' });
    db.tables.organizer_tasks.push({ id: 't10', title: 'Zrobione', status: 'Zakończone', archived: false, reminder_at: '2026-12-09T01:00:00.000Z' });
    const sent = stubTelegram();
    expect((await runReminders(db, new Date('2026-12-09T01:10:00Z'))).sent).toBe(1);
    expect(sent[0].text).toContain('Odebrać paczkę');
    expect((await runReminders(db, new Date('2026-12-09T01:25:00Z'))).sent).toBe(0);
  });

  it('bez wiadomości do bota prosi o jej wysłanie', async () => {
    stubTelegram([]);
    const r = await runReminders(seed(), new Date('2026-12-09T06:05:00Z'));
    expect(r.sent).toBe(0);
    expect(r.note).toContain('napisz');
  });

  it('adres przypomnień wymaga sekretu', async () => {
    const res = await handleRequest(new Request('https://x/functions/v1/fixer-mcp/cron/zly', { method: 'POST' }), seed());
    expect(res.status).toBe(404);
  });
});

describe('historia zmian — opisy po polsku', () => {
  it('opisuje zmianę zadania zrozumiale', async () => {
    const db = seed();
    await call(db, 'zmien_zadanie', { id: TASK, status: 'Zakończone' });
    await call(db, 'zmien_klienta', { id: CLIENT, telefon: '601' });
    expect(db.tables.ai_activity_log.map((l) => l.summary)).toEqual([
      'Zadanie „Zadzwonić do dostawcy”: Do zrobienia → Zakończone',
      'Klient Jan Kowalski: telefon'
    ]);
  });
});

describe('sekrety zapisane w bazie', () => {
  it('przyjmuje sekret i token z tabeli ai_assistant_state', async () => {
    delete process.env.MCP_SECRET;
    delete process.env.CRON_SECRET;
    delete process.env.TELEGRAM_BOT_TOKEN;
    const db = seed();
    const dbSecret = 'z-bazy-0123456789abcdefghijkl';
    db.tables.ai_assistant_state.push({ key: 'mcp_secret', value: dbSecret }, { key: 'cron_secret', value: 'cron-z-bazy-0123456789' });
    const req = (path) => new Request(`https://x/functions/v1/fixer-mcp/${path}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) });
    expect((await handleRequest(req(dbSecret), db)).status).toBe(200);
    expect((await handleRequest(req('inny'), db)).status).toBe(404);
    const noToken = await handleRequest(req('cron/cron-z-bazy-0123456789'), db);
    expect(await noToken.json()).toEqual({ sent: 0, note: 'Brak tokenu bota Telegram.' });
    db.tables.ai_assistant_state.push({ key: 'telegram_bot_token', value: 'tok' }, { key: 'reminders_enabled', value: false });
    expect((await runReminders(db)).note).toBe('Przypomnienia wyłączone.');
  });
});

describe('sekcje projektu', () => {
  const PROJ = '66666666-6666-4666-8666-666666666666';
  const SEC_HW = '77777777-7777-4777-8777-777777777777';
  const SEC_SW = '88888888-8888-4888-8888-888888888888';
  function seedProject() {
    const db = seed();
    db.tables.projects.push({ id: PROJ, name: 'Rack Solaris', status: 'W toku', archived: false });
    db.tables.project_task_sections = [
      { id: SEC_HW, project_id: PROJ, name: 'Sprzęt', sort_order: 10, created_at: '2026-12-01' },
      { id: SEC_SW, project_id: PROJ, name: 'Oprogramowanie', sort_order: 20, created_at: '2026-12-01' }
    ];
    db.tables.project_tasks.push(
      { id: 'pt1', project_id: PROJ, section_id: SEC_HW, title: 'Szafa', status: 'Do zrobienia', sort_order: 10, archived: false },
      { id: 'pt2', project_id: PROJ, section_id: SEC_SW, title: 'Instalacja', status: 'Do zrobienia', sort_order: 30, archived: false }
    );
    return db;
  }

  it('szczegoly_projektu pokazuje sekcje i sekcję przy zadaniu', async () => {
    const { data } = await call(seedProject(), 'szczegoly_projektu', { id: PROJ });
    expect(data.sekcje).toEqual([
      { id: SEC_HW, nazwa: 'Sprzęt', zadan: 1 },
      { id: SEC_SW, nazwa: 'Oprogramowanie', zadan: 1 }
    ]);
    expect(data.zadania.map((t) => t.sekcja)).toEqual(['Sprzęt', 'Oprogramowanie']);
  });

  it('dodaje zadanie na koniec wskazanej sekcji (nazwa bez względu na wielkość liter)', async () => {
    const db = seedProject();
    const { data } = await call(db, 'dodaj_zadanie_projektu', { projekt_id: PROJ, sekcja: 'oprogramowanie', tytul: 'Licencje' });
    expect(data.zadanie.sekcja).toBe('Oprogramowanie');
    const row = db.tables.project_tasks.find((t) => t.title === 'Licencje');
    expect(row.section_id).toBe(SEC_SW);
    expect(row.sort_order).toBe(40);
    expect(db.tables.ai_activity_log.at(-1).summary).toBe('Nowe zadanie w projekcie Rack Solaris (sekcja Oprogramowanie): Licencje');
  });

  it('bez sekcji działa jak dotąd, a nieznana sekcja daje listę dostępnych', async () => {
    const db = seedProject();
    await call(db, 'dodaj_zadanie_projektu', { projekt_id: PROJ, tytul: 'Luźne' });
    expect(db.tables.project_tasks.find((t) => t.title === 'Luźne').section_id).toBeNull();
    const bad = await call(db, 'dodaj_zadanie_projektu', { projekt_id: PROJ, sekcja: 'Sieć', tytul: 'X' });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('Sprzęt, Oprogramowanie');
    expect(db.tables.project_tasks.find((t) => t.title === 'X')).toBeUndefined();
  });

  it('przenosi zadanie do innej sekcji i do Bez sekcji', async () => {
    const db = seedProject();
    const { data } = await call(db, 'zmien_zadanie_projektu', { id: 'pt1', sekcja: 'Oprogramowanie' });
    expect(data.zadanie.sekcja).toBe('Oprogramowanie');
    const row = db.tables.project_tasks.find((t) => t.id === 'pt1');
    expect(row.section_id).toBe(SEC_SW);
    expect(row.sort_order).toBe(40);
    expect(db.tables.ai_activity_log.at(-1).summary).toBe('Zadanie w projekcie „Szafa”: sekcja');
    await call(db, 'zmien_zadanie_projektu', { id: 'pt1', sekcja: '' });
    expect(row.section_id).toBeNull();
    const same = await call(db, 'zmien_zadanie_projektu', { id: 'pt2', sekcja: 'Oprogramowanie' });
    expect(same.data.zapisano).toBe(false);
  });
});
