import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExportMenu } from '../../shared/ExportMenu.jsx';
import { useRecordRoute } from '../../shared/useRecordRoute.js';
import { FilterToggle, PhoneViewSelect } from '../../shared/FilterToggle.jsx';
import { useMediaQuery } from '../../shared/useMediaQuery.js';
import { FloatingPanelWindow } from '../../shared/floatingModal.jsx';
import { createPortal } from 'react-dom';
import { checkAssigneeSupport, fetchTeamMembers } from '../../services/teamService.js';
import { TeamContext, UserAvatar, findMember } from '../../shared/team.jsx';
import { ChevronLeft, ChevronRight, Download, FileText, FolderKanban, Pencil, Plus, RotateCcw } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTabs, AppSearchInput } from '../../design-system';
import { supabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { fetchClients } from '../../services/clientsService';
import { DEFAULT_ORGANIZER_CATEGORIES, deleteOrganizerTask, fetchOrganizerCategories, fetchOrganizerTasks, createOrganizerTask, reorderOrganizerTasks, updateOrganizerTask } from '../../services/organizerService';
import { createProject, deleteProject, deleteProjectTask, fetchAllProjectTasks, fetchProjects, fetchProjectTasks, clearProjectsLastWorkspace, readProjectsLastWorkspace, resolveProjectsLastWorkspace, writeProjectsLastWorkspace, WORK_STATUSES, WORK_DONE_STATUS, isCompletedStatus, normalizeWorkPriority, normalizeWorkStatus, normalizeAccentColor, setProjectPermissionChecker, reorderProjects, updateProject, updateProjectTask } from '../../services/projectsService';
import { DEFAULT_WORK_PRIORITIES, fetchWorkDictionary, WORK_DICTIONARY_TYPES } from '../../services/workDictionariesService';
import { PROJECTS_HISTORY_TABLE_KEY, PROJECTS_TABLE_KEY } from '../../app/storageKeys.js';
import { getDocumentSettings } from '../../documents/documentSettings.js';
import { formatDashboardDate } from '../dashboard/dashboardHelpers.js';
import { OrganizerTaskEditor } from '../organizer/OrganizerTaskEditor.jsx';
import { ProjectDetailsPanel } from './ProjectDetailsPanel.jsx';
import { ProjectEditor } from './ProjectEditor.jsx';
import { ProjectTaskInspectorPanel, SimpleTaskDetailsPanel } from './ProjectInspectorPanels.jsx';
import { TaskDoneToggle } from './ProjectTaskComments.jsx';
import { generateNextProjectNumber } from './ProjectTaskEditor.jsx';
import { PROJECTS_COLUMNS_SPLIT_KEY, PROJECTS_LEFT_COLLAPSED_KEY, PROJECTS_THREE_COLUMN_MIN_WIDTH, PROJECT_DETAILS_COLLAPSED_KEY, PROJECT_DETAILS_DEFAULT_WIDTH, PROJECT_DETAILS_LAYOUT_BUFFER, PROJECT_DETAILS_WIDTH_KEY, PROJECT_LIST_SYNC_FIELDS, PROJECT_TASK_PANEL_SYNC_FIELDS, clampProjectColumnsSplit, clampProjectDetailsWidth, getSavedProjectColumnsSplit, getSavedProjectDetailsCollapsed, getSavedProjectDetailsWidth, getSavedProjectsLeftCollapsed } from './projectLayout.js';
import { ProjectTableTitle, WorkTypeBadge, resolveProjectAccentColor } from './projectUi.jsx';
import { buildWorkRowActions } from './workMenu.js';
import { getLocalIsoDate } from '../rentals/rentalHelpers.jsx';
import { ServiceStatusCell } from '../service/ServiceStatusCell.jsx';
import { DataTable } from '../../shared/DataTable.jsx';
import { ConfirmDialog, MISSING_ITEM_MESSAGE, showMessage } from '../../shared/dialogs.jsx';
import { exportTableToCsv, exportTableToPdf } from '../../shared/exportTable.js';
import { removeRecordById, upsertRecordById } from '../../shared/records.js';
import { StatusPill } from '../../shared/statusColors.jsx';
import { useStoredState } from '../../shared/storage.js';
import { getCurrentCommentAuthor } from '../../shared/users.js';
import { humanizeError } from '../../shared/validation.js';

function overdueDaysFor(dueDate, status) {
  if (!dueDate || isCompletedStatus(status)) return 0;
  const today = new Date(`${getLocalIsoDate()}T00:00:00`);
  const due = new Date(`${String(dueDate).slice(0, 10)}T00:00:00`);
  const diff = Math.round((today - due) / 86400000);
  return Number.isFinite(diff) && diff > 0 ? diff : 0;
}

export function ProjectsModule({ isActive = false, dashboardIntent, onConsumeDashboardIntent, colorTheme = 'dark', permissions = { view: true, create: true, edit: true, delete: true }, currentUser = null }) {
  const currentUserId = currentUser?.profile?.id ?? currentUser?.id ?? null;
  const [rows, setRows] = useState([]);
  const [organizerRows, setOrganizerRows] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [filters, setFilters] = useStoredState('fixer-projects-filters', { search: '', type: 'all', status: '', priority: '' });
  const [historyCollapsed, setHistoryCollapsed] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null);
  const [taskEditorOpen, setTaskEditorOpen] = useState(false);
  const [editingSimpleTask, setEditingSimpleTask] = useState(null);
  const [categories, setCategories] = useState(DEFAULT_ORGANIZER_CATEGORIES);
  const [pendingOpenProjectId, setPendingOpenProjectId] = useState(null);
  const [pendingOpenSimpleTaskId, setPendingOpenSimpleTaskId] = useState(null);
  const [workspaceRestoreDone, setWorkspaceRestoreDone] = useState(false);
  const [projectsDataReady, setProjectsDataReady] = useState(false);
  const [restoreExpandedSectionId, setRestoreExpandedSectionId] = useState(null);
  const [selectedProjectKey, setSelectedProjectKey] = useState(null);
  const [selectedDetailsWork, setSelectedDetailsWork] = useState(null);
  const [selectedProjectTask, setSelectedProjectTask] = useState(null);
  const [highlightedProjectTask, setHighlightedProjectTask] = useState(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  // Telefon i tablet (≤1024px): jeden ekran naraz — lista, potem projekt, potem zadanie (z przyciskiem powrotu).
  // Jeden widok naraz na każdym ekranie: lista → projekt. Zadanie: okno na komputerze, pełny ekran ≤1024px.
  const isNarrow = useMediaQuery('(max-width: 1024px)');
  const isStacked = true;
  const [stackOpen, setStackOpen] = useState(false);
  const [detailsCollapsed, setDetailsCollapsed] = useState(getSavedProjectDetailsCollapsed);
  const [detailsWidth, setDetailsWidth] = useState(getSavedProjectDetailsWidth);
  const detailsWidthRef = useRef(detailsWidth);
  detailsWidthRef.current = detailsWidth;
  const [leftCollapsed, setLeftCollapsed] = useState(getSavedProjectsLeftCollapsed);
  const [columnsSplit, setColumnsSplit] = useState(getSavedProjectColumnsSplit);
  const [projectPanelRefreshKey, setProjectPanelRefreshKey] = useState(0);
  const [taskCommentsFocusRequest, setTaskCommentsFocusRequest] = useState(null);
  const [workPriorityNames, setWorkPriorityNames] = useState(DEFAULT_WORK_PRIORITIES);
  // Zespół: osoby (profile), czy baza ma kolumny 053, zadania projektów przypisane do mnie.
  const [teamMembers, setTeamMembers] = useState([]);
  const [assigneeSupported, setAssigneeSupported] = useState(false);
  const [myProjectTasks, setMyProjectTasks] = useState([]);
  const projectsWorkspaceRef = useRef(null);
  const detailsAutosaveRef = useRef(null);
  const projectAutosaveCacheRef = useRef(new Map());
  const projectTaskAutosaveCacheRef = useRef(new Map());
  const workspaceRestoreStartedRef = useRef(false);
  const pendingMiddleTaskIdRef = useRef(null);
  const [projectTaskOpenNonce, setProjectTaskOpenNonce] = useState(0);
  const documentSettings = getDocumentSettings();
  const workView = ['mine', 'all', 'task', 'project', 'overdue', 'done'].includes(filters.type) ? filters.type : 'all';
  const isTasksOnlyView = workView === 'task';
  const isListView = workView === 'all' || workView === 'task' || workView === 'project';
  const commentAuthor = useMemo(() => getCurrentCommentAuthor(currentUser), [currentUser?.id, currentUser?.email, currentUser?.name, currentUser?.profile?.full_name, currentUser?.profile?.email, currentUser?.profile?.user_color]);
  const canManageAllProjectComments = currentUser?.profile?.role === 'admin' && currentUser?.profile?.is_active === true;
  const canCreateProjects = permissions.create === true;
  const canEditProjects = permissions.edit === true;
  const canDeleteProjects = permissions.delete === true;
  const requireProjectPermission = (allowed, permissionKey) => {
    if (allowed) return true;
    setNotice(`Brak uprawnienia ${permissionKey}.`);
    return false;
  };

  const getWorkRecordKey = (record) => String(record?.id ?? record?.localId ?? '').trim();
  const mergeSavedProjectDraft = (project) => {
    const key = getWorkRecordKey(project);
    return key && projectAutosaveCacheRef.current.has(key)
      ? { ...project, ...projectAutosaveCacheRef.current.get(key) }
      : project;
  };
  const mergeSavedProjectTaskDraft = (task) => {
    const key = getWorkRecordKey(task);
    return key && projectTaskAutosaveCacheRef.current.has(key)
      ? { ...task, ...projectTaskAutosaveCacheRef.current.get(key) }
      : task;
  };

  const loadData = async ({ cancelled = () => false } = {}) => {
    if (permissions.view !== true) return;
    setLoading(true);
    try {
      const [projectsResult, clientsResult, tasksResult, catsResult, prioritiesResult, membersResult, supported] = await Promise.all([
        fetchProjects(),
        fetchClients(),
        fetchOrganizerTasks(),
        fetchOrganizerCategories(),
        fetchWorkDictionary(WORK_DICTIONARY_TYPES.priority),
        fetchTeamMembers(),
        checkAssigneeSupport()
      ]);
      if (cancelled()) return;
      setTeamMembers(membersResult.data ?? []);
      setAssigneeSupported(Boolean(supported));
      if (supported && currentUserId) {
        const allProjectTasks = await fetchAllProjectTasks();
        if (cancelled()) return;
        setMyProjectTasks((allProjectTasks.data ?? []).filter((task) => !task.archived && String(task.assignee_id ?? '') === String(currentUserId)));
      } else {
        setMyProjectTasks([]);
      }
      setRows((projectsResult.data ?? []).map(mergeSavedProjectDraft));
      setClients(clientsResult.data ?? []);
      setOrganizerRows(tasksResult.data ?? []);
      setCategories((catsResult.data ?? []).map((item) => item.name).filter(Boolean));
      const names = (prioritiesResult.data ?? []).filter((row) => row.active !== false).map((row) => row.name);
      setWorkPriorityNames(names.length ? names : DEFAULT_WORK_PRIORITIES);
      if (projectsResult.error) setNotice(`Nie udało się pobrać projektów: ${humanizeError(projectsResult.error)}`);
      else if (tasksResult.error) setNotice(`Nie udało się pobrać prostych zadań: ${humanizeError(tasksResult.error)}`);
      if (import.meta.env.DEV) {
        console.debug('[Projects] load success', {
          projects: (projectsResult.data ?? []).length,
          organizerTasks: (tasksResult.data ?? []).length
        });
      }
    } catch (error) {
      if (!cancelled()) {
        console.warn('[Projects] load failed', error);
        setNotice('Nie udało się pobrać danych modułu.');
      }
    } finally {
      if (!cancelled()) {
        setProjectsDataReady(true);
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (import.meta.env.DEV) {
      console.debug('[Projects] mount', { userId: currentUserId });
    }
    workspaceRestoreStartedRef.current = false;
    pendingMiddleTaskIdRef.current = null;
    setProjectsDataReady(false);
    setWorkspaceRestoreDone(false);
    setRestoreExpandedSectionId(null);
    return () => {
      if (import.meta.env.DEV) {
        console.debug('[Projects] unmount', { userId: currentUserId });
      }
    };
  }, []);

  useEffect(() => {
    setProjectPermissionChecker((permissionKey) => {
      if (permissionKey === 'projects.view') return permissions.view === true;
      if (permissionKey === 'projects.create') return permissions.create === true;
      if (permissionKey === 'projects.edit') return permissions.edit === true;
      if (permissionKey === 'projects.delete') return permissions.delete === true;
      return false;
    });
    return () => {
      setProjectPermissionChecker(() => true);
    };
  }, [permissions.view, permissions.create, permissions.edit, permissions.delete]);

  useEffect(() => {
    if (!isActive || permissions.view !== true) return undefined;
    let cancelled = false;
    if (import.meta.env.DEV) {
      console.debug('[Projects] load start', { userId: currentUser?.id ?? currentUser?.email ?? 'local' });
    }
    loadData({ cancelled: () => cancelled });
    return () => {
      cancelled = true;
    };
  }, [isActive, permissions.view, currentUser?.id, currentUser?.email]);

  useEffect(() => {
    if (!isActive) return undefined;
    const syncLayoutToBounds = () => {
      const workspaceWidth = projectsWorkspaceRef.current?.getBoundingClientRect().width;
      if (!Number.isFinite(workspaceWidth) || workspaceWidth <= 0) return;
      const currentWidth = detailsWidthRef.current;
      const nextWidth = clampProjectDetailsWidth(currentWidth, workspaceWidth, leftCollapsed, { reserveCenterPanel: !isTasksOnlyView });
      if (Math.round(nextWidth) !== Math.round(currentWidth)) {
        detailsWidthRef.current = nextWidth;
        setDetailsWidth(nextWidth);
      }
      const storedWidth = Number(localStorage.getItem(PROJECT_DETAILS_WIDTH_KEY));
      if (!Number.isFinite(storedWidth) || Math.round(storedWidth) !== Math.round(nextWidth)) {
        localStorage.setItem(PROJECT_DETAILS_WIDTH_KEY, String(Math.round(nextWidth)));
      }
      const rightWidth = detailsOpen ? (detailsCollapsed ? 52 : nextWidth) : 0;
      setColumnsSplit((current) => {
        const next = clampProjectColumnsSplit(current, workspaceWidth, rightWidth);
        if (Math.abs(next - current) > 0.0001) {
          localStorage.setItem(PROJECTS_COLUMNS_SPLIT_KEY, String(Number(next.toFixed(4))));
        }
        return next;
      });
    };
    syncLayoutToBounds();
    const workspace = projectsWorkspaceRef.current;
    const observer = workspace && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncLayoutToBounds) : null;
    if (workspace && observer) observer.observe(workspace);
    window.addEventListener('resize', syncLayoutToBounds);
    window.visualViewport?.addEventListener('resize', syncLayoutToBounds);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncLayoutToBounds);
      window.visualViewport?.removeEventListener('resize', syncLayoutToBounds);
    };
  }, [detailsCollapsed, detailsOpen, isActive, leftCollapsed, isTasksOnlyView]);

  useEffect(() => {
    localStorage.setItem(PROJECT_DETAILS_COLLAPSED_KEY, String(detailsCollapsed));
    localStorage.setItem(PROJECTS_LEFT_COLLAPSED_KEY, String(leftCollapsed));
    localStorage.setItem(PROJECTS_COLUMNS_SPLIT_KEY, String(Number(columnsSplit.toFixed(4))));
  }, [columnsSplit, detailsCollapsed, leftCollapsed]);

  useEffect(() => {
    workspaceRestoreStartedRef.current = false;
    pendingMiddleTaskIdRef.current = null;
    setProjectsDataReady(false);
    setWorkspaceRestoreDone(false);
    setRestoreExpandedSectionId(null);
  }, [currentUserId]);

  useEffect(() => {
    if (!['projects', 'organizer'].includes(dashboardIntent?.type)) return;
    if (dashboardIntent.projectId) setPendingOpenProjectId(dashboardIntent.projectId);
    // Zadanie w projekcie (projectId + taskId): otwórz projekt, a w nim to zadanie.
    if (dashboardIntent.projectId && dashboardIntent.taskId) {
      pendingMiddleTaskIdRef.current = { taskId: String(dashboardIntent.taskId), projectId: String(dashboardIntent.projectId), openDetails: true, fromIntent: true };
      setProjectTaskOpenNonce((value) => value + 1);
    } else if (dashboardIntent.taskId) setPendingOpenSimpleTaskId(dashboardIntent.taskId);
    if (dashboardIntent.filter === 'tasks') setFilters((current) => ({ ...current, type: 'task' }));
    if (dashboardIntent.filter === 'overdue') setFilters((current) => ({ ...current, type: 'overdue' }));
    if (dashboardIntent.action === 'create-task') openNewSimpleTask(dashboardIntent.dueDate ? { due_date: dashboardIntent.dueDate } : null);
    onConsumeDashboardIntent?.();
    setWorkspaceRestoreDone(true);
  }, [dashboardIntent, onConsumeDashboardIntent]);

  // Gdy projektu/zadania nie ma na liście: raz odśwież, a jeśli nadal go nie ma — krótki komunikat.
  const pendingProjectReloadRef = useRef(null);
  useEffect(() => {
    if (!pendingOpenProjectId || loading || !projectsDataReady) return;
    const project = rows.find((r) => String(r.id ?? r.localId) === String(pendingOpenProjectId));
    if (!project) {
      if (pendingProjectReloadRef.current !== pendingOpenProjectId) {
        pendingProjectReloadRef.current = pendingOpenProjectId;
        loadData();
        return;
      }
      pendingProjectReloadRef.current = null;
      if (pendingMiddleTaskIdRef.current?.fromIntent) pendingMiddleTaskIdRef.current = null;
      setPendingOpenProjectId(null);
      showMessage(MISSING_ITEM_MESSAGE);
      return;
    }
    pendingProjectReloadRef.current = null;
    if (project) {
      setSelectedProjectKey(`project:${project.id ?? project.localId}`);
      setStackOpen(true);
      setSelectedDetailsWork(null);
      setSelectedProjectTask(null);
      setHighlightedProjectTask(null);
      setDetailsOpen(false);
      setDetailsCollapsed(false);
    }
    setPendingOpenProjectId(null);
  }, [pendingOpenProjectId, rows, loading, projectsDataReady]);

  const pendingSimpleTaskReloadRef = useRef(null);
  useEffect(() => {
    if (!pendingOpenSimpleTaskId || loading || !projectsDataReady) return;
    const task = organizerRows.find((r) => String(r.id ?? r.localId) === String(pendingOpenSimpleTaskId));
    if (!task) {
      if (pendingSimpleTaskReloadRef.current !== pendingOpenSimpleTaskId) {
        pendingSimpleTaskReloadRef.current = pendingOpenSimpleTaskId;
        loadData();
        return;
      }
      pendingSimpleTaskReloadRef.current = null;
      setPendingOpenSimpleTaskId(null);
      showMessage(MISSING_ITEM_MESSAGE);
      return;
    }
    pendingSimpleTaskReloadRef.current = null;
    if (task) {
      const taskRow = mapTaskRow(task);
      setSelectedProjectKey(`task:${task.id ?? task.localId}`);
      setStackOpen(true);
      setSelectedDetailsWork(taskRow);
      setFilters((current) => ({ ...current, type: 'task' }));
      setSelectedProjectTask(null);
      setHighlightedProjectTask(null);
      setDetailsOpen(true);
      setDetailsCollapsed(false);
    }
    setPendingOpenSimpleTaskId(null);
  }, [pendingOpenSimpleTaskId, organizerRows, loading, projectsDataReady]);

  const orderedProjectRows = [...rows].sort((a, b) => {
    const aOrder = a?.sort_order !== null && a?.sort_order !== undefined && Number.isFinite(Number(a.sort_order)) ? Number(a.sort_order) : Number.MAX_SAFE_INTEGER;
    const bOrder = b?.sort_order !== null && b?.sort_order !== undefined && Number.isFinite(Number(b.sort_order)) ? Number(b.sort_order) : Number.MAX_SAFE_INTEGER;
    if (aOrder !== bOrder) return aOrder - bOrder;
    return (new Date(b?.created_at ?? 0).getTime() || 0) - (new Date(a?.created_at ?? 0).getTime() || 0);
  });
  const orderedOrganizerRows = [...organizerRows].sort((a, b) => {
    const aOrder = a?.sort_order !== null && a?.sort_order !== undefined && Number.isFinite(Number(a.sort_order)) ? Number(a.sort_order) : Number.MAX_SAFE_INTEGER;
    const bOrder = b?.sort_order !== null && b?.sort_order !== undefined && Number.isFinite(Number(b.sort_order)) ? Number(b.sort_order) : Number.MAX_SAFE_INTEGER;
    if (aOrder !== bOrder) return aOrder - bOrder;
    return (new Date(b?.created_at ?? 0).getTime() || 0) - (new Date(a?.created_at ?? 0).getTime() || 0);
  });
  const activeRows = orderedProjectRows.filter((r) => !r.archived && !isCompletedStatus(r.status));
  const historyProjectRows = orderedProjectRows.filter((r) => r.archived || isCompletedStatus(r.status));
  const activeOrganizerRows = orderedOrganizerRows.filter((t) => !t.archived && !isCompletedStatus(t.status));
  const historyOrganizerRows = orderedOrganizerRows.filter((t) => t.archived || isCompletedStatus(t.status));
  const activeRowsSignature = useMemo(
    () => activeRows.map((row) => String(row.id ?? row.localId)).join('\u0001'),
    [rows]
  );
  const activeOrganizerRowsSignature = useMemo(
    () => activeOrganizerRows.map((row) => String(row.id ?? row.localId)).join('\u0001'),
    [organizerRows]
  );

  const saveProject = async (form) => {
    if (!requireProjectPermission(form.id || form.localId ? canEditProjects : canCreateProjects, form.id || form.localId ? 'projects.edit' : 'projects.create')) return;
    if (!String(form.name ?? '').trim()) { setNotice('Nazwa projektu jest wymagana'); return; }
    const projectId = form.id ?? form.localId;
    const isTerminal = projectId && isCompletedStatus(form.status);
    const sourceProject = editingProject ?? rows.find((row) => String(row.id ?? row.localId) === String(projectId));
    const wasArchived = sourceProject?.archived;

    const doSave = async (finalForm) => {
      const savedSortOrders = rows
        .map((row) => row?.sort_order)
        .filter((value) => value !== null && value !== undefined && Number.isFinite(Number(value)))
        .map(Number);
      const payload = projectId ? finalForm : {
        ...finalForm,
        sort_order: savedSortOrders.length ? Math.min(...savedSortOrders) - 100 : 100
      };
      const result = projectId ? await updateProject(projectId, payload) : await createProject(payload);
      if (result.error) { setNotice(humanizeError(result.error, 'Błąd zapisu projektu')); return; }
      setEditorOpen(false);
      setEditingProject(null);
      await loadData();
    };

    if (isTerminal && !wasArchived) {
      setConfirmDialog({
        title: 'Archiwizacja projektu',
        message: 'Przenieść projekt do historii?',
        confirmLabel: 'Przenieś do historii',
        cancelLabel: 'Anuluj',
        variant: 'secondary',
        onConfirm: async () => {
          setConfirmDialog(null);
          await doSave({ ...form, archived: true, completed_at: form.completed_at || new Date().toISOString() });
        }
      });
      return;
    }
    await doSave(form);
  };

  const saveProjectFromInspector = async (form) => {
    if (!requireProjectPermission(canEditProjects, 'projects.edit')) return { data: null, error: new Error('Brak uprawnienia projects.edit.') };
    if (!String(form.name ?? '').trim()) {
      const error = new Error('Nazwa projektu jest wymagana.');
      setNotice(error.message);
      return { data: null, error };
    }
    const projectId = form.id ?? form.localId;
    if (!projectId) return { data: null, error: new Error('ID projektu jest wymagane.') };
    const payload = {
      ...form,
      project_number: String(form.project_number ?? '').trim() || generateNextProjectNumber(rows, documentSettings),
      client_id: form.client_id || null
    };
    const result = await updateProject(projectId, payload);
    if (result.error) {
      setNotice(humanizeError(result.error, 'Błąd zapisu projektu'));
      return result;
    }
    const updatedProject = { ...payload, ...(result.data ?? {}) };
    projectAutosaveCacheRef.current.set(String(projectId), updatedProject);
    const sourceProject = rows.find((row) => String(row.id ?? row.localId) === String(projectId));
    const shouldSyncProjectList = PROJECT_LIST_SYNC_FIELDS.some((field) => String(sourceProject?.[field] ?? '') !== String(updatedProject?.[field] ?? ''));
    if (shouldSyncProjectList) {
      setRows((current) => current.map((row) => String(row.id ?? row.localId) === String(projectId) ? { ...row, ...updatedProject } : row));
    }
    setSelectedDetailsWork((current) => {
      if (current?._workType !== 'project') return current;
      if (String(current.id ?? current.localId) !== String(projectId)) return current;
      return mapProjectRow({ ...current._source, ...updatedProject });
    });
    return { ...result, data: updatedProject };
  };

  const handleDelete = async (project) => {
    if (!requireProjectPermission(canDeleteProjects, 'projects.delete')) return;
    setConfirmDialog({
      title: 'Usuń projekt',
      message: `Usunąć projekt "${project.name}"?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        const result = await deleteProject(project.id ?? project.localId, project);
        if (result.error) { setNotice(humanizeError(result.error, 'Błąd usuwania projektu')); return; }
        await loadData();
      }
    });
  };

  const handleRestore = async (project) => {
    if (!project) return;
    if (!requireProjectPermission(canEditProjects, 'projects.edit')) return;
    await updateProject(project.id ?? project.localId, { ...project, archived: false, status: WORK_STATUSES[0], completed_at: null });
    await loadData();
  };

  const setProjectStatus = async (project, nextStatus) => {
    if (!project || nextStatus === project.status) return;
    if (!requireProjectPermission(canEditProjects, 'projects.edit')) return;
    const projectId = project.id ?? project.localId;
    const isTerminal = isCompletedStatus(nextStatus);
    const doUpdate = async (payload) => {
      const result = await updateProject(projectId, payload);
      if (result.error) { setNotice(humanizeError(result.error, 'Błąd zmiany statusu projektu')); return; }
      setRows((current) => current.map((row) => String(row.id ?? row.localId) === String(projectId) ? { ...row, ...payload, ...(result.data ?? {}) } : row));
    };
    if (isTerminal && !project.archived) {
      setConfirmDialog({
        title: 'Archiwizacja projektu',
        message: 'Przenieść projekt do historii?',
        confirmLabel: 'Przenieś do historii',
        cancelLabel: 'Anuluj',
        variant: 'secondary',
        onConfirm: async () => {
          setConfirmDialog(null);
          await doUpdate({ ...project, status: nextStatus, archived: true, completed_at: project.completed_at || new Date().toISOString() });
        }
      });
      return;
    }
    await doUpdate({ ...project, status: nextStatus, archived: isTerminal ? true : project.archived, completed_at: isTerminal ? (project.completed_at || new Date().toISOString()) : project.completed_at });
  };

  const setProjectPriority = async (project, nextPriority) => {
    if (!project || nextPriority === project.priority) return;
    if (!requireProjectPermission(canEditProjects, 'projects.edit')) return;
    const projectId = project.id ?? project.localId;
    const result = await updateProject(projectId, { ...project, priority: nextPriority });
    if (result.error) { setNotice(humanizeError(result.error, 'Błąd zmiany priorytetu projektu')); return; }
    setRows((current) => current.map((row) => String(row.id ?? row.localId) === String(projectId) ? { ...row, priority: nextPriority, ...(result.data ?? {}) } : row));
  };

  const setProjectAccentColor = async (project, nextColor) => {
    if (!project || !requireProjectPermission(canEditProjects, 'projects.edit')) return;
    const projectId = project.id ?? project.localId;
    const accentColor = normalizeAccentColor(nextColor);
    const previousColor = normalizeAccentColor(project.accent_color);
    const cachedProject = projectAutosaveCacheRef.current.get(String(projectId));
    if (cachedProject) projectAutosaveCacheRef.current.set(String(projectId), { ...cachedProject, accent_color: accentColor });
    setRows((current) => current.map((row) => String(row.id ?? row.localId) === String(projectId) ? { ...row, accent_color: accentColor } : row));
    const result = await updateProject(projectId, { ...project, accent_color: accentColor });
    if (result.error) {
      if (cachedProject) projectAutosaveCacheRef.current.set(String(projectId), { ...cachedProject, accent_color: previousColor });
      setRows((current) => current.map((row) => String(row.id ?? row.localId) === String(projectId) ? { ...row, accent_color: previousColor } : row));
      setNotice(humanizeError(result.error, 'Błąd zmiany koloru projektu'));
      return;
    }
    setRows((current) => current.map((row) => String(row.id ?? row.localId) === String(projectId) ? { ...row, ...(result.data ?? {}), accent_color: accentColor } : row));
  };

  const saveSimpleTask = async (task) => {
    if (!requireProjectPermission(task.id || task.localId ? canEditProjects : canCreateProjects, task.id || task.localId ? 'projects.edit' : 'projects.create')) return;
    if (!String(task.title ?? '').trim()) { showMessage('Tytuł zadania jest wymagany.'); return; }
    const completed = isCompletedStatus(task.status);
    const existingOrders = organizerRows
      .map((row) => row?.sort_order)
      .filter((value) => value !== null && value !== undefined && Number.isFinite(Number(value)))
      .map(Number);
    const payload = {
      ...task,
      archived: completed,
      completed_date: completed ? (task.completed_date || getLocalIsoDate()) : null,
      ...(!(task.id || task.localId) ? { sort_order: existingOrders.length ? Math.min(...existingOrders) - 100 : 100 } : {})
    };
    const result = task.id || task.localId
      ? await updateOrganizerTask(task.id ?? task.localId, payload)
      : await createOrganizerTask(payload);
    if (result.error) { setNotice(humanizeError(result.error, 'Błąd zapisu zadania')); return; }
    setTaskEditorOpen(false);
    setEditingSimpleTask(null);
    await loadData();
  };

  const saveSimpleTaskFromInspector = async (taskForm) => {
    if (!requireProjectPermission(canEditProjects, 'projects.edit')) return { data: null, error: new Error('Brak uprawnienia projects.edit.') };
    const taskId = taskForm.id ?? taskForm.localId;
    if (!taskId) return { data: null, error: new Error('ID zadania jest wymagane.') };
    if (!String(taskForm.title ?? '').trim()) return { data: null, error: new Error('Tytuł zadania jest wymagany.') };
    const completed = isCompletedStatus(taskForm.status);
    const payload = {
      ...taskForm,
      archived: completed,
      completed_date: completed ? (taskForm.completed_date || getLocalIsoDate()) : null
    };
    const result = await updateOrganizerTask(taskId, payload);
    if (result.error) {
      setNotice(humanizeError(result.error, 'Błąd zapisu zadania'));
      return result;
    }
    const updatedTask = { ...payload, ...(result.data ?? {}) };
    setOrganizerRows((current) => current.map((row) => (
      String(row.id ?? row.localId) === String(taskId) ? { ...row, ...updatedTask } : row
    )));
    setSelectedDetailsWork((current) => {
      if (current?._workType !== 'task') return current;
      if (String(current.id ?? current.localId) !== String(taskId)) return current;
      return mapTaskRow({ ...current._source, ...updatedTask });
    });
    setNotice('');
    return { ...result, data: updatedTask };
  };

  const setSimpleTaskStatus = async (task, nextStatus) => {
    if (!task || nextStatus === task.status) return;
    if (!requireProjectPermission(canEditProjects, 'projects.edit')) return;
    const done = isCompletedStatus(nextStatus);
    const payload = {
      ...task,
      status: nextStatus,
      archived: done,
      completed_date: done ? (task.completed_date || getLocalIsoDate()) : null
    };
    const result = await updateOrganizerTask(task.id ?? task.localId, payload);
    if (result.error) { setNotice(humanizeError(result.error, 'Błąd zmiany statusu zadania')); return; }
    setOrganizerRows((current) => current.map((row) => String(row.id ?? row.localId) === String(task.id ?? task.localId) ? { ...row, ...payload, ...(result.data ?? {}) } : row));
  };

  const setSimpleTaskPriority = async (task, nextPriority) => {
    if (!task || nextPriority === task.priority) return;
    if (!requireProjectPermission(canEditProjects, 'projects.edit')) return;
    const result = await updateOrganizerTask(task.id ?? task.localId, { ...task, priority: nextPriority });
    if (result.error) { setNotice(humanizeError(result.error, 'Błąd zmiany priorytetu zadania')); return; }
    setOrganizerRows((current) => current.map((row) => String(row.id ?? row.localId) === String(task.id ?? task.localId) ? { ...row, priority: nextPriority, ...(result.data ?? {}) } : row));
  };

  const restoreWorkItem = async (row) => {
    if (!row || !requireProjectPermission(canEditProjects, 'projects.edit')) return;
    if (row._workType === 'task') {
      const task = row._source ?? row._task ?? row;
      const result = await updateOrganizerTask(task.id ?? task.localId, {
        ...task,
        archived: false,
        status: WORK_STATUSES[0],
        completed_date: null
      });
      if (result.error) {
        setNotice(humanizeError(result.error, 'Nie udało się przywrócić zadania'));
        return;
      }
      await loadData();
      return;
    }
    await handleRestore(row._source ?? row._project ?? row);
  };

  const saveProjectTaskFromInspector = async (taskForm) => {
    if (!requireProjectPermission(canEditProjects, 'projects.edit')) return { data: null, error: new Error('Brak uprawnienia projects.edit.') };
    const taskId = taskForm.id ?? taskForm.localId;
    if (!taskId) return { data: null, error: new Error('ID zadania jest wymagane.') };
    if (!String(taskForm.title ?? '').trim()) {
      const error = new Error('Tytuł zadania jest wymagany.');
      setNotice(error.message);
      return { data: null, error };
    }
    const completed = isCompletedStatus(taskForm.status);
    const payload = completed
      ? { ...taskForm, archived: false, completed_at: taskForm.completed_at || new Date().toISOString() }
      : { ...taskForm, archived: false, completed_at: null };
    const result = await updateProjectTask(taskId, payload);
    if (result.error) {
      setNotice(humanizeError(result.error, 'Błąd zapisu zadania'));
      return result;
    }
    const updatedTask = result.data ?? payload;
    projectTaskAutosaveCacheRef.current.set(String(taskId), updatedTask);
    const sourceTask = selectedProjectTask ?? highlightedProjectTask;
    const shouldSyncProjectPanelTask = PROJECT_TASK_PANEL_SYNC_FIELDS.some((field) => String(sourceTask?.[field] ?? '') !== String(updatedTask?.[field] ?? ''));
    setSelectedProjectTask(updatedTask);
    if (shouldSyncProjectPanelTask) setHighlightedProjectTask(updatedTask);
    return { ...result, data: updatedTask };
  };

  const deleteProjectTaskFromInspector = async (task) => {
    if (!task) return;
    if (!requireProjectPermission(canDeleteProjects, 'projects.delete')) return;
    setConfirmDialog({
      title: 'Usuń zadanie',
      message: `Usunąć zadanie "${task.title}"?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        const result = await deleteProjectTask(task.id ?? task.localId, task);
        if (result.error) { setNotice(humanizeError(result.error, 'Błąd usuwania zadania')); return; }
        setSelectedProjectTask(null);
        setHighlightedProjectTask(null);
        setProjectPanelRefreshKey((value) => value + 1);
        await loadData();
      }
    });
  };

  const deleteSimpleTask = async (task) => {
    if (!requireProjectPermission(canDeleteProjects, 'projects.delete')) return;
    setConfirmDialog({
      title: 'Usuń zadanie',
      message: `Usunąć zadanie "${task.title}"?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        const result = await deleteOrganizerTask(task.id ?? task.localId, task);
        if (result.error) { setNotice(humanizeError(result.error, 'Błąd usuwania zadania')); return; }
        await loadData();
      }
    });
  };

  const openNewProject = () => {
    if (!requireProjectPermission(canCreateProjects, 'projects.create')) return;
    setEditingProject(null);
    setEditorOpen(true);
  };
  const editProject = (project) => {
    if (!project || !requireProjectPermission(canEditProjects, 'projects.edit')) return;
    setEditingProject(project);
    setEditorOpen(true);
  };
  const openNewSimpleTask = (preset = null) => {
    if (!requireProjectPermission(canCreateProjects, 'projects.create')) return;
    setEditingSimpleTask(preset);
    setTaskEditorOpen(true);
  };
  const openSimpleTask = (task) => {
    if (!requireProjectPermission(canEditProjects, 'projects.edit')) return;
    setEditingSimpleTask(task);
    setTaskEditorOpen(true);
  };

  const assigneeColumn = assigneeSupported ? [{
    key: 'assignee_name',
    label: 'Osoba',
    width: 160,
    renderCell: (row) => <UserAvatar member={findMember(teamMembers, row._workType === 'project' ? row.owner_id : row.assignee_id)} showName emptyLabel="—" />
  }] : [];
  const isNormalPriority = (value) => !value || String(value).trim().toLowerCase() === 'normalny';
  const activeColumns = [
    {
      key: 'displayTitle',
      label: 'Nazwa',
      mobile: 'title',
      renderCell: (row) => row._workType === 'project'
        ? <div className="work-list-item-title">
          <span className="work-project-icon" title="Projekt" aria-label="Projekt"><FolderKanban size={18} /></span>
          <span className="service-device-cell"><ProjectTableTitle project={row._source} title={row.displayTitle} titleClassName="work-title-project" />{row.client_name && <small>{row.client_name}</small>}</span>
        </div>
        : <div className="work-list-item-title">
          {canEditProjects && row._workType === 'task' && <TaskDoneToggle done={isCompletedStatus(row._source?.status)} onToggle={() => setSimpleTaskStatus(row._source, isCompletedStatus(row._source?.status) ? WORK_STATUSES[0] : WORK_DONE_STATUS)} />}
          <span className="service-device-cell"><span className={row._source?.archived || isCompletedStatus(row._source?.status) ? 'work-title-done' : ''}>{row.displayTitle}</span>{row.client_name && <small>{row.client_name}</small>}</span>
        </div>
    },
    ...assigneeColumn,
    { key: 'status', label: 'Status', width: 136, mobile: 'badge', renderCell: (row) => canEditProjects && row._workType !== 'projectTask' ? <ServiceStatusCell value={row.status} statuses={WORK_STATUSES} onStatusChange={(status) => row._workType === 'project' ? setProjectStatus(row._source, status) : setSimpleTaskStatus(row._source, status)} /> : <StatusPill value={row.status} /> },
    // Na telefonie (karta) ta kolumna podaje linię opisu: typ i klient.
    { key: 'priority', label: 'Priorytet', width: 100, mobile: 'sub', mobileValue: (row) => [row.type_label, row.client_name].filter(Boolean).join(' · '), renderCell: (row) => isNormalPriority(row.priority) ? null : <StatusPill value={row.priority} /> },
    { key: 'due_display', label: 'Termin', width: 116, mobile: 'meta', mobileValue: (row) => row._overdueDays > 0 ? `${row._overdueDays} ${row._overdueDays === 1 ? 'dzień' : 'dni'} po terminie` : (row.due_display && row.due_display !== '—' ? `termin ${row.due_display}` : null), renderCell: (row) => row._overdueDays > 0 ? <span className="rental-overdue-date">{row.due_display}<small>{row._overdueDays} {row._overdueDays === 1 ? 'dzień' : 'dni'} po terminie</small></span> : row.due_display },
  ];

  const historyColumns = [
    {
      key: 'displayTitle',
      label: 'Nazwa',
      mobile: 'title',
      renderCell: (row) => row._workType === 'task'
        ? <div className="work-list-item-title">
          {canEditProjects && <TaskDoneToggle done={isCompletedStatus(row.status)} onToggle={() => setSimpleTaskStatus(row._source ?? row, isCompletedStatus(row.status) ? WORK_STATUSES[0] : WORK_DONE_STATUS)} />}
          <span className={isCompletedStatus(row.status) ? 'work-title-done' : ''}>{row.displayTitle}</span>
        </div>
        : <div className="work-list-item-title">
          <span className="work-project-icon" title="Projekt" aria-label="Projekt"><FolderKanban size={18} /></span>
          <ProjectTableTitle project={row._project ?? row} title={row.displayTitle} titleClassName={isCompletedStatus(row.status) ? 'work-title-project work-title-done' : 'work-title-project'} />
        </div>
    },
    { key: 'status', label: 'Status', width: 136, mobile: 'badge', renderCell: (row) => canEditProjects ? <ServiceStatusCell value={row.status} statuses={WORK_STATUSES} onStatusChange={(status) => row._workType === 'task' ? setSimpleTaskStatus(row._source ?? row, status) : setProjectStatus(row._project ?? row, status)} /> : <StatusPill value={row.status} /> },
    { key: 'due_display', label: 'Termin', width: 104, mobile: 'meta' },
    { key: 'completed_display', label: 'Zakończono', width: 104 }
  ];

  const mapProjectRow = (r) => ({
    ...r,
    _project: r,
    _source: r,
    _workType: 'project',
    itemType: 'project',
    work_key: `project:${r.id ?? r.localId}`,
    type_label: 'Projekt',
    displayTitle: String(r.name ?? '').trim() || 'Projekt bez nazwy',
    title: String(r.name ?? '').trim() || 'Projekt bez nazwy',
    client_name: r.clients?.name ?? '',
    due_display: r.due_date ? formatDashboardDate(r.due_date) : '—',
    _overdueDays: overdueDaysFor(r.due_date, r.status),
    created_display: r.created_at ? formatDashboardDate(r.created_at) : '—',
    completed_display: r.completed_at ? formatDashboardDate(r.completed_at) : '—'
  });

  const mapTaskRow = (task) => ({
    ...task,
    _task: task,
    _source: task,
    _workType: 'task',
    itemType: 'task',
    work_key: `task:${task.id ?? task.localId}`,
    type_label: 'Zadanie',
    displayTitle: String(task.title ?? '').trim() || 'Zadanie bez tytułu',
    title: String(task.title ?? '').trim() || 'Zadanie bez tytułu',
    project_number: '—',
    client_name: task.linked_label || task.category || '',
    due_display: task.due_date ? formatDashboardDate(task.due_date) : '—',
    _overdueDays: overdueDaysFor(task.due_date, task.status),
    created_display: task.created_at ? formatDashboardDate(task.created_at) : '—',
    completed_display: task.completed_date ? formatDashboardDate(task.completed_date) : '—'
  });

  const projectNameById = new Map(rows.map((project) => [String(project.id ?? project.localId), String(project.name ?? '').trim() || 'Projekt']));
  const mapProjectTaskRow = (task) => ({
    ...task,
    _source: task,
    _workType: 'projectTask',
    itemType: 'projectTask',
    work_key: `ptask:${task.id ?? task.localId}`,
    type_label: 'Zadanie w projekcie',
    displayTitle: String(task.title ?? '').trim() || 'Zadanie bez tytułu',
    title: String(task.title ?? '').trim() || 'Zadanie bez tytułu',
    client_name: projectNameById.get(String(task.project_id)) ?? 'Projekt',
    due_display: task.due_date ? formatDashboardDate(task.due_date) : '—',
    _overdueDays: overdueDaysFor(task.due_date, task.status),
    created_display: task.created_at ? formatDashboardDate(task.created_at) : '—',
    completed_display: task.completed_at ? formatDashboardDate(task.completed_at) : '—'
  });
  const isMine = (row) => Boolean(currentUserId) && String((row._workType === 'project' ? row.owner_id : row.assignee_id) ?? '') === String(currentUserId);
  const workRows = [...activeRows.map(mapProjectRow), ...activeOrganizerRows.map(mapTaskRow)];
  const myRows = [
    ...activeOrganizerRows.map(mapTaskRow).filter(isMine),
    ...myProjectTasks.filter((task) => !isCompletedStatus(task.status)).map(mapProjectTaskRow)
  ];
  const filterWorkRows = (source, viewKey = workView) => source.filter((row) => {
    const q = (filters.search ?? '').toLowerCase().trim();
    if ((viewKey === 'task' || viewKey === 'project') && row._workType !== viewKey) return false;
    if (viewKey === 'overdue' && !(row._overdueDays > 0)) return false;
    if (filters.status && normalizeWorkStatus(row.status) !== filters.status) return false;
    if (filters.priority && normalizeWorkPriority(row.priority) !== filters.priority) return false;
    if (q && !`${row.displayTitle} ${row.project_number ?? ''} ${row.client_name ?? ''} ${row.description ?? ''} ${row.status ?? ''} ${row.priority ?? ''}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const historyTableRows = [...historyProjectRows.map(mapProjectRow), ...historyOrganizerRows.map(mapTaskRow)];
  const activeTableRows = workView === 'done' ? filterWorkRows(historyTableRows) : workView === 'mine' ? filterWorkRows(myRows, 'all') : filterWorkRows(workRows);
  const workViewCounts = {
    mine: myRows.length,
    all: workRows.length,
    task: workRows.filter((row) => row._workType === 'task').length,
    project: workRows.filter((row) => row._workType === 'project').length,
    overdue: workRows.filter((row) => row._overdueDays > 0).length,
    done: historyTableRows.length
  };
  const workViewTabs = [
    ...(assigneeSupported && currentUserId ? [['mine', 'Moje zadania']] : []),
    ['all', 'Wszystko'], ['task', 'Zadania'], ['project', 'Projekty'], ['overdue', 'Po terminie'], ['done', 'Zakończone']
  ];
  const activeTableRowsSignature = activeTableRows.map((row) => row.work_key).join('\u0001');
  const projectOrderFiltersActive = Boolean(String(filters.search ?? '').trim() || filters.status || filters.priority);

  const handleReorderProjects = async (orderedTableRows) => {
    const orderedProjects = orderedTableRows
      .filter((row) => row._workType === 'project')
      .map((row) => row._source ?? row._project ?? row);
    const previousRows = rows;
    const orderById = new Map(orderedProjects.map((project, index) => [String(project.id ?? project.localId), (index + 1) * 100]));
    const previousCachedOrders = new Map();
    orderById.forEach((sortOrder, projectId) => {
      const cached = projectAutosaveCacheRef.current.get(projectId);
      if (!cached) return;
      previousCachedOrders.set(projectId, cached.sort_order);
      projectAutosaveCacheRef.current.set(projectId, { ...cached, sort_order: sortOrder });
    });
    setRows((current) => current.map((project) => {
      const sortOrder = orderById.get(String(project.id ?? project.localId));
      return sortOrder == null ? project : { ...project, sort_order: sortOrder };
    }));
    const result = await reorderProjects(orderedProjects);
    if (result.error) {
      previousCachedOrders.forEach((sortOrder, projectId) => {
        const cached = projectAutosaveCacheRef.current.get(projectId);
        if (!cached) return;
        const restored = { ...cached };
        if (sortOrder === undefined) delete restored.sort_order;
        else restored.sort_order = sortOrder;
        projectAutosaveCacheRef.current.set(projectId, restored);
      });
      setRows(previousRows);
      setNotice(`Nie udało się zapisać kolejności projektów: ${humanizeError(result.error)}`);
      return;
    }
    setNotice('');
  };

  const handleReorderOrganizerTasks = async (orderedTableRows) => {
    const orderedTasks = orderedTableRows
      .filter((row) => row._workType === 'task')
      .map((row) => row._source ?? row._task ?? row);
    const previousRows = organizerRows;
    const orderById = new Map(orderedTasks.map((task, index) => [String(task.id ?? task.localId), (index + 1) * 100]));
    setOrganizerRows((current) => current.map((task) => {
      const sortOrder = orderById.get(String(task.id ?? task.localId));
      return sortOrder == null ? task : { ...task, sort_order: sortOrder };
    }));
    const result = await reorderOrganizerTasks(orderedTasks);
    if (result.error) {
      setOrganizerRows(previousRows);
      setNotice(`Nie udało się zapisać kolejności zadań: ${humanizeError(result.error)}`);
      return;
    }
    setNotice('');
  };

  const applyOpenProjectTaskState = (task, projectId = null) => {
    const mergedTask = mergeSavedProjectTaskDraft({
      ...task,
      project_id: task?.project_id ?? projectId ?? null
    });
    setHighlightedProjectTask(mergedTask);
    setSelectedProjectTask(mergedTask);
    setDetailsOpen(true);
    setDetailsCollapsed(false);
    const sectionId = mergedTask.section_id;
    if (sectionId) setRestoreExpandedSectionId(String(sectionId));
  };

  useEffect(() => {
    if (workspaceRestoreDone || loading || !projectsDataReady || workspaceRestoreStartedRef.current) return;
    if (pendingOpenProjectId || pendingOpenSimpleTaskId) return;

    let cancelled = false;
    const finishRestore = () => {
      if (!cancelled) setWorkspaceRestoreDone(true);
    };

    if (!currentUserId) {
      finishRestore();
      return undefined;
    }
    if (!activeRowsSignature && !activeOrganizerRowsSignature) {
      finishRestore();
      return undefined;
    }

    workspaceRestoreStartedRef.current = true;

    const runRestore = async () => {
      const saved = readProjectsLastWorkspace(currentUserId);
      if (!saved) {
        finishRestore();
        return;
      }

      const resolved = resolveProjectsLastWorkspace(saved, {
        projects: activeRows,
        organizerTasks: activeOrganizerRows
      });

      if (!resolved.valid) {
        if (resolved.stale) clearProjectsLastWorkspace(currentUserId);
        finishRestore();
        return;
      }

      if (cancelled) return;

      setFilters((current) => ({ ...current, type: resolved.filterType ?? current.type ?? 'all' }));
      setLeftCollapsed(resolved.leftCollapsed === true);
      setHistoryCollapsed(resolved.historyCollapsed !== false);
      const restoreSimpleTaskDetails = resolved.projectKey?.startsWith('task:') && resolved.detailsOpen;
      const restoreProjectTaskDetails = resolved.projectKey?.startsWith('project:')
        && resolved.taskDetailsOpen
        && resolved.rightPanelMode === 'task';
      const restoreRightPanel = Boolean(restoreSimpleTaskDetails || restoreProjectTaskDetails);
      setDetailsOpen(restoreRightPanel);
      setDetailsCollapsed(restoreRightPanel && resolved.detailsCollapsed === true);
      if (resolved.columnsSplit != null) {
        const workspaceWidth = projectsWorkspaceRef.current?.getBoundingClientRect().width;
        const restoredRightWidth = restoreRightPanel && !resolved.detailsCollapsed ? detailsWidthRef.current : 0;
        const restoredSplit = clampProjectColumnsSplit(resolved.columnsSplit, workspaceWidth, restoredRightWidth);
        setColumnsSplit(restoredSplit);
        localStorage.setItem(PROJECTS_COLUMNS_SPLIT_KEY, String(Number(restoredSplit.toFixed(4))));
      }

      setSelectedProjectKey(resolved.projectKey);

      if (resolved.projectKey?.startsWith('project:')) {
        setSelectedDetailsWork(null);

        const middleTaskId = resolved.selectedMiddleTaskId ?? resolved.selectedTaskId ?? resolved.taskId;
        const projectId = resolved.projectId || resolved.projectKey.slice(8);
        if (middleTaskId && projectId) {
          pendingMiddleTaskIdRef.current = {
            taskId: String(middleTaskId),
            openDetails: Boolean(restoreProjectTaskDetails)
          };
        }
      } else if (resolved.projectKey?.startsWith('task:')) {
        const task = activeOrganizerRows.find((row) => `task:${row.id ?? row.localId}` === resolved.projectKey);
        if (task) {
          setSelectedDetailsWork(mapTaskRow(task));
        }
        setSelectedProjectTask(null);
        setHighlightedProjectTask(null);
      }

      finishRestore();
    };

    runRestore();
    return () => { cancelled = true; };
  }, [
    activeOrganizerRows,
    activeOrganizerRowsSignature,
    activeRows,
    activeRowsSignature,
    currentUserId,
    loading,
    pendingOpenProjectId,
    pendingOpenSimpleTaskId,
    projectsDataReady,
    workspaceRestoreDone
  ]);

  useEffect(() => {
    if (!workspaceRestoreDone) return;
    setSelectedProjectKey((currentKey) => {
      if (!activeTableRows.length) {
        if (!currentKey) return null;
        if (currentKey.startsWith('project:')) {
          const projectId = currentKey.slice(8);
          if (activeRows.some((row) => String(row.id ?? row.localId) === projectId)) return currentKey;
        }
        if (currentKey.startsWith('task:')) {
          const taskId = currentKey.slice(5);
          if (activeOrganizerRows.some((row) => String(row.id ?? row.localId) === taskId)) return currentKey;
        }
        return null;
      }
      if (!currentKey) return activeTableRows[0].work_key;
      const matching = activeTableRows.find((row) => row.work_key === currentKey)
        ?? activeTableRows.find((row) => !String(currentKey).includes(':') && String(row.id ?? row.localId) === String(currentKey));
      if (matching) return matching.work_key;
      if (currentKey.startsWith('project:')) {
        const projectId = currentKey.slice(8);
        if (activeRows.some((row) => String(row.id ?? row.localId) === projectId)) return currentKey;
      }
      if (currentKey.startsWith('task:')) {
        const taskId = currentKey.slice(5);
        if (activeOrganizerRows.some((row) => String(row.id ?? row.localId) === taskId)) return currentKey;
      }
      return activeTableRows[0].work_key;
    });
  }, [activeOrganizerRows, activeRows, activeTableRowsSignature, workspaceRestoreDone]);

  const selectedWork = activeTableRows.find((row) => row.work_key === selectedProjectKey)
    ?? activeTableRows.find((row) => selectedProjectKey && String(row.id ?? row.localId) === String(selectedProjectKey))
    ?? null;
  const selectedProjectFromKey = useMemo(() => {
    if (!selectedProjectKey?.startsWith('project:')) return null;
    const projectId = selectedProjectKey.slice(8);
    return activeRows.find((row) => String(row.id ?? row.localId) === projectId) ?? null;
  }, [activeRows, selectedProjectKey]);
  const selectedProject = selectedProjectFromKey
    ?? (selectedWork?._workType === 'project' ? selectedWork._source : null);
  const selectedSimpleTask = selectedDetailsWork?._workType === 'task' ? selectedDetailsWork._source : null;

  useEffect(() => {
    if (!workspaceRestoreDone || !selectedProject) return;
    const pendingTask = pendingMiddleTaskIdRef.current;
    const middleTaskId = typeof pendingTask === 'object' ? pendingTask?.taskId : pendingTask;
    if (!middleTaskId) return;

    let cancelled = false;
    const projectId = selectedProject.id ?? selectedProject.localId;
    if (!projectId) return undefined;
    // Zadanie z powiadomienia: czekaj, aż otworzy się właściwy projekt.
    if (typeof pendingTask === 'object' && pendingTask?.projectId && String(pendingTask.projectId) !== String(projectId)) return undefined;
    fetchProjectTasks(projectId).then((result) => {
      if (cancelled) return;
      pendingMiddleTaskIdRef.current = null;
      const task = (result.data ?? []).find((row) => String(row.id ?? row.localId) === String(middleTaskId));
      if (!task && typeof pendingTask === 'object' && pendingTask?.fromIntent) showMessage(MISSING_ITEM_MESSAGE);
      if (task) {
        if (typeof pendingTask === 'object' && pendingTask.openDetails) {
          applyOpenProjectTaskState(task, projectId);
        } else {
          const mergedTask = mergeSavedProjectTaskDraft({ ...task, project_id: task.project_id ?? projectId });
          setHighlightedProjectTask(mergedTask);
          if (mergedTask.section_id) setRestoreExpandedSectionId(String(mergedTask.section_id));
        }
      }
    });
    return () => { cancelled = true; };
  }, [workspaceRestoreDone, selectedProject?.id, selectedProject?.localId, projectTaskOpenNonce]);

  useEffect(() => {
    if (!isSupabaseConfigured || permissions.view !== true) return undefined;
    let active = true;
    const userKey = String(currentUserId ?? 'local');

    const applyProjectListChange = (nextProject) => {
      const merged = mergeSavedProjectDraft(nextProject);
      setRows((current) => upsertRecordById(current, merged));
      setSelectedDetailsWork((current) => (
        current?._workType === 'project' && String(current.id ?? current.localId) === String(merged.id ?? merged.localId)
          ? mapProjectRow({ ...current._source, ...merged })
          : current
      ));
    };

    const removeProjectFromList = (removedProject) => {
      const removedId = String(removedProject?.id ?? removedProject?.localId ?? '');
      setRows((current) => removeRecordById(current, removedProject));
      setSelectedDetailsWork((current) => (
        current?._workType === 'project' && String(current.id ?? current.localId) === removedId
          ? null
          : current
      ));
      setSelectedProjectTask(null);
      setHighlightedProjectTask(null);
    };

    const enrichProjectFromRemote = (projectId) => {
      if (!projectId) return;
      supabase
        .from('projects')
        .select('*, clients(id, name)')
        .eq('id', projectId)
        .maybeSingle()
        .then(({ data }) => {
          if (!active || !data) return;
          applyProjectListChange(data);
        })
        .catch(() => {});
    };

    const channel = supabase
      .channel(`projects-list:${userKey}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'projects'
      }, (payload) => {
        if (!active) return;
        if (payload.eventType === 'DELETE') {
          removeProjectFromList(payload.old);
          return;
        }
        applyProjectListChange(payload.new);
        enrichProjectFromRemote(payload.new?.id);
      })
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'organizer_tasks'
      }, (payload) => {
        if (!active) return;
        if (payload.eventType === 'DELETE') {
          const removedId = String(payload.old?.id ?? payload.old?.localId ?? '');
          setOrganizerRows((current) => removeRecordById(current, payload.old));
          setSelectedDetailsWork((current) => (
            current?._workType === 'task' && String(current.id ?? current.localId) === removedId
              ? null
              : current
          ));
          return;
        }
        setOrganizerRows((current) => upsertRecordById(current, payload.new));
        setSelectedDetailsWork((current) => (
          current?._workType === 'task' && String(current.id ?? current.localId) === String(payload.new?.id ?? payload.new?.localId)
            ? mapTaskRow(payload.new)
            : current
        ));
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [permissions.view, currentUserId]);

  useEffect(() => {
    const projectId = selectedProject?.id;
    if (!isSupabaseConfigured || !projectId || selectedProject?.localId || permissions.view !== true) return undefined;
    let active = true;
    const channel = supabase
      .channel(`project:${projectId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'projects',
        filter: `id=eq.${projectId}`
      }, (payload) => {
        if (!active) return;
        if (payload.eventType === 'DELETE') {
          setRows((current) => removeRecordById(current, payload.old));
          setSelectedDetailsWork((current) => (
            current?._workType === 'project' && String(current.id ?? current.localId) === String(payload.old?.id)
              ? null
              : current
          ));
          setSelectedProjectTask(null);
          setHighlightedProjectTask(null);
          return;
        }
        const nextProject = mergeSavedProjectDraft(payload.new);
        setRows((current) => upsertRecordById(current, nextProject));
        setSelectedDetailsWork((current) => (
          current?._workType === 'project' && String(current.id ?? current.localId) === String(nextProject.id ?? nextProject.localId)
            ? mapProjectRow({ ...current._source, ...nextProject })
            : current
        ));
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [selectedProject?.id, selectedProject?.localId, permissions.view]);

  useEffect(() => {
    if (!detailsOpen || selectedDetailsWork || selectedProjectTask || !selectedWork) return;
    if (selectedWork._workType === 'project') {
      setDetailsOpen(false);
      return;
    }
    setSelectedDetailsWork(selectedWork);
  }, [detailsOpen, selectedDetailsWork, selectedProjectTask, selectedWork?.work_key]);

  useEffect(() => {
    if (pendingMiddleTaskIdRef.current) return;
    if (!workspaceRestoreDone || !selectedProjectTask) return;
    const taskProjectId = selectedProjectTask.project_id ?? selectedProject?.id ?? selectedProject?.localId;
    if (!selectedProject || String(taskProjectId) !== String(selectedProject.id ?? selectedProject.localId)) {
      setSelectedProjectTask(null);
    }
  }, [selectedProject?.id, selectedProject?.localId, selectedProjectTask, workspaceRestoreDone]);

  useEffect(() => {
    if (pendingMiddleTaskIdRef.current) return;
    if (!workspaceRestoreDone || !highlightedProjectTask) return;
    const taskProjectId = highlightedProjectTask.project_id ?? selectedProject?.id ?? selectedProject?.localId;
    if (!selectedProject || String(taskProjectId) !== String(selectedProject.id ?? selectedProject.localId)) {
      setHighlightedProjectTask(null);
    }
  }, [selectedProject?.id, selectedProject?.localId, highlightedProjectTask, workspaceRestoreDone]);

  useEffect(() => {
    if (!currentUserId || !workspaceRestoreDone) return;
    const activeProjectId = selectedProject?.id ?? selectedProject?.localId ?? (
      selectedProjectKey?.startsWith('project:') ? selectedProjectKey.slice(8) : null
    );
    const selectedMiddleTaskId = highlightedProjectTask?.id ?? highlightedProjectTask?.localId ?? null;
    const selectedTaskId = selectedProjectTask?.id ?? selectedProjectTask?.localId ?? selectedMiddleTaskId;
    const rightPanelMode = !detailsOpen
      ? 'closed'
      : selectedSimpleTask
        ? 'simple-task'
        : selectedProjectTask
          ? 'task'
          : 'closed';
    writeProjectsLastWorkspace(currentUserId, {
      projectKey: selectedProjectKey,
      projectId: activeProjectId,
      activeProjectId,
      selectedMiddleTaskId,
      selectedTaskId,
      activeTaskId: selectedMiddleTaskId ?? selectedTaskId,
      activeSectionId: (selectedProjectTask ?? highlightedProjectTask)?.section_id ?? null,
      sectionId: (selectedProjectTask ?? highlightedProjectTask)?.section_id ?? null,
      taskId: selectedTaskId,
      taskHighlightedId: highlightedProjectTask?.id ?? highlightedProjectTask?.localId ?? null,
      taskDetailsOpen: Boolean(selectedProjectTask),
      rightPanelMode,
      centerPanelOpen: Boolean(selectedProjectKey?.startsWith('project:') && selectedProject),
      filterType: filters.type ?? 'all',
      detailsOpen,
      detailsCollapsed,
      leftCollapsed,
      historyCollapsed,
      columnsSplit
    });
  }, [
    columnsSplit,
    currentUserId,
    detailsCollapsed,
    detailsOpen,
    filters.type,
    highlightedProjectTask,
    historyCollapsed,
    leftCollapsed,
    selectedProject,
    selectedProjectKey,
    selectedProjectTask,
    selectedSimpleTask,
    workspaceRestoreDone
  ]);

  const flushDetailsAutosave = () => detailsAutosaveRef.current?.flush?.() ?? Promise.resolve();

  const selectWorkItem = async (row) => {
    await flushDetailsAutosave();
    if (row._workType === 'projectTask') {
      const projectId = String(row.project_id ?? row._source?.project_id ?? '');
      setSelectedProjectKey(`project:${projectId}`);
      setSelectedDetailsWork(null);
      setStackOpen(true);
      applyOpenProjectTaskState(row._source ?? row, projectId);
      return;
    }
    const detailsRow = row._workType === 'project' ? mapProjectRow(row._source ?? row) : row;
    setSelectedProjectKey(detailsRow.work_key ?? `${detailsRow._workType}:${detailsRow.id ?? detailsRow.localId}`);
    setSelectedProjectTask(null);
    setHighlightedProjectTask(null);
    setStackOpen(true);

    if (detailsRow._workType === 'task') {
      setSelectedDetailsWork(detailsRow);
      setDetailsOpen(true);
      setDetailsCollapsed(false);
      return;
    }
    setSelectedDetailsWork(null);
    setDetailsOpen(false);
    setDetailsCollapsed(false);
  };

  const openWorkItem = async (row) => {
    await flushDetailsAutosave();
    if (row._workType === 'projectTask') {
      const projectId = String(row.project_id ?? row._source?.project_id ?? '');
      setSelectedProjectKey(`project:${projectId}`);
      setSelectedDetailsWork(null);
      setStackOpen(true);
      applyOpenProjectTaskState(row._source ?? row, projectId);
      return;
    }
    const detailsRow = row._workType === 'project' ? mapProjectRow(row._source ?? row) : row;
    setSelectedProjectKey(detailsRow.work_key ?? `${detailsRow._workType}:${detailsRow.id ?? detailsRow.localId}`);
    setSelectedProjectTask(null);
    setHighlightedProjectTask(null);
    setStackOpen(true);
    if (detailsRow._workType === 'project') {
      setSelectedDetailsWork(null);
      setDetailsOpen(false);
      setDetailsCollapsed(false);
      return;
    }
    setSelectedDetailsWork(detailsRow);
    setDetailsOpen(true);
    setDetailsCollapsed(false);
  };

  const editWorkItem = (row) => {
    if (row?._workType === 'project') {
      editProject(row._source ?? row._project ?? row);
      return;
    }
    openSimpleTask(row?._source ?? row);
  };

  const highlightProjectTask = (task) => {
    setHighlightedProjectTask(mergeSavedProjectTaskDraft(task));
  };

  const syncProjectTaskPanels = (task) => {
    if (!task) return;
    const taskKey = String(task.id ?? task.localId);
    setHighlightedProjectTask((current) => (
      current && String(current.id ?? current.localId) === taskKey ? { ...current, ...task } : current
    ));
    setSelectedProjectTask((current) => (
      current && String(current.id ?? current.localId) === taskKey ? { ...current, ...task } : current
    ));
  };

  const clearDeletedProjectTask = (task) => {
    const removedId = String(task?.id ?? task?.localId ?? '').trim();
    if (!removedId) return;
    setSelectedProjectTask((current) => (
      current && String(current.id ?? current.localId) === removedId ? null : current
    ));
    setHighlightedProjectTask((current) => (
      current && String(current.id ?? current.localId) === removedId ? null : current
    ));
  };

  const openProjectTaskDetails = async (task, options = {}) => {
    await flushDetailsAutosave();
    applyOpenProjectTaskState(task, task?.project_id ?? selectedProject?.id ?? selectedProject?.localId);
    setTaskCommentsFocusRequest(options.focusComments
      ? { taskId: String(task?.id ?? task?.localId), nonce: Date.now() }
      : null);
  };

  const closeDetailsPanel = async () => {
    await flushDetailsAutosave();
    setDetailsOpen(false);
    setDetailsCollapsed(false);
  };

  const toggleDetailsCollapsed = async () => {
    await flushDetailsAutosave();
    setDetailsCollapsed((value) => !value);
  };

  // Menu prawego kliku: szybka zmiana statusu, osoby, terminu i priorytetu (workMenu.js).
  const patchWorkRow = async (row, patch) => {
    const source = row?._source ?? row;
    if (!source || !requireProjectPermission(canEditProjects, 'projects.edit')) return;
    if (row._workType === 'project' && patch.status !== undefined) { await setProjectStatus(source, patch.status); return; }
    if (row._workType === 'task' && patch.status !== undefined) { await setSimpleTaskStatus(source, patch.status); return; }
    let result;
    if (row._workType === 'project') {
      result = await updateProject(source.id ?? source.localId, { ...source, ...patch });
    } else if (row._workType === 'task') {
      result = await updateOrganizerTask(source.id ?? source.localId, { ...source, ...patch });
    } else {
      const done = patch.status !== undefined ? isCompletedStatus(patch.status) : null;
      result = await updateProjectTask(source.id ?? source.localId, {
        ...source,
        ...patch,
        ...(done === null ? {} : { archived: false, completed_at: done ? (source.completed_at || new Date().toISOString()) : null })
      });
    }
    if (result?.error) { setNotice(humanizeError(result.error, 'Błąd zapisu')); return; }
    await loadData();
  };
  const workQuickActions = workView === 'done' ? [] : buildWorkRowActions({
    getItem: (row) => row._source ?? row,
    priorities: workPriorityNames,
    members: teamMembers,
    assigneeSupported,
    canEdit: canEditProjects,
    onPatchRow: (row, patch) => patchWorkRow(row, row._workType === 'project' && patch.assignee_id !== undefined ? { owner_id: patch.assignee_id } : patch)
  }).map((action) => action.key === 'work:assignee'
    ? { ...action, label: (row) => (row._workType === 'project' ? 'Zmień opiekuna' : 'Przypisz osobę'), items: (row) => {
      const items = action.items(row);
      const current = String((row._workType === 'project' ? row.owner_id : row.assignee_id) ?? '');
      return items.map((entry) => entry.key === 'assignee:none' ? { ...entry, visible: Boolean(current) } : (entry.key.startsWith('assignee:') ? { ...entry, active: entry.key === `assignee:${current}` } : entry));
    } }
    : action);

  const deleteWorkItem = (row) => row._workType === 'project' ? handleDelete(row._source) : deleteSimpleTask(row._source);

  const startDetailsResize = (event) => {
    event.preventDefault();
    const startX = event.clientX;
    const workspaceWidth = projectsWorkspaceRef.current?.getBoundingClientRect().width;
    const reserveCenterPanel = !isTasksOnlyView && Boolean(selectedDetailsWork?._workType !== 'task');
    const startWidth = reserveCenterPanel
      ? detailsWidth
      : clampProjectDetailsWidth(Math.max(detailsWidth, PROJECT_DETAILS_DEFAULT_WIDTH), workspaceWidth, leftCollapsed, { reserveCenterPanel });
    const onMouseMove = (moveEvent) => {
      const nextWidth = clampProjectDetailsWidth(startWidth - (moveEvent.clientX - startX), workspaceWidth, leftCollapsed, { reserveCenterPanel });
      detailsWidthRef.current = nextWidth;
      setDetailsWidth(nextWidth);
      localStorage.setItem(PROJECT_DETAILS_WIDTH_KEY, String(Math.round(nextWidth)));
    };
    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.classList.remove('resizing-project-details');
    };
    document.body.classList.add('resizing-project-details');
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  const startProjectColumnsResize = (event) => {
    event.preventDefault();
    const workspace = projectsWorkspaceRef.current;
    if (!workspace) return;
    const startX = event.clientX;
    const startSplit = columnsSplit;
    const rightWidth = detailsOpen
      ? detailsCollapsed
        ? 52
        : detailsWidth
      : 0;
    const workspaceWidth = workspace.getBoundingClientRect().width;
    const inspectorReserve = workspaceWidth >= PROJECTS_THREE_COLUMN_MIN_WIDTH ? rightWidth : 0;
    const availableWidth = Math.max(1, workspaceWidth - inspectorReserve - PROJECT_DETAILS_LAYOUT_BUFFER);
    const onMouseMove = (moveEvent) => {
      const delta = moveEvent.clientX - startX;
      const nextSplit = clampProjectColumnsSplit(startSplit - (delta / availableWidth), workspaceWidth, rightWidth);
      setColumnsSplit(nextSplit);
      localStorage.setItem(PROJECTS_COLUMNS_SPLIT_KEY, String(Number(nextSplit.toFixed(4))));
    };
    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.classList.remove('resizing-project-columns');
    };
    document.body.classList.add('resizing-project-columns');
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  const leftColumnFlex = Math.max(0.1, 1 - columnsSplit);
  const centerColumnFlex = Math.max(0.1, columnsSplit);
  const hasProjectBoard = Boolean(selectedProject);
  const isSimpleTaskDetailsLayout = Boolean(selectedSimpleTask && !hasProjectBoard);
  const hasOpenDetails = detailsOpen && Boolean(selectedSimpleTask || selectedProjectTask);
  const baseLayer = stackOpen && hasProjectBoard ? 'project' : 'list';
  const taskOpen = stackOpen && hasOpenDetails;
  const stackLayer = isNarrow && taskOpen ? 'task' : baseLayer;
  const showList = stackLayer === 'list';
  const showBoard = hasProjectBoard && stackLayer === 'project';
  const showDetails = isNarrow ? stackLayer === 'task' : taskOpen;
  const taskAsWindow = !isNarrow && taskOpen;
  const effectiveLeftCollapsed = isStacked ? false : leftCollapsed;
  const stackBack = async () => {
    if (stackLayer === 'task') {
      await closeDetailsPanel();
      if (!selectedProjectTask) setStackOpen(false);
      return;
    }
    await flushDetailsAutosave();
    setStackOpen(false);
  };
  const routeBase = selectedProject ? `projekt-${selectedProject.id ?? selectedProject.localId}` : selectedSimpleTask ? `zadanie-${selectedSimpleTask.id ?? selectedSimpleTask.localId}` : 'widok';
  const routeKey = stackLayer === 'list' && !taskAsWindow ? null : (stackLayer === 'task' || taskAsWindow) && selectedProjectTask ? `${routeBase}~${selectedProjectTask.id ?? selectedProjectTask.localId ?? 'zadanie'}` : routeBase;
  useRecordRoute('zadania', routeKey, () => { stackBack(); }, isActive);
  const stackBackLabel = stackLayer === 'task' && selectedProjectTask && selectedProject
    ? (String(selectedProject.name ?? '').trim() || 'Projekt')
    : 'Zadania i projekty';
  const detailsLayoutWidth = isSimpleTaskDetailsLayout
    ? Math.round(clampProjectDetailsWidth(Math.max(detailsWidth, PROJECT_DETAILS_DEFAULT_WIDTH), projectsWorkspaceRef.current?.getBoundingClientRect().width, leftCollapsed, { reserveCenterPanel: false }))
    : detailsWidth;

  const teamValue = { members: teamMembers, supported: assigneeSupported, currentUserId };
  return <TeamContext.Provider value={teamValue}><div className={`module-page projects-module-page ${detailsCollapsed ? 'details-collapsed' : ''} ${effectiveLeftCollapsed ? 'projects-left-collapsed-mode' : ''} ${isSimpleTaskDetailsLayout ? 'projects-task-details-layout' : ''} ${isStacked ? `projects-stacked projects-stack-${stackLayer}` : ''}`}>
    <section className="panel hero-panel projects-actions-panel">
      <div className="module-actions">
        {canCreateProjects && <AppButton variant="primary" className="module-action-button" onClick={() => openNewSimpleTask()}><Plus size={18} />Nowe zadanie</AppButton>}
        {canCreateProjects && <AppButton variant="secondary" className="module-action-button" onClick={openNewProject}><Plus size={18} />Nowy projekt</AppButton>}
        <ExportMenu onCsv={() => exportTableToCsv(PROJECTS_TABLE_KEY, activeColumns, activeTableRows)} onPdf={() => exportTableToPdf('Zadania i projekty', PROJECTS_TABLE_KEY, activeColumns, activeTableRows)} disabled={!activeTableRows.length} />
      </div>
      {notice && <div className="notice">{notice}</div>}
    </section>
    {isStacked && stackLayer !== 'list' && <div className="projects-stack-back">
      <button type="button" className="app-button app-button-secondary projects-stack-back-button" onClick={stackBack}><ChevronLeft size={18} /><span>{stackBackLabel}</span></button>
    </div>}
    <div className="projects-workspace" ref={projectsWorkspaceRef}>
      {!showList ? null : effectiveLeftCollapsed
        ? <aside className="project-details-collapsed projects-left-collapsed">
          <button type="button" className="project-icon-action" onClick={() => setLeftCollapsed(false)} aria-label="Pokaż listę" title="Pokaż listę"><ChevronRight size={15} /></button>
        </aside>
        : <div className="projects-list-pane" style={{ flexGrow: hasProjectBoard ? leftColumnFlex : 1 }}>
        <section className="panel service-list-panel rentals-records-section projects-list-panel">
          <AppTabs className="record-tabs rentals-view-tabs module-view-tabs projects-view-tabs" aria-label="Widok zadań i projektów">
            {workViewTabs.map(([value, label]) => (
              <button key={value} type="button" aria-selected={workView === value} className={`${workView === value ? 'active' : ''}${value === 'overdue' && workViewCounts.overdue ? ' has-alert' : ''}`.trim()} onClick={() => setFilters((current) => ({ ...current, type: value }))}>{label}<span className="tab-count">{workViewCounts[value]}</span></button>
            ))}
            <button type="button" className="project-icon-action projects-left-collapse-button" onClick={() => setLeftCollapsed(true)} aria-label="Zwiń listę" title="Zwiń listę"><ChevronLeft size={15} /></button>
          </AppTabs>
          <div className="client-filter-bar project-filter-bar projects-filter-bar"><FilterToggle active={workView !== 'all'} />
            <label>Szukaj<AppSearchInput placeholder="Nazwa, klient, opis" value={filters.search ?? ''} onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))} /></label>
            <PhoneViewSelect value={workView} onChange={(value) => setFilters((current) => ({ ...current, type: value }))} items={workViewTabs.map(([value, label]) => ({ value, label, count: workViewCounts[value] }))} />
            <label>Status<AppSelect value={filters.status ?? ''} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}>
              <option value="">Wszystkie</option>
              {WORK_STATUSES.map((s) => <option key={s}>{s}</option>)}
            </AppSelect></label>
            <label>Priorytet<AppSelect value={filters.priority ?? ''} onChange={(e) => setFilters((f) => ({ ...f, priority: e.target.value }))}>
              <option value="">Wszystkie</option>
              {workPriorityNames.map((p) => <option key={p}>{p}</option>)}
            </AppSelect></label>
          </div>
          <DataTable storageKey={workView === 'done' ? PROJECTS_HISTORY_TABLE_KEY : PROJECTS_TABLE_KEY} loading={loading} showLpColumn={false} columns={workView === 'done' ? historyColumns : activeColumns} rows={activeTableRows}
            enableSelectionActions={false}
            customRowActions={workView === 'done' ? (canEditProjects ? [
              { key: 'restore-task', label: 'Przywróć zadanie', icon: RotateCcw, visible: (row) => row._workType === 'task', onClick: restoreWorkItem },
              { key: 'restore-project', label: 'Przywróć projekt', icon: RotateCcw, visible: (row) => row._workType === 'project', onClick: restoreWorkItem }
            ] : undefined) : [
              { key: 'edit-project', label: 'Edytuj projekt', icon: Pencil, visible: (row) => canEditProjects && row._workType === 'project', onClick: editWorkItem },
              ...workQuickActions
            ]}
            getRowMenuTitle={(row) => ({ title: row.displayTitle || row.title, subtitle: [row.type_label, row.status, row.due_date ? `termin ${row.due_display}` : '', row.client_name].filter(Boolean).join(' · ') })}
            getRowCopyFields={(row) => [{ key: 'name', label: 'Nazwę', value: row.displayTitle || row.title }, { key: 'number', label: 'Numer', value: row.project_number && row.project_number !== '—' ? row.project_number : '' }]}
            onReorderRows={canEditProjects && isListView ? (isTasksOnlyView ? handleReorderOrganizerTasks : handleReorderProjects) : null}
            isRowReorderable={(row) => isTasksOnlyView ? row._workType === 'task' : row._workType === 'project'}
            rowReorderDisabled={loading || projectOrderFiltersActive}
            enableSorting={isTasksOnlyView || workView === 'mine'}
            getRowClassName={(row) => {
              const typeClass = row._workType ? `work-row work-row-${row._workType}` : '';
              const activeClass = stackOpen && row.work_key === selectedProjectKey ? 'active-row' : '';
              return `${typeClass} ${activeClass}`.trim();
            }}
            getRowStyle={(row) => row._workType === 'project' && resolveProjectAccentColor(row._source)
              ? { '--work-row-accent': resolveProjectAccentColor(row._source) }
              : undefined}
            onRowClick={selectWorkItem} onOpen={openWorkItem} onDelete={canDeleteProjects ? deleteWorkItem : null} openLabel="Otwórz" deleteLabel="Usuń" />
        </section>

      </div>}
      {showBoard && <ProjectDetailsPanel
        project={selectedProject}
        embedded
        style={{ flexGrow: effectiveLeftCollapsed || isStacked ? 1 : centerColumnFlex }}
        onResizeStart={!effectiveLeftCollapsed && !isStacked ? startProjectColumnsResize : null}
        selectedTaskKey={highlightedProjectTask ? String(highlightedProjectTask.id ?? highlightedProjectTask.localId) : null}
        latestTask={highlightedProjectTask}
        taskInspectorOpen={detailsOpen && Boolean(selectedProjectTask)}
        onSelectTask={highlightProjectTask}
        onOpenTask={openProjectTaskDetails}
        onTaskChanged={syncProjectTaskPanels}
        onTaskDeleted={clearDeletedProjectTask}
        onRefreshProject={loadData}
        onEditProject={editProject}
        onProjectColorChange={setProjectAccentColor}
        refreshKey={projectPanelRefreshKey}
        ensureExpandedSectionId={restoreExpandedSectionId}
        workPriorities={workPriorityNames}
        colorTheme={colorTheme}
        permissions={permissions}
        commentAuthor={commentAuthor}
        canManageAllComments={canManageAllProjectComments}
      />}
      {detailsOpen && showDetails && !taskAsWindow && (selectedSimpleTask
        ? <SimpleTaskDetailsPanel key={String(selectedSimpleTask.id ?? selectedSimpleTask.localId)} task={selectedSimpleTask} collapsed={detailsCollapsed && !isStacked} width={detailsLayoutWidth} onResizeStart={startDetailsResize} onToggleCollapse={toggleDetailsCollapsed} onClose={closeDetailsPanel} onAutoSaveTask={saveSimpleTaskFromInspector} autosaveRef={detailsAutosaveRef} onDeleteTask={deleteSimpleTask} onChanged={loadData} categories={categories} workPriorities={workPriorityNames} colorTheme={colorTheme} permissions={permissions} commentAuthor={commentAuthor} />
        : selectedProjectTask
          ? <ProjectTaskInspectorPanel key={String(selectedProjectTask.id ?? selectedProjectTask.localId)} task={selectedProjectTask} collapsed={detailsCollapsed && !isStacked} width={detailsLayoutWidth} onResizeStart={startDetailsResize} onToggleCollapse={toggleDetailsCollapsed} onClose={closeDetailsPanel} onAutoSaveTask={saveProjectTaskFromInspector} autosaveRef={detailsAutosaveRef} onDeleteTask={deleteProjectTaskFromInspector} onChanged={() => { setProjectPanelRefreshKey((value) => value + 1); }} workPriorities={workPriorityNames} colorTheme={colorTheme} permissions={permissions} commentAuthor={commentAuthor} canManageAllComments={canManageAllProjectComments} commentsFocusRequest={taskCommentsFocusRequest} onCommentsFocusHandled={() => setTaskCommentsFocusRequest(null)} />
          : null)}
    </div>
    {taskAsWindow && createPortal(<FloatingPanelWindow storageKey="fixer-project-task-window" className="project-task-window" onClose={closeDetailsPanel}>
        {selectedSimpleTask
        ? <SimpleTaskDetailsPanel key={String(selectedSimpleTask.id ?? selectedSimpleTask.localId)} task={selectedSimpleTask} collapsed={detailsCollapsed && !isStacked} width={detailsLayoutWidth} onResizeStart={startDetailsResize} onToggleCollapse={toggleDetailsCollapsed} onClose={closeDetailsPanel} onAutoSaveTask={saveSimpleTaskFromInspector} autosaveRef={detailsAutosaveRef} onDeleteTask={deleteSimpleTask} onChanged={loadData} categories={categories} workPriorities={workPriorityNames} colorTheme={colorTheme} permissions={permissions} commentAuthor={commentAuthor} />
        : selectedProjectTask
          ? <ProjectTaskInspectorPanel key={String(selectedProjectTask.id ?? selectedProjectTask.localId)} task={selectedProjectTask} collapsed={detailsCollapsed && !isStacked} width={detailsLayoutWidth} onResizeStart={startDetailsResize} onToggleCollapse={toggleDetailsCollapsed} onClose={closeDetailsPanel} onAutoSaveTask={saveProjectTaskFromInspector} autosaveRef={detailsAutosaveRef} onDeleteTask={deleteProjectTaskFromInspector} onChanged={() => { setProjectPanelRefreshKey((value) => value + 1); }} workPriorities={workPriorityNames} colorTheme={colorTheme} permissions={permissions} commentAuthor={commentAuthor} canManageAllComments={canManageAllProjectComments} commentsFocusRequest={taskCommentsFocusRequest} onCommentsFocusHandled={() => setTaskCommentsFocusRequest(null)} />
          : null}
    </FloatingPanelWindow>, document.querySelector('.app-shell') ?? document.body)}

    {editorOpen && <ProjectEditor project={editingProject} clients={clients} allProjects={rows} documentSettings={documentSettings} workPriorities={workPriorityNames} colorTheme={colorTheme} permissions={permissions} commentAuthor={commentAuthor} canManageAllComments={canManageAllProjectComments} onClose={() => { setEditorOpen(false); setEditingProject(null); }} onSave={saveProject} />}
    {taskEditorOpen && <OrganizerTaskEditor task={editingSimpleTask} categories={categories} workPriorities={workPriorityNames} onClose={() => { setTaskEditorOpen(false); setEditingSimpleTask(null); }} onSave={saveSimpleTask} />}
    {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
  </div></TeamContext.Provider>;
}

