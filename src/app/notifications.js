import { fetchRentals } from '../services/rentalsService';
import { fetchServiceOrderProgress, fetchServiceOrders } from '../services/serviceOrdersService';
import { fetchOrganizerTasks, fetchRecentOrganizerTaskComments } from '../services/organizerService';
import { fetchCalendarManualEvents } from '../services/calendarService';
import { fetchAllProjectTasks, fetchProjects, fetchRecentTaskComments, isCompletedStatus } from '../services/projectsService';
import { checkAssigneeSupport, fetchTeamMembers, getCurrentUserId, getMemberDisplayName, textMentionsMember } from '../services/teamService';
import { NOTIFICATIONS_BACKUP_FAILURE_KEY, NOTIFICATIONS_DELETED_STORAGE_KEY, NOTIFICATIONS_READ_STORAGE_KEY, NOTIFICATIONS_RETENTION_DAYS } from './storageKeys.js';
import { normalizeScannerCode } from '../features/rentals/rentalAvailability.js';
import { addDaysIso, getLocalIsoDate, getRentalOverdueDays } from '../features/rentals/rentalHelpers.jsx';
import { formatServiceDateTime } from '../features/service/ServiceOrderEditor.jsx';
import { getCompanyProfile } from '../features/settings/companyProfile.js';
import { getStoredJson } from '../shared/storage.js';
import { fetchAccountNotificationState, normalizeNotificationState, saveAccountNotificationState } from '../services/notificationStateService.js';

export function readNotificationReadMap() {
  const threshold = Date.now() - NOTIFICATIONS_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const stored = getStoredJson(NOTIFICATIONS_READ_STORAGE_KEY, {});
  const deleted = readNotificationDeletedMap();
  const next = {};
  const nextDeleted = { ...deleted };
  Object.entries(stored && typeof stored === 'object' ? stored : {}).forEach(([id, value]) => {
    const timestamp = Date.parse(value);
    if (!Number.isNaN(timestamp) && timestamp >= threshold) next[id] = value;
    else if (!Number.isNaN(timestamp)) nextDeleted[id] = value;
  });
  if (Object.keys(next).length !== Object.keys(stored ?? {}).length) localStorage.setItem(NOTIFICATIONS_READ_STORAGE_KEY, JSON.stringify(next));
  if (Object.keys(nextDeleted).length !== Object.keys(deleted).length) localStorage.setItem(NOTIFICATIONS_DELETED_STORAGE_KEY, JSON.stringify(nextDeleted));
  return next;
}

export function saveNotificationReadMap(map) {
  localStorage.setItem(NOTIFICATIONS_READ_STORAGE_KEY, JSON.stringify(map));
  return map;
}

export function readNotificationDeletedMap() {
  const stored = getStoredJson(NOTIFICATIONS_DELETED_STORAGE_KEY, {});
  return stored && typeof stored === 'object' ? stored : {};
}

export function saveNotificationDeletedMap(map) {
  localStorage.setItem(NOTIFICATIONS_DELETED_STORAGE_KEY, JSON.stringify(map));
  return map;
}

// Wyczyszczone powiadomienia pamiętamy dłużej niż listę (30 dni), a usuwamy z pamięci
// tylko te, których program już w ogóle nie pokazuje — żeby nie wróciły.
const NOTIFICATIONS_DELETED_KEEP_DAYS = 90;

function mergeStampMaps(...maps) {
  const result = {};
  maps.forEach((map) => {
    Object.entries(map ?? {}).forEach(([id, stamp]) => {
      if (!result[id] || String(stamp) > String(result[id])) result[id] = stamp;
    });
  });
  return result;
}

function sameStampMap(left, right) {
  const leftKeys = Object.keys(left ?? {});
  return leftKeys.length === Object.keys(right ?? {}).length && leftKeys.every((id) => right[id] === left[id]);
}

/** Łączy stan z tego urządzenia ze stanem z konta: wyczyszczone gdziekolwiek = wyczyszczone wszędzie. */
export function mergeNotificationStates(...states) {
  const normalized = states.map(normalizeNotificationState);
  const deleted = mergeStampMaps(...normalized.map((state) => state.deleted));
  const read = mergeStampMaps(...normalized.map((state) => state.read));
  Object.keys(deleted).forEach((id) => { delete read[id]; });
  return { read, deleted };
}

export function pruneDeletedNotifications(deleted, currentIds, now = Date.now()) {
  const threshold = now - NOTIFICATIONS_DELETED_KEEP_DAYS * 24 * 60 * 60 * 1000;
  const result = {};
  Object.entries(deleted ?? {}).forEach(([id, stamp]) => {
    const timestamp = Date.parse(stamp);
    const keep = currentIds.has(id) || id.startsWith('assigned:') || Number.isNaN(timestamp) || timestamp >= threshold;
    if (keep) result[id] = stamp;
  });
  return result;
}

let accountSaveQueue = Promise.resolve();

function queueAccountSave(localState) {
  accountSaveQueue = accountSaveQueue.then(async () => {
    try {
      const remote = await fetchAccountNotificationState();
      if (remote.error) return;
      const merged = mergeNotificationStates(remote.data, localState);
      if (remote.data && sameStampMap(merged.read, remote.data.read) && sameStampMap(merged.deleted, remote.data.deleted)) return;
      const { error } = await saveAccountNotificationState(merged);
      if (error) console.warn('Notifications state save failed', error);
    } catch (error) {
      console.warn('Notifications state save failed', error);
    }
  });
  return accountSaveQueue;
}

/** Zapisuje stan na tym urządzeniu i na koncie użytkownika (w tle). */
export function persistNotificationState({ read, deleted }) {
  const state = { read: saveNotificationReadMap(read), deleted: saveNotificationDeletedMap(deleted) };
  queueAccountSave(state);
  return state;
}

/**
 * Wczytuje stan z konta i łączy go z tym urządzeniem. currentIds/complete (z pełnej listy)
 * pozwalają bezpiecznie zapomnieć bardzo stare, nieistniejące już powiadomienia.
 */
export async function syncNotificationState({ currentIds = null, complete = false } = {}) {
  const local = { read: readNotificationReadMap(), deleted: readNotificationDeletedMap() };
  let remote = null;
  try {
    const result = await fetchAccountNotificationState();
    if (result.error) console.warn('Notifications state load failed', result.error);
    else remote = result.data;
  } catch (error) {
    console.warn('Notifications state load failed', error);
  }
  const merged = mergeNotificationStates(local, remote);
  if (complete && currentIds) merged.deleted = pruneDeletedNotifications(merged.deleted, currentIds);
  saveNotificationReadMap(merged.read);
  saveNotificationDeletedMap(merged.deleted);
  const remoteState = remote ? normalizeNotificationState(remote) : null;
  if (remoteState && !(sameStampMap(merged.read, remoteState.read) && sameStampMap(merged.deleted, remoteState.deleted))) {
    accountSaveQueue = accountSaveQueue.then(async () => {
      const { error } = await saveAccountNotificationState(merged);
      if (error) console.warn('Notifications state save failed', error);
    }).catch((error) => console.warn('Notifications state save failed', error));
  } else if (!remoteState && Object.keys(merged.deleted).length + Object.keys(merged.read).length) {
    queueAccountSave(merged);
  }
  return merged;
}

export function notificationDateTime(value) {
  if (!value) return null;
  const text = String(value);
  const date = text.includes('T') ? new Date(text) : new Date(`${text.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function pushNotification(list, notification) {
  if (!notification?.id || !notification.title) return;
  list.push({
    priority: 3,
    source: 'system',
    tone: 'info',
    createdAt: new Date().toISOString(),
    ...notification
  });
}

export async function buildOperatorNotifications() {
  const [rentalsResult, serviceResult, organizerResult, projectsResult, projectTasksResult, calendarResult] = await Promise.all([
    fetchRentals(),
    fetchServiceOrders(),
    fetchOrganizerTasks(),
    fetchProjects(),
    fetchAllProjectTasks(),
    fetchCalendarManualEvents()
  ]);
  const today = getLocalIsoDate();
  const tomorrow = addDaysIso(today, 1);
  const now = new Date();
  const retentionStart = Date.now() - NOTIFICATIONS_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const notifications = [];

  (rentalsResult.data ?? []).filter((rental) => rental.status !== 'returned').forEach((rental) => {
    const date = String(rental.planned_return_date ?? '').slice(0, 10);
    if (!date) return;
    const base = {
      source: 'rentals',
      targetModule: 'rentals',
      intent: { type: 'rentals', filter: 'open', rentalId: rental.id },
      primary: rental.rental_number || 'Wypożyczenie',
      secondary: rental.clients?.name || '',
      createdAt: `${date}T09:00:00`
    };
    const overdueDays = getRentalOverdueDays(rental);
    if (overdueDays > 0) pushNotification(notifications, { ...base, id: `rentals:overdue:${rental.id}:${date}`, title: 'Zwrot po terminie', detail: `${overdueDays} ${overdueDays === 1 ? 'dzień' : 'dni'} po terminie`, tone: 'danger', priority: 0 });
    else if (date === today) pushNotification(notifications, { ...base, id: `rentals:today:${rental.id}:${date}`, title: 'Zwrot dzisiaj', detail: 'Planowany zwrot przypada dziś', tone: 'warning', priority: 1 });
    else if (date === tomorrow) pushNotification(notifications, { ...base, id: `rentals:tomorrow:${rental.id}:${date}`, title: 'Zwrot jutro', detail: 'Planowany zwrot jutro', tone: 'info', priority: 3 });
  });

  const activeServiceRows = (serviceResult.data ?? []).filter((order) => !['Wydane', 'Anulowane'].includes(String(order.status ?? '').trim()));
  activeServiceRows.forEach((order) => {
    const date = String(order.planned_date ?? '').slice(0, 10);
    const base = {
      source: 'service',
      targetModule: 'service',
      intent: { type: 'service', serviceOrderId: order.id },
      primary: order.service_number || 'Zlecenie serwisowe',
      secondary: order.customer_device_name || order.equipment?.name || '',
      createdAt: date ? `${date}T09:00:00` : new Date().toISOString()
    };
    if (date && date < today) pushNotification(notifications, { ...base, id: `service:overdue:${order.id}:${date}`, title: 'Serwis po terminie', detail: 'Planowany termin minął', tone: 'danger', priority: 0 });
    else if (date === today) pushNotification(notifications, { ...base, id: `service:today:${order.id}:${date}`, title: 'Serwis na dziś', detail: 'Planowany termin przypada dziś', tone: 'warning', priority: 1 });
    if (['gotowe', 'do odbioru', 'oczekuje na odbior'].some((part) => normalizeScannerCode(order.status).includes(normalizeScannerCode(part)))) {
      pushNotification(notifications, { ...base, id: `service:pickup:${order.id}:${order.status}`, title: 'Serwis oczekuje na odbiór', detail: order.status, tone: 'success', priority: 2 });
    }
  });

  const recentServiceRows = activeServiceRows.slice(0, 20);
  const progressResults = await Promise.all(recentServiceRows.map(async (order) => {
    try {
      const result = await fetchServiceOrderProgress(order.id);
      return { order, rows: result.data ?? [], error: result.error };
    } catch (error) {
      console.warn('Notifications progress fetch failed', error);
      return { order, rows: [] };
    }
  }));
  progressResults.forEach(({ order, rows }) => {
    rows
      .filter((entry) => Date.parse(entry.created_at ?? '') >= retentionStart)
      .slice(0, 2)
      .forEach((entry) => pushNotification(notifications, {
        id: `service:progress:${entry.id ?? entry.localId}`,
        source: 'service',
        targetModule: 'service',
        intent: { type: 'service', serviceOrderId: order.id },
        title: 'Nowy wpis w postępach',
        primary: order.service_number || 'Zlecenie serwisowe',
        secondary: entry.entry_text || order.customer_device_name || '',
        detail: entry.operator_name ? `Operator: ${entry.operator_name}` : 'Postęp serwisu',
        tone: 'info',
        priority: 4,
        createdAt: entry.created_at || order.updated_at || new Date().toISOString()
      }));
  });

  (organizerResult.data ?? []).filter((task) => !task.archived && !isCompletedStatus(task.status)).forEach((task) => {
    const taskId = task.id ?? task.localId;
    const due = String(task.due_date ?? '').slice(0, 10);
    const reminder = String(task.reminder_at ?? '').slice(0, 10);
    const base = {
      source: 'projects',
      targetModule: 'projects',
      intent: { type: 'projects', taskId },
      primary: task.title,
      secondary: task.category || task.priority || '',
      createdAt: `${due || reminder || today}T09:00:00`
    };
    if (due && due < today) pushNotification(notifications, { ...base, id: `organizer:overdue:${taskId}:${due}`, title: 'Zadanie po terminie', detail: task.priority || 'Zaległe zadanie', tone: 'danger', priority: 0 });
    else if (due === today) pushNotification(notifications, { ...base, id: `organizer:today:${taskId}:${due}`, title: 'Zadanie na dziś', detail: task.priority || 'Termin dziś', tone: 'warning', priority: 1 });
    else if (due === tomorrow) pushNotification(notifications, { ...base, id: `organizer:tomorrow:${taskId}:${due}`, title: 'Zadanie jutro', detail: task.priority || 'Termin jutro', tone: 'info', priority: 3 });
    if (reminder === today) pushNotification(notifications, { ...base, id: `organizer:reminder:${taskId}:${task.reminder_at}`, title: 'Przypomnienie', detail: task.reminder_at ? formatServiceDateTime(task.reminder_at) : 'Dzisiaj', tone: 'info', priority: 2, createdAt: task.reminder_at });
  });

  (projectsResult.data ?? []).filter((project) => !project.archived).forEach((project) => {
    const projectId = project.id ?? project.localId;
    const due = String(project.due_date ?? '').slice(0, 10);
    if (!due) return;
    const base = {
      source: 'projects',
      targetModule: 'projects',
      intent: { type: 'projects', projectId },
      primary: project.name || project.project_number || 'Projekt',
      secondary: project.clients?.name || project.priority || '',
      createdAt: `${due}T09:00:00`
    };
    if (due < today) pushNotification(notifications, { ...base, id: `projects:overdue:${projectId}:${due}`, title: 'Projekt po terminie', detail: project.priority || 'Zaległy projekt', tone: 'danger', priority: 0 });
    else if (due === today) pushNotification(notifications, { ...base, id: `projects:today:${projectId}:${due}`, title: 'Termin projektu dziś', detail: project.priority || 'Termin dziś', tone: 'warning', priority: 1 });
    else if (due === tomorrow) pushNotification(notifications, { ...base, id: `projects:tomorrow:${projectId}:${due}`, title: 'Termin projektu jutro', detail: project.priority || 'Termin jutro', tone: 'info', priority: 3 });
  });

  (projectTasksResult.data ?? []).filter((task) => !task.archived && !isCompletedStatus(task.status)).forEach((task) => {
    const taskId = task.id ?? task.localId;
    const due = String(task.due_date ?? '').slice(0, 10);
    const reminder = String(task.reminder_at ?? '').slice(0, 10);
    const base = {
      source: 'projects',
      targetModule: 'projects',
      intent: { type: 'projects', projectId: task.project_id, taskId },
      primary: task.title,
      secondary: task.priority || '',
      createdAt: `${due || reminder || today}T09:00:00`
    };
    if (due && due < today) pushNotification(notifications, { ...base, id: `project-task:overdue:${taskId}:${due}`, title: 'Zadanie projektu po terminie', detail: task.priority || 'Zaległe', tone: 'danger', priority: 0 });
    else if (due === today) pushNotification(notifications, { ...base, id: `project-task:today:${taskId}:${due}`, title: 'Zadanie projektu na dziś', detail: task.priority || 'Termin dziś', tone: 'warning', priority: 1 });
    if (reminder === today) pushNotification(notifications, { ...base, id: `project-task:reminder:${taskId}:${task.reminder_at}`, title: 'Przypomnienie zadania', detail: task.reminder_at ? formatServiceDateTime(task.reminder_at) : 'Dzisiaj', tone: 'info', priority: 2, createdAt: task.reminder_at });
  });

  (calendarResult.data ?? []).forEach((event) => {
    const start = notificationDateTime(event.start_at);
    if (!start) return;
    const eventId = event.id ?? event.localId;
    const date = String(event.start_at ?? '').slice(0, 10);
    const minutesToStart = Math.round((start.getTime() - now.getTime()) / 60000);
    const base = {
      source: 'calendar',
      targetModule: 'calendar',
      intent: { type: 'calendar', eventId },
      primary: event.title,
      secondary: event.location || event.description || '',
      createdAt: start.toISOString()
    };
    if (minutesToStart >= 0 && minutesToStart <= 60) pushNotification(notifications, { ...base, id: `calendar:hour:${eventId}:${event.start_at}`, title: 'Wydarzenie za godzinę', detail: minutesToStart <= 5 ? 'Za chwilę' : `Za ${minutesToStart} min`, tone: 'warning', priority: 1 });
    else if (date === today) pushNotification(notifications, { ...base, id: `calendar:today:${eventId}:${date}`, title: 'Wydarzenie na dziś', detail: event.all_day ? 'Cały dzień' : formatServiceDateTime(event.start_at), tone: 'info', priority: 3 });
    else if (start.getTime() < now.getTime() && start.getTime() >= retentionStart) pushNotification(notifications, { ...base, id: `calendar:overdue:${eventId}:${event.start_at}`, title: 'Wydarzenie po terminie', detail: formatServiceDateTime(event.start_at), tone: 'danger', priority: 5 });
  });

  // Praca zespołowa: przypisane zadania i wzmianki @ w komentarzach.
  const currentUserId = await getCurrentUserId();
  if (currentUserId) {
    const projectTaskRows = projectTasksResult.data ?? [];
    const organizerRows = organizerResult.data ?? [];
    const projectNames = new Map((projectsResult.data ?? []).map((project) => [String(project.id ?? project.localId), project.name || project.project_number || 'Projekt']));
    const recentEnough = (row) => Date.parse(row.updated_at ?? row.created_at ?? '') >= retentionStart;
    if (await checkAssigneeSupport()) {
      organizerRows
        .filter((task) => !task.archived && !isCompletedStatus(task.status) && String(task.assignee_id ?? '') === String(currentUserId) && recentEnough(task))
        .forEach((task) => {
          const taskId = task.id ?? task.localId;
          pushNotification(notifications, { id: `assigned:organizer:${taskId}:${currentUserId}`, source: 'projects', targetModule: 'projects', intent: { type: 'projects', taskId }, title: 'Przypisano Ci zadanie', primary: task.title, secondary: task.category || '', detail: task.due_date ? `Termin ${String(task.due_date).slice(0, 10).split('-').reverse().join('.')}` : 'Zadania i projekty', tone: 'info', priority: 2, createdAt: task.updated_at || task.created_at });
        });
      projectTaskRows
        .filter((task) => !task.archived && !isCompletedStatus(task.status) && String(task.assignee_id ?? '') === String(currentUserId) && recentEnough(task))
        .forEach((task) => {
          const taskId = task.id ?? task.localId;
          pushNotification(notifications, { id: `assigned:project-task:${taskId}:${currentUserId}`, source: 'projects', targetModule: 'projects', intent: { type: 'projects', projectId: task.project_id, taskId }, title: 'Przypisano Ci zadanie', primary: task.title, secondary: projectNames.get(String(task.project_id)) || '', detail: task.due_date ? `Termin ${String(task.due_date).slice(0, 10).split('-').reverse().join('.')}` : 'Zadanie projektu', tone: 'info', priority: 2, createdAt: task.updated_at || task.created_at });
        });
    }
    const sinceIso = new Date(retentionStart).toISOString();
    const [membersResult, projectCommentsResult, organizerCommentsResult] = await Promise.all([
      fetchTeamMembers(),
      fetchRecentTaskComments(sinceIso),
      fetchRecentOrganizerTaskComments(sinceIso)
    ]);
    const me = (membersResult.data ?? []).find((member) => String(member.id) === String(currentUserId));
    if (me) {
      const projectTasksById = new Map(projectTaskRows.map((task) => [String(task.id ?? task.localId), task]));
      const organizerById = new Map(organizerRows.map((task) => [String(task.id ?? task.localId), task]));
      const myName = getMemberDisplayName(me).toLowerCase();
      const isMyComment = (comment) => comment.author_user_id
        ? String(comment.author_user_id) === String(currentUserId)
        : String(comment.author ?? '').trim().toLowerCase() === myName;
      [
        ...(projectCommentsResult.data ?? []).map((comment) => ({ comment, kind: 'project' })),
        ...(organizerCommentsResult.data ?? []).map((comment) => ({ comment, kind: 'organizer' }))
      ]
        .filter(({ comment }) => !isMyComment(comment) && textMentionsMember(comment.body, me))
        .forEach(({ comment, kind }) => {
          const projectTask = kind === 'project' ? projectTasksById.get(String(comment.task_id)) : null;
          const organizerTask = kind === 'organizer' ? organizerById.get(String(comment.task_id)) : null;
          const task = projectTask || organizerTask;
          if (!task) return;
          const taskId = task.id ?? task.localId;
          pushNotification(notifications, {
            id: `mention:${kind}:${comment.id}:${currentUserId}`,
            source: 'projects',
            targetModule: 'projects',
            intent: projectTask ? { type: 'projects', projectId: projectTask.project_id, taskId } : { type: 'projects', taskId },
            title: `Wzmianka: ${comment.author || 'komentarz'}`,
            primary: task.title,
            secondary: String(comment.body ?? '').slice(0, 120),
            detail: projectTask ? projectNames.get(String(projectTask.project_id)) || 'Komentarz' : 'Komentarz',
            tone: 'info',
            priority: 1,
            createdAt: comment.created_at
          });
        });
    }
  }

  const company = getCompanyProfile();
  if (!company.name?.trim() && !company.legalName?.trim()) pushNotification(notifications, {
    id: 'system:company-profile-missing',
    source: 'system',
    targetModule: 'settings',
    intent: { type: 'settings', section: 'company' },
    title: 'Brak konfiguracji firmy',
    primary: 'Uzupełnij dane firmy',
    secondary: 'Potrzebne do dokumentów PDF',
    detail: 'Ustawienia → Firma',
    tone: 'warning',
    priority: 2
  });
  const backupFailure = getStoredJson(NOTIFICATIONS_BACKUP_FAILURE_KEY, null);
  if (backupFailure?.message && Date.parse(backupFailure.at ?? '') >= retentionStart) pushNotification(notifications, {
    id: `system:backup-failed:${backupFailure.at}`,
    source: 'system',
    targetModule: 'settings',
    intent: { type: 'settings', section: 'system', settingsSection: 'backup' },
    title: 'Nieudany backup',
    primary: 'Kopia bezpieczeństwa nie została utworzona',
    secondary: backupFailure.message,
    detail: formatServiceDateTime(backupFailure.at),
    tone: 'danger',
    priority: 0,
    createdAt: backupFailure.at
  });

  const errors = [rentalsResult.error ? 'wypożyczenia' : '', serviceResult.error ? 'serwis' : '', organizerResult.error ? 'zadania' : '', projectsResult.error ? 'projekty' : '', calendarResult.error ? 'kalendarz' : ''].filter(Boolean);
  if (errors.length) console.warn(`Notifications incomplete: ${errors.join(', ')}`);

  const result = notifications
    .filter((item) => Date.parse(item.createdAt ?? new Date().toISOString()) >= retentionStart || item.source !== 'calendar')
    .sort((left, right) => (left.priority - right.priority) || (Date.parse(right.createdAt ?? '') - Date.parse(left.createdAt ?? '')))
    .slice(0, 60);
  // Pełna lista identyfikatorów (przed obcięciem do 60) — do bezpiecznego porządkowania pamięci.
  Object.defineProperty(result, 'allIds', { value: new Set(notifications.map((item) => item.id)), enumerable: false });
  Object.defineProperty(result, 'complete', { value: errors.length === 0, enumerable: false });
  return result;
}
