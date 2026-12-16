import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExportMenu } from '../../shared/ExportMenu.jsx';
import { ArrowRightFromLine, CalendarPlus, ChevronDown, ChevronRight, Copy, Download, FileText, FolderOpen, ListPlus, Plus, Trash2, UserRound, Wrench } from 'lucide-react';
import { ContextMenu, copyToClipboard, extendBaseDate, shiftIsoDate } from '../../shared/ContextMenu.jsx';
import { AppButton, AppSelect, ButtonPrimary, ButtonSecondary, EmptyState } from '../../design-system';
import { fetchRentals, updateRentalPlannedReturnDate } from '../../services/rentalsService';
import { fetchServiceOrders } from '../../services/serviceOrdersService';
import { fetchOrganizerTasks } from '../../services/organizerService';
import { checkCalendarKindSupport, createCalendarManualEvent, deleteCalendarManualEvent, fetchCalendarManualEvents, updateCalendarManualEvent } from '../../services/calendarService';
import { fetchTeamMembers } from '../../services/teamService.js';
import { polishHoliday } from './holidays.js';
import { fetchAllProjectTasks, fetchProjects } from '../../services/projectsService';
import { CalendarManualEventEditor } from './CalendarManualEventEditor.jsx';
import { CALENDAR_ACTIVE_SOURCES_STORAGE_KEY, CALENDAR_DAY_MARK_KINDS, CALENDAR_EXPORT_COLUMNS, CALENDAR_EXPORT_TABLE_KEY, CALENDAR_SOURCES, CALENDAR_SOURCE_SETTINGS_STORAGE_KEY, CALENDAR_PHONE_VIEW_STORAGE_KEY, CALENDAR_VIEWS, CALENDAR_VIEW_STORAGE_KEY, DEFAULT_CALENDAR_SOURCE_COLORS, addCalendarDays, buildCalendarEvents, buildCalendarGridEventLayout, formatCalendarRange, getCalendarEventColor, getCalendarRange, getCalendarSettings, getCalendarSourceSettings, getDefaultCalendarSources, isSameCalendarDay, isWeekendDate, toCalendarDate, toIsoDateValue } from './calendarHelpers.js';
import { getLocalIsoDate } from '../rentals/rentalHelpers.jsx';
import { formatServiceDateTime } from '../service/ServiceOrderEditor.jsx';
import { ConfirmDialog, MISSING_ITEM_MESSAGE, showMessage } from '../../shared/dialogs.jsx';
import { exportTableToCsv, exportTableToPdf } from '../../shared/exportTable.js';
import { getStatusColors } from '../../shared/statusColors.jsx';
import { useStoredState } from '../../shared/storage.js';
import { useIsPhone } from '../../shared/useMediaQuery.js';
import { humanizeError } from '../../shared/validation.js';

const MONTH_EVENT_LANES = 3;

export function CalendarModule({ isActive = false, dashboardIntent, onConsumeDashboardIntent, onNavigate }) {
  const settings = getCalendarSettings();
  const isPhone = useIsPhone();
  // Kalendarz otwiera się w widoku, który użytkownik ostatnio wybrał (osobno telefon i komputer).
  // Domyślnie: telefon Agenda, komputer Tydzień.
  const viewStorageKey = isPhone ? CALENDAR_PHONE_VIEW_STORAGE_KEY : CALENDAR_VIEW_STORAGE_KEY;
  const [view, setView] = useState(() => {
    const stored = localStorage.getItem(viewStorageKey);
    if (CALENDAR_VIEWS.some((item) => item.id === stored)) return stored;
    return isPhone ? 'agenda' : 'week';
  });
  const [anchorDate, setAnchorDate] = useState(getLocalIsoDate());
  const [sources, setSources] = useState(settings.sources);
  const [sourceSettings, setSourceSettings] = useState(settings.sourceSettings);
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);
  const [filters, setFilters] = useStoredState('fixer-calendar-filters', { type: 'all', status: 'all' });
  const [organizerRows, setOrganizerRows] = useState([]);
  const [rentalsRows, setRentalsRows] = useState([]);
  const [serviceRows, setServiceRows] = useState([]);
  const [projectRows, setProjectRows] = useState([]);
  const [projectTaskRows, setProjectTaskRows] = useState([]);
  const [manualRows, setManualRows] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [kindsSupported, setKindsSupported] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [editingManualEvent, setEditingManualEvent] = useState(null);
  const [newEventDate, setNewEventDate] = useState(null);
  const [pendingOpenCalendarEventId, setPendingOpenCalendarEventId] = useState(null);
  const [calendarMenu, setCalendarMenu] = useState(null);
  const statusColors = getStatusColors();

  const loadCalendar = async () => {
    setLoading(true);
    const [organizerResult, rentalsResult, serviceResult, projectsResult, projectTasksResult, manualResult, teamResult, kindSupport] = await Promise.all([
      fetchOrganizerTasks(),
      fetchRentals(),
      fetchServiceOrders(),
      fetchProjects(),
      fetchAllProjectTasks(),
      fetchCalendarManualEvents(),
      fetchTeamMembers(),
      checkCalendarKindSupport()
    ]);
    setTeamMembers(teamResult.data ?? []);
    setKindsSupported(kindSupport);
    setOrganizerRows(organizerResult.data ?? []);
    setRentalsRows(rentalsResult.data ?? []);
    setServiceRows(serviceResult.data ?? []);
    setProjectRows(projectsResult.data ?? []);
    setProjectTaskRows(projectTasksResult.data ?? []);
    setManualRows(manualResult.data ?? []);
    const errors = [organizerResult.error ? 'Zadania' : '', rentalsResult.error ? 'Wypożyczenia' : '', serviceResult.error ? 'Serwis' : '', projectsResult.error ? 'Projekty' : '', manualResult.error ? 'Kalendarz' : ''].filter(Boolean);
    setNotice(errors.length ? `Nie udało się pobrać danych: ${errors.join(', ')}.` : '');
    setLoading(false);
  };

  useEffect(() => {
    if (isActive) loadCalendar();
  }, [isActive]);

  // Po wejściu do kalendarza wraca zapamiętany widok (np. po podejrzeniu jednego dnia z Miesiąca).
  useEffect(() => {
    if (!isActive) return;
    const stored = localStorage.getItem(viewStorageKey);
    if (CALENDAR_VIEWS.some((item) => item.id === stored)) setView(stored);
  }, [isActive, viewStorageKey]);

  useEffect(() => {
    const onStorage = (event) => {
      if (event.key !== CALENDAR_SOURCE_SETTINGS_STORAGE_KEY) return;
      const nextSettings = getCalendarSourceSettings();
      setSourceSettings(nextSettings);
      if (!localStorage.getItem(CALENDAR_ACTIVE_SOURCES_STORAGE_KEY)) setSources(getDefaultCalendarSources(nextSettings));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!filterPopoverOpen) return undefined;
    const close = (event) => {
      if (event.type === 'keydown' && event.key !== 'Escape') return;
      setFilterPopoverOpen(false);
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', close);
    };
  }, [filterPopoverOpen]);

  useEffect(() => {
    if (dashboardIntent?.type !== 'calendar') return;
    if (dashboardIntent.eventId) setPendingOpenCalendarEventId(dashboardIntent.eventId);
    onConsumeDashboardIntent?.();
  }, [dashboardIntent, onConsumeDashboardIntent]);

  // Otwarcie wydarzenia (z pulpitu, powiadomienia). Gdy go nie ma: raz odśwież, potem komunikat.
  const pendingEventReloadRef = useRef(null);
  useEffect(() => {
    if (!pendingOpenCalendarEventId || loading) return;
    const event = manualRows.find((row) => String(row.id ?? row.localId) === String(pendingOpenCalendarEventId));
    if (!event) {
      if (pendingEventReloadRef.current !== pendingOpenCalendarEventId) {
        pendingEventReloadRef.current = pendingOpenCalendarEventId;
        loadCalendar();
        return;
      }
      pendingEventReloadRef.current = null;
      setPendingOpenCalendarEventId(null);
      showMessage(MISSING_ITEM_MESSAGE);
      return;
    }
    pendingEventReloadRef.current = null;
    setEditingManualEvent(event);
    setPendingOpenCalendarEventId(null);
  }, [pendingOpenCalendarEventId, manualRows, loading]);

  const changeView = (nextView) => {
    setView(nextView);
    localStorage.setItem(viewStorageKey, nextView);
  };
  const toggleSource = (sourceId) => {
    setSources((current) => {
      const next = { ...current, [sourceId]: !current[sourceId] };
      localStorage.setItem(CALENDAR_ACTIVE_SOURCES_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const allEvents = useMemo(() => buildCalendarEvents({ organizerRows, projectRows, projectTaskRows, rentalsRows, serviceRows, manualRows, teamMembers }), [organizerRows, projectRows, projectTaskRows, rentalsRows, serviceRows, manualRows, teamMembers]);
  const { start, end } = getCalendarRange(anchorDate, view);
  const calendarFilterOptions = useMemo(() => ({
    types: [...new Set(allEvents.map((event) => event.typeLabel).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pl')),
    statuses: [...new Set(allEvents.map((event) => event.statusLabel).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pl'))
  }), [allEvents]);
  const visibleEvents = allEvents.filter((event) => {
    if (sources[event.source] === false || event.end < start || event.start >= end) return false;
    if ((filters.type ?? 'all') !== 'all' && event.typeLabel !== filters.type) return false;
    if ((filters.status ?? 'all') !== 'all' && event.statusLabel !== filters.status) return false;
    return true;
  });
  const visibleEventRows = visibleEvents.map((event) => ({
    ...event,
    date_display: formatServiceDateTime(event.start)
  }));
  const days = Array.from({ length: Math.round((end - start) / (24 * 60 * 60 * 1000)) }, (_, index) => addCalendarDays(start, index));
  const usesRangeBars = view === 'month' || view === 'week';
  // Informacje i dni wolne firmy nie są paskami: pokazują się pod numerem dnia (jak święta).
  const isDayMark = (event) => event.source === 'manual' && CALENDAR_DAY_MARK_KINDS.includes(event.kind);
  const markEvents = visibleEvents.filter(isDayMark);
  const barEvents = visibleEvents.filter((event) => !isDayMark(event));
  const coversDay = (event, dayKey) => event.dateKey <= dayKey && (event.endDateKey || event.dateKey) >= dayKey;
  const eventsByDay = (day) => {
    const dayKey = toIsoDateValue(day);
    return barEvents.filter((event) => coversDay(event, dayKey));
  };
  const getDayMarks = (day) => {
    const dayKey = toIsoDateValue(day);
    const marks = markEvents.filter((event) => coversDay(event, dayKey));
    return {
      holiday: polishHoliday(dayKey),
      daysOff: marks.filter((event) => event.kind === 'day_off'),
      infos: marks.filter((event) => event.kind === 'info')
    };
  };
  const countMarkLines = (marks) => (marks.holiday ? 1 : 0) + marks.daysOff.length + marks.infos.length;
  // Miesiąc: wydarzenia dłuższe niż tydzień idą na osobny pasek nad kalendarzem (oś czasu),
  // żeby nie powtarzały się w każdym tygodniu i nie zasłaniały pojedynczych terminów.
  const isLongEvent = (event) => {
    const startDay = toCalendarDate(event.dateKey);
    const endDay = toCalendarDate(event.endDateKey || event.dateKey);
    return Boolean(startDay && endDay) && Math.round((endDay - startDay) / 86400000) >= 7;
  };
  const longEvents = view === 'month' ? barEvents.filter(isLongEvent) : [];
  const gridEvents = view === 'month' ? barEvents.filter((event) => !isLongEvent(event)) : barEvents;
  // Ile linijek (święto, dzień wolny, informacje) zajmuje nagłówek w każdym tygodniu: o tyle niżej idą paski.
  const maxMarkLines = view === 'month' ? 2 : 3;
  const weekMarkLines = Array.from({ length: Math.ceil(days.length / 7) }, (_, weekIndex) =>
    Math.min(maxMarkLines, Math.max(0, ...days.slice(weekIndex * 7, weekIndex * 7 + 7).map((day) => countMarkLines(getDayMarks(day))))));
  const gridEventLayout = usesRangeBars
    ? buildCalendarGridEventLayout(days, gridEvents, view === 'week' ? 18 : MONTH_EVENT_LANES)
    : { segments: [], hiddenByDay: [] };
  const [longStripOpen, setLongStripOpen] = useStoredState('fixer-calendar-long-strip-open', true);

  const move = (direction) => {
    const current = toCalendarDate(anchorDate) ?? new Date();
    const next = view === 'month' ? new Date(current.getFullYear(), current.getMonth() + direction, 1) : addCalendarDays(current, direction * (view === 'day' ? 1 : view === 'agenda' ? 14 : 7));
    setAnchorDate(toIsoDateValue(next));
  };

  const openEvent = (event) => {
    if (event.source === 'manual') { setEditingManualEvent(event.sourceRecord); return; }
    if (event.source === 'organizer') onNavigate('projects', { type: 'projects', taskId: event.sourceId });
    if (event.source === 'rentals') onNavigate('rentals', { type: 'rentals', filter: 'open', rentalId: event.sourceId });
    if (event.source === 'service') onNavigate('service', { type: 'service', serviceOrderId: event.sourceId });
    if (event.source === 'projects') onNavigate('projects', { type: 'projects', projectId: event.sourceId });
  };
  const openDay = (day) => {
    setAnchorDate(toIsoDateValue(day));
    // Kliknięcie dnia to tylko podgląd: nie nadpisuje zapamiętanego widoku (np. Miesiąc).
    setView('day');
  };

  // Drugie zabezpieczenie przed dublami: póki jeden zapis trwa, następny nie wysyła niczego do bazy.
  const manualSaveInFlight = useRef(false);
  const saveManualEvent = async (event) => {
    if (manualSaveInFlight.current) return;
    manualSaveInFlight.current = true;
    try {
      await saveManualEventNow(event);
    } finally {
      manualSaveInFlight.current = false;
    }
  };
  const saveManualEventNow = async (event) => {
    const result = event.id || event.localId
      ? await updateCalendarManualEvent(event.id ?? event.localId, event)
      : await createCalendarManualEvent(event);
    if (result.error) { setNotice(humanizeError(result.error, 'calendar')); return; }
    setEditingManualEvent(null);
    setNewEventDate(null);
    await loadCalendar();
  };

  const removeManualEvent = async (event) => {
    setConfirmDialog({
      title: 'Usuń wydarzenie',
      message: `Usunąć wydarzenie: ${event.title}?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        const { error } = await deleteCalendarManualEvent(event.id ?? event.localId, event);
        if (error) { setNotice(humanizeError(error, 'calendar')); return; }
        setEditingManualEvent(null);
        await loadCalendar();
      }
    });
  };

  // Menu prawego kliku: wydarzenie (Otwórz, Przedłuż, Pokaż klienta, Kopiuj) i pusty dzień (nowe wydarzenie / wypożyczenie / zadanie).
  const openEventMenu = (domEvent, event) => {
    domEvent.preventDefault();
    domEvent.stopPropagation();
    setCalendarMenu({ type: 'event', x: domEvent.clientX, y: domEvent.clientY, target: domEvent.currentTarget, event });
  };
  const openDayMenu = (domEvent, day) => {
    if (domEvent.target.closest?.('.calendar-event, .calendar-long-bar, .calendar-long-name')) return;
    domEvent.preventDefault();
    setCalendarMenu({ type: 'day', x: domEvent.clientX, y: domEvent.clientY, target: domEvent.currentTarget, dateKey: toIsoDateValue(day) });
  };
  const extendRentalFromCalendar = async (rental, days) => {
    const nextDate = shiftIsoDate(extendBaseDate(rental.planned_return_date), days);
    const { error } = await updateRentalPlannedReturnDate(rental.id, nextDate);
    if (error) { setNotice(humanizeError(error, 'rental')); return; }
    await loadCalendar();
  };
  const formatMenuDate = (iso) => (toCalendarDate(iso) ?? new Date()).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit' });
  const buildEventMenu = (event) => {
    const record = event.sourceRecord ?? {};
    const isRentalReturn = event.source === 'rentals' && String(event.id).startsWith('rentals:return:');
    const clientId = record.client_id;
    return {
      title: event.title,
      subtitle: [event.typeLabel, event.subtitle, event.statusLabel].filter(Boolean).join(' · '),
      items: [
        { key: 'open', label: event.source === 'manual' ? 'Edytuj wydarzenie' : 'Otwórz', icon: FolderOpen, onClick: () => openEvent(event) },
        { key: 'extend', label: 'Przedłuż termin zwrotu', icon: CalendarPlus, separator: true, visible: isRentalReturn && Boolean(record.id), items: [1, 3, 7].map((days) => ({ key: `extend:${days}`, label: `O ${days} ${days === 1 ? 'dzień' : 'dni'} (do ${formatMenuDate(shiftIsoDate(extendBaseDate(record.planned_return_date), days))})`, onClick: () => extendRentalFromCalendar(record, days) })) },
        { key: 'client', label: 'Pokaż klienta', icon: UserRound, separator: !isRentalReturn, visible: Boolean(onNavigate && clientId) && ['rentals', 'service', 'projects'].includes(event.source), onClick: () => onNavigate('clients', { type: 'clients', clientId }) },
        { key: 'copy', label: 'Kopiuj nazwę', icon: Copy, separator: true, onClick: () => copyToClipboard(event.title) },
        { key: 'delete', label: 'Usuń wydarzenie', icon: Trash2, danger: true, separator: true, visible: event.source === 'manual', onClick: () => removeManualEvent(event.sourceRecord) }
      ]
    };
  };
  const buildDayMenu = (dateKey) => ({
    title: (toCalendarDate(dateKey) ?? new Date()).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' }),
    subtitle: 'Wolne miejsce w kalendarzu',
    items: [
      { key: 'event', label: 'Nowe wydarzenie w tym dniu', icon: CalendarPlus, onClick: () => setNewEventDate(dateKey) },
      { key: 'rental', label: 'Nowe wypożyczenie od tego dnia', icon: ArrowRightFromLine, visible: Boolean(onNavigate), onClick: () => onNavigate('rentals', { type: 'rentals', action: 'create', startDate: dateKey }) },
      { key: 'service', label: 'Nowe zlecenie serwisowe', icon: Wrench, visible: Boolean(onNavigate), onClick: () => onNavigate('service', { type: 'service', action: 'create' }) },
      { key: 'task', label: 'Nowe zadanie', icon: ListPlus, visible: Boolean(onNavigate), onClick: () => onNavigate('projects', { type: 'projects', action: 'create-task', dueDate: dateKey }) },
      { key: 'day', label: 'Pokaż ten dzień', icon: FolderOpen, separator: true, visible: view !== 'day', onClick: () => openDay(toCalendarDate(dateKey) ?? new Date()) }
    ]
  });

  const renderEvent = (event, { key = event.id, className = '', style = {} } = {}) => {
    const color = getCalendarEventColor(event, statusColors, sourceSettings);
    return <button key={key} type="button" className={`calendar-event calendar-event-${event.source} ${className}`.trim()} style={{ '--event-color': color, ...style }} onClick={() => openEvent(event)} onContextMenu={(domEvent) => openEventMenu(domEvent, event)} title={`${event.sourceLabel}: ${event.title}`}>
      <span>{event.title}</span>
      <small>{event.typeLabel}</small>
    </button>;
  };

  const anchorMonth = (toCalendarDate(anchorDate) ?? new Date()).getMonth();
  const renderMonthDayHead = (day) => {
    const isToday = isSameCalendarDay(day, new Date());
    const label = day.getDate() === 1 ? day.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' }) : String(day.getDate());
    return <div className="calendar-day-head calendar-month-day-head"><button type="button" className={`calendar-day-number ${isToday ? 'is-today' : ''}`.trim()} onClick={() => openDay(day)} title="Pokaż dzień">{label}</button></div>;
  };

  const renderLongStrip = () => {
    if (view !== 'month' || !longEvents.length) return null;
    const rangeStart = days[0];
    const totalDays = days.length;
    const dayIndexOf = (key) => Math.round(((toCalendarDate(key) ?? rangeStart) - rangeStart) / 86400000);
    const formatShort = (key) => (toCalendarDate(key) ?? new Date()).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit' });
    return <div className={`calendar-long-strip ${longStripOpen ? 'is-open' : ''}`.trim()}>
      <button type="button" className="calendar-long-strip-toggle" onClick={() => setLongStripOpen(!longStripOpen)} aria-expanded={longStripOpen}>
        {longStripOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <strong>Dłuższe niż tydzień</strong><span className="tab-count">{longEvents.length}</span>
        {!longStripOpen && <small>{longEvents.map((event) => event.title).join(' · ')}</small>}
      </button>
      {longStripOpen && <div className="calendar-long-rows" style={{ '--calendar-range-days': totalDays }}>
        {longEvents.map((event) => {
          const from = Math.max(0, dayIndexOf(event.dateKey));
          const to = Math.min(totalDays - 1, dayIndexOf(event.endDateKey || event.dateKey));
          const color = getCalendarEventColor(event, statusColors, sourceSettings);
          return <div className="calendar-long-row" key={event.id}>
            <button type="button" className="calendar-long-name" onClick={() => openEvent(event)} onContextMenu={(domEvent) => openEventMenu(domEvent, event)} title={`${event.sourceLabel}: ${event.title}`}><span className="calendar-source-dot" style={{ background: color }} /><span>{event.title}</span></button>
            <div className="calendar-long-track">
              {Array.from({ length: Math.ceil(totalDays / 7) - 1 }, (_, index) => <span key={index} className="calendar-long-week-line" style={{ left: `${((index + 1) * 7 / totalDays) * 100}%` }} />)}
              <button type="button" className="calendar-long-bar" style={{ '--event-color': color, left: `${(from / totalDays) * 100}%`, width: `${((to - from + 1) / totalDays) * 100}%` }} onClick={() => openEvent(event)} onContextMenu={(domEvent) => openEventMenu(domEvent, event)} title={`${event.title}: ${formatShort(event.dateKey)} – ${formatShort(event.endDateKey || event.dateKey)}`}>
                {formatShort(event.dateKey)} – {formatShort(event.endDateKey || event.dateKey)}
              </button>
            </div>
          </div>;
        })}
      </div>}
    </div>;
  };

  // Święto (czerwone), dzień wolny firmy i informacje — krótkie linijki pod numerem dnia.
  const renderDayMarks = (marks, maxLines = null) => {
    const lines = [
      ...(marks.holiday ? [<span key="holiday" className="calendar-day-mark is-holiday" title={marks.holiday}>{marks.holiday}</span>] : []),
      ...marks.daysOff.map((event) => <button key={event.id} type="button" className="calendar-day-mark is-holiday" onClick={() => openEvent(event)} onContextMenu={(domEvent) => openEventMenu(domEvent, event)} title={`${event.typeLabel}: ${event.title}`}>{event.title}</button>),
      ...marks.infos.map((event) => <button key={event.id} type="button" className="calendar-day-mark is-info" onClick={() => openEvent(event)} onContextMenu={(domEvent) => openEventMenu(domEvent, event)} title={`${event.typeLabel}: ${event.title}`}>{event.title}</button>)
    ];
    if (!lines.length) return null;
    const shown = maxLines === null ? lines : lines.slice(0, maxLines);
    return <div className="calendar-day-marks">{shown}</div>;
  };

  const renderGrid = () => <>
  {renderLongStrip()}
  {view === 'month' && <div className="calendar-month-weekdays">{days.slice(0, 7).map((day) => <span key={day.getDay()}>{day.toLocaleDateString('pl-PL', { weekday: 'short' })}</span>)}</div>}
  <div className={`calendar-grid calendar-grid-${view}`}>
    {days.map((day, dayIndex) => {
      const dayEvents = view === 'month' ? gridEvents.filter((event) => event.dateKey <= toIsoDateValue(day) && (event.endDateKey || event.dateKey) >= toIsoDateValue(day)) : eventsByDay(day);
      const visibleDayEvents = usesRangeBars ? [] : dayEvents;
      const dayMarkLines = countMarkLines(getDayMarks(day));
      const hiddenDayEvents = usesRangeBars ? (gridEventLayout.hiddenByDay[dayIndex] || 0) + Math.max(0, dayMarkLines - weekMarkLines[Math.floor(dayIndex / 7)]) : 0;
      const outsideMonth = view === 'month' && day.getMonth() !== anchorMonth;
      const marks = getDayMarks(day);
      const isHoliday = Boolean(marks.holiday || marks.daysOff.length);
      const gridPosition = usesRangeBars ? { gridColumn: (dayIndex % 7) + 1, gridRow: Math.floor(dayIndex / 7) + 1, '--cal-marks': weekMarkLines[Math.floor(dayIndex / 7)] } : undefined;
      return <div key={toIsoDateValue(day)} style={gridPosition} className={`calendar-day-cell ${isSameCalendarDay(day, new Date()) ? 'today' : ''} ${outsideMonth ? 'outside-month' : ''} ${isWeekendDate(day) ? 'is-weekend' : ''} ${isHoliday ? 'is-holiday' : ''}`} onDoubleClick={() => setNewEventDate(toIsoDateValue(day))} onContextMenu={(domEvent) => openDayMenu(domEvent, day)}>
        {view === 'month' ? renderMonthDayHead(day) : <div className="calendar-day-head calendar-week-day-head"><span className="calendar-weekday">{day.toLocaleDateString('pl-PL', { weekday: view === 'day' ? 'long' : 'short' })}</span><span className={`calendar-day-number ${isSameCalendarDay(day, new Date()) ? 'is-today' : ''}`.trim()}>{day.getDate()}</span>{view === 'day' && <span className="calendar-weekday">{day.toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' })}</span>}</div>}
        {renderDayMarks(marks, usesRangeBars ? weekMarkLines[Math.floor(dayIndex / 7)] : null)}
        <div className="calendar-day-events">{visibleDayEvents.map(renderEvent)}{hiddenDayEvents > 0 && <button type="button" className="calendar-more-events" onClick={() => openDay(day)}>+{hiddenDayEvents} więcej</button>}{!dayEvents.length && <span className="calendar-empty-slot">+ Dodaj</span>}</div>
      </div>;
    })}
    {usesRangeBars && gridEventLayout.segments.map((segment) => renderEvent(segment.event, {
      key: `${segment.event.id}:${segment.weekIndex}:${segment.startColumn}`,
      className: `calendar-event-span ${segment.continuesBefore ? 'continues-before' : ''} ${segment.continuesAfter ? 'continues-after' : ''}`,
      style: {
        gridColumn: `${segment.startColumn} / ${segment.endColumn + 1}`,
        gridRow: segment.weekIndex + 1,
        '--calendar-event-lane': segment.lane,
        '--cal-marks': weekMarkLines[segment.weekIndex] ?? 0
      }
    }))}
  </div>
  </>;

  const renderAgenda = () => <div className="calendar-agenda">
    {days.map((day) => {
      const dayEvents = eventsByDay(day);
      const marks = getDayMarks(day);
      if (!dayEvents.length && !countMarkLines(marks)) return null;
      const isHoliday = Boolean(marks.holiday || marks.daysOff.length);
      return <div className={`calendar-agenda-day ${isHoliday ? 'is-holiday' : ''}`.trim()} key={toIsoDateValue(day)}>
        <div className="calendar-agenda-date"><strong>{day.toLocaleDateString('pl-PL', { weekday: 'long' })}</strong><span>{day.toLocaleDateString('pl-PL', { day: '2-digit', month: 'long', year: 'numeric' })}</span></div>
        <div className="calendar-agenda-events">{renderDayMarks(marks)}{dayEvents.map(renderEvent)}</div>
      </div>;
    })}
    {!visibleEvents.length && !days.some((day) => countMarkLines(getDayMarks(day))) && <EmptyState title="Brak wydarzeń w wybranym zakresie." description="Dwuklik w widoku dnia, tygodnia lub miesiąca doda wydarzenie ręczne." />}
  </div>;

  const activeSourceCount = CALENDAR_SOURCES.filter((source) => sources[source.id] !== false).length;
  const sourceSummary = activeSourceCount === CALENDAR_SOURCES.length ? 'Wszystkie' : `${activeSourceCount}/${CALENDAR_SOURCES.length}`;
  const activeFilterCount = (activeSourceCount !== CALENDAR_SOURCES.length ? 1 : 0)
    + ((filters.type ?? 'all') !== 'all' ? 1 : 0)
    + ((filters.status ?? 'all') !== 'all' ? 1 : 0);
  const clearCalendarFilters = () => {
    const nextSources = Object.fromEntries(CALENDAR_SOURCES.map((source) => [source.id, true]));
    setSources(nextSources);
    localStorage.setItem(CALENDAR_ACTIVE_SOURCES_STORAGE_KEY, JSON.stringify(nextSources));
    setFilters({ type: 'all', status: 'all' });
  };

  return <div className="calendar-page">
    <section className="panel calendar-toolbar-panel">
      <div className="calendar-toolbar">
        <div className="calendar-toolbar-left">
          <div className="calendar-nav">
            <div className="calendar-nav-controls">
              <ButtonSecondary onClick={() => move(-1)} aria-label="Poprzedni zakres">‹</ButtonSecondary>
              <ButtonPrimary onClick={() => setAnchorDate(getLocalIsoDate())}>Dzisiaj</ButtonPrimary>
              <ButtonSecondary onClick={() => move(1)} aria-label="Następny zakres">›</ButtonSecondary>
            </div>
            <strong>{formatCalendarRange(anchorDate, view)}</strong>
          </div>
          <ButtonPrimary className="calendar-new-event-button" aria-label="Nowe wydarzenie" title="Nowe wydarzenie" onClick={() => setNewEventDate(getLocalIsoDate())}><Plus size={16} /><span className="phone-hide">Nowe wydarzenie</span></ButtonPrimary>
        </div>
        <div className="calendar-toolbar-center">
          <div className="calendar-view-switch">{CALENDAR_VIEWS.map((item) => {
            const Icon = item.icon;
            return <button key={item.id} type="button" className={`view-${item.id}${view === item.id ? ' active' : ''}`} onClick={() => changeView(item.id)} title={item.label}><Icon size={15} /><span>{item.label}</span></button>;
          })}</div>
        </div>
        <div className="calendar-toolbar-right">
          <div className="calendar-filter-popover-shell" onClick={(event) => event.stopPropagation()}>
            <ButtonSecondary className={`calendar-filter-button ${filterPopoverOpen ? 'active' : ''}`} onClick={() => setFilterPopoverOpen((value) => !value)} aria-expanded={filterPopoverOpen}>
              Filtry{activeFilterCount > 0 ? ` • ${activeFilterCount}` : ''}<ChevronDown size={14} />
            </ButtonSecondary>
            {filterPopoverOpen && <div className="calendar-filter-popover">
              <label className="calendar-filter-popover-field">
                <span>Źródła</span>
                <div className="calendar-source-menu-list">
                  {CALENDAR_SOURCES.map((source) => <label key={source.id}>
                    <input type="checkbox" checked={sources[source.id] !== false} onChange={() => toggleSource(source.id)} />
                    <span className="calendar-source-dot" style={{ background: sourceSettings[source.id]?.color || DEFAULT_CALENDAR_SOURCE_COLORS[source.id] }} />
                    {source.label}
                  </label>)}
                </div>
                <small>Aktywne: {sourceSummary}</small>
              </label>
              <label className="calendar-filter-popover-field"><span>Typ</span><AppSelect value={filters.type ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, type: event.target.value }))}><option value="all">Wszystkie</option>{calendarFilterOptions.types.map((type) => <option key={type} value={type}>{type}</option>)}</AppSelect></label>
              <label className="calendar-filter-popover-field"><span>Status</span><AppSelect value={filters.status ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}><option value="all">Wszystkie</option>{calendarFilterOptions.statuses.map((status) => <option key={status} value={status}>{status}</option>)}</AppSelect></label>
              <div className="calendar-filter-popover-actions">
                <AppButton variant="secondary" className="filter-clear-button" onClick={clearCalendarFilters}>Wyczyść</AppButton>
              </div>
            </div>}
          </div>
          <div className="calendar-export-actions">
            <ExportMenu onCsv={() => exportTableToCsv(CALENDAR_EXPORT_TABLE_KEY, CALENDAR_EXPORT_COLUMNS, visibleEventRows)} onPdf={() => exportTableToPdf('Kalendarz / agenda', CALENDAR_EXPORT_TABLE_KEY, CALENDAR_EXPORT_COLUMNS, visibleEventRows)} disabled={!visibleEventRows.length} />
          </div>
        </div>
      </div>
      {notice && <div className="notice calendar-notice">{notice}</div>}
    </section>
    <section className="panel calendar-surface-panel">
      {loading && <div className="loading-line">Ładowanie kalendarza...</div>}
      {view === 'agenda' ? renderAgenda() : renderGrid()}
    </section>
    {(editingManualEvent || newEventDate) && <CalendarManualEventEditor event={editingManualEvent} initialDate={newEventDate} teamMembers={teamMembers} kindsSupported={kindsSupported} onClose={() => { setEditingManualEvent(null); setNewEventDate(null); }} onSave={saveManualEvent} onDelete={removeManualEvent} />}
    {calendarMenu && <ContextMenu x={calendarMenu.x} y={calendarMenu.y} target={calendarMenu.target} onClose={() => setCalendarMenu(null)} {...(calendarMenu.type === 'event' ? buildEventMenu(calendarMenu.event) : buildDayMenu(calendarMenu.dateKey))} />}
    {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
  </div>;
}
