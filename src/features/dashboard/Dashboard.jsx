import React, { useEffect, useState } from 'react';
import { CalendarPlus, CheckCheck, Copy, FolderOpen, UserRound } from 'lucide-react';
import { ContextMenu, copyToClipboard, extendBaseDate, shiftIsoDate } from '../../shared/ContextMenu.jsx';
import { AlertTriangle, ArrowLeftToLine, ArrowRightFromLine, Briefcase, CalendarClock, CheckCircle2, ChevronRight, ClipboardList, ListPlus, Package, PackageCheck, Wrench } from 'lucide-react';
import { AppActionTile, AppNotice } from '../../design-system';
import { fetchRentals, updateRentalPlannedReturnDate } from '../../services/rentalsService';
import { fetchServiceOrders } from '../../services/serviceOrdersService';
import { fetchOrganizerTasks, updateOrganizerTask } from '../../services/organizerService';
import { fetchProjects } from '../../services/projectsService';
import { daysUntilDate, formatDashboardDate, isServiceWaitingForPickup } from './dashboardHelpers.js';
import { getLocalIsoDate, getRentalOverdueDays } from '../rentals/rentalHelpers.jsx';
import { getServiceOverdueDays, isClosedServiceOrder } from '../service/serviceStatus.js';

const DONE_TASK_STATUSES = new Set(['Zakończone', 'Anulowane', 'done', 'completed']);
const GROUP_LIMIT = 8;

function plural(count, one, few, many) {
  const n = Math.abs(count) % 100;
  const last = n % 10;
  if (count === 1) return one;
  if (last >= 2 && last <= 4 && (n < 12 || n > 14)) return few;
  return many;
}

const daysLabel = (days) => `${days} ${days === 1 ? 'dzień' : 'dni'}`;

// Pulpit: szybkie akcje, jedna lista „Na dziś” (po terminie / dziś / do wydania) i krótkie podsumowanie.
export function Dashboard({ isActive = false, onNavigate }) {
  const [rentalsRows, setRentalsRows] = useState([]);
  const [serviceRows, setServiceRows] = useState([]);
  const [organizerRows, setOrganizerRows] = useState([]);
  const [projectRows, setProjectRows] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [itemMenu, setItemMenu] = useState(null);

  useEffect(() => {
    if (!isActive) return undefined;
    let active = true;
    const loadDashboard = async () => {
      const [rentalsResult, serviceResult, organizerResult, projectsResult] = await Promise.all([fetchRentals(), fetchServiceOrders(), fetchOrganizerTasks(), fetchProjects()]);
      if (!active) return;
      setRentalsRows(rentalsResult.data ?? []);
      setServiceRows(serviceResult.data ?? []);
      setOrganizerRows(organizerResult.data ?? []);
      setProjectRows(projectsResult.data ?? []);
      const errors = [rentalsResult.error ? 'wypożyczenia' : '', serviceResult.error ? 'serwis' : '', organizerResult.error ? 'zadania' : '', projectsResult.error ? 'projekty' : ''].filter(Boolean);
      setNotice(errors.length ? `Nie udało się pobrać danych: ${errors.join(', ')}. Część listy może być niepełna.` : '');
      setLoaded(true);
    };
    loadDashboard();
    return () => { active = false; };
  }, [isActive, reloadKey]);

  const today = getLocalIsoDate();
  const dateOf = (value) => String(value ?? '').slice(0, 10);
  const activeRentals = rentalsRows.filter((rental) => rental.status !== 'returned');
  const overdueRentals = activeRentals.filter((rental) => getRentalOverdueDays(rental) > 0);
  const todayReturns = activeRentals.filter((rental) => dateOf(rental.planned_return_date) === today);
  const upcomingReturns = activeRentals
    .filter((rental) => { const days = daysUntilDate(rental.planned_return_date); return days !== null && days >= 1 && days <= 7; })
    .sort((a, b) => dateOf(a.planned_return_date).localeCompare(dateOf(b.planned_return_date)));
  const activeServices = serviceRows.filter((order) => !isClosedServiceOrder(order));
  const overdueServices = activeServices.filter((order) => getServiceOverdueDays(order, today) > 0);
  const todayServices = activeServices.filter((order) => dateOf(order.planned_date) === today && !isServiceWaitingForPickup(order));
  const pickupServices = activeServices.filter(isServiceWaitingForPickup);
  const openTasks = organizerRows.filter((task) => !task.archived && !DONE_TASK_STATUSES.has(task.status));
  const overdueTasks = openTasks.filter((task) => task.due_date && dateOf(task.due_date) < today);
  const todayTasks = openTasks.filter((task) => dateOf(task.due_date) === today || (task.reminder_at && dateOf(task.reminder_at) === today));
  const openProjects = projectRows.filter((project) => !project.archived && !DONE_TASK_STATUSES.has(project.status));
  const overdueProjects = openProjects.filter((project) => project.due_date && dateOf(project.due_date) < today);
  const todayProjects = openProjects.filter((project) => dateOf(project.due_date) === today);

  const rentalItem = (rental, detail, tone) => ({ type: 'rental', record: rental, key: `rental:${rental.id}`, icon: Package, kind: 'Wypożyczenie', title: rental.clients?.name || rental.rental_number || 'Wypożyczenie', sub: rental.rental_number, detail, tone, onClick: () => onNavigate('rentals', { type: 'rentals', filter: 'all', rentalId: rental.id }) });
  const serviceItem = (order, detail, tone) => ({ type: 'service', record: order, key: `service:${order.id}`, icon: Wrench, kind: 'Serwis', title: order.clients?.name || order.customer_device_name || order.service_number, sub: [order.service_number, order.customer_device_name].filter(Boolean).join(' · '), detail, tone, onClick: () => onNavigate('service', { type: 'service', serviceOrderId: order.id }) });
  const taskItem = (task, detail, tone) => ({ type: 'task', record: task, key: `task:${task.id ?? task.localId}`, icon: ClipboardList, kind: 'Zadanie', title: task.title || 'Zadanie bez tytułu', sub: 'Zadanie', detail, tone, onClick: () => onNavigate('projects', { type: 'projects', taskId: task.id ?? task.localId }) });
  const projectItem = (project, detail, tone) => ({ type: 'project', record: project, key: `project:${project.id ?? project.localId}`, icon: Briefcase, kind: 'Projekt', title: project.name || 'Projekt bez nazwy', sub: 'Projekt', detail, tone, onClick: () => onNavigate('projects', { type: 'projects', projectId: project.id ?? project.localId }) });
  const overdueDays = (value) => Math.max(1, -(daysUntilDate(value) ?? -1));

  const groups = [
    {
      id: 'overdue', title: 'Po terminie', icon: AlertTriangle, tone: 'danger',
      items: [
        ...overdueRentals.map((rental) => rentalItem(rental, `zwrot ${daysLabel(getRentalOverdueDays(rental))} po terminie`, 'danger')),
        ...overdueServices.map((order) => serviceItem(order, `${daysLabel(getServiceOverdueDays(order, today))} po terminie`, 'danger')),
        ...overdueTasks.map((task) => taskItem(task, `${daysLabel(overdueDays(task.due_date))} po terminie`, 'danger')),
        ...overdueProjects.map((project) => projectItem(project, `${daysLabel(overdueDays(project.due_date))} po terminie`, 'danger'))
      ]
    },
    {
      id: 'today', title: 'Dziś', icon: CalendarClock, tone: 'warning',
      items: [
        ...todayReturns.map((rental) => rentalItem(rental, 'zwrot dzisiaj', 'warning')),
        ...todayServices.map((order) => serviceItem(order, 'termin dzisiaj', 'warning')),
        ...todayTasks.map((task) => taskItem(task, task.due_date && dateOf(task.due_date) === today ? 'termin dzisiaj' : 'przypomnienie', 'warning')),
        ...todayProjects.map((project) => projectItem(project, 'termin dzisiaj', 'warning'))
      ]
    },
    {
      id: 'pickup', title: 'Do wydania klientom', icon: PackageCheck, tone: 'success',
      items: pickupServices.map((order) => serviceItem(order, 'gotowe do odbioru', 'success'))
    }
  ].filter((group) => group.items.length);

  const summary = [
    { id: 'rentals', label: 'Wypożyczone teraz', value: activeRentals.length, icon: Package, onClick: () => onNavigate('rentals', { type: 'rentals', filter: 'active' }) },
    { id: 'service', label: 'W serwisie', value: activeServices.length - pickupServices.length, icon: Wrench, onClick: () => onNavigate('service', null) },
    { id: 'pickup', label: 'Do wydania z serwisu', value: pickupServices.length, icon: PackageCheck, onClick: () => onNavigate('service', null) },
    { id: 'tasks', label: 'Otwarte zadania', value: openTasks.length, icon: ClipboardList, onClick: () => onNavigate('projects', { type: 'projects', filter: 'tasks' }) }
  ];

  // Menu prawego kliku pozycji „Na dziś”: te same szybkie akcje co w modułach (STANDARD_WYGLADU 6k).
  const extendRental = async (rental, days) => {
    const { error } = await updateRentalPlannedReturnDate(rental.id, shiftIsoDate(extendBaseDate(rental.planned_return_date), days));
    if (error) { setNotice('Nie udało się przesunąć terminu zwrotu.'); return; }
    setReloadKey((value) => value + 1);
  };
  const completeTask = async (task) => {
    const { error } = await updateOrganizerTask(task.id ?? task.localId, { ...task, status: 'Zakończone', archived: true, completed_date: today });
    if (error) { setNotice('Nie udało się zakończyć zadania.'); return; }
    setReloadKey((value) => value + 1);
  };
  const moveTaskDue = async (task, date) => {
    const { error } = await updateOrganizerTask(task.id ?? task.localId, { ...task, due_date: date });
    if (error) { setNotice('Nie udało się zmienić terminu zadania.'); return; }
    setReloadKey((value) => value + 1);
  };
  const buildItemMenu = (item) => {
    const record = item.record ?? {};
    const shortDate = (iso) => formatDashboardDate(iso);
    return {
      title: item.title,
      subtitle: [item.sub || item.kind, item.detail].filter(Boolean).join(' · '),
      items: [
        { key: 'open', label: 'Otwórz', icon: FolderOpen, onClick: item.onClick },
        { key: 'release', label: 'Wydaj klientowi', icon: CheckCircle2, separator: true, visible: item.type === 'service' && isServiceWaitingForPickup(record), onClick: () => onNavigate('service', { type: 'service', serviceOrderId: record.id, action: 'release' }) },
        { key: 'return', label: 'Zarejestruj zwrot', icon: ArrowLeftToLine, separator: true, visible: item.type === 'rental', onClick: () => onNavigate('rentals', { type: 'rentals', filter: 'all', rentalId: record.id, action: 'return' }) },
        { key: 'extend', label: 'Przedłuż termin', icon: CalendarPlus, visible: item.type === 'rental', items: [1, 3, 7].map((days) => ({ key: `extend:${days}`, label: `O ${days} ${days === 1 ? 'dzień' : 'dni'} (do ${shortDate(shiftIsoDate(extendBaseDate(record.planned_return_date), days))})`, onClick: () => extendRental(record, days) })) },
        { key: 'done', label: 'Oznacz jako zrobione', icon: CheckCheck, separator: true, visible: item.type === 'task', onClick: () => completeTask(record) },
        { key: 'due', label: 'Zmień termin', icon: CalendarClock, visible: item.type === 'task', items: [['Jutro', 1], ['Za tydzień', 7]].map(([label, days]) => ({ key: `due:${days}`, label: `${label} (${shortDate(shiftIsoDate(today, days))})`, onClick: () => moveTaskDue(record, shiftIsoDate(today, days)) })) },
        { key: 'client', label: 'Pokaż klienta', icon: UserRound, separator: true, visible: Boolean(record.client_id) && ['rental', 'service', 'project'].includes(item.type), onClick: () => onNavigate('clients', { type: 'clients', clientId: record.client_id }) },
        { key: 'copy', label: 'Kopiuj numer', icon: Copy, visible: Boolean(record.rental_number || record.service_number), onClick: () => copyToClipboard(record.rental_number || record.service_number) }
      ]
    };
  };

  const renderItem = (item) => {
    const Icon = item.icon;
    return <button key={item.key} type="button" className={`dashboard-today-item tone-${item.tone}`} onClick={item.onClick} onContextMenu={(event) => { event.preventDefault(); setItemMenu({ x: event.clientX, y: event.clientY, target: event.currentTarget, item }); }}>
      <span className="dashboard-today-icon" aria-hidden="true"><Icon size={16} /></span>
      <span className="dashboard-today-main"><strong>{item.title}</strong><small>{item.sub || item.kind}</small></span>
      <span className="dashboard-today-detail">{item.detail}</span>
      <ChevronRight size={16} className="dashboard-today-chevron" aria-hidden="true" />
    </button>;
  };

  return <div className="dashboard-operational dashboard-v3">
    {notice && <AppNotice variant="warning" className="dashboard-notice">{notice}</AppNotice>}

    <section className="dashboard-quick-actions" aria-label="Szybkie akcje">
      <AppActionTile tone="primary" icon={ArrowRightFromLine} title="Wydaj sprzęt" description="nowe wypożyczenie" onClick={() => onNavigate('rentals', { type: 'rentals', action: 'create' })} />
      <AppActionTile icon={ArrowLeftToLine} title="Przyjmij zwrot" description={todayReturns.length ? `zwroty dziś: ${todayReturns.length}` : 'aktywne wypożyczenia'} onClick={() => onNavigate('rentals', { type: 'rentals', filter: todayReturns.length ? 'today' : 'active' })} />
      <AppActionTile icon={Wrench} title="Nowy serwis" description="przyjmij sprzęt do naprawy" onClick={() => onNavigate('service', { type: 'service', action: 'create' })} />
      <AppActionTile icon={ListPlus} title="Nowe zadanie" description="dodaj zadanie do wykonania" onClick={() => onNavigate('projects', { type: 'projects', action: 'create-task' })} />
    </section>

    <div className="dashboard-v3-grid">
      <section className="panel dashboard-today" aria-label="Na dziś">
        <header className="dashboard-v3-header">
          <h2>Na dziś</h2>
          <span className="dashboard-v3-date">{formatDashboardDate(today)}</span>
        </header>
        {!loaded && <div className="dashboard-v3-empty">Ładuję…</div>}
        {loaded && !groups.length && <div className="dashboard-v3-empty"><CheckCircle2 size={18} aria-hidden="true" />Nic nie jest po terminie i nic nie czeka na dziś.</div>}
        {groups.map((group) => {
          const GroupIcon = group.icon;
          return <div key={group.id} className={`dashboard-today-group tone-${group.tone}`}>
            <h3><GroupIcon size={15} aria-hidden="true" />{group.title}<span className="dashboard-today-count">{group.items.length}</span></h3>
            <div className="dashboard-today-list">{group.items.slice(0, GROUP_LIMIT).map(renderItem)}</div>
            {group.items.length > GROUP_LIMIT && <div className="dashboard-today-more">i {group.items.length - GROUP_LIMIT} {plural(group.items.length - GROUP_LIMIT, 'kolejna pozycja', 'kolejne pozycje', 'kolejnych pozycji')} w modułach</div>}
          </div>;
        })}
      </section>

      <aside className="dashboard-v3-side">
        <section className="panel dashboard-summary" aria-label="W skrócie">
          <header className="dashboard-v3-header"><h2>W skrócie</h2></header>
          {summary.map((row) => {
            const Icon = row.icon;
            return <button key={row.id} type="button" className="dashboard-summary-row" onClick={row.onClick}>
              <Icon size={16} aria-hidden="true" /><span>{row.label}</span><strong>{row.value}</strong>
            </button>;
          })}
        </section>
        <section className="panel dashboard-summary" aria-label="Najbliższe zwroty">
          <header className="dashboard-v3-header"><h2>Zwroty w ciągu 7 dni</h2></header>
          {!upcomingReturns.length && <div className="dashboard-v3-empty is-small">Brak zaplanowanych zwrotów.</div>}
          {upcomingReturns.slice(0, 6).map((rental) => <button key={rental.id} type="button" className="dashboard-summary-row" onClick={() => onNavigate('rentals', { type: 'rentals', filter: 'all', rentalId: rental.id })}>
            <Package size={16} aria-hidden="true" /><span>{rental.clients?.name || rental.rental_number}</span><strong className="is-date">{formatDashboardDate(rental.planned_return_date)}</strong>
          </button>)}
        </section>
      </aside>
    </div>
    {itemMenu && <ContextMenu x={itemMenu.x} y={itemMenu.y} target={itemMenu.target} onClose={() => setItemMenu(null)} {...buildItemMenu(itemMenu.item)} />}
  </div>;
}
