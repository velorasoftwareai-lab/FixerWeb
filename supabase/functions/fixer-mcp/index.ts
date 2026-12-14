// @ts-nocheck
// Fixer — serwer MCP dla asystenta AI (Claude, później Gemini).
//
// Jeden plik, żeby dało się go wkleić w edytorze funkcji w panelu Supabase.
// Adresy (po wdrożeniu jako funkcja „fixer-mcp”, bez weryfikacji JWT):
//   POST /functions/v1/fixer-mcp/<MCP_SECRET>       — połączenie dla asystenta (protokół MCP)
//   POST /functions/v1/fixer-mcp/cron/<CRON_SECRET> — przypomnienia na Telegram (co 15 minut, pg_cron)
//
// Zasady bezpieczeństwa:
//   - asystent NIE MA żadnej czynności usuwania; zmiany tylko przez narzędzia z listy poniżej,
//   - każda zmiana trafia do tabeli ai_activity_log (stan przed i po),
//   - ustawienia, użytkownicy, uprawnienia i kopie zapasowe są poza zasięgiem asystenta.
//
// Sekrety: MCP_SECRET, CRON_SECRET, TELEGRAM_BOT_TOKEN (opcjonalnie TELEGRAM_CHAT_ID) — jako sekrety funkcji
// albo w tabeli ai_assistant_state (klucze mcp_secret, cron_secret, telegram_bot_token; tabela niewidoczna w programie).
// SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY Supabase podaje funkcji sam.

import { createClient } from 'npm:@supabase/supabase-js@2';

const SERVER_NAME = 'fixer';
const SERVER_VERSION = '1.0.0';
const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const TIME_ZONE = 'Europe/Warsaw';
const ACTOR = 'Asystent AI';

const WORK_STATUSES = ['Do zrobienia', 'W toku', 'Wstrzymane', 'Zakończone', 'Anulowane'];
const DONE_WORK_STATUSES = ['Zakończone', 'Anulowane', 'Zrobione'];
const WORK_PRIORITIES = ['Niski', 'Normalny', 'Wysoki', 'Pilny'];
const SERVICE_STATUSES = ['Przyjęte', 'W diagnozie', 'Oczekuje na części', 'W naprawie', 'Serwis.Zew', 'Gotowe do odbioru', 'Wydane', 'Anulowane'];
const CLOSED_SERVICE_STATUSES = ['Wydane', 'Anulowane'];
const ACTIVE_RENTAL_STATUSES = ['active', 'partially_returned'];
const RENTAL_STATUS_LABELS = { active: 'wydane', partially_returned: 'częściowo zwrócone', returned: 'zwrócone', draft: 'szkic', cancelled: 'anulowane' };
const CLIENT_TYPES = ['Firma', 'Osoba prywatna'];
// Typ zgłoszenia w zleceniu serwisowym — te same wartości co w programie (domyślnie Pogwarancyjna).
const CLAIM_TYPES = ['Gwarancyjna', 'Pogwarancyjna'];
const CLAIM_TYPE_INFO = 'Typ zgłoszenia: Gwarancyjna (reklamacja, naprawa w ramach gwarancji) albo Pogwarancyjna (naprawa odpłatna)';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id, x-client-info, apikey',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS'
};

// ---------------------------------------------------------------------------
// Pomocnicze
// ---------------------------------------------------------------------------

export class UserError extends Error {}

function env(name) {
  return (globalThis.Deno?.env?.get?.(name) ?? globalThis.process?.env?.[name] ?? '').trim();
}

function text(value) {
  return String(value ?? '').trim();
}

function limitOf(value, fallback = 20, max = 100) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), max) : fallback;
}

export function localDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function localTime(date = new Date()) {
  return new Intl.DateTimeFormat('pl-PL', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
}

export function addDays(iso, days) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(fromIso, toIso) {
  return Math.round((Date.parse(`${toIso}T12:00:00Z`) - Date.parse(`${fromIso}T12:00:00Z`)) / 86400000);
}

export function requireDate(value, field) {
  const v = text(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T12:00:00Z`))) {
    throw new UserError(`Pole „${field}” musi być datą w formacie RRRR-MM-DD.`);
  }
  return v;
}

function optionalDate(value, field) {
  return value === undefined || value === null || value === '' ? null : requireDate(value, field);
}

// Czas lokalny (Polska) „RRRR-MM-DD GG:MM” albo ISO → znacznik ISO w UTC.
export function toTimestamp(value, field) {
  const v = text(value);
  if (!v) return null;
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(v)) {
    const t = Date.parse(v);
    if (Number.isNaN(t)) throw new UserError(`Pole „${field}” ma zły format.`);
    return new Date(t).toISOString();
  }
  const m = v.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/);
  if (!m) throw new UserError(`Pole „${field}” musi mieć format RRRR-MM-DD GG:MM.`);
  const [, day, hh = '9', mm = '00'] = m;
  const guess = Date.parse(`${day}T${hh.padStart(2, '0')}:${mm}:00Z`);
  // przesunięcie strefy Polski w tej chwili (zima +1, lato +2)
  const offsetFor = (t) => {
    const local = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(t));
    const g = (type) => Number(local.find((p) => p.type === type)?.value);
    const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'));
    return asUtc - t;
  };
  const t = guess - offsetFor(guess);
  return new Date(guess - offsetFor(t)).toISOString();
}

function oneOf(value, allowed, field, fallback = null) {
  const v = text(value);
  if (!v) return fallback;
  const hit = allowed.find((a) => a.toLowerCase() === v.toLowerCase());
  if (!hit) throw new UserError(`Pole „${field}” może mieć wartość: ${allowed.join(', ')}.`);
  return hit;
}

// Do zapytań „ilike”: usuwa znaki, które psują filtr PostgREST.
export function searchTerm(value) {
  return text(value).replace(/[%,()*\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

function orIlike(columns, term) {
  return columns.map((c) => `${c}.ilike.%${term}%`).join(',');
}

export function htmlToText(html) {
  return String(html ?? '')
    .replace(/<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function textToHtml(value) {
  const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return String(value ?? '')
    .split(/\r?\n/)
    .map((line) => `<p>${escape(line)}</p>`)
    .join('');
}

function short(value, max = 300) {
  const v = text(value);
  return v.length > max ? `${v.slice(0, max)}…` : v;
}

function clean(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) continue;
    out[k] = v;
  }
  return out;
}

async function q(promise) {
  const { data, error } = await promise;
  if (error) throw new Error(error.message || 'Błąd bazy danych.');
  return data;
}

async function clientNames(db, ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {};
  const rows = await q(db.from('clients').select('id, name, phone').in('id', unique));
  return Object.fromEntries(rows.map((r) => [r.id, r]));
}

async function logAction(db, entry) {
  await q(db.from('ai_activity_log').insert({
    actor: ACTOR,
    tool: entry.tool,
    table_name: entry.table,
    record_id: entry.id ?? null,
    action: entry.action,
    summary: entry.summary,
    before_data: entry.before ?? null,
    after_data: entry.after ?? null
  }));
}

const FIELD_LABELS = {
  title: 'tytuł', description: 'opis', status: 'status', priority: 'priorytet', due_date: 'termin', reminder_at: 'przypomnienie',
  name: 'nazwa', phone: 'telefon', email: 'e-mail', street: 'ulica', building_number: 'nr budynku', postal_code: 'kod pocztowy',
  city: 'miasto', nip: 'NIP', contact_person: 'osoba kontaktowa', notes: 'uwagi', type: 'rodzaj', start_at: 'termin', location: 'miejsce', section_id: 'sekcja',
  assignee_id: 'osoba', end_at: 'koniec', start_date: 'start', archived: 'historia', pinned: 'przypięcie', diagnosis: 'diagnoza', claim_type: 'typ zgłoszenia',
  work_performed: 'wykonane prace', labor_cost: 'koszt robocizny', parts_cost: 'koszt części', other_cost: 'inne koszty', total_cost: 'koszt razem'
};

function changedFields(patch) {
  const labels = Object.keys(patch).map((k) => FIELD_LABELS[k]).filter(Boolean);
  return [...new Set(labels)].join(', ');
}

function statusChange(before, patch) {
  return patch.status && patch.status !== before.status ? `${before.status ?? '—'} → ${patch.status}` : changedFields(patch);
}

// Zmiana jednego rekordu: odczyt „przed”, zapis, odczyt „po”, wpis do historii.
async function updateRecord(db, tool, table, id, patch, summary) {
  const before = await q(db.from(table).select('*').eq('id', id).maybeSingle());
  if (!before) throw new UserError('Nie znaleziono rekordu o podanym id.');
  const after = await q(db.from(table).update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).select('*').single());
  const changedBefore = {};
  const changedAfter = {};
  for (const key of Object.keys(patch)) {
    changedBefore[key] = before[key];
    changedAfter[key] = after[key];
  }
  const summaryText = typeof summary === 'function' ? summary(before, after) : summary;
  await logAction(db, { tool, table, id, action: 'update', summary: summaryText, before: changedBefore, after: changedAfter });
  return after;
}

async function insertRecord(db, tool, table, row, summary) {
  const created = await q(db.from(table).insert(row).select('*').single());
  await logAction(db, { tool, table, id: created.id, action: 'insert', summary, after: created });
  return created;
}

// ---------------------------------------------------------------------------
// Odczyt
// ---------------------------------------------------------------------------

function rentalOut(r, clients, today) {
  const c = clients[r.client_id];
  const overdue = ACTIVE_RENTAL_STATUSES.includes(r.status) && r.planned_return_date && r.planned_return_date < today
    ? daysBetween(r.planned_return_date, today) : 0;
  return clean({
    id: r.id,
    numer: r.rental_number,
    klient: c?.name,
    telefon_klienta: c?.phone,
    status: RENTAL_STATUS_LABELS[r.status] ?? r.status,
    od: r.start_date,
    termin_zwrotu: r.planned_return_date,
    zwrocono: r.actual_return_date,
    dni_po_terminie: overdue || undefined,
    kaucja: r.total_deposit,
    wartosc: r.total_price,
    uwagi: short(r.notes, 200)
  });
}

function serviceOut(o, clients, today) {
  const c = clients[o.client_id];
  const overdue = !CLOSED_SERVICE_STATUSES.includes(o.status) && o.status !== 'Gotowe do odbioru' && o.planned_date && o.planned_date < today
    ? daysBetween(o.planned_date, today) : 0;
  return clean({
    id: o.id,
    numer: o.service_number,
    klient: c?.name,
    telefon_klienta: c?.phone,
    status: o.status,
    priorytet: o.priority,
    typ_zgloszenia: o.claim_type,
    urzadzenie: [o.customer_device_name, o.customer_device_brand, o.customer_device_model].filter(Boolean).join(' '),
    nr_seryjny: o.customer_device_serial,
    przyjeto: o.accepted_date,
    planowany_termin: o.planned_date,
    dni_po_terminie: overdue || undefined,
    usterka: short(o.fault_description, 200),
    serwis_zewnetrzny: o.external_service,
    koszt: o.total_cost
  });
}

function taskOut(t, today, people = {}) {
  return clean({
    id: t.id,
    tytul: t.title,
    opis: short(t.description, 200),
    status: t.status,
    priorytet: t.priority,
    termin: t.due_date,
    przypomnienie: t.reminder_at,
    kategoria: t.category,
    po_terminie: t.due_date && t.due_date < today && !DONE_WORK_STATUSES.includes(t.status) ? true : undefined,
    osoba: t.assignee_id ? (people[t.assignee_id] ?? 'nieznana osoba') : undefined,
    powiazane: t.linked_label
  });
}

async function listTasks(db, args) {
  const today = localDate();
  let query = db.from('organizer_tasks').select('*').eq('archived', false);
  const scope = text(args.zakres) || 'otwarte';
  if (scope === 'otwarte') query = query.not('status', 'in', `(${DONE_WORK_STATUSES.map((s) => `"${s}"`).join(',')})`);
  if (scope === 'zakonczone') query = query.in('status', DONE_WORK_STATUSES);
  if (args.termin_do) query = query.lte('due_date', requireDate(args.termin_do, 'termin_do'));
  const term = searchTerm(args.szukaj);
  if (term) query = query.or(orIlike(['title', 'description', 'category', 'linked_label'], term));
  const rows = await q(query.order('due_date', { ascending: true, nullsFirst: false }).limit(limitOf(args.limit, 30)));
  const people = await peopleNames(db);
  return { dzis: today, zadania: rows.map((t) => taskOut(t, today, people)) };
}

async function listRentals(db, args) {
  const today = localDate();
  let query = db.from('rentals').select('*');
  const scope = text(args.zakres) || 'aktywne';
  if (scope === 'aktywne') query = query.in('status', ACTIVE_RENTAL_STATUSES);
  if (scope === 'po_terminie') query = query.in('status', ACTIVE_RENTAL_STATUSES).lt('planned_return_date', today);
  if (scope === 'zwrot_w_dniu') query = query.in('status', ACTIVE_RENTAL_STATUSES).eq('planned_return_date', requireDate(args.data ?? today, 'data'));
  const term = searchTerm(args.szukaj);
  if (term) {
    const clients = await q(db.from('clients').select('id').ilike('name', `%${term}%`).limit(50));
    const ids = clients.map((c) => c.id);
    query = ids.length ? query.or(`rental_number.ilike.%${term}%,client_id.in.(${ids.join(',')})`) : query.ilike('rental_number', `%${term}%`);
  }
  const rows = await q(query.order(scope === 'wszystkie' ? 'start_date' : 'planned_return_date', { ascending: scope !== 'wszystkie' }).limit(limitOf(args.limit, 30)));
  const clients = await clientNames(db, rows.map((r) => r.client_id));
  return { dzis: today, wypozyczenia: rows.map((r) => rentalOut(r, clients, today)) };
}

async function findRental(db, args) {
  const key = text(args.id_lub_numer);
  if (!key) throw new UserError('Podaj id lub numer wypożyczenia.');
  const isUuid = /^[0-9a-f-]{36}$/i.test(key);
  const rows = await q(isUuid ? db.from('rentals').select('*').eq('id', key) : db.from('rentals').select('*').ilike('rental_number', `%${searchTerm(key)}%`).limit(5));
  if (!rows.length) throw new UserError('Nie znaleziono takiego wypożyczenia.');
  if (rows.length > 1) throw new UserError(`Pasuje kilka wypożyczeń: ${rows.map((r) => r.rental_number).join(', ')}. Podaj pełny numer.`);
  return rows[0];
}

async function rentalDetails(db, args) {
  const today = localDate();
  const r = await findRental(db, args);
  const clients = await clientNames(db, [r.client_id]);
  const items = await q(db.from('rental_items').select('*').eq('rental_id', r.id).order('created_at'));
  return {
    ...rentalOut(r, clients, today),
    uwagi: r.notes,
    pozycje: items.map((i) => clean({
      nazwa: i.name_snapshot,
      nr_seryjny: i.serial_snapshot,
      nr_inwentarzowy: i.inventory_number_snapshot,
      status: i.status === 'issued' ? 'wydane' : i.status === 'returned' ? 'zwrócone' : i.status,
      termin_zwrotu: i.planned_return_date,
      zwrocono: i.returned_at,
      uszkodzenia: i.damage_notes
    }))
  };
}

async function listService(db, args) {
  const today = localDate();
  let query = db.from('service_orders').select('*');
  const scope = text(args.zakres) || 'otwarte';
  if (scope === 'otwarte') query = query.not('status', 'in', `(${CLOSED_SERVICE_STATUSES.map((s) => `"${s}"`).join(',')})`);
  if (args.status) query = query.eq('status', oneOf(args.status, SERVICE_STATUSES, 'status'));
  const term = searchTerm(args.szukaj);
  if (term) {
    const clients = await q(db.from('clients').select('id').ilike('name', `%${term}%`).limit(50));
    const cols = orIlike(['service_number', 'customer_device_name', 'customer_device_brand', 'customer_device_model', 'customer_device_serial', 'fault_description', 'external_rma_number'], term);
    query = query.or(clients.length ? `${cols},client_id.in.(${clients.map((c) => c.id).join(',')})` : cols);
  }
  const rows = await q(query.order('created_at', { ascending: false }).limit(limitOf(args.limit, 30)));
  const clients = await clientNames(db, rows.map((r) => r.client_id));
  return { dzis: today, zlecenia: rows.map((o) => serviceOut(o, clients, today)) };
}

async function findServiceOrder(db, key) {
  const k = text(key);
  if (!k) throw new UserError('Podaj id lub numer zlecenia.');
  const isUuid = /^[0-9a-f-]{36}$/i.test(k);
  const rows = await q(isUuid ? db.from('service_orders').select('*').eq('id', k) : db.from('service_orders').select('*').ilike('service_number', `%${searchTerm(k)}%`).limit(5));
  if (!rows.length) throw new UserError('Nie znaleziono takiego zlecenia.');
  const exact = rows.find((r) => r.service_number === k);
  if (exact) return exact;
  if (rows.length > 1) throw new UserError(`Pasuje kilka zleceń: ${rows.map((r) => r.service_number).join(', ')}. Podaj pełny numer.`);
  return rows[0];
}

async function serviceDetails(db, args) {
  const today = localDate();
  const o = await findServiceOrder(db, args.id_lub_numer);
  const clients = await clientNames(db, [o.client_id]);
  const progress = await q(db.from('service_order_progress').select('*').eq('service_order_id', o.id).order('created_at'));
  return {
    ...serviceOut(o, clients, today),
    usterka: o.fault_description,
    diagnoza: o.diagnosis,
    wykonane_prace: o.work_performed,
    czesci: o.parts_materials,
    stan_przy_przyjeciu: o.intake_condition,
    akcesoria: o.intake_accessories,
    uwagi_wewnetrzne: o.internal_notes,
    rma: o.external_rma_number,
    postep: progress.map((p) => ({ kiedy: p.created_at, wpis: p.entry_text, kto: p.operator_name }))
  };
}

// Wpisy ręczne z kalendarza, które zachodzą na podany okres (także wielodniowe, np. urlop zaczęty wcześniej).
async function manualEvents(db, from, to) {
  const startMs = Date.parse(toTimestamp(`${from} 00:00`, 'od'));
  const endTs = toTimestamp(`${addDays(to, 1)} 00:00`, 'do');
  const [rows, people] = await Promise.all([
    q(db.from('calendar_events').select('*').gte('start_at', toTimestamp(`${addDays(from, -62)} 00:00`, 'od')).lt('start_at', endTs).order('start_at')),
    peopleNames(db)
  ]);
  return rows
    .filter((e) => Date.parse(e.start_at) >= startMs || (e.end_at && Date.parse(e.end_at) >= startMs))
    .map((e) => {
      const day = localDate(new Date(e.start_at));
      const endDay = e.end_at ? localDate(new Date(e.end_at)) : day;
      return clean({
        data: day,
        do: endDay > day ? endDay : undefined,
        godzina: e.all_day ? undefined : localTime(new Date(e.start_at)),
        koniec: !e.all_day && e.end_at ? localTime(new Date(e.end_at)) : undefined,
        rodzaj: EVENT_KIND_LABELS[e.kind ?? 'event'] ?? 'wydarzenie',
        osoba: e.person_id ? people[e.person_id] : undefined,
        tytul: e.title,
        miejsce: e.location,
        opis: short(e.description, 150),
        id: e.id
      });
    });
}

async function calendar(db, args) {
  const from = requireDate(args.od ?? localDate(), 'od');
  const to = requireDate(args.do ?? addDays(from, 6), 'do');
  if (daysBetween(from, to) > 62) throw new UserError('Zakres kalendarza może mieć najwyżej 62 dni.');
  const [events, returns, starts, tasks, service] = await Promise.all([
    manualEvents(db, from, to),
    q(db.from('rentals').select('*').in('status', ACTIVE_RENTAL_STATUSES).gte('planned_return_date', from).lte('planned_return_date', to)),
    q(db.from('rentals').select('*').gte('start_date', from).lte('start_date', to)),
    q(db.from('organizer_tasks').select('*').eq('archived', false).gte('due_date', from).lte('due_date', to)),
    q(db.from('service_orders').select('*').not('status', 'in', `(${CLOSED_SERVICE_STATUSES.map((s) => `"${s}"`).join(',')})`).gte('planned_date', from).lte('planned_date', to))
  ]);
  const clients = await clientNames(db, [...returns, ...starts, ...service].map((r) => r.client_id));
  const items = [
    ...events,
    ...returns.map((r) => ({ data: r.planned_return_date, rodzaj: 'zwrot wypożyczenia', tytul: `${r.rental_number} — ${clients[r.client_id]?.name ?? ''}`, id: r.id })),
    ...starts.map((r) => ({ data: r.start_date, rodzaj: 'wydanie wypożyczenia', tytul: `${r.rental_number} — ${clients[r.client_id]?.name ?? ''}`, id: r.id })),
    ...tasks.map((t) => ({ data: t.due_date, rodzaj: 'termin zadania', tytul: t.title, status: t.status, id: t.id })),
    ...service.map((o) => ({ data: o.planned_date, rodzaj: 'termin serwisu', tytul: `${o.service_number} — ${clients[o.client_id]?.name ?? ''}`, status: o.status, id: o.id }))
  ].sort((a, b) => `${a.data}${a.godzina ?? ''}`.localeCompare(`${b.data}${b.godzina ?? ''}`));
  return { od: from, do: to, pozycje: items };
}

async function searchClients(db, args) {
  const term = searchTerm(args.szukaj);
  if (!term) throw new UserError('Podaj, czego szukać.');
  const rows = await q(db.from('clients').select('*').or(orIlike(['name', 'phone', 'email', 'city', 'nip', 'contact_person'], term)).order('name').limit(limitOf(args.limit, 20)));
  return { klienci: rows.map((c) => clean({ id: c.id, nazwa: c.name, rodzaj: c.type, telefon: c.phone, email: c.email, miasto: c.city, osoba_kontaktowa: c.contact_person })) };
}

async function clientDetails(db, args) {
  const today = localDate();
  const id = text(args.id);
  const c = await q(db.from('clients').select('*').eq('id', id).maybeSingle());
  if (!c) throw new UserError('Nie znaleziono klienta o takim id. Najpierw użyj szukaj_klienta.');
  const [rentals, service] = await Promise.all([
    q(db.from('rentals').select('*').eq('client_id', id).order('start_date', { ascending: false }).limit(15)),
    q(db.from('service_orders').select('*').eq('client_id', id).order('created_at', { ascending: false }).limit(15))
  ]);
  const map = { [c.id]: c };
  return {
    klient: clean({
      id: c.id, nazwa: c.name, rodzaj: c.type, grupa: c.client_kind, telefon: c.phone, email: c.email,
      adres: [c.street, c.building_number && `${c.building_number}${c.apartment_number ? `/${c.apartment_number}` : ''}`, c.postal_code, c.city].filter(Boolean).join(' '),
      nip: c.nip, osoba_kontaktowa: c.contact_person, uwagi: c.notes
    }),
    wypozyczenia: rentals.map((r) => rentalOut(r, map, today)),
    serwis: service.map((o) => serviceOut(o, map, today))
  };
}

async function searchEquipment(db, args) {
  const term = searchTerm(args.szukaj);
  if (!term) throw new UserError('Podaj, czego szukać.');
  const rows = await q(db.from('equipment').select('*').or(orIlike(['name', 'brand', 'model', 'serial', 'inventory_number', 'barcode', 'category'], term)).order('name').limit(limitOf(args.limit, 20)));
  const ids = rows.map((r) => r.id);
  const issued = ids.length ? await q(db.from('rental_items').select('equipment_id, planned_return_date, rental_id').in('equipment_id', ids).eq('status', 'issued')) : [];
  const rentalIds = [...new Set(issued.map((i) => i.rental_id))];
  const rentals = rentalIds.length ? await q(db.from('rentals').select('id, rental_number, client_id').in('id', rentalIds)) : [];
  const clients = await clientNames(db, rentals.map((r) => r.client_id));
  const date = args.data ? requireDate(args.data, 'data') : null;
  return {
    sprzet: rows.map((e) => {
      const out = issued.find((i) => i.equipment_id === e.id);
      const rental = out && rentals.find((r) => r.id === out.rental_id);
      return clean({
        id: e.id, nazwa: e.name, marka: e.brand, model: e.model, kategoria: e.category, nr_seryjny: e.serial, nr_inwentarzowy: e.inventory_number,
        status: e.status, lokalizacja: e.location, cena_doba: e.price_day, kaucja: e.deposit,
        wypozyczony_w: rental ? `${rental.rental_number} (${clients[rental.client_id]?.name ?? ''}), zwrot ${out.planned_return_date ?? 'bez terminu'}` : undefined,
        wolny_w_dniu: date ? (!out || (out.planned_return_date && out.planned_return_date < date)) && !['Uszkodzony', 'Wybrakowany'].includes(e.status) : undefined
      });
    })
  };
}

async function searchNotes(db, args) {
  const term = searchTerm(args.szukaj);
  let query = db.from('notes').select('*');
  if (term) query = query.or(orIlike(['title', 'content'], term));
  const rows = await q(query.order('updated_at', { ascending: false }).limit(limitOf(args.limit, 15)));
  return { notatki: rows.map((n) => clean({ id: n.id, tytul: n.title, tresc: short(htmlToText(n.content), 1500), status: n.status, przypieta: n.pinned || undefined, zmieniona: n.updated_at })) };
}

async function listProjects(db, args) {
  let query = db.from('projects').select('*').eq('archived', false);
  if ((text(args.zakres) || 'otwarte') === 'otwarte') query = query.not('status', 'in', `(${DONE_WORK_STATUSES.map((s) => `"${s}"`).join(',')})`);
  const term = searchTerm(args.szukaj);
  if (term) query = query.or(orIlike(['name', 'project_number', 'description'], term));
  const rows = await q(query.order('due_date', { ascending: true, nullsFirst: false }).limit(limitOf(args.limit, 30)));
  const clients = await clientNames(db, rows.map((p) => p.client_id));
  return { projekty: rows.map((p) => clean({ id: p.id, numer: p.project_number, nazwa: p.name, klient: clients[p.client_id]?.name, status: p.status, priorytet: p.priority, termin: p.due_date })) };
}

async function projectDetails(db, args) {
  const today = localDate();
  const p = await q(db.from('projects').select('*').eq('id', text(args.id)).maybeSingle());
  if (!p) throw new UserError('Nie znaleziono projektu o takim id. Najpierw użyj lista_projektow.');
  const [tasks, sections] = await Promise.all([
    q(db.from('project_tasks').select('*').eq('project_id', p.id).eq('archived', false).order('sort_order', { ascending: true, nullsFirst: false })),
    projectSections(db, p.id)
  ]);
  const clients = await clientNames(db, [p.client_id]);
  const people = await peopleNames(db);
  const sectionName = Object.fromEntries(sections.map((s) => [s.id, s.name]));
  return {
    projekt: clean({ id: p.id, numer: p.project_number, nazwa: p.name, opis: short(p.description, 800), klient: clients[p.client_id]?.name, status: p.status, priorytet: p.priority, start: p.start_date, termin: p.due_date, w_historii: p.archived || undefined }),
    sekcje: sections.map((s) => ({ id: s.id, nazwa: s.name, zadan: tasks.filter((t) => t.section_id === s.id).length })),
    zadania: tasks.map((t) => clean({ ...taskOut(t, today, people), sekcja: sectionName[t.section_id] ?? 'Bez sekcji' }))
  };
}

export async function daySummary(db, day = localDate()) {
  const [returns, overdue, tasks, service, events, people] = await Promise.all([
    q(db.from('rentals').select('*').in('status', ACTIVE_RENTAL_STATUSES).eq('planned_return_date', day)),
    q(db.from('rentals').select('*').in('status', ACTIVE_RENTAL_STATUSES).lt('planned_return_date', day)),
    q(db.from('organizer_tasks').select('*').eq('archived', false).not('status', 'in', `(${DONE_WORK_STATUSES.map((s) => `"${s}"`).join(',')})`).lte('due_date', day).order('due_date')),
    q(db.from('service_orders').select('*').not('status', 'in', `(${CLOSED_SERVICE_STATUSES.map((s) => `"${s}"`).join(',')})`).order('planned_date', { ascending: true, nullsFirst: false })),
    manualEvents(db, day, day),
    peopleNames(db)
  ]);
  const clients = await clientNames(db, [...returns, ...overdue, ...service].map((r) => r.client_id));
  const serviceRows = service.map((o) => serviceOut(o, clients, day));
  return {
    dzien: day,
    zwroty_dzis: returns.map((r) => rentalOut(r, clients, day)),
    wypozyczenia_po_terminie: overdue.map((r) => rentalOut(r, clients, day)),
    zadania_na_dzis_i_zalegle: tasks.map((t) => taskOut(t, day, people)),
    serwis_gotowe_do_odbioru: serviceRows.filter((o) => o.status === 'Gotowe do odbioru'),
    serwis_po_terminie: serviceRows.filter((o) => o.dni_po_terminie),
    serwis_otwarte_razem: serviceRows.length,
    wydarzenia_dzis: events.map((e) => clean({ godzina: e.godzina ?? 'cały dzień', tytul: e.rodzaj === 'wydarzenie' ? e.tytul : `${e.rodzaj}${e.osoba ? ` (${e.osoba})` : ''}: ${e.tytul}`, miejsce: e.miejsce }))
  };
}

async function searchAll(db, args) {
  const term = searchTerm(args.szukaj);
  if (!term) throw new UserError('Podaj, czego szukać.');
  const [clients, equipment, rentals, service, tasks, notes, projects] = await Promise.all([
    q(db.from('clients').select('id, name, phone').or(orIlike(['name', 'phone', 'email', 'nip'], term)).limit(8)),
    q(db.from('equipment').select('id, name, serial, status').or(orIlike(['name', 'serial', 'inventory_number', 'model'], term)).limit(8)),
    q(db.from('rentals').select('id, rental_number, status').ilike('rental_number', `%${term}%`).limit(8)),
    q(db.from('service_orders').select('id, service_number, status, customer_device_name').or(orIlike(['service_number', 'customer_device_name', 'customer_device_serial', 'fault_description'], term)).limit(8)),
    q(db.from('organizer_tasks').select('id, title, status, due_date').or(orIlike(['title', 'description'], term)).limit(8)),
    q(db.from('notes').select('id, title').or(orIlike(['title', 'content'], term)).limit(8)),
    q(db.from('projects').select('id, name, status').or(orIlike(['name', 'project_number', 'description'], term)).limit(8))
  ]);
  return clean({
    klienci: clients.map((c) => ({ id: c.id, nazwa: c.name, telefon: c.phone })),
    sprzet: equipment.map((e) => ({ id: e.id, nazwa: e.name, nr_seryjny: e.serial, status: e.status })),
    wypozyczenia: rentals.map((r) => ({ id: r.id, numer: r.rental_number, status: RENTAL_STATUS_LABELS[r.status] ?? r.status })),
    serwis: service.map((o) => ({ id: o.id, numer: o.service_number, status: o.status, urzadzenie: o.customer_device_name })),
    zadania: tasks.map((t) => ({ id: t.id, tytul: t.title, status: t.status, termin: t.due_date })),
    notatki: notes.map((n) => ({ id: n.id, tytul: n.title })),
    projekty: projects.map((p) => ({ id: p.id, nazwa: p.name, status: p.status }))
  });
}

async function activityHistory(db, args) {
  const rows = await q(db.from('ai_activity_log').select('*').order('created_at', { ascending: false }).limit(limitOf(args.limit, 20, 50)));
  return { historia: rows.map((r) => ({ kiedy: r.created_at, czynnosc: r.tool, opis: r.summary })) };
}

// ---------------------------------------------------------------------------
// Zmiany (bez usuwania)
// ---------------------------------------------------------------------------

async function addTask(db, args) {
  const title = text(args.tytul);
  if (!title) throw new UserError('Podaj tytuł zadania.');
  const row = {
    title,
    description: text(args.opis),
    status: 'Do zrobienia',
    priority: oneOf(args.priorytet, WORK_PRIORITIES, 'priorytet', 'Normalny'),
    due_date: optionalDate(args.termin, 'termin'),
    reminder_at: args.przypomnienie ? toTimestamp(args.przypomnienie, 'przypomnienie') : null,
    category: text(args.kategoria) || null,
    archived: false
  };
  const person = await resolvePerson(db, args.osoba);
  if (person) row.assignee_id = person.id;
  const created = await insertRecord(db, 'dodaj_zadanie', 'organizer_tasks', row, `Nowe zadanie: ${title}`);
  return { zapisano: true, zadanie: taskOut(created, localDate(), await peopleNames(db)) };
}

async function updateTask(db, args) {
  const patch = {};
  if (args.tytul !== undefined) patch.title = text(args.tytul) || (() => { throw new UserError('Tytuł nie może być pusty.'); })();
  if (args.opis !== undefined) patch.description = text(args.opis);
  if (args.status !== undefined) {
    patch.status = oneOf(args.status, WORK_STATUSES, 'status');
    patch.completed_date = DONE_WORK_STATUSES.includes(patch.status) ? localDate() : null;
  }
  if (args.priorytet !== undefined) patch.priority = oneOf(args.priorytet, WORK_PRIORITIES, 'priorytet');
  if (args.termin !== undefined) patch.due_date = optionalDate(args.termin, 'termin');
  if (args.przypomnienie !== undefined) patch.reminder_at = args.przypomnienie ? toTimestamp(args.przypomnienie, 'przypomnienie') : null;
  if (args.osoba !== undefined) patch.assignee_id = (await resolvePerson(db, args.osoba))?.id ?? null;
  if (!Object.keys(patch).length) throw new UserError('Nie podano, co zmienić.');
  const after = await updateRecord(db, 'zmien_zadanie', 'organizer_tasks', text(args.id), patch, (b) => `Zadanie „${b.title}”: ${statusChange(b, patch)}`);
  return { zapisano: true, zadanie: taskOut(after, localDate(), await peopleNames(db)) };
}

// Zadanie z modułu Zadania albo zadanie w projekcie (to samo id nie występuje w obu tabelach).
async function findAnyTask(db, id) {
  const key = text(id);
  const task = await q(db.from('organizer_tasks').select('id, title').eq('id', key).maybeSingle());
  if (task) return { task, comments: 'organizer_task_comments', where: 'Zadania' };
  const projectTask = await q(db.from('project_tasks').select('id, title, project_id').eq('id', key).maybeSingle());
  if (projectTask) return { task: projectTask, comments: 'project_task_comments', where: 'projekt' };
  throw new UserError('Nie znaleziono zadania (ani w Zadaniach, ani w projektach).');
}

async function commentTask(db, args) {
  const body = text(args.tresc);
  if (!body) throw new UserError('Podaj treść komentarza.');
  const { task, comments, where } = await findAnyTask(db, args.id);
  await insertRecord(db, 'dodaj_komentarz_do_zadania', comments, { task_id: task.id, body, type: 'Komentarz', author: ACTOR }, `Komentarz do zadania${where === 'projekt' ? ' w projekcie' : ''}: ${task.title}`);
  return { zapisano: true };
}

async function readTaskComments(db, args) {
  const { task, comments } = await findAnyTask(db, args.id);
  const rows = await q(db.from(comments).select('*').eq('task_id', task.id).order('created_at', { ascending: true }));
  return { zadanie: task.title, komentarze: rows.map((c) => clean({ kiedy: c.created_at, kto: c.author, rodzaj: c.type, tresc: c.body })) };
}

async function extendRental(db, args) {
  const r = await findRental(db, args);
  if (!ACTIVE_RENTAL_STATUSES.includes(r.status)) throw new UserError('Można przedłużyć tylko wypożyczenie, które jest wydane.');
  const date = requireDate(args.nowy_termin, 'nowy_termin');
  if (r.start_date && date < r.start_date) throw new UserError('Nowy termin nie może być przed datą wydania.');
  const after = await updateRecord(db, 'przedluz_wypozyczenie', 'rentals', r.id, { planned_return_date: date }, `Przedłużenie ${r.rental_number}: ${r.planned_return_date ?? 'brak'} → ${date}`);
  const items = await q(db.from('rental_items').select('id, planned_return_date').eq('rental_id', r.id).eq('status', 'issued'));
  if (items.length) {
    await q(db.from('rental_items').update({ planned_return_date: date, updated_at: new Date().toISOString() }).eq('rental_id', r.id).eq('status', 'issued'));
    await logAction(db, { tool: 'przedluz_wypozyczenie', table: 'rental_items', id: r.id, action: 'update', summary: `Nowy termin zwrotu ${items.length} pozycji wypożyczenia ${r.rental_number}`, before: items, after: { planned_return_date: date } });
  }
  const clients = await clientNames(db, [r.client_id]);
  return { zapisano: true, wypozyczenie: rentalOut(after, clients, localDate()) };
}

async function noteOnRental(db, args) {
  const r = await findRental(db, args);
  const add = text(args.tresc);
  if (!add) throw new UserError('Podaj treść uwagi.');
  const stamp = `${localDate()} (${ACTOR})`;
  const notes = [text(r.notes), `${stamp}: ${add}`].filter(Boolean).join('\n');
  await updateRecord(db, 'dodaj_uwage_do_wypozyczenia', 'rentals', r.id, { notes }, `Uwaga do ${r.rental_number}`);
  return { zapisano: true };
}

async function nextServiceNumber(db) {
  const rows = await q(db.from('service_orders').select('service_number').ilike('service_number', 'SER/%').limit(5000));
  const max = rows.reduce((m, r) => {
    const parts = String(r.service_number ?? '').split('/');
    return parts.length === 4 ? Math.max(m, Number(parts[3]) || 0) : m;
  }, 0);
  const [y, mo] = localDate().split('-');
  return `SER/${y}/${mo}/${max + 1}`;
}

async function addServiceOrder(db, args) {
  const clientId = text(args.klient_id);
  const client = clientId ? await q(db.from('clients').select('id, name').eq('id', clientId).maybeSingle()) : null;
  if (!client) throw new UserError('Podaj klient_id istniejącego klienta (znajdź go przez szukaj_klienta albo dodaj przez dodaj_klienta).');
  const device = text(args.urzadzenie);
  const fault = text(args.usterka);
  if (!device || !fault) throw new UserError('Podaj nazwę urządzenia i opis usterki.');
  const row = {
    service_number: await nextServiceNumber(db),
    status: 'Przyjęte',
    priority: oneOf(args.priorytet, WORK_PRIORITIES, 'priorytet', 'Normalny'),
    claim_type: oneOf(args.typ_zgloszenia, CLAIM_TYPES, 'typ_zgloszenia', 'Pogwarancyjna'),
    client_id: client.id,
    accepted_date: localDate(),
    planned_date: optionalDate(args.planowany_termin, 'planowany_termin'),
    customer_device_name: device,
    customer_device_brand: text(args.marka) || null,
    customer_device_model: text(args.model) || null,
    customer_device_serial: text(args.nr_seryjny) || null,
    intake_accessories: text(args.akcesoria) || null,
    intake_visual_notes: text(args.stan_wizualny) || null,
    fault_description: fault,
    internal_notes: `Dodane przez ${ACTOR}. Sprawdź dane przed wydrukiem potwierdzenia.`
  };
  const created = await insertRecord(db, 'dodaj_zlecenie_serwisowe', 'service_orders', row, `Nowe zlecenie ${row.service_number} dla ${client.name}`);
  await q(db.from('service_order_progress').insert({ service_order_id: created.id, entry_text: 'Przyjęto zlecenie (dodane przez asystenta AI)', operator_name: ACTOR }));
  return { zapisano: true, zlecenie: serviceOut(created, { [client.id]: client }, localDate()) };
}

async function addServiceProgress(db, args) {
  const o = await findServiceOrder(db, args.id_lub_numer);
  const entry = text(args.wpis);
  if (!entry) throw new UserError('Podaj treść wpisu.');
  await insertRecord(db, 'dodaj_wpis_serwisowy', 'service_order_progress', { service_order_id: o.id, entry_text: entry, operator_name: ACTOR }, `Wpis postępu w ${o.service_number}`);
  return { zapisano: true, zlecenie: o.service_number };
}

async function changeServiceStatus(db, args) {
  const o = await findServiceOrder(db, args.id_lub_numer);
  const status = oneOf(args.status, SERVICE_STATUSES, 'status');
  const patch = { status };
  if (status === 'Wydane' && !o.completed_date) patch.completed_date = localDate();
  if (args.planowany_termin !== undefined) patch.planned_date = optionalDate(args.planowany_termin, 'planowany_termin');
  const after = await updateRecord(db, 'zmien_status_zlecenia', 'service_orders', o.id, patch, `Status ${o.service_number}: ${o.status} → ${status}`);
  await q(db.from('service_order_progress').insert({ service_order_id: o.id, entry_text: `Zmiana statusu: ${o.status} → ${status}`, operator_name: ACTOR }));
  const clients = await clientNames(db, [o.client_id]);
  return { zapisano: true, zlecenie: serviceOut(after, clients, localDate()) };
}

// Rodzaje wpisów w kalendarzu jak w programie (zwykłe wydarzenie, urlop, blokada czasu, dzień wolny firmy).
const EVENT_KINDS = { wydarzenie: 'event', urlop: 'vacation', blokada: 'block', dzien_wolny: 'day_off' };
const EVENT_KIND_LABELS = { event: 'wydarzenie', info: 'informacja', vacation: 'urlop', block: 'blokada czasu', day_off: 'dzień wolny firmy' };
const ALL_DAY_ONLY_KINDS = ['vacation', 'day_off', 'info'];

function timeOf(value, field) {
  const v = text(value);
  if (!/^\d{1,2}:\d{2}$/.test(v)) throw new UserError(`Pole „${field}” musi mieć format GG:MM.`);
  return v;
}

async function addEvent(db, args) {
  const kind = EVENT_KINDS[text(args.rodzaj) || 'wydarzenie'];
  if (!kind) throw new UserError(`Pole „rodzaj” może mieć wartość: ${Object.keys(EVENT_KINDS).join(', ')}.`);
  const day = requireDate(args.data, 'data');
  const endDay = args.data_konca ? requireDate(args.data_konca, 'data_konca') : day;
  if (endDay < day) throw new UserError('Data końca nie może być przed datą początku.');
  const time = text(args.godzina) ? timeOf(args.godzina, 'godzina') : '';
  if (time && ALL_DAY_ONLY_KINDS.includes(kind)) throw new UserError(`${EVENT_KIND_LABELS[kind]} jest zawsze na cały dzień — bez godziny.`);
  const person = ['vacation', 'block'].includes(kind) ? await resolvePerson(db, args.osoba) : null;
  if (['vacation', 'block'].includes(kind) && !person) throw new UserError(`Dla wpisu „${EVENT_KIND_LABELS[kind]}” podaj osobę.`);
  const title = text(args.tytul) || (kind === 'vacation' ? 'Urlop' : '');
  if (!title) throw new UserError(kind === 'block' ? 'Podaj powód blokady (tytul).' : 'Podaj tytuł.');
  const start = toTimestamp(`${day} ${time || '00:00'}`, 'godzina');
  let end = null;
  if (!time) {
    // Wpis całodniowy: zwykłe wydarzenie bez daty końca jak dotąd, pozostałe rodzaje kończą się o 23:59 dnia końca (jak w programie).
    if (kind !== 'event' || args.data_konca) end = toTimestamp(`${endDay} 23:59`, 'data_konca');
  } else if (text(args.godzina_konca)) {
    end = toTimestamp(`${endDay} ${timeOf(args.godzina_konca, 'godzina_konca')}`, 'godzina_konca');
  } else if (kind === 'block' || args.data_konca) {
    end = new Date(Date.parse(toTimestamp(`${endDay} ${time}`, 'godzina')) + (kind === 'block' && endDay === day ? 3600000 : 0)).toISOString();
  }
  if (end && end < start) throw new UserError('Koniec nie może być przed początkiem.');
  const row = {
    title,
    description: text(args.opis),
    start_at: start,
    end_at: end,
    all_day: !time,
    location: text(args.miejsce) || null,
    ...(kind !== 'event' ? { kind, person_id: person?.id ?? null } : {})
  };
  const label = kind === 'event' ? 'Nowe wydarzenie' : `Nowy wpis (${EVENT_KIND_LABELS[kind]})`;
  const created = await insertRecord(db, 'dodaj_wydarzenie', 'calendar_events', row, `${label}: ${title}${person ? ` — ${personName(person)}` : ''} (${day}${endDay !== day ? ` – ${endDay}` : ''})`);
  return clean({ zapisano: true, id: created.id, rodzaj: EVENT_KIND_LABELS[kind], osoba: person ? personName(person) : undefined, data: day, do: endDay !== day ? endDay : undefined, godzina: time || 'cały dzień', koniec: end && time ? localTime(new Date(end)) : undefined });
}

async function updateEvent(db, args) {
  const ev = await q(db.from('calendar_events').select('*').eq('id', text(args.id)).maybeSingle());
  if (!ev) throw new UserError('Nie znaleziono wydarzenia.');
  const kind = ev.kind ?? 'event';
  const patch = {};
  if (args.tytul !== undefined) patch.title = text(args.tytul);
  if (args.opis !== undefined) patch.description = text(args.opis);
  if (args.miejsce !== undefined) patch.location = text(args.miejsce) || null;
  let start = ev.start_at;
  let allDay = ev.all_day;
  const startChanged = args.data !== undefined || args.godzina !== undefined;
  if (startChanged) {
    const day = args.data !== undefined ? requireDate(args.data, 'data') : localDate(new Date(ev.start_at));
    const time = args.godzina !== undefined ? (text(args.godzina) ? timeOf(args.godzina, 'godzina') : '') : (ev.all_day ? '' : localTime(new Date(ev.start_at)));
    if (time && ALL_DAY_ONLY_KINDS.includes(kind)) throw new UserError(`${EVENT_KIND_LABELS[kind]} jest zawsze na cały dzień — bez godziny.`);
    start = toTimestamp(`${day} ${time || '00:00'}`, 'godzina');
    allDay = !time;
    patch.start_at = start;
    patch.all_day = allDay;
  }
  const endChanged = args.godzina_konca !== undefined || args.data_konca !== undefined;
  if (endChanged) {
    const startDay = localDate(new Date(start));
    const endDay = args.data_konca ? requireDate(args.data_konca, 'data_konca') : (ev.end_at && !startChanged ? localDate(new Date(ev.end_at)) : startDay);
    if (endDay < startDay) throw new UserError('Data końca nie może być przed datą początku.');
    if (allDay) {
      if (text(args.godzina_konca)) throw new UserError('Wpis na cały dzień nie ma godziny końca. Podaj też godzinę początku.');
      patch.end_at = kind === 'event' && !args.data_konca ? null : toTimestamp(`${endDay} 23:59`, 'data_konca');
    } else {
      const endTime = args.godzina_konca !== undefined ? text(args.godzina_konca) : (ev.end_at && !ev.all_day ? localTime(new Date(ev.end_at)) : localTime(new Date(start)));
      patch.end_at = endTime ? toTimestamp(`${endDay} ${timeOf(endTime, 'godzina_konca')}`, 'godzina_konca') : null;
    }
  } else if (startChanged) {
    if (allDay !== ev.all_day) {
      // Zmiana między „cały dzień” a „o godzinie”: koniec zgodnie z rodzajem wpisu.
      patch.end_at = allDay ? (kind === 'event' ? null : toTimestamp(`${localDate(new Date(start))} 23:59`, 'data')) : (kind === 'block' ? new Date(Date.parse(start) + 3600000).toISOString() : null);
    } else if (ev.end_at) {
      // Przesunięcie: czas trwania zostaje ten sam.
      patch.end_at = new Date(Date.parse(start) + (Date.parse(ev.end_at) - Date.parse(ev.start_at))).toISOString();
    }
  }
  if (patch.end_at && patch.end_at < start) throw new UserError('Koniec nie może być przed początkiem.');
  if (!Object.keys(patch).length) throw new UserError('Nie podano, co zmienić.');
  const after = await updateRecord(db, 'zmien_wydarzenie', 'calendar_events', ev.id, patch, `Wydarzenie „${ev.title}”: ${changedFields(patch)}`);
  return clean({ zapisano: true, data: localDate(new Date(after.start_at)), godzina: after.all_day ? 'cały dzień' : localTime(new Date(after.start_at)), do: after.end_at && localDate(new Date(after.end_at)) !== localDate(new Date(after.start_at)) ? localDate(new Date(after.end_at)) : undefined, koniec: after.end_at && !after.all_day ? localTime(new Date(after.end_at)) : undefined });
}

function clientPatch(args) {
  const map = { nazwa: 'name', telefon: 'phone', email: 'email', ulica: 'street', nr_budynku: 'building_number', kod_pocztowy: 'postal_code', miasto: 'city', nip: 'nip', osoba_kontaktowa: 'contact_person', uwagi: 'notes' };
  const patch = {};
  for (const [arg, col] of Object.entries(map)) if (args[arg] !== undefined) patch[col] = text(args[arg]);
  if (args.rodzaj !== undefined) patch.type = oneOf(args.rodzaj, CLIENT_TYPES, 'rodzaj');
  return patch;
}

async function addClient(db, args) {
  const patch = clientPatch(args);
  if (!patch.name) throw new UserError('Podaj nazwę klienta.');
  const dupes = await q(db.from('clients').select('id, name, phone').ilike('name', patch.name).limit(3));
  if (dupes.length && !args.mimo_podobnych) {
    return { zapisano: false, uwaga: 'Klient o takiej nazwie już istnieje. Jeśli to na pewno inna osoba lub firma, wywołaj ponownie z mimo_podobnych: true.', istniejacy: dupes };
  }
  const row = { type: 'Osoba prywatna', client_kind: 'Nowy', country: 'Polska', ...patch };
  const created = await insertRecord(db, 'dodaj_klienta', 'clients', row, `Nowy klient: ${row.name}`);
  return { zapisano: true, klient: { id: created.id, nazwa: created.name, telefon: created.phone } };
}

async function updateClient(db, args) {
  const patch = clientPatch(args);
  if (patch.name === '') throw new UserError('Nazwa klienta nie może być pusta.');
  if (!Object.keys(patch).length) throw new UserError('Nie podano, co zmienić.');
  await updateRecord(db, 'zmien_klienta', 'clients', text(args.id), patch, (b) => `Klient ${b.name}: ${changedFields(patch)}`);
  return { zapisano: true };
}

async function addNote(db, args) {
  const title = text(args.tytul);
  if (!title) throw new UserError('Podaj tytuł notatki.');
  const created = await insertRecord(db, 'dodaj_notatke', 'notes', { title, content: textToHtml(args.tresc), status: 'Aktywna', priority: 'Normalny', pinned: false }, `Nowa notatka: ${title}`);
  return { zapisano: true, id: created.id };
}

async function appendNote(db, args) {
  const n = await q(db.from('notes').select('*').eq('id', text(args.id)).maybeSingle());
  if (!n) throw new UserError('Nie znaleziono notatki.');
  const add = text(args.tresc);
  if (!add) throw new UserError('Podaj tekst do dopisania.');
  await updateRecord(db, 'dopisz_do_notatki', 'notes', n.id, { content: `${n.content ?? ''}${textToHtml(add)}` }, `Dopisano do notatki: ${n.title}`);
  return { zapisano: true };
}

async function projectSections(db, projectId) {
  return q(db.from('project_task_sections').select('id, name, sort_order').eq('project_id', projectId).order('sort_order', { ascending: true }).order('created_at', { ascending: true }));
}

// Sekcja po nazwie (bez względu na wielkość liter) albo po id. Pusty tekst = bez sekcji.
async function resolveSection(db, projectId, value) {
  const wanted = text(value);
  if (!wanted) return null;
  const sections = await projectSections(db, projectId);
  const lower = wanted.toLocaleLowerCase('pl');
  const found = sections.find((s) => s.id === wanted) ?? sections.find((s) => String(s.name ?? '').trim().toLocaleLowerCase('pl') === lower);
  if (!found) {
    const names = sections.map((s) => s.name).join(', ');
    throw new UserError(names ? `W tym projekcie nie ma sekcji „${wanted}”. Sekcje: ${names}.` : `Ten projekt nie ma sekcji. Sekcje zakłada się w samym Fixerze.`);
  }
  return found;
}

// Kolejność jak w programie: nowe lub przeniesione zadanie trafia na koniec sekcji.
async function nextTaskOrder(db, projectId, sectionId) {
  let query = db.from('project_tasks').select('sort_order').eq('project_id', projectId);
  query = sectionId ? query.eq('section_id', sectionId) : query.is('section_id', null);
  const rows = await q(query);
  const orders = rows.map((r) => Number(r.sort_order)).filter(Number.isFinite);
  return orders.length ? Math.max(...orders) + 10 : 10;
}

async function addProjectTask(db, args) {
  const p = await q(db.from('projects').select('id, name').eq('id', text(args.projekt_id)).maybeSingle());
  if (!p) throw new UserError('Nie znaleziono projektu. Najpierw użyj lista_projektow.');
  const title = text(args.tytul);
  if (!title) throw new UserError('Podaj tytuł zadania.');
  const section = await resolveSection(db, p.id, args.sekcja);
  const row = {
    project_id: p.id,
    section_id: section?.id ?? null,
    sort_order: await nextTaskOrder(db, p.id, section?.id ?? null),
    title,
    description: text(args.opis),
    status: 'Do zrobienia',
    priority: oneOf(args.priorytet, WORK_PRIORITIES, 'priorytet', 'Normalny'),
    due_date: optionalDate(args.termin, 'termin'),
    reminder_at: args.przypomnienie ? toTimestamp(args.przypomnienie, 'przypomnienie') : null,
    archived: false
  };
  const person = await resolvePerson(db, args.osoba);
  if (person) row.assignee_id = person.id;
  const created = await insertRecord(db, 'dodaj_zadanie_projektu', 'project_tasks', row, `Nowe zadanie w projekcie ${p.name}${section ? ` (sekcja ${section.name})` : ''}: ${title}`);
  return { zapisano: true, zadanie: clean({ ...taskOut(created, localDate(), await peopleNames(db)), sekcja: section?.name ?? 'Bez sekcji' }) };
}

async function updateProjectTask(db, args) {
  const patch = {};
  if (args.status !== undefined) {
    patch.status = oneOf(args.status, WORK_STATUSES, 'status');
    patch.completed_at = DONE_WORK_STATUSES.includes(patch.status) ? new Date().toISOString() : null;
  }
  if (args.termin !== undefined) patch.due_date = optionalDate(args.termin, 'termin');
  if (args.priorytet !== undefined) patch.priority = oneOf(args.priorytet, WORK_PRIORITIES, 'priorytet');
  if (args.tytul !== undefined) patch.title = text(args.tytul) || (() => { throw new UserError('Tytuł nie może być pusty.'); })();
  if (args.opis !== undefined) patch.description = text(args.opis);
  if (args.przypomnienie !== undefined) patch.reminder_at = args.przypomnienie ? toTimestamp(args.przypomnienie, 'przypomnienie') : null;
  if (args.osoba !== undefined) patch.assignee_id = (await resolvePerson(db, args.osoba))?.id ?? null;
  let section = null;
  if (args.sekcja !== undefined) {
    const task = await q(db.from('project_tasks').select('id, project_id, section_id').eq('id', text(args.id)).maybeSingle());
    if (!task) throw new UserError('Nie znaleziono zadania. Najpierw użyj szczegoly_projektu.');
    section = await resolveSection(db, task.project_id, args.sekcja);
    const target = section?.id ?? null;
    if ((task.section_id ?? null) !== target) {
      patch.section_id = target;
      patch.sort_order = await nextTaskOrder(db, task.project_id, target);
    }
  }
  if (!Object.keys(patch).length) {
    if (args.sekcja !== undefined) return { zapisano: false, uwaga: `Zadanie już jest w sekcji ${section?.name ?? 'Bez sekcji'}.` };
    throw new UserError('Nie podano, co zmienić.');
  }
  const after = await updateRecord(db, 'zmien_zadanie_projektu', 'project_tasks', text(args.id), patch, (b) => `Zadanie w projekcie „${b.title}”: ${statusChange(b, patch)}`);
  const out = taskOut(after, localDate(), await peopleNames(db));
  return { zapisano: true, zadanie: args.sekcja !== undefined ? clean({ ...out, sekcja: section?.name ?? 'Bez sekcji' }) : out };
}

// ---------------------------------------------------------------------------
// Osoby (konta w Fixerze) — do przypisywania zadań i wpisów w kalendarzu
// ---------------------------------------------------------------------------

function personName(p) {
  return text(p?.full_name) || text(p?.username) || '';
}

async function peopleNames(db) {
  const rows = await q(db.from('profiles').select('id, full_name, username'));
  return Object.fromEntries(rows.map((p) => [p.id, personName(p)]));
}

// Osoba po imieniu, loginie albo id. Pusty tekst = nikt (null).
async function resolvePerson(db, value) {
  const wanted = text(value);
  if (!wanted) return null;
  const rows = (await q(db.from('profiles').select('id, full_name, username, is_active'))).filter((p) => p.is_active !== false);
  const lower = wanted.toLocaleLowerCase('pl');
  const fields = (p) => [p.full_name, p.username].map((v) => text(v).toLocaleLowerCase('pl')).filter(Boolean);
  const exact = rows.filter((p) => p.id === wanted || fields(p).includes(lower));
  const hits = exact.length ? exact : rows.filter((p) => fields(p).some((v) => v.includes(lower)));
  if (hits.length === 1) return hits[0];
  if (!hits.length) throw new UserError(`Nie ma osoby „${wanted}”. Osoby w Fixerze: ${rows.map(personName).filter(Boolean).join(', ')}.`);
  throw new UserError(`Pasuje kilka osób: ${hits.map(personName).join(', ')}. Podaj dokładniej.`);
}

// ---------------------------------------------------------------------------
// Numeracja jak w programie (Ustawienia → Dokumenty)
// ---------------------------------------------------------------------------

async function settingValue(db, key) {
  const row = await q(db.from('app_settings').select('setting_value').eq('setting_key', key).maybeSingle());
  return row?.setting_value ?? null;
}

function numberingSettings(value, fallback) {
  return {
    prefix: text(value?.prefix ?? fallback.prefix).toUpperCase() || fallback.prefix,
    format: text(value?.format ?? fallback.format) || fallback.format,
    padding: Math.max(1, Number(value?.padding ?? fallback.padding) || fallback.padding)
  };
}

export function nextDocumentNumber(existingNumbers, settings, day = localDate()) {
  const formatParts = settings.format.split('/');
  const nrIndex = formatParts.indexOf('NR');
  const prefixIndex = formatParts.indexOf('PREFIX');
  const sequence = existingNumbers.reduce((max, value) => {
    const parts = String(value ?? '').split('/');
    if (nrIndex < 0 || prefixIndex < 0 || parts[prefixIndex] !== settings.prefix) return max;
    return Math.max(max, Number(parts[nrIndex]) || 0);
  }, 0) + 1;
  const [year, month, dd] = day.split('-');
  const parts = { PREFIX: settings.prefix, NR: String(sequence).padStart(settings.padding, '0'), DD: dd, MM: month, YYYY: year };
  return formatParts.map((part) => parts[part] ?? part).join('/');
}

// ---------------------------------------------------------------------------
// Projekty i sekcje
// ---------------------------------------------------------------------------

// Jak w programie: projekt Zakończony/Anulowany przechodzi do historii, a przywrócony do pracy wraca z historii.
function projectStatusPatch(status, current = {}) {
  if (DONE_WORK_STATUSES.includes(status)) return { status, archived: true, completed_at: current.completed_at || new Date().toISOString() };
  return current.archived ? { status, archived: false, completed_at: null } : { status };
}

async function addProject(db, args) {
  const name = text(args.nazwa);
  if (!name) throw new UserError('Podaj nazwę projektu.');
  const clientId = text(args.klient_id);
  const client = clientId ? await q(db.from('clients').select('id, name').eq('id', clientId).maybeSingle()) : null;
  if (clientId && !client) throw new UserError('Nie znaleziono klienta o takim id. Najpierw użyj szukaj_klienta.');
  const [settings, existing] = await Promise.all([
    settingValue(db, 'document_settings'),
    q(db.from('projects').select('project_number, sort_order').limit(10000))
  ]);
  const numbering = numberingSettings(settings?.numbering?.projects, { prefix: 'PRJ', format: 'PREFIX/NR/DD/MM/YYYY', padding: 3 });
  const orders = existing.map((p) => p.sort_order).filter((v) => v !== null && v !== undefined).map(Number).filter(Number.isFinite);
  const status = oneOf(args.status, WORK_STATUSES, 'status', 'Do zrobienia');
  const row = {
    project_number: nextDocumentNumber(existing.map((p) => p.project_number), numbering),
    name,
    description: text(args.opis),
    client_id: client?.id ?? null,
    priority: oneOf(args.priorytet, WORK_PRIORITIES, 'priorytet', 'Normalny'),
    start_date: optionalDate(args.start, 'start'),
    due_date: optionalDate(args.termin, 'termin'),
    archived: false,
    sort_order: orders.length ? Math.min(...orders) - 100 : 100,
    ...projectStatusPatch(status)
  };
  if (row.start_date && row.due_date && row.due_date < row.start_date) throw new UserError('Termin nie może być przed datą startu.');
  const created = await insertRecord(db, 'dodaj_projekt', 'projects', row, `Nowy projekt ${row.project_number}: ${name}`);
  return { zapisano: true, projekt: clean({ id: created.id, numer: created.project_number, nazwa: created.name, klient: client?.name, status: created.status, termin: created.due_date }) };
}

async function updateProject(db, args) {
  const p = await q(db.from('projects').select('*').eq('id', text(args.id)).maybeSingle());
  if (!p) throw new UserError('Nie znaleziono projektu. Najpierw użyj lista_projektow.');
  const patch = {};
  if (args.opis !== undefined) patch.description = text(args.opis);
  if (args.termin !== undefined) patch.due_date = optionalDate(args.termin, 'termin');
  if (args.status !== undefined) Object.assign(patch, projectStatusPatch(oneOf(args.status, WORK_STATUSES, 'status'), p));
  if (!Object.keys(patch).length) throw new UserError('Nie podano, co zmienić.');
  if (patch.due_date && p.start_date && patch.due_date < p.start_date) throw new UserError('Termin nie może być przed datą startu projektu.');
  const after = await updateRecord(db, 'zmien_projekt', 'projects', p.id, patch, `Projekt „${p.name}”: ${statusChange(p, patch)}`);
  return { zapisano: true, projekt: clean({ id: after.id, numer: after.project_number, nazwa: after.name, status: after.status, termin: after.due_date, w_historii: after.archived || undefined }) };
}

async function addSection(db, args) {
  const p = await q(db.from('projects').select('id, name').eq('id', text(args.projekt_id)).maybeSingle());
  if (!p) throw new UserError('Nie znaleziono projektu. Najpierw użyj lista_projektow.');
  const name = text(args.nazwa);
  if (!name) throw new UserError('Podaj nazwę sekcji.');
  if (name.length > 100) throw new UserError('Nazwa sekcji może mieć najwyżej 100 znaków.');
  const sections = await projectSections(db, p.id);
  if (sections.some((s) => text(s.name).toLocaleLowerCase('pl') === name.toLocaleLowerCase('pl'))) throw new UserError(`Sekcja „${name}” już jest w tym projekcie.`);
  const created = await insertRecord(db, 'dodaj_sekcje', 'project_task_sections', { project_id: p.id, name, sort_order: (sections.length + 1) * 10 }, `Nowa sekcja w projekcie ${p.name}: ${name}`);
  return { zapisano: true, sekcja: { id: created.id, nazwa: created.name } };
}

// ---------------------------------------------------------------------------
// Notatki
// ---------------------------------------------------------------------------

const NOTE_STATUSES = ['Aktywna', 'Archiwum'];

async function updateNote(db, args) {
  const n = await q(db.from('notes').select('id, title').eq('id', text(args.id)).maybeSingle());
  if (!n) throw new UserError('Nie znaleziono notatki.');
  const patch = {};
  if (args.tytul !== undefined) patch.title = text(args.tytul) || (() => { throw new UserError('Tytuł nie może być pusty.'); })();
  if (args.status !== undefined) patch.status = oneOf(args.status, NOTE_STATUSES, 'status');
  if (args.przypieta !== undefined) patch.pinned = args.przypieta === true;
  if (!Object.keys(patch).length) throw new UserError('Nie podano, co zmienić.');
  const after = await updateRecord(db, 'zmien_notatke', 'notes', n.id, patch, (b) => `Notatka „${b.title}”: ${statusChange(b, patch)}`);
  return { zapisano: true, notatka: clean({ id: after.id, tytul: after.title, status: after.status, przypieta: after.pinned || undefined }) };
}

// ---------------------------------------------------------------------------
// Wypożyczenia: nowe wypożyczenie i zwrot (te same zasady co w programie)
// ---------------------------------------------------------------------------

const RENTAL_VAT_RATES = ['zw', '0', '5', '8', '23'];
const SET_CATEGORY = 'Zestaw';
const SET_COMPONENT_STATUS = 'Składnik zestawu';
const AVAILABLE_STATUS = 'Dostępny';

export function parseMoney(value, field = 'kwota') {
  if (value === undefined || value === null || value === '') return null;
  const raw = String(value).trim().replace(/\s/g, '').replace(',', '.');
  if (!raw) return null;
  const n = Number(raw);
  if (!/^\d+(\.\d+)?$/.test(raw) || !Number.isFinite(n)) throw new UserError(`Pole „${field}” musi być kwotą, np. 120,50.`);
  return n;
}

function softMoney(value) {
  try {
    return parseMoney(value);
  } catch {
    return null;
  }
}

const round2 = (n) => Math.round(n * 100) / 100;

function isSet(e) {
  return e?.category === SET_CATEGORY || (Array.isArray(e?.set_items) && e.set_items.length > 0 && e?.status !== SET_COMPONENT_STATUS);
}

function setStatus(components) {
  if (!components.length) return 'Niekompletny';
  const statuses = components.map((c) => String(c?.status ?? '').toLocaleLowerCase('pl'));
  if (statuses.some((s) => s.includes('wypo'))) return 'Wypożyczony';
  if (statuses.some((s) => s.includes('serwis') || s.includes('uszk') || s.includes('kontro'))) return 'Serwis';
  return AVAILABLE_STATUS;
}

async function addRental(db, args) {
  const client = await q(db.from('clients').select('id, name, phone').eq('id', text(args.klient_id)).maybeSingle());
  if (!client) throw new UserError('Podaj klient_id istniejącego klienta (szukaj_klienta / dodaj_klienta).');
  const ids = [...new Set((Array.isArray(args.sprzet_id) ? args.sprzet_id : [args.sprzet_id]).map(text).filter(Boolean))];
  if (!ids.length) throw new UserError('Podaj sprzęt do wydania (id z szukaj_sprzetu).');
  const equipment = await q(db.from('equipment').select('*').in('id', ids));
  const missing = ids.filter((id) => !equipment.some((e) => e.id === id));
  if (missing.length) throw new UserError(`Nie znaleziono sprzętu o id: ${missing.join(', ')}. Użyj szukaj_sprzetu.`);
  const componentIds = equipment.filter(isSet).flatMap((e) => (e.set_items ?? []).map((s) => s?.id ?? s?.key).filter(Boolean));
  const components = componentIds.length ? await q(db.from('equipment').select('*').in('id', componentIds)) : [];
  const issued = await q(db.from('rental_items').select('equipment_id').in('equipment_id', [...ids, ...componentIds]).eq('status', 'issued'));
  const ordered = ids.map((id) => equipment.find((e) => e.id === id));
  for (const e of ordered) {
    if (e.status === SET_COMPONENT_STATUS) throw new UserError(`„${e.name}” to składnik zestawu. Wypożycz cały zestaw.`);
    const parts = isSet(e) ? (e.set_items ?? []).map((s) => components.find((c) => c.id === (s?.id ?? s?.key)) ?? s) : [];
    const status = isSet(e) ? setStatus(parts) : text(e.status);
    const busy = issued.some((i) => i.equipment_id === e.id || parts.some((p) => p?.id && p.id === i.equipment_id));
    if (status !== AVAILABLE_STATUS || busy) throw new UserError(`Nie można wypożyczyć „${e.name}”. Aktualny status: ${busy ? 'Wypożyczony' : status || 'brak'}.`);
  }
  const numberingValue = await settingValue(db, 'rental_numbering');
  const numbering = numberingSettings(numberingValue, { prefix: 'WYP', format: 'PREFIX/NR/DD/MM/YYYY', padding: 3 });
  const start = args.od ? requireDate(args.od, 'od') : localDate();
  const returnDays = Number(numberingValue?.defaultReturnDays ?? 7) || 7;
  const plannedReturn = args.termin_zwrotu ? requireDate(args.termin_zwrotu, 'termin_zwrotu') : addDays(start, returnDays);
  if (plannedReturn < start) throw new UserError('Termin zwrotu nie może być przed datą wydania.');
  const vat = args.stawka_vat === undefined || args.stawka_vat === '' ? '23' : oneOf(String(args.stawka_vat).replace('%', ''), RENTAL_VAT_RATES, 'stawka_vat');
  const items = [];
  for (const e of ordered) {
    items.push({
      equipment_id: e.id, parent_set_equipment_id: null, item_type: isSet(e) ? 'set' : 'single',
      name_snapshot: e.name ?? '', serial_snapshot: e.serial ?? '', inventory_number_snapshot: e.inventory_number ?? '', barcode_snapshot: e.barcode ?? '',
      status: 'issued', price_day: softMoney(e.price_day), price_week: softMoney(e.price_week), deposit: softMoney(e.deposit), condition_out: e.condition ?? ''
    });
    if (!isSet(e)) continue;
    for (const s of e.set_items ?? []) {
      const c = components.find((row) => row.id === (s?.id ?? s?.key)) ?? s;
      if (!c?.id) continue;
      items.push({
        equipment_id: c.id, parent_set_equipment_id: e.id, item_type: 'set_component',
        name_snapshot: c.name ?? '', serial_snapshot: c.serial ?? '', inventory_number_snapshot: c.inventory_number ?? '', barcode_snapshot: c.barcode ?? '',
        status: 'issued', price_day: null, price_week: null, deposit: null, condition_out: c.condition ?? ''
      });
    }
  }
  const net = round2(items.filter((i) => i.item_type !== 'set_component').reduce((sum, i) => sum + (i.price_day ?? 0), 0));
  const vatPercent = ['zw', '0'].includes(vat) ? 0 : Number(vat);
  const rental = {
    rental_number: nextDocumentNumber((await q(db.from('rentals').select('rental_number').limit(10000))).map((r) => r.rental_number), numbering, localDate()),
    client_id: client.id,
    status: 'active',
    start_date: start,
    planned_return_date: plannedReturn,
    actual_return_date: null,
    notes: text(args.uwagi),
    total_deposit: parseMoney(args.kaucja, 'kaucja'),
    total_price: round2(net + net * vatPercent / 100),
    vat_rate: vat
  };
  // Ta sama funkcja bazy co w programie: zapisuje wypożyczenie z pozycjami naraz i oznacza sprzęt jako „Wypożyczony”.
  const { data: rentalId, error } = await db.rpc('create_rental_with_items', { p_rental: rental, p_items: items });
  if (error) throw new Error(error.message || 'Nie udało się zapisać wypożyczenia.');
  const created = await q(db.from('rentals').select('*').eq('id', rentalId).single());
  await logAction(db, { tool: 'dodaj_wypozyczenie', table: 'rentals', id: created.id, action: 'insert', summary: `Nowe wypożyczenie ${created.rental_number} dla ${client.name} (${ordered.map((e) => e.name).join(', ')})`, after: { ...created, pozycje: items } });
  return { zapisano: true, wypozyczenie: { ...rentalOut(created, { [client.id]: client }, localDate()), pozycje: ordered.map((e) => e.name) } };
}

async function registerReturn(db, args) {
  const r = await findRental(db, args);
  if (!ACTIVE_RENTAL_STATUSES.includes(r.status)) throw new UserError(`Wypożyczenie ${r.rental_number} nie jest wydane (status: ${RENTAL_STATUS_LABELS[r.status] ?? r.status}).`);
  if (typeof args.zamknij !== 'boolean') throw new UserError('Podaj zamknij: true (zamknij i przenieś do historii) albo false (tylko zarejestruj zwrot). Zapytaj użytkownika.');
  const items = await q(db.from('rental_items').select('*').eq('rental_id', r.id));
  const issuedBase = items.filter((i) => i.status === 'issued' && i.item_type !== 'set_component');
  const wanted = (Array.isArray(args.pozycje) ? args.pozycje : []).map(text).filter(Boolean);
  let selected = issuedBase;
  if (wanted.length) {
    selected = wanted.map((w) => {
      const lower = w.toLocaleLowerCase('pl');
      const fields = (i) => [i.id, i.name_snapshot, i.serial_snapshot, i.inventory_number_snapshot, i.barcode_snapshot].map((v) => text(v).toLocaleLowerCase('pl')).filter(Boolean);
      const exact = issuedBase.filter((i) => fields(i).includes(lower));
      const hits = exact.length ? exact : issuedBase.filter((i) => fields(i).some((v) => v.includes(lower)));
      if (hits.length === 1) return hits[0];
      const names = issuedBase.map((i) => `${i.name_snapshot}${i.serial_snapshot ? ` (${i.serial_snapshot})` : ''}`).join(', ');
      if (!hits.length) throw new UserError(`Wśród wydanych pozycji nie ma „${w}”. Wydane: ${names || 'brak'}.`);
      throw new UserError(`„${w}” pasuje do kilku pozycji: ${hits.map((i) => `${i.name_snapshot}${i.serial_snapshot ? ` (${i.serial_snapshot})` : ''}`).join(', ')}. Podaj nr seryjny.`);
    });
    selected = [...new Set(selected)];
  }
  const selectedEquipment = new Set(selected.map((i) => i.equipment_id).filter(Boolean));
  const targets = items.filter((i) => i.status === 'issued' && (selected.includes(i) || (i.parent_set_equipment_id && selectedEquipment.has(i.parent_set_equipment_id))));
  const remaining = items.filter((i) => i.status === 'issued' && !targets.includes(i));
  const fullyReturned = remaining.length === 0;
  if (!targets.length && !(args.zamknij && fullyReturned)) throw new UserError('Wszystkie pozycje są już zwrócone.');
  const now = new Date().toISOString();
  const condition = text(args.stan);
  const damage = text(args.uwagi);
  if (targets.length) {
    const before = targets.map((i) => ({ id: i.id, nazwa: i.name_snapshot, status: i.status, returned_at: i.returned_at, condition_in: i.condition_in, damage_notes: i.damage_notes }));
    await q(db.from('rental_items').update({ status: 'returned', returned_at: now, updated_at: now }).in('id', targets.map((i) => i.id)));
    const detail = clean({ condition_in: condition, damage_notes: damage });
    if (Object.keys(detail).length) await q(db.from('rental_items').update(detail).in('id', selected.map((i) => i.id)));
    await logAction(db, { tool: 'przyjmij_zwrot', table: 'rental_items', id: r.id, action: 'update', summary: `Zwrot ${targets.length} pozycji wypożyczenia ${r.rental_number}: ${selected.map((i) => i.name_snapshot).join(', ')}`, before, after: { status: 'returned', returned_at: now, ...detail } });
  }
  const closed = args.zamknij && fullyReturned;
  const after = await updateRecord(db, 'przyjmij_zwrot', 'rentals', r.id, { status: closed ? 'returned' : 'partially_returned', ...(closed ? { actual_return_date: localDate() } : {}) },
    `Zwrot ${r.rental_number}: ${closed ? 'zamknięte, w historii' : fullyReturned ? 'wszystko zwrócone, nie zamknięte' : 'częściowo zwrócone'}`);
  // Sprzęt wraca do „Dostępny”, jeśli nie jest wydany w innym wypożyczeniu (jak w programie).
  const equipmentIds = [...new Set(targets.map((i) => i.equipment_id).filter(Boolean))];
  if (equipmentIds.length) {
    const still = new Set((await q(db.from('rental_items').select('equipment_id').in('equipment_id', equipmentIds).eq('status', 'issued'))).map((i) => i.equipment_id));
    const release = equipmentIds.filter((id) => !still.has(id));
    if (release.length) {
      const before = await q(db.from('equipment').select('id, name, status').in('id', release));
      await q(db.from('equipment').update({ status: AVAILABLE_STATUS, updated_at: now }).in('id', release));
      await logAction(db, { tool: 'przyjmij_zwrot', table: 'equipment', id: r.id, action: 'update', summary: `Sprzęt z ${r.rental_number} znów dostępny (${before.length} szt.)`, before, after: { status: AVAILABLE_STATUS } });
    }
  }
  const clients = await clientNames(db, [r.client_id]);
  return clean({
    zapisano: true,
    wypozyczenie: rentalOut(after, clients, localDate()),
    zwrocono: selected.map((i) => i.name_snapshot),
    jeszcze_wydane: remaining.filter((i) => i.item_type !== 'set_component').map((i) => i.name_snapshot),
    uwaga: args.zamknij && !fullyReturned ? 'Nie wszystko wróciło, więc wypożyczenie zostaje częściowo zwrócone (nie trafia do historii).' : undefined
  });
}

// ---------------------------------------------------------------------------
// Serwis: diagnoza, wykonane prace, koszt
// ---------------------------------------------------------------------------

async function completeServiceOrder(db, args) {
  const o = await findServiceOrder(db, args.id_lub_numer);
  const patch = {};
  if (text(args.typ_zgloszenia)) patch.claim_type = oneOf(args.typ_zgloszenia, CLAIM_TYPES, 'typ_zgloszenia');
  if (args.diagnoza !== undefined) patch.diagnosis = text(args.diagnoza);
  if (args.wykonane_prace !== undefined) patch.work_performed = text(args.wykonane_prace);
  if (args.koszt_robocizny !== undefined) patch.labor_cost = parseMoney(args.koszt_robocizny, 'koszt_robocizny');
  if (args.koszt_czesci !== undefined) patch.parts_cost = parseMoney(args.koszt_czesci, 'koszt_czesci');
  if (args.inne_koszty !== undefined) patch.other_cost = parseMoney(args.inne_koszty, 'inne_koszty');
  if (!Object.keys(patch).length) throw new UserError('Nie podano, co uzupełnić.');
  const estimate = Array.isArray(o.estimate_items) ? o.estimate_items : [];
  const costChanged = ['labor_cost', 'parts_cost', 'other_cost'].some((k) => k in patch);
  let note;
  if (costChanged && !estimate.length) {
    const v = (k) => Number((k in patch ? patch[k] : o[k]) ?? 0) || 0;
    patch.total_cost = round2(v('labor_cost') + v('parts_cost') + v('other_cost'));
  } else if (costChanged) {
    note = 'To zlecenie ma pozycje kosztorysu, więc koszt razem liczy się z kosztorysu (jak w programie) i się nie zmienił.';
  }
  const after = await updateRecord(db, 'uzupelnij_zlecenie', 'service_orders', o.id, patch, `Zlecenie ${o.service_number}: ${changedFields(patch)}`);
  return clean({
    zapisano: true,
    zlecenie: clean({ numer: after.service_number, typ_zgloszenia: after.claim_type, diagnoza: after.diagnosis, wykonane_prace: after.work_performed, koszt_robocizny: after.labor_cost, koszt_czesci: after.parts_cost, inne_koszty: after.other_cost, koszt_razem: after.total_cost }),
    uwaga: note
  });
}

// ---------------------------------------------------------------------------
// Lista narzędzi
// ---------------------------------------------------------------------------

const S = (description) => ({ type: 'string', description });
const N = (description) => ({ type: 'number', description });
const B = (description) => ({ type: 'boolean', description });
const E = (values, description) => ({ type: 'string', enum: values, description });
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const DATE = 'Data RRRR-MM-DD';
const ID = 'Identyfikator (uuid) z wcześniejszego wyniku';
const PERSON = 'Osoba (imię lub login konta w Fixerze, np. Mariusz); pusty tekst = nikt';
const REMINDER = 'Data i godzina przypomnienia na Telegram, RRRR-MM-DD GG:MM (czas polski)';
const MONEY = 'Kwota w zł, np. 120,50';
const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

export const TOOLS = [
  { name: 'podsumowanie_dnia', title: 'Podsumowanie dnia', description: 'Najważniejsze sprawy na dany dzień: zwroty wypożyczeń, wypożyczenia po terminie, zadania na dziś i zaległe, serwis gotowy do odbioru i po terminie, wydarzenia z kalendarza. Dobre na pytania „co mam dziś?”.', inputSchema: obj({ dzien: S(`${DATE}; domyślnie dziś`) }), annotations: READ, run: (db, a) => daySummary(db, a.dzien ? requireDate(a.dzien, 'dzien') : localDate()) },
  { name: 'szukaj_wszedzie', title: 'Szukaj w całym Fixerze', description: 'Szuka tekstu we wszystkich modułach naraz (klienci, sprzęt, wypożyczenia, serwis, zadania, notatki, projekty).', inputSchema: obj({ szukaj: S('Szukany tekst') }, ['szukaj']), annotations: READ, run: searchAll },
  { name: 'lista_zadan', title: 'Lista zadań', description: 'Zadania z modułu Zadania (organizer).', inputSchema: obj({ zakres: E(['otwarte', 'zakonczone', 'wszystkie'], 'Domyślnie otwarte'), termin_do: S(`Tylko z terminem do tej daty (${DATE})`), szukaj: S('Tekst w tytule lub opisie'), limit: N('Ile wyników, domyślnie 30') }), annotations: READ, run: listTasks },
  { name: 'lista_wypozyczen', title: 'Lista wypożyczeń', description: 'Wypożyczenia sprzętu z klientem i terminem zwrotu.', inputSchema: obj({ zakres: E(['aktywne', 'po_terminie', 'zwrot_w_dniu', 'wszystkie'], 'Domyślnie aktywne (wydane)'), data: S(`Dla zakresu zwrot_w_dniu (${DATE}); domyślnie dziś`), szukaj: S('Numer wypożyczenia lub nazwa klienta'), limit: N('Ile wyników, domyślnie 30') }), annotations: READ, run: listRentals },
  { name: 'szczegoly_wypozyczenia', title: 'Szczegóły wypożyczenia', description: 'Pełne dane jednego wypożyczenia z listą wydanego sprzętu.', inputSchema: obj({ id_lub_numer: S('Id albo numer wypożyczenia') }, ['id_lub_numer']), annotations: READ, run: rentalDetails },
  { name: 'lista_zlecen_serwisowych', title: 'Lista zleceń serwisowych', description: 'Zlecenia z modułu Serwis.', inputSchema: obj({ zakres: E(['otwarte', 'wszystkie'], 'Domyślnie otwarte (niewydane)'), status: E(SERVICE_STATUSES, 'Tylko o tym statusie'), szukaj: S('Numer, klient, urządzenie, nr seryjny lub usterka'), limit: N('Ile wyników, domyślnie 30') }), annotations: READ, run: listService },
  { name: 'szczegoly_zlecenia', title: 'Szczegóły zlecenia serwisowego', description: 'Pełne dane zlecenia serwisowego z historią postępu.', inputSchema: obj({ id_lub_numer: S('Id albo numer zlecenia, np. SER/2026/11/26') }, ['id_lub_numer']), annotations: READ, run: serviceDetails },
  { name: 'kalendarz', title: 'Kalendarz', description: 'Wszystko z datą w podanym okresie: wydarzenia, wydania i zwroty wypożyczeń, terminy zadań i serwisu.', inputSchema: obj({ od: S(`${DATE}; domyślnie dziś`), do: S(`${DATE}; domyślnie 7 dni`) }), annotations: READ, run: calendar },
  { name: 'szukaj_klienta', title: 'Szukaj klienta', description: 'Szuka klientów po nazwie, telefonie, e-mailu, mieście lub NIP.', inputSchema: obj({ szukaj: S('Szukany tekst'), limit: N('Ile wyników, domyślnie 20') }, ['szukaj']), annotations: READ, run: searchClients },
  { name: 'szczegoly_klienta', title: 'Kartoteka klienta', description: 'Dane klienta z jego wypożyczeniami i zleceniami serwisowymi.', inputSchema: obj({ id: S(ID) }, ['id']), annotations: READ, run: clientDetails },
  { name: 'szukaj_sprzetu', title: 'Szukaj sprzętu w magazynie', description: 'Sprzęt z magazynu ze statusem i informacją, czy jest wypożyczony. Z parametrem data mówi, czy będzie wolny tego dnia (według terminów zwrotu). Tylko podgląd.', inputSchema: obj({ szukaj: S('Nazwa, marka, model, nr seryjny lub inwentarzowy'), data: S(`Sprawdź dostępność na ten dzień (${DATE})`), limit: N('Ile wyników, domyślnie 20') }, ['szukaj']), annotations: READ, run: searchEquipment },
  { name: 'szukaj_notatek', title: 'Szukaj notatek', description: 'Notatki z modułu Notatki (bez tekstu: ostatnio zmienione).', inputSchema: obj({ szukaj: S('Szukany tekst'), limit: N('Ile wyników, domyślnie 15') }), annotations: READ, run: searchNotes },
  { name: 'lista_projektow', title: 'Lista projektów', description: 'Projekty z modułu Projekty.', inputSchema: obj({ zakres: E(['otwarte', 'wszystkie'], 'Domyślnie otwarte'), szukaj: S('Nazwa lub numer projektu'), limit: N('Ile wyników, domyślnie 30') }), annotations: READ, run: listProjects },
  { name: 'szczegoly_projektu', title: 'Szczegóły projektu', description: 'Projekt z listą jego sekcji i zadań (przy każdym zadaniu nazwa sekcji).', inputSchema: obj({ id: S(ID) }, ['id']), annotations: READ, run: projectDetails },
  { name: 'komentarze_zadania', title: 'Komentarze zadania', description: 'Czyta komentarze zadania z modułu Zadania albo zadania w projekcie.', inputSchema: obj({ id: S(ID) }, ['id']), annotations: READ, run: readTaskComments },
  { name: 'historia_asystenta', title: 'Historia zmian asystenta', description: 'Ostatnie zmiany w Fixerze wykonane przez asystenta.', inputSchema: obj({ limit: N('Ile wpisów, domyślnie 20') }), annotations: READ, run: activityHistory },

  { name: 'dodaj_zadanie', title: 'Dodaj zadanie', description: 'Dodaje zadanie w module Zadania. Przypomnienie (data i godzina) przyjdzie też na Telegram.', inputSchema: obj({ tytul: S('Tytuł zadania'), opis: S('Opis'), termin: S(DATE), przypomnienie: S(REMINDER), priorytet: E(WORK_PRIORITIES, 'Domyślnie Normalny'), kategoria: S('Kategoria, np. Ogólne'), osoba: S(PERSON) }, ['tytul']), annotations: WRITE, run: addTask },
  { name: 'zmien_zadanie', title: 'Zmień zadanie', description: 'Zmienia zadanie: status (np. Zakończone = zrobione), termin, przypomnienie, priorytet, tytuł, opis, osobę przypisaną.', inputSchema: obj({ id: S(ID), status: E(WORK_STATUSES, 'Nowy status'), termin: S(`${DATE}; pusty tekst usuwa termin`), przypomnienie: S('RRRR-MM-DD GG:MM; pusty tekst usuwa'), priorytet: E(WORK_PRIORITIES, 'Priorytet'), tytul: S('Nowy tytuł'), opis: S('Nowy opis'), osoba: S(PERSON) }, ['id']), annotations: WRITE, run: updateTask },
  { name: 'dodaj_komentarz_do_zadania', title: 'Komentarz do zadania', description: 'Dodaje komentarz do zadania z modułu Zadania albo do zadania w projekcie.', inputSchema: obj({ id: S(ID), tresc: S('Treść komentarza') }, ['id', 'tresc']), annotations: WRITE, run: commentTask },
  { name: 'przedluz_wypozyczenie', title: 'Przedłuż wypożyczenie', description: 'Zmienia termin zwrotu wydanego wypożyczenia (i jego wydanych pozycji).', inputSchema: obj({ id_lub_numer: S('Id albo numer wypożyczenia'), nowy_termin: S(DATE) }, ['id_lub_numer', 'nowy_termin']), annotations: WRITE, run: extendRental },
  { name: 'dodaj_uwage_do_wypozyczenia', title: 'Uwaga do wypożyczenia', description: 'Dopisuje uwagę (z datą) na końcu uwag wypożyczenia. Niczego nie kasuje.', inputSchema: obj({ id_lub_numer: S('Id albo numer wypożyczenia'), tresc: S('Treść uwagi') }, ['id_lub_numer', 'tresc']), annotations: WRITE, run: noteOnRental },
  { name: 'dodaj_zlecenie_serwisowe', title: 'Nowe zlecenie serwisowe', description: 'Przyjmuje nowe zlecenie serwisowe ze statusem Przyjęte i nadaje numer. Klient musi istnieć (szukaj_klienta / dodaj_klienta). Przy reklamacji / naprawie gwarancyjnej ustaw typ_zgloszenia = Gwarancyjna.', inputSchema: obj({ klient_id: S(ID), urzadzenie: S('Nazwa urządzenia'), marka: S('Marka'), model: S('Model'), nr_seryjny: S('Numer seryjny'), usterka: S('Opis usterki'), akcesoria: S('Przyjęte akcesoria'), stan_wizualny: S('Uwagi o wyglądzie'), planowany_termin: S(DATE), priorytet: E(WORK_PRIORITIES, 'Domyślnie Normalny'), typ_zgloszenia: E(CLAIM_TYPES, `${CLAIM_TYPE_INFO}. Domyślnie Pogwarancyjna`) }, ['klient_id', 'urzadzenie', 'usterka']), annotations: WRITE, run: addServiceOrder },
  { name: 'dodaj_wpis_serwisowy', title: 'Wpis postępu w serwisie', description: 'Dodaje wpis do historii postępu zlecenia serwisowego.', inputSchema: obj({ id_lub_numer: S('Id albo numer zlecenia'), wpis: S('Treść wpisu') }, ['id_lub_numer', 'wpis']), annotations: WRITE, run: addServiceProgress },
  { name: 'zmien_status_zlecenia', title: 'Zmień status zlecenia', description: 'Zmienia status zlecenia serwisowego (i opcjonalnie planowany termin). Zmiana trafia też do historii postępu.', inputSchema: obj({ id_lub_numer: S('Id albo numer zlecenia'), status: E(SERVICE_STATUSES, 'Nowy status'), planowany_termin: S(DATE) }, ['id_lub_numer', 'status']), annotations: WRITE, run: changeServiceStatus },
  { name: 'dodaj_wydarzenie', title: 'Dodaj wydarzenie', description: 'Dodaje wpis do kalendarza Fixera: zwykłe wydarzenie, urlop (osoba, cały dzień), blokadę czasu (osoba i powód w tytule) albo dzień wolny firmy (cały dzień). Bez godziny = cały dzień. Kilka dni = data_konca.', inputSchema: obj({ rodzaj: E(Object.keys(EVENT_KINDS), 'Domyślnie wydarzenie'), tytul: S('Tytuł (przy blokadzie: powód; przy urlopie można pominąć)'), data: S(DATE), data_konca: S(`Ostatni dzień, gdy wpis trwa kilka dni (${DATE})`), godzina: S('GG:MM (czas polski)'), godzina_konca: S('GG:MM'), osoba: S('Kto (wymagane przy urlopie i blokadzie)'), miejsce: S('Miejsce'), opis: S('Opis') }, ['data']), annotations: WRITE, run: addEvent },
  { name: 'zmien_wydarzenie', title: 'Zmień wydarzenie', description: 'Zmienia wpis w kalendarzu (tytuł, datę, godzinę, godzinę i datę końca, miejsce, opis). Pusta godzina = cały dzień, pusta godzina_konca = bez końca.', inputSchema: obj({ id: S(ID), tytul: S('Tytuł'), data: S(DATE), godzina: S('GG:MM'), godzina_konca: S('GG:MM'), data_konca: S(`Ostatni dzień (${DATE})`), miejsce: S('Miejsce'), opis: S('Opis') }, ['id']), annotations: WRITE, run: updateEvent },
  { name: 'dodaj_klienta', title: 'Dodaj klienta', description: 'Dodaje klienta. Najpierw sprawdza, czy taki już istnieje.', inputSchema: obj({ nazwa: S('Imię i nazwisko lub nazwa firmy'), rodzaj: E(CLIENT_TYPES, 'Domyślnie Osoba prywatna'), telefon: S('Telefon'), email: S('E-mail'), ulica: S('Ulica'), nr_budynku: S('Numer budynku'), kod_pocztowy: S('Kod pocztowy'), miasto: S('Miasto'), nip: S('NIP (firma)'), osoba_kontaktowa: S('Osoba kontaktowa'), uwagi: S('Uwagi'), mimo_podobnych: B('true, jeśli istnieje klient o tej samej nazwie, a to ktoś inny') }, ['nazwa']), annotations: WRITE, run: addClient },
  { name: 'zmien_klienta', title: 'Zmień dane klienta', description: 'Poprawia dane klienta (tylko podane pola).', inputSchema: obj({ id: S(ID), nazwa: S('Nazwa'), rodzaj: E(CLIENT_TYPES, 'Rodzaj'), telefon: S('Telefon'), email: S('E-mail'), ulica: S('Ulica'), nr_budynku: S('Numer budynku'), kod_pocztowy: S('Kod pocztowy'), miasto: S('Miasto'), nip: S('NIP'), osoba_kontaktowa: S('Osoba kontaktowa'), uwagi: S('Uwagi (zastępuje dotychczasowe)') }, ['id']), annotations: WRITE, run: updateClient },
  { name: 'dodaj_notatke', title: 'Dodaj notatkę', description: 'Tworzy notatkę w module Notatki.', inputSchema: obj({ tytul: S('Tytuł'), tresc: S('Treść') }, ['tytul']), annotations: WRITE, run: addNote },
  { name: 'dopisz_do_notatki', title: 'Dopisz do notatki', description: 'Dopisuje tekst na końcu istniejącej notatki. Niczego nie kasuje.', inputSchema: obj({ id: S(ID), tresc: S('Tekst do dopisania') }, ['id', 'tresc']), annotations: WRITE, run: appendNote },
  { name: 'dodaj_zadanie_projektu', title: 'Dodaj zadanie w projekcie', description: 'Dodaje zadanie do projektu, także do wybranej sekcji (nazwy sekcji pokazuje szczegoly_projektu). Bez sekcji = Bez sekcji.', inputSchema: obj({ projekt_id: S(ID), sekcja: S('Nazwa sekcji, np. Oprogramowanie (albo jej id)'), tytul: S('Tytuł'), opis: S('Opis'), termin: S(DATE), przypomnienie: S(REMINDER), priorytet: E(WORK_PRIORITIES, 'Domyślnie Normalny'), osoba: S(PERSON) }, ['projekt_id', 'tytul']), annotations: WRITE, run: addProjectTask },
  { name: 'zmien_zadanie_projektu', title: 'Zmień zadanie w projekcie', description: 'Zmienia status, termin, priorytet, tytuł, opis, przypomnienie lub osobę zadania w projekcie albo przenosi je do innej sekcji tego projektu.', inputSchema: obj({ id: S(ID), sekcja: S('Przenieś do sekcji o tej nazwie (albo id); pusty tekst = Bez sekcji'), status: E(WORK_STATUSES, 'Status'), termin: S(DATE), priorytet: E(WORK_PRIORITIES, 'Priorytet'), tytul: S('Tytuł'), opis: S('Nowy opis (zastępuje dotychczasowy)'), przypomnienie: S('RRRR-MM-DD GG:MM; pusty tekst usuwa'), osoba: S(PERSON) }, ['id']), annotations: WRITE, run: updateProjectTask },
  { name: 'dodaj_projekt', title: 'Nowy projekt', description: 'Zakłada projekt z kolejnym numerem (jak w programie). Klient opcjonalny (szukaj_klienta).', inputSchema: obj({ nazwa: S('Nazwa projektu'), opis: S('Opis'), klient_id: S(ID), status: E(WORK_STATUSES, 'Domyślnie Do zrobienia'), priorytet: E(WORK_PRIORITIES, 'Domyślnie Normalny'), start: S(DATE), termin: S(DATE) }, ['nazwa']), annotations: WRITE, run: addProject },
  { name: 'zmien_projekt', title: 'Zmień projekt', description: 'Zmienia status, termin lub opis projektu. Jak w programie: status Zakończone lub Anulowane przenosi projekt do historii, inny status przywraca go z historii.', inputSchema: obj({ id: S(ID), status: E(WORK_STATUSES, 'Status'), termin: S(`${DATE}; pusty tekst usuwa termin`), opis: S('Nowy opis (zastępuje dotychczasowy)') }, ['id']), annotations: WRITE, run: updateProject },
  { name: 'dodaj_sekcje', title: 'Nowa sekcja w projekcie', description: 'Zakłada nową sekcję w projekcie (na końcu listy sekcji).', inputSchema: obj({ projekt_id: S(ID), nazwa: S('Nazwa sekcji (do 100 znaków)') }, ['projekt_id', 'nazwa']), annotations: WRITE, run: addSection },
  { name: 'zmien_notatke', title: 'Zmień notatkę', description: 'Zmienia tytuł, status (Aktywna / Archiwum) lub przypięcie notatki. Treść dopisuje dopisz_do_notatki.', inputSchema: obj({ id: S(ID), tytul: S('Nowy tytuł'), status: E(NOTE_STATUSES, 'Status'), przypieta: B('true = przypięta, false = odpięta') }, ['id']), annotations: WRITE, run: updateNote },
  { name: 'dodaj_wypozyczenie', title: 'Nowe wypożyczenie', description: 'Wydaje sprzęt klientowi (jak „Nowe wypożyczenie” w programie): nadaje numer, ceny z magazynu, sprzęt dostaje status Wypożyczony. Tylko sprzęt Dostępny (sprawdź szukaj_sprzetu). Przed zapisem potwierdź z użytkownikiem klienta, sprzęt i termin zwrotu.', inputSchema: obj({ klient_id: S(ID), sprzet_id: { type: 'array', items: { type: 'string' }, description: 'Id sprzętu lub zestawów z szukaj_sprzetu' }, od: S(`Data wydania (${DATE}); domyślnie dziś`), termin_zwrotu: S(`${DATE}; domyślnie jak w ustawieniach (7 dni)`), kaucja: S(MONEY), stawka_vat: E(RENTAL_VAT_RATES, 'VAT w %, domyślnie 23'), uwagi: S('Uwagi') }, ['klient_id', 'sprzet_id']), annotations: WRITE, run: addRental },
  { name: 'przyjmij_zwrot', title: 'Przyjmij zwrot', description: 'Rejestruje zwrot sprzętu z wypożyczenia (wszystkiego albo wybranych pozycji); sprzęt wraca do statusu Dostępny. Jak w programie zapytaj użytkownika, czy zamknąć wypożyczenie i przenieść je do historii (zamknij).', inputSchema: obj({ id_lub_numer: S('Id albo numer wypożyczenia'), zamknij: B('true = zamknij i przenieś do historii (gdy wszystko wróciło), false = tylko zarejestruj zwrot'), pozycje: { type: 'array', items: { type: 'string' }, description: 'Nazwy lub nr seryjne zwracanych pozycji; puste = wszystkie wydane' }, stan: S('Stan przy zwrocie, np. Sprawny, Uszkodzony, Brak akcesoriów, Wymaga kontroli, Serwis'), uwagi: S('Uwagi / uszkodzenia') }, ['id_lub_numer', 'zamknij']), annotations: WRITE, run: registerReturn },
  { name: 'uzupelnij_zlecenie', title: 'Uzupełnij zlecenie serwisowe', description: 'Wpisuje diagnozę, wykonane prace i koszty zlecenia serwisowego, może też zmienić typ zgłoszenia (podane pola zastępują dotychczasowe; żeby dopisać, najpierw przeczytaj szczegoly_zlecenia). Koszt razem liczy się sam.', inputSchema: obj({ id_lub_numer: S('Id albo numer zlecenia'), diagnoza: S('Diagnoza'), wykonane_prace: S('Wykonane prace'), koszt_robocizny: S(MONEY), koszt_czesci: S(MONEY), inne_koszty: S(MONEY), typ_zgloszenia: E(CLAIM_TYPES, CLAIM_TYPE_INFO) }, ['id_lub_numer']), annotations: WRITE, run: completeServiceOrder }
];

const INSTRUCTIONS = `Fixer to program firmy do wypożyczania i serwisu sprzętu. Odpowiadaj po polsku, krótko.
Daty podawaj jako RRRR-MM-DD, godziny w czasie polskim. Dziś sprawdzisz w podsumowanie_dnia (pole dzien).
Nie możesz niczego usuwać — jeśli użytkownik o to prosi, powiedz, że usuwanie robi się w samym Fixerze.
Zanim zmienisz rekord, znajdź go narzędziem do szukania i upewnij się, że to właściwy (przy kilku pasujących zapytaj).`;

// ---------------------------------------------------------------------------
// Protokół MCP (Streamable HTTP, bez sesji, odpowiedzi JSON)
// ---------------------------------------------------------------------------

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

export async function handleRpc(db, message) {
  if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return rpcError(message?.id, -32600, 'Invalid Request');
  }
  const { id, method, params = {} } = message;
  const isNotification = id === undefined || id === null;
  if (isNotification) return null;

  switch (method) {
    case 'initialize': {
      const requested = params.protocolVersion;
      return rpcResult(id, {
        protocolVersion: SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: SERVER_NAME, title: 'Fixer', version: SERVER_VERSION },
        instructions: INSTRUCTIONS
      });
    }
    case 'ping':
      return rpcResult(id, {});
    case 'tools/list':
      return rpcResult(id, { tools: TOOLS.map(({ run: _run, ...tool }) => tool) });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params.name);
      if (!tool) return rpcError(id, -32602, `Nieznane narzędzie: ${params.name}`);
      try {
        const out = await tool.run(db, params.arguments ?? {});
        return rpcResult(id, { content: [{ type: 'text', text: JSON.stringify(out) }] });
      } catch (err) {
        const msg = err instanceof UserError ? err.message : `Błąd: ${err?.message ?? err}`;
        if (!(err instanceof UserError)) console.error(`[fixer-mcp] ${tool.name}`, err);
        return rpcResult(id, { content: [{ type: 'text', text: msg }], isError: true });
      }
    }
    case 'resources/list':
      return rpcResult(id, { resources: [] });
    case 'prompts/list':
      return rpcResult(id, { prompts: [] });
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

// ---------------------------------------------------------------------------
// Przypomnienia na Telegram
// ---------------------------------------------------------------------------

async function telegram(db, method, body) {
  const token = await config(db, 'TELEGRAM_BOT_TOKEN');
  if (!token) throw new Error('Brak sekretu TELEGRAM_BOT_TOKEN.');
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const json = await res.json().catch(() => ({}));
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description ?? res.status}`);
  return json.result;
}

async function getState(db, key) {
  const row = await q(db.from('ai_assistant_state').select('value').eq('key', key).maybeSingle());
  return row?.value ?? null;
}

// Ustawienie: najpierw sekret funkcji, potem tabela ai_assistant_state (klucz małymi literami).
export async function config(db, name) {
  const fromEnv = env(name);
  if (fromEnv) return fromEnv;
  const value = await getState(db, name.toLowerCase());
  return typeof value === 'string' ? value.trim() : '';
}

async function setState(db, key, value) {
  await q(db.from('ai_assistant_state').upsert({ key, value, updated_at: new Date().toISOString() }));
}

// Numer czatu: z sekretu, z pamięci albo z pierwszej wiadomości wysłanej do bota (np. /start).
async function telegramChatId(db) {
  const fromEnv = env('TELEGRAM_CHAT_ID');
  if (fromEnv) return fromEnv;
  const saved = await getState(db, 'telegram_chat_id');
  if (saved) return String(saved);
  const updates = await telegram(db, 'getUpdates', { limit: 20 });
  const chat = updates.map((u) => u.message?.chat).find((c) => c?.type === 'private');
  if (!chat) return null;
  await setState(db, 'telegram_chat_id', String(chat.id));
  await telegram(db, 'sendMessage', { chat_id: chat.id, text: 'Fixer: połączono. Tutaj będą przychodzić przypomnienia i poranne podsumowanie.' });
  return String(chat.id);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function formatSummary(s, { plain = false } = {}) {
  const bold = (value) => (plain ? value : `<b>${value}</b>`);
  const clean = (value) => (plain ? String(value ?? '') : escapeHtml(value));
  const lines = [bold(`Fixer — ${s.dzien}`)];
  const section = (title, rows, fmt) => {
    if (!rows.length) return;
    lines.push('', bold(`${title} (${rows.length})`));
    rows.slice(0, 10).forEach((r) => lines.push(`• ${clean(fmt(r))}`));
    if (rows.length > 10) lines.push(`… i ${rows.length - 10} więcej`);
  };
  section('Wydarzenia dziś', s.wydarzenia_dzis, (e) => `${e.godzina} ${e.tytul}`);
  section('Zwroty dziś', s.zwroty_dzis, (r) => `${r.numer} — ${r.klient ?? ''}${r.telefon_klienta ? `, tel. ${r.telefon_klienta}` : ''}`);
  section('Wypożyczenia po terminie', s.wypozyczenia_po_terminie, (r) => `${r.numer} — ${r.klient ?? ''}, ${r.dni_po_terminie} dni`);
  section('Zadania na dziś i zaległe', s.zadania_na_dzis_i_zalegle, (t) => `${t.tytul}${t.termin && t.termin < s.dzien ? ` (termin ${t.termin})` : ''}`);
  section('Serwis gotowy do odbioru', s.serwis_gotowe_do_odbioru, (o) => `${o.numer} — ${o.klient ?? ''}`);
  section('Serwis po terminie', s.serwis_po_terminie, (o) => `${o.numer} — ${o.klient ?? ''}, ${o.dni_po_terminie} dni`);
  if (lines.length === 1) lines.push('', 'Nic pilnego na dziś.');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Wiadomości na czacie Fixera (migracja 058)
// ---------------------------------------------------------------------------

export const ASSISTANT_CHAT_NAME = 'Fixer';
const ASSISTANT_CHAT_EMAIL = 'asystent@fixerweb.pl';
const ASSISTANT_CHAT_COLOR = '#1E3A8A';
export const DEFAULT_REPORT_TIME = '08:30';
const AI_SETTINGS_KEY = 'ai_assistant';

// Ustawienia widoczne w programie (Ustawienia → Asystent AI): godzina raportu.
async function readAiSettings(db) {
  const row = await q(db.from('app_settings').select('setting_value').eq('setting_key', AI_SETTINGS_KEY).maybeSingle());
  return row?.setting_value && typeof row.setting_value === 'object' ? row.setting_value : {};
}

export function normalizeReportTime(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? '').trim());
  if (!match) return DEFAULT_REPORT_TIME;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return DEFAULT_REPORT_TIME;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function minutesOf(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

// Konto asystenta: nieaktywne (bez logowania, poza listami osób), widoczne tylko w rozmowie.
async function ensureAssistantUser(db) {
  const saved = await getState(db, 'assistant_user_id');
  if (saved) return String(saved);
  const password = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const { data, error } = await db.auth.admin.createUser({
    email: ASSISTANT_CHAT_EMAIL,
    password,
    email_confirm: true,
    user_metadata: { full_name: ASSISTANT_CHAT_NAME },
    ban_duration: '876000h'
  });
  if (error || !data?.user?.id) throw new Error(`Konto asystenta: ${error?.message ?? 'brak id'}`);
  const userId = data.user.id;
  await q(db.from('profiles').upsert({ id: userId, email: ASSISTANT_CHAT_EMAIL, full_name: ASSISTANT_CHAT_NAME, role: 'user', is_active: false, user_color: ASSISTANT_CHAT_COLOR }));
  await setState(db, 'assistant_user_id', userId);
  return userId;
}

// Prywatna rozmowa asystent ↔ odbiorca. Jeśli ktoś ją usunął, zakłada nową.
async function ensureAssistantConversation(db, assistantId, recipientId) {
  const saved = await getState(db, 'assistant_conversation_id');
  if (saved) {
    const exists = await q(db.from('chat_conversations').select('id').eq('id', String(saved)).maybeSingle());
    if (exists?.id) {
      const members = await q(db.from('chat_conversation_members').select('user_id, deleted_at').eq('conversation_id', exists.id));
      const missing = [assistantId, recipientId].filter((id) => !members.some((m) => m.user_id === id));
      if (missing.length) await q(db.from('chat_conversation_members').insert(missing.map((id) => ({ conversation_id: exists.id, user_id: id }))));
      if (members.some((m) => m.deleted_at)) await q(db.from('chat_conversation_members').update({ deleted_at: null }).eq('conversation_id', exists.id));
      return exists.id;
    }
  }
  const conversation = await q(db.from('chat_conversations').insert({ created_by: assistantId, title: null, conversation_type: 'private' }).select('id').single());
  await q(db.from('chat_conversation_members').insert([
    { conversation_id: conversation.id, user_id: assistantId },
    { conversation_id: conversation.id, user_id: recipientId }
  ]));
  await setState(db, 'assistant_conversation_id', conversation.id);
  return conversation.id;
}

// Kafelek zadania w wiadomości czatu (format src/shared/chatContent.js): dotknięcie otwiera zadanie,
// a powiadomienie na telefonie prowadzi prosto do niego (funkcja bazy push_chat_link).
function chatLinkPart(value, limit) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '/').replace(/\[|\]/g, '').replace(/\s+/g, ' ').trim().slice(0, limit);
}

function taskLinkToken(task) {
  const id = task.project_id ? `${task.project_id}~${task.id}` : String(task.id);
  const description = task.due_date ? `Termin: ${task.due_date}` : '';
  return `[[fixer:task:${id}|${chatLinkPart(task.title || 'Zadanie', 80)}|${chatLinkPart(description, 140)}]]`;
}

async function sendChatMessage(db, recipientId, message) {
  const assistantId = await ensureAssistantUser(db);
  const conversationId = await ensureAssistantConversation(db, assistantId, recipientId);
  const body = message.length > 3990 ? `${message.slice(0, 3989)}…` : message;
  await q(db.from('chat_messages').insert({ conversation_id: conversationId, sender_user_id: assistantId, recipient_user_id: null, message: body }));
}

export async function runReminders(db, now = new Date()) {
  // Wyłączenie przypomnień: w tabeli ai_assistant_state klucz reminders_enabled = false.
  if ((await getState(db, 'reminders_enabled')) === false) return { sent: 0, note: 'Przypomnienia wyłączone.' };

  // Kanały: czat Fixera (odbiorca w chat_recipient_user_id) i Telegram (jeśli jest token i czat).
  const chatOn = (await getState(db, 'chat_reports_enabled')) !== false;
  const recipientId = chatOn ? String((await getState(db, 'chat_recipient_user_id')) ?? '') : '';
  const telegramOn = (await getState(db, 'telegram_enabled')) !== false && Boolean(await config(db, 'TELEGRAM_BOT_TOKEN'));
  let chatId = null;
  let telegramNote = '';
  if (telegramOn) {
    try {
      chatId = await telegramChatId(db);
      if (!chatId) telegramNote = 'Brak czatu: napisz cokolwiek do bota w Telegramie.';
    } catch (err) {
      console.error('[fixer-mcp] telegram', err);
      telegramNote = `Telegram: ${err?.message ?? err}`;
    }
  }
  if (!recipientId && !chatId) {
    if (telegramNote) return { sent: 0, note: telegramNote };
    return { sent: 0, note: telegramOn ? 'Brak odbiorcy.' : 'Brak tokenu bota Telegram.' };
  }

  const errors = [];
  const deliver = async ({ html, plain }) => {
    let ok = false;
    if (recipientId) {
      try {
        await sendChatMessage(db, recipientId, plain);
        ok = true;
      } catch (err) {
        console.error('[fixer-mcp] czat', err);
        errors.push(`czat: ${err?.message ?? err}`);
      }
    }
    if (chatId) {
      try {
        await telegram(db, 'sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML' });
        ok = true;
      } catch (err) {
        console.error('[fixer-mcp] telegram', err);
        errors.push(`telegram: ${err?.message ?? err}`);
      }
    }
    return ok;
  };

  let sent = 0;
  const today = localDate(now);
  const settings = await readAiSettings(db);
  const reportTime = normalizeReportTime(settings.report_time);
  const nowMinutes = minutesOf(localTime(now));
  const startMinutes = minutesOf(reportTime);
  const summaryKey = `daily_summary_${today}`;
  if (nowMinutes >= startMinutes && nowMinutes < startMinutes + 180 && !(await getState(db, summaryKey))) {
    await setState(db, summaryKey, now.toISOString());
    const summary = await daySummary(db, today);
    if (await deliver({ html: formatSummary(summary), plain: formatSummary(summary, { plain: true }) })) sent += 1;
  }
  // Pojedyncze przypomnienia z zadań (organizer i projekty) z ostatnich 24 godzin.
  const since = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
  const nowIso = now.toISOString();
  const [tasks, projectTasks] = await Promise.all([
    q(db.from('organizer_tasks').select('id, title, due_date, reminder_at, status').eq('archived', false).gt('reminder_at', since).lte('reminder_at', nowIso)),
    q(db.from('project_tasks').select('id, project_id, title, due_date, reminder_at, status').eq('archived', false).gt('reminder_at', since).lte('reminder_at', nowIso))
  ]);
  for (const t of [...tasks, ...projectTasks]) {
    if (DONE_WORK_STATUSES.includes(t.status)) continue;
    const key = `reminder_${t.id}_${t.reminder_at}`;
    if (await getState(db, key)) continue;
    await setState(db, key, nowIso);
    const due = t.due_date ? `\nTermin: ${t.due_date}` : '';
    const ok = await deliver({
      html: `⏰ <b>Przypomnienie</b>\n${escapeHtml(t.title)}${due}`,
      plain: `⏰ Przypomnienie\n${taskLinkToken(t)}`
    });
    if (ok) sent += 1;
  }
  const result = { sent };
  if (errors.length) result.errors = errors;
  if (telegramNote) result.note = telegramNote;
  return result;
}

// ---------------------------------------------------------------------------
// Wejście HTTP
// ---------------------------------------------------------------------------

function json(body, status = 200) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

function safeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function createDb() {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function handleRequest(req, db = null) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const parts = new URL(req.url).pathname.split('/').filter(Boolean);
  const at = parts.indexOf('fixer-mcp');
  const rest = at >= 0 ? parts.slice(at + 1) : parts;

  // Przypomnienia: /fixer-mcp/cron/<CRON_SECRET>
  const database = db ?? createDb();
  if (rest[0] === 'cron') {
    const cronSecret = await config(database, 'CRON_SECRET');
    if (cronSecret.length < 16 || !safeEqual(rest[1] ?? '', cronSecret)) return json({ error: 'not found' }, 404);
    try {
      return json(await runReminders(database));
    } catch (err) {
      console.error('[fixer-mcp] reminders', err);
      return json({ error: String(err?.message ?? err) }, 500);
    }
  }

  // Asystent: /fixer-mcp/<MCP_SECRET>
  const secret = await config(database, 'MCP_SECRET');
  if (secret.length < 24 || !safeEqual(rest[0] ?? '', secret)) return json({ error: 'not found' }, 404);
  if (req.method === 'GET' || req.method === 'DELETE') return json(rpcError(null, -32000, 'Method not allowed'), 405);
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  let payload;
  try {
    payload = await req.json();
  } catch {
    return json(rpcError(null, -32700, 'Parse error'), 400);
  }
  if (Array.isArray(payload)) {
    const out = (await Promise.all(payload.map((m) => handleRpc(database, m)))).filter(Boolean);
    return out.length ? json(out) : new Response(null, { status: 202, headers: corsHeaders });
  }
  const out = await handleRpc(database, payload);
  return out ? json(out) : new Response(null, { status: 202, headers: corsHeaders });
}

if (globalThis.Deno?.serve) {
  globalThis.Deno.serve((req) => handleRequest(req));
}
