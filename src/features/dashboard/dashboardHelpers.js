import { getLocalIsoDate } from '../rentals/rentalHelpers.jsx';

export function normalizeStatusText(value) {
  return String(value ?? '').trim().toLocaleLowerCase('pl');
}

export function equipmentStatusMatches(item, patterns) {
  const status = normalizeStatusText(item?.status);
  return patterns.some((pattern) => status.includes(pattern));
}

export function formatDashboardDate(value) {
  if (!value) return '—';
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function daysUntilDate(value) {
  if (!value) return null;
  const date = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const dayMs = 24 * 60 * 60 * 1000;
  const today = Date.parse(`${getLocalIsoDate()}T00:00:00`);
  const target = Date.parse(`${date}T00:00:00`);
  return Math.round((target - today) / dayMs);
}

export function getUpcomingReturnTone(rental) {
  const days = daysUntilDate(rental?.planned_return_date);
  if (days === null) return 'neutral';
  if (days < 0) return 'danger';
  if (days <= 3) return 'warning';
  return 'success';
}

export function buildDashboardActivity(rentalsRows, equipmentRows, clientRows) {
  const events = [];
  rentalsRows.forEach((rental) => {
    if (rental.created_at) events.push({ date: rental.created_at, operation: 'Utworzono wypożyczenie', object: rental.rental_number || 'Wypożyczenie' });
    if (rental.actual_return_date || rental.status === 'returned') events.push({ date: rental.actual_return_date || rental.updated_at || rental.created_at, operation: 'Zarejestrowano zwrot', object: rental.rental_number || 'Wypożyczenie' });
    if (rental.updated_at && rental.created_at && rental.updated_at !== rental.created_at && rental.status !== 'returned') events.push({ date: rental.updated_at, operation: 'Zmieniono wypożyczenie', object: rental.rental_number || 'Wypożyczenie' });
  });
  equipmentRows.forEach((item) => {
    if (item.created_at) events.push({ date: item.created_at, operation: 'Dodano sprzęt', object: item.name || item.serial || 'Sprzęt' });
    if (item.updated_at && item.created_at && item.updated_at !== item.created_at) events.push({ date: item.updated_at, operation: 'Edytowano sprzęt', object: item.name || item.serial || 'Sprzęt' });
  });
  clientRows.forEach((client) => {
    if (client.created_at) events.push({ date: client.created_at, operation: 'Dodano klienta', object: client.name || 'Klient' });
    if (client.updated_at && client.created_at && client.updated_at !== client.created_at) events.push({ date: client.updated_at, operation: 'Zmieniono dane klienta', object: client.name || 'Klient' });
  });
  return events
    .filter((event) => event.date)
    .sort((left, right) => Date.parse(right.date) - Date.parse(left.date))
    .slice(0, 10);
}

export function getDashboardActivityKind(operation) {
  const text = normalizeStatusText(operation);
  if (text.includes('zwrot')) return { label: 'Zwrot', className: 'return' };
  if (text.includes('wypożyczenie') || text.includes('wypozyczenie')) return { label: text.includes('utworzono') ? 'Wypożyczono' : 'Wypożyczenie', className: 'rental' };
  if (text.includes('edytowano') || text.includes('zmieniono')) return { label: 'Edycja', className: 'edit' };
  if (text.includes('serwis')) return { label: 'Serwis', className: 'service' };
  if (text.includes('dodano')) return { label: 'Dodano', className: 'add' };
  return { label: 'Operacja', className: 'neutral' };
}

export const DASHBOARD_SETTINGS_STORAGE_KEY = 'fixer-dashboard-layout-v2';
export const DASHBOARD_DEFAULT_PANEL_LAYOUT = { columnPercent: 50, rowPercent: 50 };
export const DASHBOARD_ITEMS = [
  { id: 'overdueRentals', label: 'Zwroty po terminie', area: 'card', tone: 'rental-danger' },
  { id: 'todayReturns', label: 'Zwroty dzisiaj', area: 'card', tone: 'rental-today' },
  { id: 'overdueServices', label: 'Zaległe serwisy', area: 'card', tone: 'service-danger' },
  { id: 'todayServices', label: 'Serwisy na dziś', area: 'card', tone: 'service-today' },
  { id: 'overdueTasksCard', label: 'Zaległe zadania', area: 'card', tone: 'task-danger' },
  { id: 'todayTasksCard', label: 'Zadania na dziś', area: 'card', tone: 'task-today' },
  { id: 'overdueProjectsCard', label: 'Projekty po terminie', area: 'card', tone: 'task-danger' },
  { id: 'attentionPanel', label: 'Najważniejsze dziś', area: 'panel', tone: 'attention' },
  { id: 'todayTasks', label: 'Zadania do zrobienia', area: 'panel', tone: 'tasks' },
  { id: 'activeServices', label: 'Aktywne serwisy', area: 'panel', tone: 'service' },
  { id: 'activeRentalsPanel', label: 'Aktywne wypożyczenia', area: 'panel', tone: 'rental' }
];

export function isServiceWaitingForPickup(order) {
  const status = normalizeStatusText(order?.status);
  return ['gotowe', 'do odbioru', 'oczekuje na odbior', 'oczekuje na odbiór'].some((part) => status.includes(normalizeStatusText(part)));
}

export function buildDashboardAttentionItem({ key, source, icon: Icon, tone, title, dueDate, label, priority, onClick }) {
  const days = daysUntilDate(dueDate);
  return {
    key,
    source,
    Icon,
    tone,
    title,
    dueDate,
    label,
    priority,
    days: days ?? 999,
    onClick
  };
}

export function getDefaultDashboardSettings() {
  return {
    visible: Object.fromEntries(DASHBOARD_ITEMS.map((item) => [item.id, true])),
    cardOrder: DASHBOARD_ITEMS.filter((item) => item.area === 'card').map((item) => item.id),
    panelOrder: ['attentionPanel', 'todayTasks', 'activeServices', 'activeRentalsPanel'],
    panelLayout: { ...DASHBOARD_DEFAULT_PANEL_LAYOUT }
  };
}

export function normalizeDashboardSettings(settings) {
  const defaults = getDefaultDashboardSettings();
  const visible = { ...defaults.visible, ...(settings?.visible ?? {}) };
  DASHBOARD_ITEMS.forEach((item) => { visible[item.id] = visible[item.id] !== false; });
  const normalizeOrder = (saved, def) => {
    const safe = Array.isArray(saved) ? saved : [];
    return [...safe.filter((id) => def.includes(id)), ...def.filter((id) => !safe.includes(id))];
  };
  const normalizePercent = (value, fallback) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(68, Math.max(32, number));
  };
  const legacyPanelOrder = ['attentionPanel', 'todayTasks', 'activeServices', 'activeRentalsPanel'];
  const savedPanelOrder = settings?.panelOrder;
  const panelOrder = Array.isArray(savedPanelOrder) && savedPanelOrder.join('|') === legacyPanelOrder.join('|') && !settings?.panelLayout
    ? defaults.panelOrder
    : normalizeOrder(savedPanelOrder, defaults.panelOrder);
  return {
    visible,
    cardOrder: normalizeOrder(settings?.cardOrder, defaults.cardOrder),
    panelOrder,
    panelLayout: {
      columnPercent: normalizePercent(settings?.panelLayout?.columnPercent, defaults.panelLayout.columnPercent),
      rowPercent: normalizePercent(settings?.panelLayout?.rowPercent, defaults.panelLayout.rowPercent)
    }
  };
}

export function getDashboardSettings() {
  try {
    return normalizeDashboardSettings(JSON.parse(localStorage.getItem(DASHBOARD_SETTINGS_STORAGE_KEY) || 'null'));
  } catch {
    return getDefaultDashboardSettings();
  }
}

export function saveDashboardSettings(settings) {
  const normalized = normalizeDashboardSettings(settings);
  localStorage.setItem(DASHBOARD_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export function resetDashboardSettings() {
  const defaults = getDefaultDashboardSettings();
  localStorage.setItem(DASHBOARD_SETTINGS_STORAGE_KEY, JSON.stringify(defaults));
  return defaults;
}
