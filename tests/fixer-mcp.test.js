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
  normalizeReportTime,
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

  it('typ zgłoszenia: domyślnie Pogwarancyjna, można ustawić Gwarancyjna i poprawić później', async () => {
    const db = seed();
    const plain = await call(db, 'dodaj_zlecenie_serwisowe', { klient_id: CLIENT, urzadzenie: 'Kamera', usterka: 'Nie działa' });
    expect(plain.data.zlecenie.typ_zgloszenia).toBe('Pogwarancyjna');
    const warranty = await call(db, 'dodaj_zlecenie_serwisowe', { klient_id: CLIENT, urzadzenie: 'Stream Deck', usterka: 'Wada fabryczna', typ_zgloszenia: 'gwarancyjna' });
    expect(warranty.data.zlecenie.typ_zgloszenia).toBe('Gwarancyjna');
    expect(db.tables.service_orders.find((o) => o.id === warranty.data.zlecenie.id).claim_type).toBe('Gwarancyjna');
    expect((await call(db, 'dodaj_zlecenie_serwisowe', { klient_id: CLIENT, urzadzenie: 'A', usterka: 'B', typ_zgloszenia: 'Reklamacja' })).isError).toBe(true);
    const fixed = await call(db, 'uzupelnij_zlecenie', { id_lub_numer: plain.data.zlecenie.numer, typ_zgloszenia: 'Gwarancyjna' });
    expect(fixed.data.zlecenie.typ_zgloszenia).toBe('Gwarancyjna');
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
    expect((await runReminders(db, new Date('2026-12-09T06:05:00Z'))).sent).toBe(0); // 7:05 — przed 8:30
    const first = await runReminders(db, new Date('2026-12-09T07:35:00Z')); // 8:35
    expect(first.sent).toBe(1);
    expect(sent[0].text).toContain('połączono');
    expect(sent[1].text).toContain('<b>Fixer — 2026-12-09</b>');
    expect(sent[1].chat_id).toBe('42');
    const again = await runReminders(db, new Date('2026-12-09T07:50:00Z'));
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
    const r = await runReminders(seed(), new Date('2026-12-09T07:35:00Z'));
    expect(r.sent).toBe(0);
    expect(r.note).toContain('napisz');
  });

  it('adres przypomnień wymaga sekretu', async () => {
    const res = await handleRequest(new Request('https://x/functions/v1/fixer-mcp/cron/zly', { method: 'POST' }), seed());
    expect(res.status).toBe(404);
  });
});

describe('asystent pisze na czacie Fixera', () => {
  const MIKE = 'u-mike';
  function seedChat({ telegram = false, reportTime } = {}) {
    const db = seed();
    db.tables.ai_assistant_state.push({ key: 'chat_recipient_user_id', value: MIKE });
    if (reportTime) db.tables.app_settings = [{ setting_key: 'ai_assistant', setting_value: { report_time: reportTime } }];
    if (!telegram) db.tables.ai_assistant_state.push({ key: 'telegram_enabled', value: false });
    db.created = [];
    db.auth = { admin: { createUser: async (payload) => { db.created.push(payload); return { data: { user: { id: 'u-fixer' } }, error: null }; } } };
    return db;
  }

  it('zakłada konto „Fixer” i rozmowę, wysyła raport o 8:30 raz dziennie', async () => {
    const db = seedChat();
    expect((await runReminders(db, new Date('2026-12-09T07:20:00Z'))).sent).toBe(0); // 8:20
    expect((await runReminders(db, new Date('2026-12-09T07:30:00Z'))).sent).toBe(1); // 8:30
    expect(db.created).toHaveLength(1);
    expect(db.created[0].user_metadata.full_name).toBe('Fixer');
    const profile = db.tables.profiles.find((p) => p.id === 'u-fixer');
    expect(profile).toMatchObject({ full_name: 'Fixer', is_active: false });
    const [conversation] = db.tables.chat_conversations;
    expect(conversation).toMatchObject({ created_by: 'u-fixer', conversation_type: 'private' });
    expect(db.tables.chat_conversation_members.map((m) => m.user_id).sort()).toEqual(['u-fixer', MIKE]);
    const [message] = db.tables.chat_messages;
    expect(message).toMatchObject({ conversation_id: conversation.id, sender_user_id: 'u-fixer', recipient_user_id: null });
    expect(message.message).toContain('Fixer — 2026-12-09');
    expect(message.message).not.toContain('<b>');
    expect((await runReminders(db, new Date('2026-12-09T07:45:00Z'))).sent).toBe(0);
    expect(db.created).toHaveLength(1);
  });

  it('godzina raportu z Ustawień', async () => {
    const db = seedChat({ reportTime: '06:15' });
    expect((await runReminders(db, new Date('2026-12-09T05:00:00Z'))).sent).toBe(0); // 6:00
    expect((await runReminders(db, new Date('2026-12-09T05:15:00Z'))).sent).toBe(1); // 6:15
  });

  it('przypomnienie z zadania trafia na czat i na Telegram', async () => {
    const db = seedChat({ telegram: true });
    db.tables.ai_assistant_state.push({ key: 'telegram_chat_id', value: '42' });
    db.tables.organizer_tasks.push({ id: 't9', title: 'Odebrać paczkę', status: 'Do zrobienia', archived: false, reminder_at: '2026-12-09T01:00:00.000Z' });
    const sent = [];
    vi.stubGlobal('fetch', vi.fn(async (url, init) => { sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ ok: true, result: {} })); }));
    expect((await runReminders(db, new Date('2026-12-09T01:10:00Z'))).sent).toBe(1);
    // Na czacie: kafelek zadania (otwiera zadanie, także z powiadomienia na telefonie).
    expect(db.tables.chat_messages[0].message).toBe('⏰ Przypomnienie\n[[fixer:task:t9|Odebrać paczkę|]]');
    expect(sent[0].text).toContain('<b>Przypomnienie</b>');
  });

  it('usunięta rozmowa jest zakładana od nowa', async () => {
    const db = seedChat();
    await runReminders(db, new Date('2026-12-09T07:30:00Z'));
    db.tables.chat_conversations = [];
    db.tables.chat_conversation_members = [];
    db.tables.organizer_tasks.push({ id: 't9', title: 'Paczka', status: 'Do zrobienia', archived: false, reminder_at: '2026-12-09T07:40:00.000Z' });
    expect((await runReminders(db, new Date('2026-12-09T07:45:00Z'))).sent).toBe(1);
    expect(db.tables.chat_conversations).toHaveLength(1);
    expect(db.tables.chat_messages.at(-1).conversation_id).toBe(db.tables.chat_conversations[0].id);
  });

  it('poprawia błędną godzinę na 08:30', () => {
    expect(normalizeReportTime('7:5')).toBe('08:30');
    expect(normalizeReportTime('7:05')).toBe('07:05');
    expect(normalizeReportTime('25:00')).toBe('08:30');
    expect(normalizeReportTime(undefined)).toBe('08:30');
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

describe('rozszerzenia asystenta (prawa ręka)', () => {
  const PROJ = '66666666-6666-4666-8666-666666666666';
  const PTASK = '77777777-7777-4777-8777-777777777777';
  const MARIUSZ = 'c6aef7ee-441b-4e10-ab57-fcdb41768051';
  const SET = '88888888-8888-4888-8888-888888888888';

  function seedMore() {
    const db = seed();
    Object.assign(db.tables, {
      profiles: [
        { id: MARIUSZ, full_name: 'Mariusz', username: 'maspi80', is_active: true },
        { id: 'p2', full_name: 'Marcin', username: 'marcinp', is_active: true }
      ],
      projects: [{ id: PROJ, project_number: 'PRJ/016/10/12/2026', name: 'Rack Solaris', status: 'Do zrobienia', archived: false, sort_order: -400, start_date: '2026-12-01' }],
      project_task_sections: [{ id: 's1', project_id: PROJ, name: 'Sprzęt', sort_order: 10 }],
      project_tasks: [{ id: PTASK, project_id: PROJ, title: 'Kabel', status: 'Do zrobienia', archived: false, section_id: 's1', sort_order: 10, description: '' }],
      project_task_comments: [{ id: 'c1', task_id: PTASK, body: 'Zamówione', type: 'Komentarz', author: 'Mariusz', created_at: '2026-12-08T10:00:00Z' }],
      app_settings: [
        { setting_key: 'document_settings', setting_value: { numbering: { projects: { prefix: 'PRJ', format: 'PREFIX/NR/DD/MM/YYYY', padding: 3 } } } },
        { setting_key: 'rental_numbering', setting_value: { prefix: 'WYP', format: 'PREFIX/NR/DD/MM/YYYY', padding: 3, defaultReturnDays: 7 } }
      ]
    });
    db.tables.equipment.push(
      { id: SET, name: 'Zestaw Eartec', category: 'Zestaw', status: 'Dostępny', price_day: '100,00', set_items: [{ id: 'k1', name: 'Słuchawki A' }, { id: 'k2', name: 'Słuchawki B' }] },
      { id: 'k1', name: 'Słuchawki A', status: 'Składnik zestawu' },
      { id: 'k2', name: 'Słuchawki B', status: 'Składnik zestawu' }
    );
    db.tables.equipment.find((e) => e.id === 'e3').price_day = '50';
    db.tables.rentals[0].rental_number = 'WYP/015/07/12/2026';
    db.tables.service_orders[1].labor_cost = 100;
    db.tables.service_orders[1].estimate_items = [];
    return db;
  }

  it('zadania: osoba przypisana, przypomnienie i opis w projekcie, komentarze w obu modułach', async () => {
    const db = seedMore();
    const t = await call(db, 'zmien_zadanie', { id: TASK, osoba: 'mariusz' });
    expect(t.data.zadanie.osoba).toBe('Mariusz');
    expect(db.tables.organizer_tasks[0].assignee_id).toBe(MARIUSZ);
    expect((await call(db, 'zmien_zadanie', { id: TASK, osoba: 'Kasia' })).text).toContain('Osoby w Fixerze: Mariusz, Marcin');
    expect((await call(db, 'zmien_zadanie', { id: TASK, osoba: 'Mar' })).text).toContain('Pasuje kilka osób');
    await call(db, 'zmien_zadanie', { id: TASK, osoba: '' });
    expect(db.tables.organizer_tasks[0].assignee_id).toBeNull();

    const added = await call(db, 'dodaj_zadanie_projektu', { projekt_id: PROJ, tytul: 'Listwa', osoba: 'Marcin', przypomnienie: '2026-12-11 08:00' });
    expect(added.data.zadanie.osoba).toBe('Marcin');
    expect(added.data.zadanie.przypomnienie).toBe('2026-12-11T07:00:00.000Z');
    await call(db, 'zmien_zadanie_projektu', { id: PTASK, opis: 'Dłuższy kabel', przypomnienie: '2026-12-12 09:30', osoba: 'Mariusz' });
    const pt = db.tables.project_tasks.find((x) => x.id === PTASK);
    expect([pt.description, pt.reminder_at, pt.assignee_id]).toEqual(['Dłuższy kabel', '2026-12-12T08:30:00.000Z', MARIUSZ]);

    await call(db, 'dodaj_komentarz_do_zadania', { id: PTASK, tresc: 'Dotarło' });
    await call(db, 'dodaj_komentarz_do_zadania', { id: TASK, tresc: 'Oddzwonić' });
    const pc = await call(db, 'komentarze_zadania', { id: PTASK });
    expect(pc.data.komentarze.map((c) => [c.tresc, c.kto, c.rodzaj])).toEqual([['Zamówione', 'Mariusz', 'Komentarz'], ['Dotarło', 'Asystent AI', 'Komentarz']]);
    expect((await call(db, 'komentarze_zadania', { id: TASK })).data.komentarze[0].tresc).toBe('Oddzwonić');
    expect(db.tables.organizer_task_comments[0].type).toBe('Komentarz');
    expect((await call(db, 'komentarze_zadania', { id: 'brak' })).isError).toBe(true);
  });

  it('projekty: nowy projekt z numerem, sekcja, status do historii i z powrotem', async () => {
    const db = seedMore();
    const p = await call(db, 'dodaj_projekt', { nazwa: 'Nowy wóz', klient_id: CLIENT, termin: '2026-12-31' });
    expect(p.data.projekt.numer).toBe('PRJ/017/09/12/2026');
    const row = db.tables.projects.find((x) => x.id === p.data.projekt.id);
    expect([row.sort_order, row.status, row.archived]).toEqual([-500, 'Do zrobienia', false]);

    const s = await call(db, 'dodaj_sekcje', { projekt_id: PROJ, nazwa: 'Oprogramowanie' });
    expect(db.tables.project_task_sections.find((x) => x.id === s.data.sekcja.id).sort_order).toBe(20);
    expect((await call(db, 'dodaj_sekcje', { projekt_id: PROJ, nazwa: 'sprzęt' })).text).toContain('już jest');

    await call(db, 'zmien_projekt', { id: PROJ, status: 'Zakończone' });
    const proj = db.tables.projects.find((x) => x.id === PROJ);
    expect(proj.archived).toBe(true);
    expect(proj.completed_at).toBeTruthy();
    await call(db, 'zmien_projekt', { id: PROJ, status: 'W toku', termin: '2026-12-20', opis: 'Opis' });
    expect([proj.archived, proj.completed_at, proj.due_date, proj.description]).toEqual([false, null, '2026-12-20', 'Opis']);
    expect((await call(db, 'zmien_projekt', { id: PROJ, termin: '2026-11-01' })).text).toContain('przed datą startu');
  });

  it('notatki: tytuł, status i przypięcie', async () => {
    const db = seedMore();
    await call(db, 'zmien_notatke', { id: 'n1', tytul: 'Dostawca kabli', status: 'Archiwum', przypieta: true });
    expect(db.tables.notes[0]).toMatchObject({ title: 'Dostawca kabli', status: 'Archiwum', pinned: true });
    expect((await call(db, 'zmien_notatke', { id: 'n1', status: 'Usunięta' })).isError).toBe(true);
  });

  it('wypożyczenia: nowe wypożyczenie z zestawem, potem zwrot częściowy i zamknięcie', async () => {
    const db = seedMore();
    expect((await call(db, 'dodaj_wypozyczenie', { klient_id: CLIENT, sprzet_id: [EQUIP] })).text).toContain('Aktualny status: Wypożyczony');
    expect((await call(db, 'dodaj_wypozyczenie', { klient_id: CLIENT, sprzet_id: ['k1'] })).text).toContain('składnik zestawu');

    const r = await call(db, 'dodaj_wypozyczenie', { klient_id: CLIENT2, sprzet_id: ['e3', SET], kaucja: '500' });
    expect(r.isError).toBe(false);
    const rental = db.tables.rentals.find((x) => x.id === r.data.wypozyczenie.id);
    expect(rental).toMatchObject({ rental_number: 'WYP/016/09/12/2026', start_date: '2026-12-09', planned_return_date: '2026-12-16', total_price: 184.5, total_deposit: 500, vat_rate: '23', status: 'active' });
    const items = db.tables.rental_items.filter((i) => i.rental_id === rental.id);
    expect(items.map((i) => i.item_type)).toEqual(['single', 'set', 'set_component', 'set_component']);
    expect(db.tables.equipment.filter((e) => ['e3', SET, 'k1', 'k2'].includes(e.id)).every((e) => e.status === 'Wypożyczony')).toBe(true);
    expect(db.tables.ai_activity_log.at(-1).tool).toBe('dodaj_wypozyczenie');

    expect((await call(db, 'przyjmij_zwrot', { id_lub_numer: rental.rental_number })).text).toContain('zamknij');
    const part = await call(db, 'przyjmij_zwrot', { id_lub_numer: rental.rental_number, pozycje: ['zestaw'], zamknij: true, stan: 'Sprawny' });
    expect(part.data.jeszcze_wydane).toEqual(['Sony A7S III']);
    expect(part.data.uwaga).toContain('częściowo');
    expect(rental.status).toBe('partially_returned');
    expect(db.tables.equipment.filter((e) => [SET, 'k1', 'k2'].includes(e.id)).map((e) => e.status)).toEqual(['Dostępny', 'Dostępny', 'Dostępny']);
    expect(items.find((i) => i.item_type === 'set').condition_in).toBe('Sprawny');

    await call(db, 'przyjmij_zwrot', { id_lub_numer: rental.rental_number, zamknij: true });
    expect(rental).toMatchObject({ status: 'returned', actual_return_date: '2026-12-09' });
    expect(db.tables.equipment.find((e) => e.id === 'e3').status).toBe('Dostępny');
  });

  it('serwis: diagnoza, prace i koszt razem', async () => {
    const db = seedMore();
    const r = await call(db, 'uzupelnij_zlecenie', { id_lub_numer: 'SER/2026/11/25', diagnoza: 'Zalany', wykonane_prace: 'Czyszczenie', koszt_czesci: '49,50' });
    expect(r.data.zlecenie).toMatchObject({ diagnoza: 'Zalany', wykonane_prace: 'Czyszczenie', koszt_razem: 149.5 });
    expect((await call(db, 'uzupelnij_zlecenie', { id_lub_numer: 'SER/2026/11/25', koszt_czesci: 'dużo' })).isError).toBe(true);
    db.tables.service_orders[1].estimate_items = [{ amount: 300 }];
    db.tables.service_orders[1].total_cost = 300;
    const est = await call(db, 'uzupelnij_zlecenie', { id_lub_numer: 'SER/2026/11/25', koszt_robocizny: '10' });
    expect(est.data.zlecenie.koszt_razem).toBe(300);
    expect(est.data.uwaga).toContain('kosztorysu');
  });

  it('kalendarz: urlop, blokada, dzień wolny i godzina końca', async () => {
    const db = seedMore();
    expect((await call(db, 'dodaj_wydarzenie', { rodzaj: 'urlop', data: '2026-12-21' })).text).toContain('podaj osobę');
    const v = await call(db, 'dodaj_wydarzenie', { rodzaj: 'urlop', data: '2026-12-21', data_konca: '2026-12-23', osoba: 'Marcin' });
    expect(v.data).toMatchObject({ rodzaj: 'urlop', osoba: 'Marcin', do: '2026-12-23' });
    const vac = db.tables.calendar_events.find((e) => e.id === v.data.id);
    expect(vac).toMatchObject({ kind: 'vacation', person_id: 'p2', title: 'Urlop', all_day: true, start_at: '2026-12-20T23:00:00.000Z', end_at: '2026-12-23T22:59:00.000Z' });

    const b = await call(db, 'dodaj_wydarzenie', { rodzaj: 'blokada', data: '2026-12-10', godzina: '10:00', osoba: 'Mariusz', tytul: 'Dentysta' });
    expect(db.tables.calendar_events.find((e) => e.id === b.data.id)).toMatchObject({ kind: 'block', end_at: '2026-12-10T10:00:00.000Z' });
    expect((await call(db, 'dodaj_wydarzenie', { rodzaj: 'dzien_wolny', data: '2026-12-24', godzina: '10:00', tytul: 'Wigilia' })).text).toContain('cały dzień');
    await call(db, 'dodaj_wydarzenie', { rodzaj: 'dzien_wolny', data: '2026-12-24', tytul: 'Wigilia' });

    const cal = await call(db, 'kalendarz', { od: '2026-12-22', do: '2026-12-24' });
    expect(cal.data.pozycje.map((p) => `${p.rodzaj}|${p.tytul}|${p.osoba ?? ''}`)).toEqual(['urlop|Urlop|Marcin', 'dzień wolny firmy|Wigilia|']);

    await call(db, 'zmien_wydarzenie', { id: 'ev1', godzina_konca: '11:00' });
    expect(db.tables.calendar_events.find((e) => e.id === 'ev1').end_at).toBe('2026-12-09T10:00:00.000Z');
    await call(db, 'zmien_wydarzenie', { id: 'ev1', data: '2026-12-10' });
    expect(db.tables.calendar_events.find((e) => e.id === 'ev1')).toMatchObject({ start_at: '2026-12-10T09:30:00.000Z', end_at: '2026-12-10T10:00:00.000Z' });
    expect((await call(db, 'zmien_wydarzenie', { id: 'ev1', godzina_konca: '08:00' })).text).toContain('przed początkiem');
  });

  it('nadal nie ma narzędzi do usuwania, a każda zmiana jest w historii', async () => {
    expect(TOOLS.some((t) => /usun|skasuj|delete/i.test(t.name))).toBe(false);
    const db = seedMore();
    await call(db, 'zmien_notatke', { id: 'n1', przypieta: true });
    await call(db, 'dodaj_sekcje', { projekt_id: PROJ, nazwa: 'Inne' });
    expect(db.tables.ai_activity_log.map((l) => l.tool)).toEqual(['zmien_notatke', 'dodaj_sekcje']);
  });
});
