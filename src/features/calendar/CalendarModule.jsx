import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Download, FileText, Plus } from 'lucide-react';
import { AppButton, AppSelect, ButtonPrimary, ButtonSecondary, EmptyState } from '../../design-system';
import { fetchRentals } from '../../services/rentalsService';
import { fetchServiceOrders } from '../../services/serviceOrdersService';
import { fetchOrganizerTasks } from '../../services/organizerService';
import { createCalendarManualEvent, deleteCalendarManualEvent, fetchCalendarManualEvents, updateCalendarManualEvent } from '../../services/calendarService';
import { fetchAllProjectTasks, fetchProjects } from '../../services/projectsService';
import { CalendarManualEventEditor } from './CalendarManualEventEditor.jsx';
import { CALENDAR_ACTIVE_SOURCES_STORAGE_KEY, CALENDAR_EXPORT_COLUMNS, CALENDAR_EXPORT_TABLE_KEY, CALENDAR_SOURCES, CALENDAR_SOURCE_SETTINGS_STORAGE_KEY, CALENDAR_VIEWS, CALENDAR_VIEW_STORAGE_KEY, DEFAULT_CALENDAR_SOURCE_COLORS, addCalendarDays, buildCalendarEvents, buildCalendarGridEventLayout, formatCalendarRange, getCalendarEventColor, getCalendarRange, getCalendarSettings, getCalendarSourceSettings, getDefaultCalendarSources, isSameCalendarDay, toCalendarDate, toIsoDateValue } from './calendarHelpers.js';
import { getLocalIsoDate } from '../rentals/rentalHelpers.jsx';
import { formatServiceDateTime } from '../service/ServiceOrderEditor.jsx';
import { ConfirmDialog } from '../../shared/dialogs.jsx';
import { exportTableToCsv, exportTableToPdf } from '../../shared/exportTable.js';
import { getStatusColors } from '../../shared/statusColors.jsx';
import { useStoredState } from '../../shared/storage.js';
import { humanizeError } from '../../shared/validation.js';

export function CalendarModule({ isActive = false, dashboardIntent, onConsumeDashboardIntent, onNavigate }) {
  const settings = getCalendarSettings();
  const [view, setView] = useState(CALENDAR_VIEWS.some((item) => item.id === settings.view) ? settings.view : 'week');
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
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [editingManualEvent, setEditingManualEvent] = useState(null);
  const [newEventDate, setNewEventDate] = useState(null);
  const [pendingOpenCalendarEventId, setPendingOpenCalendarEventId] = useState(null);
  const statusColors = getStatusColors();

  const loadCalendar = async () => {
    setLoading(true);
    const [organizerResult, rentalsResult, serviceResult, projectsResult, projectTasksResult, manualResult] = await Promise.all([
      fetchOrganizerTasks(),
      fetchRentals(),
      fetchServiceOrders(),
      fetchProjects(),
      fetchAllProjectTasks(),
      fetchCalendarManualEvents()
    ]);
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

  useEffect(() => {
    if (!pendingOpenCalendarEventId || !manualRows.length) return;
    const event = manualRows.find((row) => String(row.id ?? row.localId) === String(pendingOpenCalendarEventId));
    if (event) setEditingManualEvent(event);
    setPendingOpenCalendarEventId(null);
  }, [pendingOpenCalendarEventId, manualRows]);

  const changeView = (nextView) => {
    setView(nextView);
    localStorage.setItem(CALENDAR_VIEW_STORAGE_KEY, nextView);
  };
  const toggleSource = (sourceId) => {
    setSources((current) => {
      const next = { ...current, [sourceId]: !current[sourceId] };
      localStorage.setItem(CALENDAR_ACTIVE_SOURCES_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const allEvents = useMemo(() => buildCalendarEvents({ organizerRows, projectRows, projectTaskRows, rentalsRows, serviceRows, manualRows }), [organizerRows, projectRows, projectTaskRows, rentalsRows, serviceRows, manualRows]);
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
  const eventsByDay = (day) => {
    const dayKey = toIsoDateValue(day);
    return visibleEvents.filter((event) => event.dateKey <= dayKey && (event.endDateKey || event.dateKey) >= dayKey);
  };
  const gridEventLayout = usesRangeBars
    ? buildCalendarGridEventLayout(days, visibleEvents, view === 'week' ? 18 : undefined)
    : { segments: [], hiddenByDay: [] };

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
    changeView('day');
  };

  const saveManualEvent = async (event) => {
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

  const renderEvent = (event, { key = event.id, className = '', style = {} } = {}) => {
    const color = getCalendarEventColor(event, statusColors, sourceSettings);
    return <button key={key} type="button" className={`calendar-event calendar-event-${event.source} ${className}`.trim()} style={{ '--event-color': color, ...style }} onClick={() => openEvent(event)} title={`${event.sourceLabel}: ${event.title}`}>
      <span>{event.title}</span>
      <small>{event.typeLabel}</small>
    </button>;
  };

  const renderGrid = () => <div className={`calendar-grid calendar-grid-${view}`}>
    {days.map((day, dayIndex) => {
      const dayEvents = eventsByDay(day);
      const visibleDayEvents = usesRangeBars ? [] : dayEvents;
      const hiddenDayEvents = usesRangeBars ? (gridEventLayout.hiddenByDay[dayIndex] || 0) : 0;
      const outsideMonth = view === 'month' && day.getMonth() !== (toCalendarDate(anchorDate) ?? new Date()).getMonth();
      const gridPosition = usesRangeBars ? { gridColumn: (dayIndex % 7) + 1, gridRow: Math.floor(dayIndex / 7) + 1 } : undefined;
      return <div key={toIsoDateValue(day)} style={gridPosition} className={`calendar-day-cell ${isSameCalendarDay(day, new Date()) ? 'today' : ''} ${outsideMonth ? 'outside-month' : ''}`} onDoubleClick={() => setNewEventDate(toIsoDateValue(day))}>
        <div className="calendar-day-head"><strong>{day.toLocaleDateString('pl-PL', { weekday: view === 'month' ? 'short' : 'long' })}</strong><span>{day.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit' })}</span></div>
        <div className="calendar-day-events">{visibleDayEvents.map(renderEvent)}{hiddenDayEvents > 0 && <button type="button" className="calendar-more-events" onClick={() => openDay(day)}>+{hiddenDayEvents} więcej</button>}{!dayEvents.length && <span className="calendar-empty-slot">+ Dodaj</span>}</div>
      </div>;
    })}
    {usesRangeBars && gridEventLayout.segments.map((segment) => renderEvent(segment.event, {
      key: `${segment.event.id}:${segment.weekIndex}:${segment.startColumn}`,
      className: `calendar-event-span ${segment.continuesBefore ? 'continues-before' : ''} ${segment.continuesAfter ? 'continues-after' : ''}`,
      style: {
        gridColumn: `${segment.startColumn} / ${segment.endColumn + 1}`,
        gridRow: segment.weekIndex + 1,
        '--calendar-event-lane': segment.lane
      }
    }))}
  </div>;

  const renderAgenda = () => <div className="calendar-agenda">
    {days.map((day) => {
      const dayEvents = eventsByDay(day);
      if (!dayEvents.length) return null;
      return <div className="calendar-agenda-day" key={toIsoDateValue(day)}>
        <div className="calendar-agenda-date"><strong>{day.toLocaleDateString('pl-PL', { weekday: 'long' })}</strong><span>{day.toLocaleDateString('pl-PL', { day: '2-digit', month: 'long', year: 'numeric' })}</span></div>
        <div className="calendar-agenda-events">{dayEvents.map(renderEvent)}</div>
      </div>;
    })}
    {!visibleEvents.length && <EmptyState title="Brak wydarzeń w wybranym zakresie." description="Dwuklik w widoku dnia, tygodnia lub miesiąca doda wydarzenie ręczne." />}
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
          <ButtonPrimary className="calendar-new-event-button" onClick={() => setNewEventDate(getLocalIsoDate())}><Plus size={16} />Nowe wydarzenie</ButtonPrimary>
        </div>
        <div className="calendar-toolbar-center">
          <div className="calendar-view-switch">{CALENDAR_VIEWS.map((item) => {
            const Icon = item.icon;
            return <button key={item.id} type="button" className={view === item.id ? 'active' : ''} onClick={() => changeView(item.id)} title={item.label}><Icon size={15} /><span>{item.label}</span></button>;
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
            <ButtonSecondary onClick={() => exportTableToCsv(CALENDAR_EXPORT_TABLE_KEY, CALENDAR_EXPORT_COLUMNS, visibleEventRows)} disabled={!visibleEventRows.length}><Download size={15} />CSV</ButtonSecondary>
            <ButtonSecondary onClick={() => exportTableToPdf('Kalendarz / agenda', CALENDAR_EXPORT_TABLE_KEY, CALENDAR_EXPORT_COLUMNS, visibleEventRows)} disabled={!visibleEventRows.length}><FileText size={15} />PDF</ButtonSecondary>
          </div>
        </div>
      </div>
      {notice && <div className="notice calendar-notice">{notice}</div>}
    </section>
    <section className="panel calendar-surface-panel">
      {loading && <div className="loading-line">Ładowanie kalendarza...</div>}
      {view === 'agenda' ? renderAgenda() : renderGrid()}
    </section>
    {(editingManualEvent || newEventDate) && <CalendarManualEventEditor event={editingManualEvent} initialDate={newEventDate} onClose={() => { setEditingManualEvent(null); setNewEventDate(null); }} onSave={saveManualEvent} onDelete={removeManualEvent} />}
    {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
  </div>;
}
