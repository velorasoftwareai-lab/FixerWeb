import { Calendar, CheckCheck, Flag, RefreshCw, RotateCcw, UserPlus } from 'lucide-react';
import { WORK_DONE_STATUS, WORK_STATUSES, isCompletedStatus } from '../../services/projectsService';
import { getMemberDisplayName } from '../../services/teamService.js';
import { shiftIsoDate } from '../../shared/ContextMenu.jsx';
import { formatDashboardDate } from '../dashboard/dashboardHelpers.js';

// Szybkie akcje zadania/projektu w menu prawego kliku (STANDARD_WYGLADU 6k).
// Wspólne dla listy „Zadania i projekty”, tabel zadań w oknie projektu i kart na tablicy projektu.
// onPatch(patch) zapisuje zmianę: { status } | { assignee_id } | { owner_id } | { due_date } | { priority }.
export function buildWorkQuickItems({ item, canEdit = true, priorities = [], members = [], assigneeSupported = false, assigneeKey = 'assignee_id', onPatch }) {
  if (!item || !canEdit || typeof onPatch !== 'function') return [];
  const done = isCompletedStatus(item.status);
  const today = shiftIsoDate(null, 0);
  const currentDue = String(item.due_date ?? '').slice(0, 10);
  const dueOptions = [
    ['today', 'Dziś', today],
    ['tomorrow', 'Jutro', shiftIsoDate(null, 1)],
    ['week', 'Za tydzień', shiftIsoDate(null, 7)]
  ];
  return [
    done
      ? { key: 'work:reopen', label: 'Przywróć do zrobienia', icon: RotateCcw, onClick: () => onPatch({ status: WORK_STATUSES[0] }) }
      : { key: 'work:done', label: 'Oznacz jako zrobione', icon: CheckCheck, onClick: () => onPatch({ status: WORK_DONE_STATUS }) },
    { key: 'work:status', label: 'Zmień status', icon: RefreshCw, items: WORK_STATUSES.map((status) => ({ key: `status:${status}`, label: status, active: status === item.status, onClick: () => onPatch({ status }) })) },
    {
      key: 'work:assignee',
      label: assigneeKey === 'owner_id' ? 'Zmień opiekuna' : 'Przypisz osobę',
      icon: UserPlus,
      visible: assigneeSupported && members.length > 0,
      items: [
        ...members.map((member) => ({ key: `assignee:${member.id}`, label: getMemberDisplayName(member), active: String(item[assigneeKey] ?? '') === String(member.id), onClick: () => onPatch({ [assigneeKey]: member.id }) })),
        { key: 'assignee:none', label: 'Nikt', separator: true, visible: Boolean(item[assigneeKey]), onClick: () => onPatch({ [assigneeKey]: null }) }
      ]
    },
    {
      key: 'work:due',
      label: 'Zmień termin',
      icon: Calendar,
      items: [
        ...dueOptions.map(([key, label, date]) => ({ key: `due:${key}`, label: `${label} (${formatDashboardDate(date)})`, active: currentDue === date, onClick: () => onPatch({ due_date: date }) })),
        { key: 'due:none', label: 'Bez terminu', separator: true, visible: Boolean(currentDue), onClick: () => onPatch({ due_date: null }) }
      ]
    },
    { key: 'work:priority', label: 'Priorytet', icon: Flag, visible: priorities.length > 0, items: priorities.map((priority) => ({ key: `priority:${priority}`, label: priority, active: priority === item.priority, onClick: () => onPatch({ priority }) })) }
  ];
}

// Ten sam zestaw jako customRowActions dla DataTable (wiersz → element źródłowy przez getItem).
export function buildWorkRowActions({ getItem = (row) => row, visible = () => true, ...options }) {
  const keys = ['work:done', 'work:status', 'work:assignee', 'work:due', 'work:priority'];
  return keys.map((key, index) => ({
    key,
    label: key === 'work:done' ? (row) => (isCompletedStatus(getItem(row)?.status) ? 'Przywróć do zrobienia' : 'Oznacz jako zrobione') : { 'work:done': 'Oznacz jako zrobione', 'work:status': 'Zmień status', 'work:assignee': options.assigneeKey === 'owner_id' ? 'Zmień opiekuna' : 'Przypisz osobę', 'work:due': 'Zmień termin', 'work:priority': 'Priorytet' }[key],
    iconFor: key === 'work:done' ? (row) => (isCompletedStatus(getItem(row)?.status) ? RotateCcw : CheckCheck) : null,
    icon: { 'work:done': CheckCheck, 'work:status': RefreshCw, 'work:assignee': UserPlus, 'work:due': Calendar, 'work:priority': Flag }[key],
    separator: index === 0,
    visible: (row) => {
      if (!visible(row)) return false;
      const built = buildWorkQuickItems({ ...options, item: getItem(row), onPatch: () => {} });
      const match = key === 'work:done' ? built[0] : built.find((entry) => entry.key === key);
      return Boolean(match) && match.visible !== false;
    },
    onClick: (row) => {
      const built = buildWorkQuickItems({ ...options, item: getItem(row), onPatch: (patch) => options.onPatchRow?.(row, patch) });
      built[0]?.onClick?.();
    },
    items: key === 'work:done' ? undefined : (row) => {
      const built = buildWorkQuickItems({ ...options, item: getItem(row), onPatch: (patch) => options.onPatchRow?.(row, patch) });
      return built.find((entry) => entry.key === key)?.items ?? [];
    }
  }));
}
