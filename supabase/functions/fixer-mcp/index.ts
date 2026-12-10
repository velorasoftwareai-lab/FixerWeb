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
  city: 'miasto', nip: 'NIP', contact_person: 'osoba kontaktowa', notes: 'uwagi', type: 'rodzaj', start_at: 'termin', location: 'miejsce', section_id: 'sekcja'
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

function taskOut(t, today) {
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
  return { dzis: today, zadania: rows.map((t) => taskOut(t, today)) };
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

async function calendar(db, args) {
  const from = requireDate(args.od ?? localDate(), 'od');
  const to = requireDate(args.do ?? addDays(from, 6), 'do');
  if (daysBetween(from, to) > 62) throw new UserError('Zakres kalendarza może mieć najwyżej 62 dni.');
  const startTs = toTimestamp(`${from} 00:00`, 'od');
  const endTs = toTimestamp(`${addDays(to, 1)} 00:00`, 'do');
  const [events, returns, starts, tasks, service] = await Promise.all([
    q(db.from('calendar_events').select('*').gte('start_at', startTs).lt('start_at', endTs).order('start_at')),
    q(db.from('rentals').select('*').in('status', ACTIVE_RENTAL_STATUSES).gte('planned_return_date', from).lte('planned_return_date', to)),
    q(db.from('rentals').select('*').gte('start_date', from).lte('start_date', to)),
    q(db.from('organizer_tasks').select('*').eq('archived', false).gte('due_date', from).lte('due_date', to)),
    q(db.from('service_orders').select('*').not('status', 'in', `(${CLOSED_SERVICE_STATUSES.map((s) => `"${s}"`).join(',')})`).gte('planned_date', from).lte('planned_date', to))
  ]);
  const clients = await clientNames(db, [...returns, ...starts, ...service].map((r) => r.client_id));
  const items = [
    ...events.map((e) => clean({ data: localDate(new Date(e.start_at)), godzina: e.all_day ? undefined : localTime(new Date(e.start_at)), rodzaj: 'wydarzenie', tytul: e.title, miejsce: e.location, opis: short(e.description, 150), id: e.id })),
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
  const sectionName = Object.fromEntries(sections.map((s) => [s.id, s.name]));
  return {
    projekt: clean({ id: p.id, numer: p.project_number, nazwa: p.name, opis: short(p.description, 800), klient: clients[p.client_id]?.name, status: p.status, priorytet: p.priority, start: p.start_date, termin: p.due_date }),
    sekcje: sections.map((s) => ({ id: s.id, nazwa: s.name, zadan: tasks.filter((t) => t.section_id === s.id).length })),
    zadania: tasks.map((t) => clean({ ...taskOut(t, today), sekcja: sectionName[t.section_id] ?? 'Bez sekcji' }))
  };
}

export async function daySummary(db, day = localDate()) {
  const [returns, overdue, tasks, service, events] = await Promise.all([
    q(db.from('rentals').select('*').in('status', ACTIVE_RENTAL_STATUSES).eq('planned_return_date', day)),
    q(db.from('rentals').select('*').in('status', ACTIVE_RENTAL_STATUSES).lt('planned_return_date', day)),
    q(db.from('organizer_tasks').select('*').eq('archived', false).not('status', 'in', `(${DONE_WORK_STATUSES.map((s) => `"${s}"`).join(',')})`).lte('due_date', day).order('due_date')),
    q(db.from('service_orders').select('*').not('status', 'in', `(${CLOSED_SERVICE_STATUSES.map((s) => `"${s}"`).join(',')})`).order('planned_date', { ascending: true, nullsFirst: false })),
    q(db.from('calendar_events').select('*').gte('start_at', toTimestamp(`${day} 00:00`, 'dzien')).lt('start_at', toTimestamp(`${addDays(day, 1)} 00:00`, 'dzien')).order('start_at'))
  ]);
  const clients = await clientNames(db, [...returns, ...overdue, ...service].map((r) => r.client_id));
  const serviceRows = service.map((o) => serviceOut(o, clients, day));
  return {
    dzien: day,
    zwroty_dzis: returns.map((r) => rentalOut(r, clients, day)),
    wypozyczenia_po_terminie: overdue.map((r) => rentalOut(r, clients, day)),
    zadania_na_dzis_i_zalegle: tasks.map((t) => taskOut(t, day)),
    serwis_gotowe_do_odbioru: serviceRows.filter((o) => o.status === 'Gotowe do odbioru'),
    serwis_po_terminie: serviceRows.filter((o) => o.dni_po_terminie),
    serwis_otwarte_razem: serviceRows.length,
    wydarzenia_dzis: events.map((e) => clean({ godzina: e.all_day ? 'cały dzień' : localTime(new Date(e.start_at)), tytul: e.title, miejsce: e.location }))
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
  const created = await insertRecord(db, 'dodaj_zadanie', 'organizer_tasks', row, `Nowe zadanie: ${title}`);
  return { zapisano: true, zadanie: taskOut(created, localDate()) };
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
  if (!Object.keys(patch).length) throw new UserError('Nie podano, co zmienić.');
  const after = await updateRecord(db, 'zmien_zadanie', 'organizer_tasks', text(args.id), patch, (b) => `Zadanie „${b.title}”: ${statusChange(b, patch)}`);
  return { zapisano: true, zadanie: taskOut(after, localDate()) };
}

async function commentTask(db, args) {
  const body = text(args.tresc);
  if (!body) throw new UserError('Podaj treść komentarza.');
  const task = await q(db.from('organizer_tasks').select('id, title').eq('id', text(args.id)).maybeSingle());
  if (!task) throw new UserError('Nie znaleziono zadania.');
  await insertRecord(db, 'dodaj_komentarz_do_zadania', 'organizer_task_comments', { task_id: task.id, body, type: 'comment', author: ACTOR }, `Komentarz do zadania: ${task.title}`);
  return { zapisano: true };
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

async function addEvent(db, args) {
  const title = text(args.tytul);
  if (!title) throw new UserError('Podaj tytuł wydarzenia.');
  const day = requireDate(args.data, 'data');
  const hasTime = Boolean(text(args.godzina));
  const row = {
    title,
    description: text(args.opis),
    start_at: toTimestamp(hasTime ? `${day} ${text(args.godzina)}` : `${day} 00:00`, 'godzina'),
    end_at: hasTime && args.godzina_konca ? toTimestamp(`${day} ${text(args.godzina_konca)}`, 'godzina_konca') : null,
    all_day: !hasTime,
    location: text(args.miejsce) || null
  };
  const created = await insertRecord(db, 'dodaj_wydarzenie', 'calendar_events', row, `Nowe wydarzenie: ${title} (${day})`);
  return { zapisano: true, id: created.id, data: day, godzina: hasTime ? text(args.godzina) : 'cały dzień' };
}

async function updateEvent(db, args) {
  const ev = await q(db.from('calendar_events').select('*').eq('id', text(args.id)).maybeSingle());
  if (!ev) throw new UserError('Nie znaleziono wydarzenia.');
  const patch = {};
  if (args.tytul !== undefined) patch.title = text(args.tytul);
  if (args.opis !== undefined) patch.description = text(args.opis);
  if (args.miejsce !== undefined) patch.location = text(args.miejsce) || null;
  if (args.data !== undefined || args.godzina !== undefined) {
    const day = args.data !== undefined ? requireDate(args.data, 'data') : localDate(new Date(ev.start_at));
    const time = args.godzina !== undefined ? text(args.godzina) : (ev.all_day ? '' : localTime(new Date(ev.start_at)));
    patch.start_at = toTimestamp(time ? `${day} ${time}` : `${day} 00:00`, 'godzina');
    patch.all_day = !time;
    if (!time) patch.end_at = null;
  }
  if (!Object.keys(patch).length) throw new UserError('Nie podano, co zmienić.');
  await updateRecord(db, 'zmien_wydarzenie', 'calendar_events', ev.id, patch, `Wydarzenie „${ev.title}”: ${changedFields(patch)}`);
  return { zapisano: true };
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
    archived: false
  };
  const created = await insertRecord(db, 'dodaj_zadanie_projektu', 'project_tasks', row, `Nowe zadanie w projekcie ${p.name}${section ? ` (sekcja ${section.name})` : ''}: ${title}`);
  return { zapisano: true, zadanie: clean({ ...taskOut(created, localDate()), sekcja: section?.name ?? 'Bez sekcji' }) };
}

async function updateProjectTask(db, args) {
  const patch = {};
  if (args.status !== undefined) {
    patch.status = oneOf(args.status, WORK_STATUSES, 'status');
    patch.completed_at = DONE_WORK_STATUSES.includes(patch.status) ? new Date().toISOString() : null;
  }
  if (args.termin !== undefined) patch.due_date = optionalDate(args.termin, 'termin');
  if (args.priorytet !== undefined) patch.priority = oneOf(args.priorytet, WORK_PRIORITIES, 'priorytet');
  if (args.tytul !== undefined) patch.title = text(args.tytul);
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
  const out = taskOut(after, localDate());
  return { zapisano: true, zadanie: args.sekcja !== undefined ? clean({ ...out, sekcja: section?.name ?? 'Bez sekcji' }) : out };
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
  { name: 'historia_asystenta', title: 'Historia zmian asystenta', description: 'Ostatnie zmiany w Fixerze wykonane przez asystenta.', inputSchema: obj({ limit: N('Ile wpisów, domyślnie 20') }), annotations: READ, run: activityHistory },

  { name: 'dodaj_zadanie', title: 'Dodaj zadanie', description: 'Dodaje zadanie w module Zadania. Przypomnienie (data i godzina) przyjdzie też na Telegram.', inputSchema: obj({ tytul: S('Tytuł zadania'), opis: S('Opis'), termin: S(DATE), przypomnienie: S('Data i godzina przypomnienia, RRRR-MM-DD GG:MM (czas polski)'), priorytet: E(WORK_PRIORITIES, 'Domyślnie Normalny'), kategoria: S('Kategoria, np. Ogólne') }, ['tytul']), annotations: WRITE, run: addTask },
  { name: 'zmien_zadanie', title: 'Zmień zadanie', description: 'Zmienia zadanie: status (np. Zakończone = zrobione), termin, przypomnienie, priorytet, tytuł, opis.', inputSchema: obj({ id: S(ID), status: E(WORK_STATUSES, 'Nowy status'), termin: S(`${DATE}; pusty tekst usuwa termin`), przypomnienie: S('RRRR-MM-DD GG:MM; pusty tekst usuwa'), priorytet: E(WORK_PRIORITIES, 'Priorytet'), tytul: S('Nowy tytuł'), opis: S('Nowy opis') }, ['id']), annotations: WRITE, run: updateTask },
  { name: 'dodaj_komentarz_do_zadania', title: 'Komentarz do zadania', description: 'Dodaje komentarz do zadania z modułu Zadania.', inputSchema: obj({ id: S(ID), tresc: S('Treść komentarza') }, ['id', 'tresc']), annotations: WRITE, run: commentTask },
  { name: 'przedluz_wypozyczenie', title: 'Przedłuż wypożyczenie', description: 'Zmienia termin zwrotu wydanego wypożyczenia (i jego wydanych pozycji).', inputSchema: obj({ id_lub_numer: S('Id albo numer wypożyczenia'), nowy_termin: S(DATE) }, ['id_lub_numer', 'nowy_termin']), annotations: WRITE, run: extendRental },
  { name: 'dodaj_uwage_do_wypozyczenia', title: 'Uwaga do wypożyczenia', description: 'Dopisuje uwagę (z datą) na końcu uwag wypożyczenia. Niczego nie kasuje.', inputSchema: obj({ id_lub_numer: S('Id albo numer wypożyczenia'), tresc: S('Treść uwagi') }, ['id_lub_numer', 'tresc']), annotations: WRITE, run: noteOnRental },
  { name: 'dodaj_zlecenie_serwisowe', title: 'Nowe zlecenie serwisowe', description: 'Przyjmuje nowe zlecenie serwisowe ze statusem Przyjęte i nadaje numer. Klient musi istnieć (szukaj_klienta / dodaj_klienta).', inputSchema: obj({ klient_id: S(ID), urzadzenie: S('Nazwa urządzenia'), marka: S('Marka'), model: S('Model'), nr_seryjny: S('Numer seryjny'), usterka: S('Opis usterki'), akcesoria: S('Przyjęte akcesoria'), stan_wizualny: S('Uwagi o wyglądzie'), planowany_termin: S(DATE), priorytet: E(WORK_PRIORITIES, 'Domyślnie Normalny') }, ['klient_id', 'urzadzenie', 'usterka']), annotations: WRITE, run: addServiceOrder },
  { name: 'dodaj_wpis_serwisowy', title: 'Wpis postępu w serwisie', description: 'Dodaje wpis do historii postępu zlecenia serwisowego.', inputSchema: obj({ id_lub_numer: S('Id albo numer zlecenia'), wpis: S('Treść wpisu') }, ['id_lub_numer', 'wpis']), annotations: WRITE, run: addServiceProgress },
  { name: 'zmien_status_zlecenia', title: 'Zmień status zlecenia', description: 'Zmienia status zlecenia serwisowego (i opcjonalnie planowany termin). Zmiana trafia też do historii postępu.', inputSchema: obj({ id_lub_numer: S('Id albo numer zlecenia'), status: E(SERVICE_STATUSES, 'Nowy status'), planowany_termin: S(DATE) }, ['id_lub_numer', 'status']), annotations: WRITE, run: changeServiceStatus },
  { name: 'dodaj_wydarzenie', title: 'Dodaj wydarzenie', description: 'Dodaje wydarzenie do kalendarza Fixera. Bez godziny = cały dzień.', inputSchema: obj({ tytul: S('Tytuł'), data: S(DATE), godzina: S('GG:MM (czas polski)'), godzina_konca: S('GG:MM'), miejsce: S('Miejsce'), opis: S('Opis') }, ['tytul', 'data']), annotations: WRITE, run: addEvent },
  { name: 'zmien_wydarzenie', title: 'Zmień wydarzenie', description: 'Zmienia wydarzenie w kalendarzu (tytuł, datę, godzinę, miejsce, opis). Pusta godzina = cały dzień.', inputSchema: obj({ id: S(ID), tytul: S('Tytuł'), data: S(DATE), godzina: S('GG:MM'), miejsce: S('Miejsce'), opis: S('Opis') }, ['id']), annotations: WRITE, run: updateEvent },
  { name: 'dodaj_klienta', title: 'Dodaj klienta', description: 'Dodaje klienta. Najpierw sprawdza, czy taki już istnieje.', inputSchema: obj({ nazwa: S('Imię i nazwisko lub nazwa firmy'), rodzaj: E(CLIENT_TYPES, 'Domyślnie Osoba prywatna'), telefon: S('Telefon'), email: S('E-mail'), ulica: S('Ulica'), nr_budynku: S('Numer budynku'), kod_pocztowy: S('Kod pocztowy'), miasto: S('Miasto'), nip: S('NIP (firma)'), osoba_kontaktowa: S('Osoba kontaktowa'), uwagi: S('Uwagi'), mimo_podobnych: B('true, jeśli istnieje klient o tej samej nazwie, a to ktoś inny') }, ['nazwa']), annotations: WRITE, run: addClient },
  { name: 'zmien_klienta', title: 'Zmień dane klienta', description: 'Poprawia dane klienta (tylko podane pola).', inputSchema: obj({ id: S(ID), nazwa: S('Nazwa'), rodzaj: E(CLIENT_TYPES, 'Rodzaj'), telefon: S('Telefon'), email: S('E-mail'), ulica: S('Ulica'), nr_budynku: S('Numer budynku'), kod_pocztowy: S('Kod pocztowy'), miasto: S('Miasto'), nip: S('NIP'), osoba_kontaktowa: S('Osoba kontaktowa'), uwagi: S('Uwagi (zastępuje dotychczasowe)') }, ['id']), annotations: WRITE, run: updateClient },
  { name: 'dodaj_notatke', title: 'Dodaj notatkę', description: 'Tworzy notatkę w module Notatki.', inputSchema: obj({ tytul: S('Tytuł'), tresc: S('Treść') }, ['tytul']), annotations: WRITE, run: addNote },
  { name: 'dopisz_do_notatki', title: 'Dopisz do notatki', description: 'Dopisuje tekst na końcu istniejącej notatki. Niczego nie kasuje.', inputSchema: obj({ id: S(ID), tresc: S('Tekst do dopisania') }, ['id', 'tresc']), annotations: WRITE, run: appendNote },
  { name: 'dodaj_zadanie_projektu', title: 'Dodaj zadanie w projekcie', description: 'Dodaje zadanie do projektu, także do wybranej sekcji (nazwy sekcji pokazuje szczegoly_projektu). Bez sekcji = Bez sekcji.', inputSchema: obj({ projekt_id: S(ID), sekcja: S('Nazwa sekcji, np. Oprogramowanie (albo jej id)'), tytul: S('Tytuł'), opis: S('Opis'), termin: S(DATE), priorytet: E(WORK_PRIORITIES, 'Domyślnie Normalny') }, ['projekt_id', 'tytul']), annotations: WRITE, run: addProjectTask },
  { name: 'zmien_zadanie_projektu', title: 'Zmień zadanie w projekcie', description: 'Zmienia status, termin, priorytet lub tytuł zadania w projekcie albo przenosi je do innej sekcji tego projektu.', inputSchema: obj({ id: S(ID), sekcja: S('Przenieś do sekcji o tej nazwie (albo id); pusty tekst = Bez sekcji'), status: E(WORK_STATUSES, 'Status'), termin: S(DATE), priorytet: E(WORK_PRIORITIES, 'Priorytet'), tytul: S('Tytuł') }, ['id']), annotations: WRITE, run: updateProjectTask }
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

export function formatSummary(s) {
  const lines = [`<b>Fixer — ${s.dzien}</b>`];
  const section = (title, rows, fmt) => {
    if (!rows.length) return;
    lines.push('', `<b>${title} (${rows.length})</b>`);
    rows.slice(0, 10).forEach((r) => lines.push(`• ${escapeHtml(fmt(r))}`));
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

export async function runReminders(db, now = new Date()) {
  // Wyłączenie przypomnień: w tabeli ai_assistant_state klucz reminders_enabled = false.
  if ((await getState(db, 'reminders_enabled')) === false) return { sent: 0, note: 'Przypomnienia wyłączone.' };
  if (!(await config(db, 'TELEGRAM_BOT_TOKEN'))) return { sent: 0, note: 'Brak tokenu bota Telegram.' };
  const chatId = await telegramChatId(db);
  if (!chatId) return { sent: 0, note: 'Brak czatu: napisz cokolwiek do bota w Telegramie.' };
  let sent = 0;
  const today = localDate(now);
  const summaryHour = Number(env('SUMMARY_HOUR') || 7);
  const hour = Number(localTime(now).slice(0, 2));
  const summaryKey = `daily_summary_${today}`;
  if (hour >= summaryHour && hour < summaryHour + 3 && !(await getState(db, summaryKey))) {
    await setState(db, summaryKey, now.toISOString());
    await telegram(db, 'sendMessage', { chat_id: chatId, text: formatSummary(await daySummary(db, today)), parse_mode: 'HTML' });
    sent += 1;
  }
  // Pojedyncze przypomnienia z zadań (organizer i projekty) z ostatnich 24 godzin.
  const since = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
  const nowIso = now.toISOString();
  const [tasks, projectTasks] = await Promise.all([
    q(db.from('organizer_tasks').select('id, title, due_date, reminder_at, status').eq('archived', false).gt('reminder_at', since).lte('reminder_at', nowIso)),
    q(db.from('project_tasks').select('id, title, due_date, reminder_at, status').eq('archived', false).gt('reminder_at', since).lte('reminder_at', nowIso))
  ]);
  for (const t of [...tasks, ...projectTasks]) {
    if (DONE_WORK_STATUSES.includes(t.status)) continue;
    const key = `reminder_${t.id}_${t.reminder_at}`;
    if (await getState(db, key)) continue;
    await setState(db, key, nowIso);
    await telegram(db, 'sendMessage', { chat_id: chatId, text: `⏰ <b>Przypomnienie</b>\n${escapeHtml(t.title)}${t.due_date ? `\nTermin: ${t.due_date}` : ''}`, parse_mode: 'HTML' });
    sent += 1;
  }
  return { sent };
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
