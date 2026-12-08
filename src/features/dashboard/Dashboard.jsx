import React, { useEffect, useState } from 'react';
import { ArrowLeftToLine, ArrowRightFromLine, Bell, Briefcase, ListPlus, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, LayoutDashboard, Package, Wrench, ClipboardList, RotateCcw, Clock } from 'lucide-react';
import { AppActionTile, AppButton, AppNotice } from '../../design-system';
import { fetchRentals } from '../../services/rentalsService';
import { fetchServiceOrders } from '../../services/serviceOrdersService';
import { fetchOrganizerTasks } from '../../services/organizerService';
import { fetchProjects } from '../../services/projectsService';
import { DASHBOARD_ITEMS, DASHBOARD_SETTINGS_STORAGE_KEY, buildDashboardAttentionItem, formatDashboardDate, getDashboardSettings, getUpcomingReturnTone, isServiceWaitingForPickup, resetDashboardSettings, saveDashboardSettings } from './dashboardHelpers.js';
import { formatRentalStatus, getLocalIsoDate, getRentalOverdueDays } from '../rentals/rentalHelpers.jsx';
import { StatusPill } from '../../shared/statusColors.jsx';
import { getServiceOverdueDays, isClosedServiceOrder } from '../service/serviceStatus.js';

export function Dashboard({ isActive = false, onNavigate }) {
  const [editMode, setEditMode] = useState(false);
  const [rentalsRows, setRentalsRows] = useState([]);
  const [serviceRows, setServiceRows] = useState([]);
  const [organizerRows, setOrganizerRows] = useState([]);
  const [projectRows, setProjectRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [dashboardSettings, setDashboardSettings] = useState(getDashboardSettings);

  useEffect(() => {
    if (!isActive) return undefined;
    let active = true;
    const loadDashboard = async () => {
      setLoading(true);
      const [rentalsResult, serviceResult, organizerResult, projectsResult] = await Promise.all([fetchRentals(), fetchServiceOrders(), fetchOrganizerTasks(), fetchProjects()]);
      if (!active) return;
      setRentalsRows(rentalsResult.data ?? []);
      setServiceRows(serviceResult.data ?? []);
      setOrganizerRows(organizerResult.data ?? []);
      setProjectRows(projectsResult.data ?? []);
      const errors = [rentalsResult.error ? 'wypożyczenia' : '', serviceResult.error ? 'serwis' : '', organizerResult.error ? 'zadania' : '', projectsResult.error ? 'projekty' : ''].filter(Boolean);
      setNotice(errors.length ? `Nie udało się pobrać danych: ${errors.join(', ')}. Część sekcji może być niepełna.` : '');
      setLoading(false);
    };
    loadDashboard();
    return () => { active = false; };
  }, [isActive]);

  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key === DASHBOARD_SETTINGS_STORAGE_KEY) setDashboardSettings(getDashboardSettings());
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const updateDashboardSettings = (updater) => {
    setDashboardSettings((current) => saveDashboardSettings(typeof updater === 'function' ? updater(current) : updater));
  };

  const isDashboardItemVisible = (id) => dashboardSettings.visible[id] !== false;

  const toggleItemVisible = (id) => {
    updateDashboardSettings((current) => ({ ...current, visible: { ...current.visible, [id]: !(current.visible[id] !== false) } }));
  };

  const moveCard = (index, direction) => {
    const order = [...dashboardSettings.cardOrder];
    const next = index + direction;
    if (next < 0 || next >= order.length) return;
    [order[index], order[next]] = [order[next], order[index]];
    updateDashboardSettings((current) => ({ ...current, cardOrder: order }));
  };

  const movePanel = (panelId, direction) => {
    const order = [...dashboardSettings.panelOrder];
    const index = order.indexOf(panelId);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= order.length) return;
    [order[index], order[next]] = [order[next], order[index]];
    updateDashboardSettings((current) => ({ ...current, panelOrder: order }));
  };

  const resetDashboardLayout = () => setDashboardSettings(resetDashboardSettings());

  const today = getLocalIsoDate();
  const activeRentals = rentalsRows.filter((rental) => rental.status !== 'returned');
  const overdueRentals = activeRentals.filter((rental) => getRentalOverdueDays(rental) > 0);
  const todayReturns = activeRentals.filter((rental) => String(rental.planned_return_date ?? '').slice(0, 10) === today);
  const activeServices = serviceRows.filter((order) => !isClosedServiceOrder(order));
  const overdueServices = activeServices.filter((order) => getServiceOverdueDays(order, today) > 0);
  const todayServices = activeServices.filter((order) => String(order.planned_date ?? '').slice(0, 10) === today);
  const pickupServices = activeServices.filter(isServiceWaitingForPickup);
  const activeTasks = organizerRows.filter((task) => !task.archived);
  const overdueTasks = activeTasks.filter((task) => task.due_date && String(task.due_date).slice(0, 10) < today);
  const todayOrReminderTasks = activeTasks.filter((task) => {
    const dueToday = String(task.due_date ?? '').slice(0, 10) === today;
    const reminderToday = task.reminder_at && String(task.reminder_at).slice(0, 10) === today;
    return dueToday || reminderToday;
  });
  const activeProjects = projectRows.filter((p) => !p.archived);
  const overdueProjects = activeProjects.filter((p) => p.due_date && String(p.due_date).slice(0, 10) < today);
  const todayProjects = activeProjects.filter((p) => String(p.due_date ?? '').slice(0, 10) === today);

  const cardDataMap = {
    overdueRentals: { value: overdueRentals.length, isActive: overdueRentals.length > 0, target: ['rentals', { type: 'rentals', filter: 'overdue' }] },
    todayReturns: { value: todayReturns.length, isActive: todayReturns.length > 0, target: ['rentals', { type: 'rentals', filter: 'today' }] },
    overdueServices: { value: overdueServices.length, isActive: overdueServices.length > 0, target: ['service', { type: 'service', filter: 'overdue' }] },
    todayServices: { value: todayServices.length, isActive: todayServices.length > 0, target: ['service', null] },
    overdueTasksCard: { value: overdueTasks.length, isActive: overdueTasks.length > 0, target: ['projects', { type: 'projects', filter: 'overdue' }] },
    todayTasksCard: { value: todayOrReminderTasks.length, isActive: todayOrReminderTasks.length > 0, target: ['projects', { type: 'projects', filter: 'tasks' }] },
    overdueProjectsCard: { value: overdueProjects.length, isActive: overdueProjects.length > 0, target: ['projects', null] }
  };

  const metricIcons = {
    overdueRentals: Package,
    todayReturns: Clock,
    overdueServices: Wrench,
    todayServices: CalendarDays,
    overdueTasksCard: ClipboardList,
    todayTasksCard: CheckCircle2,
    overdueProjectsCard: Briefcase
  };

  const orderedCards = (dashboardSettings.cardOrder ?? []).map((id) => {
    const meta = DASHBOARD_ITEMS.find((item) => item.id === id);
    const data = cardDataMap[id];
    const Icon = metricIcons[id] ?? LayoutDashboard;
    return meta && data ? { ...meta, ...data, Icon } : null;
  }).filter(Boolean);

  const orderedPanels = (dashboardSettings.panelOrder ?? []).map((id) => DASHBOARD_ITEMS.find((item) => item.id === id)).filter(Boolean);

  const visiblePanelCount = orderedPanels.filter((panel) => isDashboardItemVisible(panel.id)).length;
  const renderedPanelCount = editMode ? orderedPanels.length : visiblePanelCount;

  const attentionItems = [
    ...overdueRentals.map((r) => buildDashboardAttentionItem({ key: `rental:${r.id ?? r.localId ?? r.rental_number}`, source: 'Wypożyczenie', icon: Package, tone: 'rental-danger', title: `${r.rental_number} — ${r.clients?.name ?? '—'}`, dueDate: r.planned_return_date, label: `Zwrot po terminie: ${getRentalOverdueDays(r)} ${getRentalOverdueDays(r) === 1 ? 'dzień' : 'dni'}`, priority: 10, onClick: () => onNavigate('rentals', { type: 'rentals', filter: 'open', rentalId: r.id }) })),
    ...overdueServices.map((s) => buildDashboardAttentionItem({ key: `service:${s.id ?? s.localId ?? s.service_number}`, source: 'Serwis', icon: Wrench, tone: 'service-danger', title: `${s.service_number} — ${s.customer_device_name || '—'}`, dueDate: s.planned_date, label: 'Serwis po terminie', priority: 20, onClick: () => onNavigate('service', { type: 'service', serviceOrderId: s.id }) })),
    ...overdueTasks.map((t) => buildDashboardAttentionItem({ key: `task:${t.id ?? t.localId}`, source: 'Zadanie', icon: ClipboardList, tone: 'task-danger', title: t.title || 'Zadanie bez tytułu', dueDate: t.due_date, label: 'Zadanie po terminie', priority: 30, onClick: () => onNavigate('projects', { type: 'projects', taskId: t.id ?? t.localId }) })),
    ...overdueProjects.map((p) => buildDashboardAttentionItem({ key: `project:${p.id ?? p.localId ?? p.project_number}`, source: 'Projekt', icon: Briefcase, tone: 'project-danger', title: `${p.project_number ? p.project_number + ' — ' : ''}${p.name || 'Projekt bez nazwy'}`, dueDate: p.due_date, label: 'Projekt po terminie', priority: 40, onClick: () => onNavigate('projects', { type: 'projects', projectId: p.id ?? p.localId }) })),
    ...todayReturns.map((r) => buildDashboardAttentionItem({ key: `rental:${r.id ?? r.localId ?? r.rental_number}`, source: 'Wypożyczenie', icon: Package, tone: 'rental-today', title: `${r.rental_number} — ${r.clients?.name ?? '—'}`, dueDate: r.planned_return_date, label: 'Zwrot sprzętu dzisiaj', priority: 50, onClick: () => onNavigate('rentals', { type: 'rentals', filter: 'open', rentalId: r.id }) })),
    ...todayServices.map((s) => buildDashboardAttentionItem({ key: `service:${s.id ?? s.localId ?? s.service_number}`, source: 'Serwis', icon: Wrench, tone: 'service-today', title: `${s.service_number} — ${s.customer_device_name || '—'}`, dueDate: s.planned_date, label: 'Termin serwisu dzisiaj', priority: 60, onClick: () => onNavigate('service', { type: 'service', serviceOrderId: s.id }) })),
    ...pickupServices.map((s) => buildDashboardAttentionItem({ key: `service:${s.id ?? s.localId ?? s.service_number}`, source: 'Serwis', icon: Wrench, tone: 'service-pickup', title: `${s.service_number} — ${s.customer_device_name || '—'}`, dueDate: s.planned_date, label: 'Oczekuje na odbiór', priority: 70, onClick: () => onNavigate('service', { type: 'service', serviceOrderId: s.id }) })),
    ...todayOrReminderTasks.map((t) => buildDashboardAttentionItem({ key: `task:${t.id ?? t.localId}`, source: 'Zadanie', icon: ClipboardList, tone: 'task-today', title: t.title || 'Zadanie bez tytułu', dueDate: t.due_date || t.reminder_at, label: t.due_date ? 'Zadanie na dziś' : 'Przypomnienie na dziś', priority: 80, onClick: () => onNavigate('projects', { type: 'projects', taskId: t.id ?? t.localId }) })),
    ...todayProjects.map((p) => buildDashboardAttentionItem({ key: `project:${p.id ?? p.localId ?? p.project_number}`, source: 'Projekt', icon: Briefcase, tone: 'project-today', title: `${p.project_number ? p.project_number + ' — ' : ''}${p.name || 'Projekt bez nazwy'}`, dueDate: p.due_date, label: 'Termin projektu dzisiaj', priority: 90, onClick: () => onNavigate('projects', { type: 'projects', projectId: p.id ?? p.localId }) }))
  ].sort((left, right) => left.priority - right.priority || left.days - right.days || String(left.title).localeCompare(String(right.title), 'pl'))
    .filter((item, index, items) => items.findIndex((candidate) => candidate.key === item.key) === index)
    .slice(0, 5);

  const panelTitles = { attentionPanel: 'Najważniejsze dziś', activeServices: 'Aktywne serwisy', activeRentalsPanel: 'Aktywne wypożyczenia', todayTasks: 'Zadania do zrobienia' };
  const panelIcons = { attentionPanel: Bell, activeServices: Wrench, activeRentalsPanel: Package, todayTasks: ClipboardList };
  const panelActions = { activeServices: () => onNavigate('service', null), activeRentalsPanel: () => onNavigate('rentals', { type: 'rentals', filter: 'active' }), todayTasks: () => onNavigate('projects', { type: 'projects', filter: 'tasks' }) };

  const renderDashboardEmpty = (message) => <div className="dashboard-empty-state"><CheckCircle2 size={15} /><span>{message}</span></div>;

  const renderPanelContent = (id) => {
    if (id === 'attentionPanel') return <div className="dashboard-table-scroll dashboard-attention-list">
      {attentionItems.map((item, i) => <button key={`${item.source}-${item.title}-${i}`} type="button" className={`dashboard-attention-item dashboard-attention-item--${item.tone}`} onClick={item.onClick}>
        <span className="dashboard-attention-source"><item.Icon size={14} /><span>{item.source}</span></span>
        <span className="dashboard-attention-item-text">{item.title}</span>
        <span className="dashboard-attention-item-date">{formatDashboardDate(item.dueDate)}</span>
        <span className="dashboard-attention-item-sub">{item.label}</span>
      </button>)}
      {!attentionItems.length && renderDashboardEmpty('Brak spraw wymagających uwagi.')}
    </div>;

    if (id === 'activeServices') return <div className="dashboard-table-scroll">{activeServices.length ? <table className="dashboard-mini-table dashboard-mini-table--services">
      <thead><tr><th>Sprzęt</th><th>Status</th><th>Termin</th></tr></thead>
      <tbody>
        {activeServices.slice(0, 10).map((order) => <tr key={order.id ?? order.service_number} onClick={() => onNavigate('service', { type: 'service', serviceOrderId: order.id })}>
          <td><span className="service-device-cell"><strong>{order.customer_device_name || '—'}</strong><small>{order.service_number ?? ''}</small></span></td>
          <td><StatusPill value={order.status} /></td>
          <td className={getServiceOverdueDays(order, today) > 0 ? 'dashboard-overdue-date' : ''}>{formatDashboardDate(order.planned_date)}</td>
        </tr>)}
      </tbody>
    </table> : renderDashboardEmpty('Brak aktywnych serwisów.')}</div>;

    if (id === 'activeRentalsPanel') return <div className="dashboard-table-scroll">{activeRentals.length ? <table className="dashboard-mini-table dashboard-mini-table--rentals">
      <thead><tr><th>Klient</th><th>Termin zwrotu</th><th>Status</th></tr></thead>
      <tbody>
        {activeRentals.slice(0, 10).map((rental) => {
          const tone = getUpcomingReturnTone(rental);
          return <tr key={rental.id ?? rental.rental_number} className={`return-${tone}`} onClick={() => onNavigate('rentals', { type: 'rentals', filter: 'open', rentalId: rental.id })}>
            <td><span className="service-device-cell"><strong>{rental.clients?.name ?? '—'}</strong><small>{rental.rental_number}</small></span></td>
            <td>{formatDashboardDate(rental.planned_return_date)}</td>
            <td><StatusPill value={getRentalOverdueDays(rental) ? 'Po terminie' : formatRentalStatus(rental.status)} /></td>
          </tr>;
        })}
      </tbody>
    </table> : renderDashboardEmpty('Brak aktywnych wypożyczeń.')}</div>;

    if (id === 'todayTasks') return <div className="dashboard-table-scroll">{activeTasks.length ? <table className="dashboard-mini-table dashboard-mini-table--tasks">
      <thead><tr><th>Tytuł</th><th>Priorytet</th><th>Termin</th></tr></thead>
      <tbody>
        {activeTasks.slice(0, 10).map((task) => <tr key={task.id ?? task.localId} onClick={() => onNavigate('projects', { type: 'projects', taskId: task.id ?? task.localId })}>
          <td>{task.title}</td><td>{task.priority}</td>
          <td className={task.due_date && String(task.due_date).slice(0, 10) < today ? 'dashboard-overdue-date' : ''}>{formatDashboardDate(task.due_date)}</td>
        </tr>)}
      </tbody>
    </table> : renderDashboardEmpty('Brak zadań do wykonania.')}</div>;

    return null;
  };

  return <div className={`dashboard-operational ${editMode ? 'editing' : ''}`}>
    {notice && <AppNotice variant="warning" className="dashboard-notice">{notice}</AppNotice>}

    {!editMode && <section className="dashboard-quick-actions" aria-label="Szybkie akcje">
      <AppActionTile tone="primary" icon={ArrowRightFromLine} title="Wydaj sprzęt" description="nowe wypożyczenie" onClick={() => onNavigate('rentals', { type: 'rentals', action: 'create' })} />
      <AppActionTile icon={ArrowLeftToLine} title="Przyjmij zwrot" description={todayReturns.length ? `zwroty dziś: ${todayReturns.length}` : 'aktywne wypożyczenia'} onClick={() => onNavigate('rentals', { type: 'rentals', filter: todayReturns.length ? 'today' : 'all' })} />
      <AppActionTile icon={Wrench} title="Nowy serwis" description="przyjmij sprzęt do naprawy" onClick={() => onNavigate('service', { type: 'service', action: 'create' })} />
      <AppActionTile icon={ListPlus} title="Nowe zadanie" description="dodaj zadanie do wykonania" onClick={() => onNavigate('projects', { type: 'projects', action: 'create-task' })} />
    </section>}

    <div className="dashboard-metrics-bar">
      {editMode && <div className="dashboard-metrics-header">
        <span className="dashboard-edit-hint">Kliknij kafel lub panel, aby go ukryć albo pokazać. Strzałkami zmienisz kolejność.</span>
        <div className="dashboard-edit-actions">
          <AppButton variant="secondary" size="sm" onClick={resetDashboardLayout}><RotateCcw size={14} />Resetuj układ</AppButton>
          <AppButton variant="primary" size="sm" onClick={() => setEditMode(false)}><CheckCircle2 size={14} />Gotowe</AppButton>
        </div>
      </div>}
      <div className="dashboard-metrics-grid">
        {orderedCards.map((card, index) => {
          const isVisible = isDashboardItemVisible(card.id);
          if (!isVisible && !editMode) return null;
          return <button key={card.id} type="button"
            className={`dashboard-metric-card dashboard-metric-card--${card.tone} ${card.isActive ? 'card-active' : ''} ${card.value === 0 ? 'card-zero' : ''} ${!isVisible ? 'card-hidden' : ''} ${editMode ? 'in-edit' : ''}`}
            onClick={() => { if (editMode) { toggleItemVisible(card.id); return; } onNavigate(...card.target); }}
          >
            {editMode && <div className="dashboard-card-reorder">
              <button type="button" className="dashboard-reorder-btn" onClick={(e) => { e.stopPropagation(); moveCard(index, -1); }} disabled={index === 0}>‹</button>
              <button type="button" className="dashboard-reorder-btn" onClick={(e) => { e.stopPropagation(); moveCard(index, 1); }} disabled={index === orderedCards.length - 1}>›</button>
            </div>}
            <span className="dashboard-metric-label"><card.Icon size={13} />{card.label}</span>
            <strong>{card.value}</strong>
          </button>;
        })}
        {orderedCards.every((c) => !isDashboardItemVisible(c.id)) && !editMode && <div className="dashboard-empty-layout dashboard-metrics-empty">Wszystkie wskaźniki są ukryte — użyj „Dostosuj".</div>}
      </div>
    </div>

    {(visiblePanelCount > 0 || editMode) && <div className={`dashboard-panels-grid dashboard-panels-count-${Math.max(1, renderedPanelCount)}`}>
      {orderedPanels.map((panel, panelIndex) => {
        const isVisible = isDashboardItemVisible(panel.id);
        if (!isVisible && !editMode) return null;
        const navigate = panelActions[panel.id];
        const PanelIcon = panelIcons[panel.id] ?? LayoutDashboard;
        return <section
          key={panel.id}
          className={`panel dashboard-table-panel dashboard-panel--${panel.tone} ${!isVisible ? 'panel-hidden' : ''} ${editMode ? 'in-edit' : ''}`}
          onClick={editMode ? () => toggleItemVisible(panel.id) : undefined}
          role={editMode ? 'button' : undefined}
          tabIndex={editMode ? 0 : undefined}
          onKeyDown={editMode ? (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              toggleItemVisible(panel.id);
            }
          } : undefined}
        >
          <div className="dashboard-panel-header-row">
            <h2 className="dashboard-panel-title"><PanelIcon size={15} />{panelTitles[panel.id] ?? panel.label}</h2>
            {editMode
              ? <div className="dashboard-panel-controls">
                  <span className="dashboard-panel-visibility">{isVisible ? 'Widoczny' : 'Ukryty'}</span>
                  <button type="button" aria-label="Przesuń panel wcześniej" className="dashboard-panel-ctrl-btn" onClick={(event) => { event.stopPropagation(); movePanel(panel.id, -1); }} disabled={panelIndex === 0}><ChevronLeft size={13} /></button>
                  <button type="button" aria-label="Przesuń panel później" className="dashboard-panel-ctrl-btn" onClick={(event) => { event.stopPropagation(); movePanel(panel.id, 1); }} disabled={panelIndex === orderedPanels.length - 1}><ChevronRight size={13} /></button>
                </div>
              : navigate && <button type="button" className="dashboard-panel-goto" onClick={navigate}>Przejdź<ChevronRight size={13} /></button>}
          </div>
          {isVisible && renderPanelContent(panel.id)}
        </section>;
      })}
    </div>}
    {visiblePanelCount === 0 && !editMode && <div className="dashboard-empty-layout" style={{ marginTop: 8 }}>Wszystkie panele są ukryte — użyj „Dostosuj".</div>}
    {!editMode && <div className="dashboard-customize-row phone-hide"><AppButton variant="ghost" size="sm" onClick={() => setEditMode(true)}><LayoutDashboard size={14} />Dostosuj pulpit</AppButton></div>}
  </div>;
}
