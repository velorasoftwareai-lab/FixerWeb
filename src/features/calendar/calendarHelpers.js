import { List, Columns3, Grid3X3, Clock } from 'lucide-react';
import { formatRentalStatus, getRentalOverdueDays } from '../rentals/rentalHelpers.jsx';
import { getStatusColors } from '../../shared/statusColors.jsx';
import { getStoredJson } from '../../shared/storage.js';
import { getMemberDisplayName } from '../../services/teamService.js';

export const CALENDAR_VIEW_STORAGE_KEY = 'fixer-calendar-view';
export const CALENDAR_PHONE_VIEW_STORAGE_KEY = 'fixer-calendar-view-phone';
export const CALENDAR_SOURCES_STORAGE_KEY = 'fixer-calendar-sources';
export const CALENDAR_ACTIVE_SOURCES_STORAGE_KEY = 'fixer.calendar.activeSources';
export const CALENDAR_SOURCE_SETTINGS_STORAGE_KEY = 'fixer.calendar.sourceSettings';
export const CALENDAR_SOURCES = [
  { id: 'organizer', label: 'Zadania' },
  { id: 'projects', label: 'Projekty' },
  { id: 'rentals', label: 'Wypożyczenia' },
  { id: 'service', label: 'Serwis' },
  { id: 'manual', label: 'Ręczne' }
];
export const DEFAULT_CALENDAR_SOURCE_COLORS = {
  organizer: '#3b82f6',
  projects: '#6366f1',
  rentals: '#0ea5e9',
  service: '#8b5cf6',
  manual: '#14b8a6'
};
export const CALENDAR_VIEWS = [
  { id: 'day', label: 'Dzień', icon: Clock },
  { id: 'week', label: 'Tydzień', icon: Columns3 },
  { id: 'month', label: 'Miesiąc', icon: Grid3X3 },
  { id: 'agenda', label: 'Agenda', icon: List }
];
export const CALENDAR_EXPORT_TABLE_KEY = 'calendar-agenda-table';
export const CALENDAR_EXPORT_COLUMNS = [
  { key: 'date_display', label: 'Data' },
  { key: 'sourceLabel', label: 'Źródło' },
  { key: 'title', label: 'Tytuł' },
  { key: 'typeLabel', label: 'Typ' },
  { key: 'subtitle', label: 'Opis' },
  { key: 'statusLabel', label: 'Status' }
];
export const CALENDAR_EVENT_COLORS = [
  { id: 'teal', label: 'Turkusowy', value: '#14b8a6', color: '#14b8a6' },
  { id: 'blue', label: 'Niebieski', value: '#3b82f6', color: '#3b82f6' },
  { id: 'indigo', label: 'Indygo', value: '#6366f1', color: '#6366f1' },
  { id: 'violet', label: 'Fioletowy', value: '#8b5cf6', color: '#8b5cf6' },
  { id: 'green', label: 'Zielony', value: '#22c55e', color: '#22c55e' },
  { id: 'amber', label: 'Bursztynowy', value: '#f59e0b', color: '#f59e0b' },
  { id: 'orange', label: 'Pomarańczowy', value: '#f97316', color: '#f97316' },
  { id: 'red', label: 'Czerwony', value: '#ef4444', color: '#ef4444' }
];

// Rodzaje wpisów ręcznych. Informacja i dzień wolny firmy nie są paskami: pokazują się w nagłówku dnia.
export const CALENDAR_MANUAL_KINDS = [
  { id: 'event', label: 'Wydarzenie', typeLabel: 'Wydarzenie ręczne', color: '#14b8a6' },
  { id: 'info', label: 'Informacja', typeLabel: 'Informacja', color: '#0ea5e9' },
  { id: 'vacation', label: 'Urlop', typeLabel: 'Urlop', color: '#f59e0b' },
  { id: 'block', label: 'Blokada czasu', typeLabel: 'Blokada czasu', color: '#64748b' },
  { id: 'day_off', label: 'Dzień wolny firmy', typeLabel: 'Dzień wolny firmy', color: '#ef4444' }
];
export const CALENDAR_DAY_MARK_KINDS = ['info', 'day_off'];

export function getManualEventKind(row) {
  return CALENDAR_MANUAL_KINDS.some((item) => item.id === row?.kind) ? row.kind : 'event';
}

export function isWeekendDate(date) {
  const day = date?.getDay?.();
  return day === 0 || day === 6;
}

export function getCalendarSettings() {
  const defaultSources = getDefaultCalendarSources();
  const activeSources = getStoredJson(CALENDAR_ACTIVE_SOURCES_STORAGE_KEY, null);
  const legacySources = getStoredJson(CALENDAR_SOURCES_STORAGE_KEY, null);
  return {
    view: localStorage.getItem(CALENDAR_VIEW_STORAGE_KEY) || 'week',
    sources: { ...defaultSources, ...(activeSources ?? legacySources ?? {}) },
    sourceSettings: getCalendarSourceSettings()
  };
}

export function getCalendarSourceSettings() {
  const saved = getStoredJson(CALENDAR_SOURCE_SETTINGS_STORAGE_KEY, {});
  return Object.fromEntries(CALENDAR_SOURCES.map((source) => {
    const current = saved?.[source.id] ?? {};
    return [source.id, {
      sourceId: source.id,
      label: source.label,
      enabledByDefault: current.enabledByDefault !== false,
      color: current.color || DEFAULT_CALENDAR_SOURCE_COLORS[source.id] || '#64748b'
    }];
  }));
}

export function saveCalendarSourceSettings(settings) {
  const normalized = Object.fromEntries(CALENDAR_SOURCES.map((source) => {
    const current = settings?.[source.id] ?? {};
    return [source.id, {
      sourceId: source.id,
      label: source.label,
      enabledByDefault: current.enabledByDefault !== false,
      color: current.color || DEFAULT_CALENDAR_SOURCE_COLORS[source.id] || '#64748b'
    }];
  }));
  localStorage.setItem(CALENDAR_SOURCE_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export function getDefaultCalendarSources(settings = getCalendarSourceSettings()) {
  return Object.fromEntries(CALENDAR_SOURCES.map((source) => [source.id, settings?.[source.id]?.enabledByDefault !== false]));
}

export function toCalendarDate(value) {
  if (!value) return null;
  const text = String(value);
  const date = text.includes('T') ? new Date(text) : new Date(`${text.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function toIsoDateValue(date) {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

export function toCalendarDateTimeInputValue(value) {
  const date = value instanceof Date ? new Date(value) : toCalendarDate(value);
  if (!date) return '';
  const part = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}T${part(date.getHours())}:${part(date.getMinutes())}`;
}

export function addCalendarInputMinutes(value, minutes) {
  const date = toCalendarDate(value);
  if (!date) return '';
  date.setMinutes(date.getMinutes() + minutes);
  return toCalendarDateTimeInputValue(date);
}

export function calendarInputDayDistance(startValue, endValue) {
  const startDate = toCalendarDate(String(startValue || '').slice(0, 10));
  const endDate = toCalendarDate(String(endValue || '').slice(0, 10));
  if (!startDate || !endDate) return 0;
  return Math.max(0, Math.round((endDate - startDate) / (24 * 60 * 60 * 1000)));
}

export function addCalendarDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function getMonday(date) {
  const next = new Date(date);
  const day = next.getDay() || 7;
  next.setDate(next.getDate() - day + 1);
  next.setHours(0, 0, 0, 0);
  return next;
}

export function isSameCalendarDay(left, right) {
  return toIsoDateValue(left) === toIsoDateValue(right);
}

export function getCalendarRange(anchorDate, view) {
  const anchor = toCalendarDate(anchorDate) ?? new Date();
  if (view === 'day') {
    const start = new Date(anchor); start.setHours(0, 0, 0, 0);
    return { start, end: addCalendarDays(start, 1) };
  }
  if (view === 'month') {
    const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const start = getMonday(monthStart);
    const end = addCalendarDays(start, 42);
    return { start, end };
  }
  if (view === 'agenda') {
    const start = new Date(anchor); start.setHours(0, 0, 0, 0);
    return { start, end: addCalendarDays(start, 45) };
  }
  const start = getMonday(anchor);
  return { start, end: addCalendarDays(start, 7) };
}

export function formatCalendarRange(anchorDate, view) {
  const { start, end } = getCalendarRange(anchorDate, view);
  if (view === 'day') return start.toLocaleDateString('pl-PL', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  const last = addCalendarDays(end, -1);
  return `${start.toLocaleDateString('pl-PL', { day: '2-digit', month: 'short' })} - ${last.toLocaleDateString('pl-PL', { day: '2-digit', month: 'short', year: 'numeric' })}`;
}

export function getCalendarEventColor(event, statusColors = getStatusColors(), sourceSettings = getCalendarSourceSettings()) {
  if (event.source === 'manual' && event.kind && event.kind !== 'event') return event.color;
  const statusKey = String(event.statusLabel ?? '').toLowerCase();
  if (statusColors[statusKey]) return statusColors[statusKey];
  if (event.source === 'rentals') return statusColors['aktywne'] ?? sourceSettings?.rentals?.color ?? '#3b82f6';
  if (event.source === 'service') return statusColors['serwis'] ?? sourceSettings?.service?.color ?? '#6366f1';
  if (event.source === 'organizer') return statusColors['do zrobienia'] ?? sourceSettings?.organizer?.color ?? '#3b82f6';
  if (event.source === 'projects') return statusColors['do zrobienia'] ?? sourceSettings?.projects?.color ?? '#6366f1';
  return event.color || sourceSettings?.[event.source]?.color || '#14b8a6';
}

export function buildCalendarEvents({ organizerRows = [], projectRows = [], projectTaskRows = [], rentalsRows = [], serviceRows = [], manualRows = [], teamMembers = [] }) {
  const push = (events, event) => {
    const start = toCalendarDate(event.start);
    if (!start) return;
    const requestedEnd = toCalendarDate(event.end);
    const end = requestedEnd && requestedEnd >= start ? requestedEnd : start;
    events.push({
      ...event,
      start,
      end,
      dateKey: toIsoDateValue(start),
      endDateKey: toIsoDateValue(end),
      id: event.id
    });
  };
  const events = [];

  organizerRows.filter((task) => !task.archived).forEach((task) => {
    const recordId = task.id ?? task.localId;
    if (task.due_date) push(events, {
      id: `organizer:due:${recordId}`,
      source: 'organizer',
      sourceId: recordId,
      sourceRecord: task,
      sourceLabel: 'Zadania i projekty',
      title: task.title,
      subtitle: task.category || task.priority || '',
      start: task.due_date,
      statusLabel: task.status,
      typeLabel: 'Termin zadania'
    });
    if (task.reminder_at) push(events, {
      id: `organizer:reminder:${recordId}`,
      source: 'organizer',
      sourceId: recordId,
      sourceRecord: task,
      sourceLabel: 'Zadania i projekty',
      title: `Przypomnienie: ${task.title}`,
      subtitle: task.category || task.priority || '',
      start: task.reminder_at,
      statusLabel: task.status,
      typeLabel: 'Przypomnienie'
    });
  });

  projectRows.filter((project) => !project.archived).forEach((project) => {
    const recordId = project.id ?? project.localId;
    if (project.start_date || project.due_date) push(events, {
      id: `projects:due:${recordId}`,
      source: 'projects',
      sourceId: recordId,
      sourceRecord: project,
      sourceLabel: 'Projekty',
      title: project.name || project.project_number || 'Projekt',
      subtitle: project.clients?.name || project.priority || '',
      start: project.start_date || project.due_date,
      end: project.due_date || project.start_date,
      statusLabel: project.status,
      typeLabel: project.start_date && project.due_date && project.start_date !== project.due_date ? 'Czas trwania projektu' : 'Termin projektu'
    });
  });

  projectTaskRows.filter((task) => !task.archived).forEach((task) => {
    const recordId = task.id ?? task.localId;
    if (task.due_date) push(events, {
      id: `project-task:due:${recordId}`,
      source: 'projects',
      sourceId: task.project_id,
      sourceRecord: task,
      sourceLabel: 'Projekty',
      title: task.title,
      subtitle: task.priority || '',
      start: task.due_date,
      statusLabel: task.status,
      typeLabel: 'Termin zadania projektu'
    });
    if (task.reminder_at) push(events, {
      id: `project-task:reminder:${recordId}`,
      source: 'projects',
      sourceId: task.project_id,
      sourceRecord: task,
      sourceLabel: 'Projekty',
      title: `Przypomnienie: ${task.title}`,
      subtitle: task.priority || '',
      start: task.reminder_at,
      statusLabel: task.status,
      typeLabel: 'Przypomnienie zadania'
    });
  });

  rentalsRows.filter((rental) => rental.status !== 'returned').forEach((rental) => {
    if (rental.start_date) push(events, {
      id: `rentals:start:${rental.id}`,
      source: 'rentals',
      sourceId: rental.id,
      sourceRecord: rental,
      sourceLabel: 'Wypożyczenia',
      title: `Wydanie ${rental.rental_number || ''}`.trim(),
      subtitle: rental.clients?.name || '',
      start: rental.start_date,
      statusLabel: formatRentalStatus(rental.status),
      typeLabel: 'Planowane wydanie'
    });
    if (rental.planned_return_date) push(events, {
      id: `rentals:return:${rental.id}`,
      source: 'rentals',
      sourceId: rental.id,
      sourceRecord: rental,
      sourceLabel: 'Wypożyczenia',
      title: `Zwrot ${rental.rental_number || ''}`.trim(),
      subtitle: rental.clients?.name || '',
      start: rental.planned_return_date,
      statusLabel: getRentalOverdueDays(rental) ? 'Po terminie' : formatRentalStatus(rental.status),
      typeLabel: 'Planowany zwrot'
    });
  });

  serviceRows.forEach((order) => {
    const isClosed = order.status === 'Wydane' || order.status === 'Anulowane';
    if (order.planned_date && !isClosed) push(events, {
      id: `service:planned:${order.id}`,
      source: 'service',
      sourceId: order.id,
      sourceRecord: order,
      sourceLabel: 'Serwis',
      title: `Serwis ${order.service_number || ''}`.trim(),
      subtitle: order.customer_device_name || order.equipment?.name || '',
      start: order.planned_date,
      statusLabel: order.status,
      typeLabel: 'Planowany termin'
    });
    if (order.completed_date) push(events, {
      id: `service:completed:${order.id}`,
      source: 'service',
      sourceId: order.id,
      sourceRecord: order,
      sourceLabel: 'Serwis',
      title: `Zakończenie ${order.service_number || ''}`.trim(),
      subtitle: order.customer_device_name || '',
      start: order.completed_date,
      statusLabel: order.status,
      typeLabel: 'Data zakończenia'
    });
    if (order.external_service && order.external_return_date && !isClosed) push(events, {
      id: `service:external-return:${order.id}`,
      source: 'service',
      sourceId: order.id,
      sourceRecord: order,
      sourceLabel: 'Serwis',
      title: `Powrót z ${order.external_service}`,
      subtitle: order.service_number || order.customer_device_name || '',
      start: order.external_return_date,
      statusLabel: order.status,
      typeLabel: 'Serwis zewnętrzny'
    });
  });

  manualRows.forEach((event) => {
    const kind = getManualEventKind(event);
    const kindInfo = CALENDAR_MANUAL_KINDS.find((item) => item.id === kind) ?? CALENDAR_MANUAL_KINDS[0];
    const person = event.person_id ? teamMembers.find((member) => String(member.id) === String(event.person_id)) : null;
    const personName = person ? getMemberDisplayName(person) : '';
    const title = kind === 'vacation'
      ? ['Urlop', personName].filter(Boolean).join(': ')
      : kind === 'block'
        ? `Blokada: ${[personName, event.title].filter(Boolean).join(' · ')}`
        : event.title;
    push(events, {
      id: `manual:${event.id ?? event.localId}`,
      source: 'manual',
      kind,
      sourceId: event.id ?? event.localId,
      sourceRecord: event,
      sourceLabel: 'Ręczne',
      title,
      subtitle: kind === 'vacation' ? (event.description || '') : (event.location || event.description || ''),
      start: event.start_at,
      end: event.end_at,
      color: kind === 'event' ? event.color : kindInfo.color,
      statusLabel: 'Ręczne',
      typeLabel: kindInfo.typeLabel
    });
  });

  return events.sort((left, right) => left.start - right.start || left.title.localeCompare(right.title, 'pl'));
}

export const CALENDAR_GRID_EVENT_LANES = 4;

export function buildCalendarGridEventLayout(days, events, maxLanes = CALENDAR_GRID_EVENT_LANES) {
  const dayKeys = days.map(toIsoDateValue);
  const firstDayKey = dayKeys[0];
  const lastDayKey = dayKeys[dayKeys.length - 1];
  const weekCandidates = Array.from({ length: Math.ceil(days.length / 7) }, () => []);
  const hiddenByDay = Array(days.length).fill(0);

  events.forEach((event) => {
    const eventStartKey = event.dateKey;
    const eventEndKey = event.endDateKey || eventStartKey;
    if (!eventStartKey || eventEndKey < firstDayKey || eventStartKey > lastDayKey) return;

    let startIndex = 0;
    while (startIndex < dayKeys.length && dayKeys[startIndex] < eventStartKey) startIndex += 1;
    let endIndex = dayKeys.length - 1;
    while (endIndex >= 0 && dayKeys[endIndex] > eventEndKey) endIndex -= 1;
    if (startIndex > endIndex) return;

    let segmentStart = startIndex;
    while (segmentStart <= endIndex) {
      const weekIndex = Math.floor(segmentStart / 7);
      const segmentEnd = Math.min(endIndex, (weekIndex + 1) * 7 - 1);
      weekCandidates[weekIndex].push({
        event,
        weekIndex,
        startIndex: segmentStart,
        endIndex: segmentEnd,
        startColumn: (segmentStart % 7) + 1,
        endColumn: (segmentEnd % 7) + 1,
        continuesBefore: eventStartKey < dayKeys[segmentStart],
        continuesAfter: eventEndKey > dayKeys[segmentEnd]
      });
      segmentStart = segmentEnd + 1;
    }
  });

  const segments = [];
  weekCandidates.forEach((candidates) => {
    const laneEnds = [];
    candidates
      .sort((left, right) => left.startColumn - right.startColumn || right.endColumn - left.endColumn || left.event.start - right.event.start)
      .forEach((segment) => {
        let lane = laneEnds.findIndex((occupiedUntil) => occupiedUntil < segment.startColumn);
        if (lane < 0) lane = laneEnds.length;
        laneEnds[lane] = segment.endColumn;
        if (lane < maxLanes) {
          segments.push({ ...segment, lane });
          return;
        }
        for (let index = segment.startIndex; index <= segment.endIndex; index += 1) hiddenByDay[index] += 1;
      });
  });

  return { segments, hiddenByDay };
}
