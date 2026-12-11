import React, { useEffect, useRef, useState } from 'react';
import { CheckCheck, ChevronLeft, ChevronRight, FolderOpen, MessageSquare, MoreHorizontal, MoveRight, Pencil, Plus, Trash2, Columns3, Rows3, KanbanSquare } from 'lucide-react';
import { buildWorkQuickItems } from './workMenu.js';
import { StatusPill } from '../../shared/statusColors.jsx';
import { UserAvatar, findMember, useTeam } from '../../shared/team.jsx';
import { formatDashboardDate } from '../dashboard/dashboardHelpers.js';
import { AppButton, AppInput, ButtonPrimary, ButtonSecondary, ModalFrame, FormField, EmptyState } from '../../design-system';
import { supabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { createProjectTask, deleteProjectTask, createProjectSection, updateProjectSection, deleteProjectSection, fetchProjectSections, fetchProjectAllComments, fetchProjectTasks, WORK_STATUSES, WORK_DONE_STATUS, isCompletedStatus, normalizeAccentColor, reorderProjectTasksInSection, updateProjectTask } from '../../services/projectsService';
import { DEFAULT_WORK_PRIORITIES } from '../../services/workDictionariesService';
import { TaskDoneToggle } from './ProjectTaskComments.jsx';
import { TaskCommentsBadge } from './TaskCommentsBadge.jsx';
import { ProjectTaskEditor } from './ProjectTaskEditor.jsx';
import { AppRowContextMenu, ProjectColorPicker, ProjectSectionContextMenu, ProjectSectionRenameModal, getDefaultProjectSectionAccentColor, getProjectSectionHeadStyle, resolveProjectAccentColor } from './projectUi.jsx';
import { ConfirmDialog } from '../../shared/dialogs.jsx';
import { removeRecordById, upsertRecordById } from '../../shared/records.js';
import { humanizeError } from '../../shared/validation.js';
import { useIsPhone } from '../../shared/useMediaQuery.js';

export function ProjectDetailsPanel({ project, collapsed = false, width = null, onResizeStart = null, onToggleCollapse = null, onRefreshProject, onEditProject = null, onProjectColorChange = null, workPriorities = DEFAULT_WORK_PRIORITIES, colorTheme = 'dark', embedded = false, selectedTaskKey = null, latestTask = null, taskInspectorOpen = false, onSelectTask = null, onOpenTask = null, onTaskChanged = null, onTaskDeleted = null, refreshKey = 0, style = null, ensureExpandedSectionId = null, permissions = { create: true, edit: true, delete: true }, commentAuthor = { author: 'Operator', user_id: null }, canManageAllComments = false }) {
  const team = useTeam();
  const [boardMode, setBoardModeState] = useState(() => {
    try { return localStorage.getItem('fixer-project-board-mode') === 'status' ? 'status' : 'sections'; } catch { return 'sections'; }
  });
  const setBoardMode = (mode) => {
    setBoardModeState(mode);
    try { localStorage.setItem('fixer-project-board-mode', mode); } catch { /* brak dostępu do pamięci przeglądarki */ }
  };
  const [statusDrag, setStatusDrag] = useState(null);
  const isPhoneBoard = useIsPhone();
  const projectId = project?.id ?? project?.localId;
  const projectTitle = String(project?.name ?? '').trim() || 'Projekt bez nazwy';
  const projectAccentColor = resolveProjectAccentColor(project);
  const [tasks, setTasks] = useState([]);
  const [sections, setSections] = useState([]);
  const [commentCounts, setCommentCounts] = useState({});
  const [latestComments, setLatestComments] = useState({});
  const [taskComments, setTaskComments] = useState({});
  const [collapsedSections, setCollapsedSections] = useState(new Set());
  const [loading, setLoading] = useState(false);
  // Projekt, którego dane są już na ekranie. Ponowne odświeżenie tego samego projektu
  // (np. po zaznaczeniu ptaszka) nie chowa listy, więc nic nie miga i nie skacze na górę.
  const [loadedProjectKey, setLoadedProjectKey] = useState(null);
  const [notice, setNotice] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [taskEditorOpen, setTaskEditorOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [sectionNameError, setSectionNameError] = useState('');
  const [sectionMenu, setSectionMenu] = useState(null);
  const [sectionRenameTarget, setSectionRenameTarget] = useState(null);
  const [taskContextMenu, setTaskContextMenu] = useState(null);
  const [taskDragState, setTaskDragState] = useState(null);
  const taskDragRef = useRef(null);
  const suppressTaskClickRef = useRef(false);
  const onTaskChangedRef = useRef(onTaskChanged);
  const onTaskDeletedRef = useRef(onTaskDeleted);
  const canCreateProjectItems = permissions.create === true;
  const canEditProjectItems = permissions.edit === true;
  const canDeleteProjectItems = permissions.delete === true;

  useEffect(() => { onTaskChangedRef.current = onTaskChanged; }, [onTaskChanged]);
  useEffect(() => { onTaskDeletedRef.current = onTaskDeleted; }, [onTaskDeleted]);

  const loadPanelData = async () => {
    if (!projectId || collapsed) return;
    setLoading(true);
    const [tasksResult, sectionsResult, commentsResult] = await Promise.all([
      fetchProjectTasks(projectId),
      fetchProjectSections(projectId),
      fetchProjectAllComments(projectId)
    ]);
    const counts = {};
    const latest = {};
    const byTask = {};
    (commentsResult.data ?? []).forEach((comment) => {
      const tid = String(comment.task_id);
      counts[tid] = (counts[tid] ?? 0) + 1;
      (byTask[tid] ??= []).push(comment);
      const currentTime = new Date(latest[tid]?.created_at ?? latest[tid]?.updated_at ?? 0).getTime();
      const commentTime = new Date(comment.created_at ?? comment.updated_at ?? 0).getTime();
      if (!latest[tid] || commentTime >= currentTime) latest[tid] = comment;
    });
    if (tasksResult.error || sectionsResult.error || commentsResult.error) setNotice('Nie udało się pobrać pełnych danych panelu projektu.');
    else setNotice('');
    setTasks(tasksResult.data ?? []);
    setSections(sectionsResult.data ?? []);
    setCommentCounts(counts);
    setLatestComments(latest);
    Object.values(byTask).forEach((list) => list.sort((a, b) => new Date(b.created_at ?? b.updated_at ?? 0).getTime() - new Date(a.created_at ?? a.updated_at ?? 0).getTime()));
    setTaskComments(byTask);
    setLoadedProjectKey(String(projectId));
    setLoading(false);
  };

  useEffect(() => { loadPanelData(); }, [projectId, collapsed, refreshKey]);

  useEffect(() => {
    if (!ensureExpandedSectionId) return;
    const sectionId = String(ensureExpandedSectionId);
    setCollapsedSections((current) => {
      if (!current.has(sectionId)) return current;
      const next = new Set(current);
      next.delete(sectionId);
      return next;
    });
  }, [ensureExpandedSectionId, projectId]);

  useEffect(() => {
    if (!isSupabaseConfigured || !projectId || project?.localId || permissions.view !== true) return undefined;
    let active = true;
    const projectFilter = `project_id=eq.${projectId}`;

    const handleTaskUpsert = (payload) => {
      if (!active) return;
      const nextTask = payload.new;
      if (String(nextTask?.project_id ?? '') !== String(projectId)) return;
      setTasks((current) => upsertRecordById(current, nextTask));
      onTaskChangedRef.current?.(nextTask);
    };

    const handleTaskDelete = (payload) => {
      if (!active) return;
      const removedId = String(payload.old?.id ?? payload.old?.localId ?? '').trim();
      if (!removedId) return;
      let removed = false;
      setTasks((current) => {
        const belongsToProject = current.some((task) => String(task.id ?? task.localId) === removedId);
        if (!belongsToProject) return current;
        removed = true;
        return removeRecordById(current, payload.old);
      });
      if (!removed) return;
      setCommentCounts((current) => {
        if (!Object.prototype.hasOwnProperty.call(current, removedId)) return current;
        const next = { ...current };
        delete next[removedId];
        return next;
      });
      setLatestComments((current) => {
        if (!Object.prototype.hasOwnProperty.call(current, removedId)) return current;
        const next = { ...current };
        delete next[removedId];
        return next;
      });
      setTaskComments((current) => {
        if (!Object.prototype.hasOwnProperty.call(current, removedId)) return current;
        const next = { ...current };
        delete next[removedId];
        return next;
      });
      onTaskDeletedRef.current?.(payload.old);
    };

    const handleSectionUpsert = (payload) => {
      if (!active) return;
      if (String(payload.new?.project_id ?? '') !== String(projectId)) return;
      setSections((current) => upsertRecordById(current, payload.new));
    };

    const handleSectionDelete = (payload) => {
      if (!active) return;
      const removedSectionId = String(payload.old?.id ?? payload.old?.localId ?? '').trim();
      if (!removedSectionId) return;
      setSections((current) => {
        const belongsToProject = current.some((section) => String(section.id ?? section.localId) === removedSectionId);
        if (!belongsToProject) return current;
        return removeRecordById(current, payload.old);
      });
      setCollapsedSections((current) => {
        if (!current.has(removedSectionId)) return current;
        const next = new Set(current);
        next.delete(removedSectionId);
        return next;
      });
    };

    const channel = supabase
      .channel(`project-panel:${projectId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'project_tasks',
        filter: projectFilter
      }, handleTaskUpsert)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'project_tasks',
        filter: projectFilter
      }, handleTaskUpsert)
      .on('postgres_changes', {
        event: 'DELETE',
        schema: 'public',
        table: 'project_tasks'
      }, handleTaskDelete)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'project_task_sections',
        filter: projectFilter
      }, handleSectionUpsert)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'project_task_sections',
        filter: projectFilter
      }, handleSectionUpsert)
      .on('postgres_changes', {
        event: 'DELETE',
        schema: 'public',
        table: 'project_task_sections'
      }, handleSectionDelete)
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [projectId, project?.localId, permissions.view]);

  useEffect(() => {
    if (!latestTask || String(latestTask.project_id) !== String(projectId)) return;
    const latestTaskId = latestTask.id ?? latestTask.localId;
    if (!latestTaskId) return;
    setTasks((current) => current.map((task) => (
      String(task.id ?? task.localId) === String(latestTaskId)
        ? { ...task, ...latestTask }
        : task
    )));
  }, [latestTask?.id, latestTask?.localId, latestTask?.title, latestTask?.status, latestTask?.priority, latestTask?.due_date, latestTask?.reminder_at, latestTask?.section_id, latestTask?.completed_at, latestTask?.archived, projectId]);

  const openNewTask = (sectionId = null) => {
    if (!canCreateProjectItems) { setNotice('Brak uprawnienia projects.create.'); return; }
    if (sectionId) {
      setCollapsedSections((current) => {
        const next = new Set(current);
        next.delete(String(sectionId));
        return next;
      });
    }
    setEditingTask(sectionId ? { section_id: sectionId, project_id: projectId } : { project_id: projectId });
    setTaskEditorOpen(true);
  };

  const saveTask = async (taskForm) => {
    if (!taskForm.id && !taskForm.localId && !canCreateProjectItems) { setNotice('Brak uprawnienia projects.create.'); return; }
    if ((taskForm.id || taskForm.localId) && !canEditProjectItems) { setNotice('Brak uprawnienia projects.edit.'); return; }
    const tid = taskForm.id ?? taskForm.localId;
    const completed = isCompletedStatus(taskForm.status);
    const payload = completed
      ? { ...taskForm, archived: false, completed_at: taskForm.completed_at || new Date().toISOString() }
      : { ...taskForm, archived: false, completed_at: null };
    const result = tid ? await updateProjectTask(tid, payload) : await createProjectTask(payload);
    if (result.error) { setNotice(humanizeError(result.error, 'Błąd zapisu zadania')); return; }
    setTaskEditorOpen(false);
    setEditingTask(null);
    await loadPanelData();
    onRefreshProject?.();
    if (result.data) onSelectTask?.(result.data);
  };

  const toggleTaskDone = async (task) => {
    if (!task) return;
    if (!canEditProjectItems) { setNotice('Brak uprawnienia projects.edit.'); return; }
    const tid = task.id ?? task.localId;
    const done = isCompletedStatus(task.status);
    const payload = done
      ? { ...task, status: WORK_STATUSES[0], archived: false, completed_at: null }
      : { ...task, status: WORK_DONE_STATUS, archived: false, completed_at: task.completed_at || new Date().toISOString() };
    setTasks((current) => current.map((item) => String(item.id ?? item.localId) === String(tid) ? { ...item, ...payload } : item));
    const result = await updateProjectTask(tid, payload);
    if (result?.error) setNotice(humanizeError(result.error, 'Błąd zmiany statusu zadania'));
    await loadPanelData();
  };

  const comparePanelTasks = (a, b) => {
    const aOrder = Number.isFinite(Number(a?.sort_order)) ? Number(a.sort_order) : 100;
    const bOrder = Number.isFinite(Number(b?.sort_order)) ? Number(b.sort_order) : 100;
    if (aOrder !== bOrder) return aOrder - bOrder;
    return String(a?.created_at ?? '').localeCompare(String(b?.created_at ?? ''));
  };

  const showPanelLoading = loading && loadedProjectKey !== String(projectId);
  const displayTasks = tasks.filter((task) => !task.archived || isCompletedStatus(task.status));
  const tasksBySection = (sectionId) => displayTasks
    .filter((task) => String(task.section_id ?? '') === String(sectionId ?? ''))
    .sort(comparePanelTasks);
  const unsectionedTasks = displayTasks.filter((task) => !task.section_id).sort(comparePanelTasks);

  const addSection = async () => {
    if (!canCreateProjectItems) { setNotice('Brak uprawnienia projects.create.'); return; }
    const sectionName = newSectionName.trim();
    if (!sectionName) { setSectionNameError('Podaj nazwę sekcji.'); return; }
    if (sectionName.length > 100) { setSectionNameError('Nazwa sekcji może mieć maksymalnie 100 znaków.'); return; }
    const result = await createProjectSection(
      projectId,
      sectionName,
      (sections.length + 1) * 10,
      getDefaultProjectSectionAccentColor(sectionName)
    );
    if (result.error) { setSectionNameError(result.error.message); return; }
    setNewSectionName('');
    setSectionModalOpen(false);
    await loadPanelData();
  };

  const saveSectionName = async (section, nextName) => {
    if (!canEditProjectItems) { setNotice('Brak uprawnienia projects.edit.'); return false; }
    const sid = section.id ?? section.localId;
    const result = await updateProjectSection(sid, nextName, section);
    if (result.error) {
      setNotice(humanizeError(result.error, 'Nie udało się zapisać nazwy sekcji'));
      return false;
    }
    setSections((prev) => prev.map((item) => (
      String(item.id ?? item.localId) === String(sid) ? { ...item, name: nextName.trim() } : item
    )));
    setSectionRenameTarget(null);
    await loadPanelData();
    onRefreshProject?.();
    return true;
  };

  const openSectionRename = (section) => {
    if (!canEditProjectItems) return;
    setSectionMenu(null);
    setSectionRenameTarget(section);
  };

  const saveSectionColor = async (section, nextColor) => {
    if (!canEditProjectItems) { setNotice('Brak uprawnienia projects.edit.'); return; }
    const sid = section.id ?? section.localId;
    const normalized = normalizeAccentColor(nextColor);
    if (!normalized) return;
    setSections((prev) => prev.map((item) => (
      String(item.id ?? item.localId) === String(sid) ? { ...item, header_color: normalized } : item
    )));
    setSectionMenu((prev) => (
      prev && String(prev.section.id ?? prev.section.localId) === String(sid)
        ? { ...prev, section: { ...prev.section, header_color: normalized } }
        : prev
    ));
    const result = await updateProjectSection(sid, { header_color: normalized }, section);
    if (result.error) {
      setNotice(humanizeError(result.error, 'Nie udało się zapisać koloru sekcji'));
      return;
    }
    setSectionMenu(null);
    await loadPanelData();
  };

  const resetSectionColor = async (section) => {
    if (!canEditProjectItems) { setNotice('Brak uprawnienia projects.edit.'); return; }
    const sid = section.id ?? section.localId;
    const result = await updateProjectSection(sid, { header_color: null }, section);
    if (result.error) {
      setNotice(humanizeError(result.error, 'Nie udało się przywrócić koloru sekcji'));
      return;
    }
    setSectionMenu(null);
    await loadPanelData();
  };

  const openSectionMenu = (event, section) => {
    if (!canCreateProjectItems && !canEditProjectItems && !canDeleteProjectItems) return;
    event.preventDefault();
    event.stopPropagation();
    setSectionMenu({ x: event.clientX, y: event.clientY, section });
  };

  const toggleSection = (key) => {
    setCollapsedSections((current) => {
      const next = new Set(current);
      if (next.has(String(key))) next.delete(String(key));
      else next.add(String(key));
      return next;
    });
  };

  const removeSection = async (section, sectionTasks = []) => {
    if (!canDeleteProjectItems) { setNotice('Brak uprawnienia projects.delete.'); return; }
    const sid = String(section.id ?? section.localId);
    setSectionMenu(null);
    if (sectionTasks.length > 0) {
      setConfirmDialog({
        title: 'Nie można usunąć sekcji',
        message: 'Ta sekcja zawiera zadania. Przenieś lub usuń zadania przed usunięciem sekcji.',
        confirmLabel: 'Rozumiem',
        cancelLabel: 'Zamknij',
        variant: 'secondary',
        onConfirm: () => setConfirmDialog(null),
        onCancel: () => setConfirmDialog(null)
      });
      return;
    }
    setConfirmDialog({
      title: 'Usuń sekcję',
      message: `Czy na pewno usunąć sekcję "${section.name}"?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        setNotice('');
        const result = await deleteProjectSection(section.id ?? section.localId);
        if (result.error) {
          setNotice(humanizeError(result.error, 'Nie udało się usunąć sekcji'));
          return;
        }
        setCollapsedSections((current) => {
          const next = new Set(current);
          next.delete(sid);
          return next;
        });
        await loadPanelData();
        onRefreshProject?.();
      }
    });
  };

  const openEditSectionItem = (task) => {
    if (!canEditProjectItems) return;
    setTaskContextMenu(null);
    onOpenTask?.(task);
  };

  const openTaskContextMenu = (event, task) => {
    if (!canEditProjectItems && !canCreateProjectItems && !canDeleteProjectItems) return;
    event.preventDefault();
    event.stopPropagation();
    setTaskContextMenu({ x: event.clientX, y: event.clientY, task, target: event.currentTarget ?? null });
  };

  const addCommentToTask = (task) => {
    setTaskContextMenu(null);
    onOpenTask?.(task, { focusComments: true });
  };

  const deletePanelTask = (task) => {
    if (!canDeleteProjectItems) { setNotice('Brak uprawnienia projects.delete.'); return; }
    setTaskContextMenu(null);
    setConfirmDialog({
      title: 'Usuń zadanie',
      message: `Usunąć zadanie "${task.title}"?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        const result = await deleteProjectTask(task.id ?? task.localId, task);
        if (result.error) {
          setNotice(humanizeError(result.error, 'Błąd usuwania zadania'));
          return;
        }
        await loadPanelData();
        onRefreshProject?.();
      }
    });
  };

  const getTaskKey = (task) => String(task?.id ?? task?.localId ?? '');
  const getSectionKey = (sectionId) => String(sectionId ?? '');

  const getTaskDropIndex = (event, sectionId) => {
    const item = event.currentTarget;
    const sectionTasks = tasksBySection(sectionId);
    const targetTaskId = item.dataset.taskKey;
    const targetIndex = sectionTasks.findIndex((task) => getTaskKey(task) === targetTaskId);
    if (targetIndex < 0) return null;
    const rect = item.getBoundingClientRect();
    const midpoint = rect.top + rect.height / 2;
    const sourceIndex = sectionTasks.findIndex((task) => getTaskKey(task) === taskDragRef.current?.taskKey);
    if (sourceIndex < 0) return event.clientY > midpoint ? targetIndex + 1 : targetIndex;
    if (sourceIndex === targetIndex) return null;
    if (sourceIndex < targetIndex) {
      return event.clientY > midpoint ? targetIndex + 1 : targetIndex;
    }
    return event.clientY < midpoint ? targetIndex : targetIndex + 1;
  };

  const startTaskDrag = (event, task, sectionId) => {
    if (!canEditProjectItems) {
      event.preventDefault();
      return;
    }
    if (event.target.closest('.project-task-done-toggle, .project-detail-task-comments')) {
      event.preventDefault();
      return;
    }
    const taskKey = getTaskKey(task);
    const sectionKey = getSectionKey(sectionId);
    const sectionTasks = tasksBySection(sectionId);
    const sourceIndex = sectionTasks.findIndex((item) => getTaskKey(item) === taskKey);
    taskDragRef.current = { taskKey, sectionKey, sourceIndex, dropTargetIndex: sourceIndex };
    suppressTaskClickRef.current = true;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', taskKey);
    setTaskDragState({ taskKey, sectionKey, sourceIndex, dropTargetIndex: sourceIndex });
    console.info('[Project task reorder] drag start', { draggedTaskId: taskKey, sourceIndex, sectionId: sectionId || null });
  };

  const updateTaskDragTarget = (event, sectionId, index) => {
    const sectionKey = getSectionKey(sectionId);
    const drag = taskDragRef.current;
    if (!drag) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    if (index == null) return;
    const sectionTasks = tasksBySection(sectionId);
    const sourceIndex = Number.isFinite(drag.sourceIndex)
      ? drag.sourceIndex
      : sectionTasks.findIndex((task) => getTaskKey(task) === drag.taskKey);
    const dropTargetIndex = Math.min(Math.max(Number.isFinite(index) ? index : sectionTasks.length, 0), sectionTasks.length);
    if (!Number.isFinite(index) && event.target !== event.currentTarget) return;
    const sameSection = drag.sectionKey === sectionKey;
    const finalIndex = sameSection && dropTargetIndex > sourceIndex ? dropTargetIndex - 1 : dropTargetIndex;
    if (sameSection && (sourceIndex < 0 || finalIndex === sourceIndex || dropTargetIndex === drag.dropTargetIndex)) return;
    taskDragRef.current = { ...drag, targetSectionKey: sectionKey, targetSectionId: sectionId || null, targetIndex: dropTargetIndex, dropTargetIndex };
    const targetTask = sectionTasks[Math.min(dropTargetIndex, sectionTasks.length - 1)] ?? null;
    console.debug('[Project task reorder] drag over', {
      draggedTaskId: drag.taskKey,
      targetTaskId: targetTask ? getTaskKey(targetTask) : null,
      sourceIndex,
      targetIndex: dropTargetIndex,
      sectionId: sectionId || null
    });
    setTaskDragState((current) => (
      current && current.sectionKey === sectionKey && current.dropTargetIndex === dropTargetIndex
        ? current
        : { ...taskDragRef.current }
    ));
  };

  const moveProjectTaskToSection = async (task, targetSectionId, targetIndex = null) => {
    if (!canEditProjectItems) { setNotice('Brak uprawnienia projects.edit.'); return false; }
    const taskId = task?.id ?? task?.localId;
    if (!taskId) return false;
    const targetSectionKey = getSectionKey(targetSectionId);
    const sourceSectionKey = getSectionKey(task.section_id);
    const previousTasks = tasks;
    const movingTask = previousTasks.find((item) => getTaskKey(item) === getTaskKey(task)) ?? task;
    const targetTasks = previousTasks
      .filter((item) => getTaskKey(item) !== getTaskKey(movingTask))
      .filter((item) => String(item.project_id) === String(projectId) && getSectionKey(item.section_id) === targetSectionKey)
      .sort(comparePanelTasks);
    const insertIndex = Number.isFinite(targetIndex)
      ? Math.min(Math.max(targetIndex, 0), targetTasks.length)
      : targetTasks.length;
    const movedTask = { ...movingTask, section_id: targetSectionId || null };
    targetTasks.splice(insertIndex, 0, movedTask);
    const nextOrderMap = new Map(targetTasks.map((item, index) => [getTaskKey(item), (index + 1) * 10]));
    const optimisticMovedTask = { ...movedTask, sort_order: nextOrderMap.get(getTaskKey(movedTask)) ?? movedTask.sort_order };

    setCollapsedSections((current) => {
      const next = new Set(current);
      next.delete(targetSectionKey || '__unsectioned__');
      return next;
    });
    setTasks((current) => current.map((item) => {
      const key = getTaskKey(item);
      if (key === getTaskKey(movedTask)) return optimisticMovedTask;
      if (String(item.project_id) === String(projectId) && getSectionKey(item.section_id) === targetSectionKey && nextOrderMap.has(key)) {
        return { ...item, sort_order: nextOrderMap.get(key) };
      }
      return item;
    }));
    onTaskChanged?.(optimisticMovedTask);

    const payload = { ...movingTask, section_id: targetSectionId || null, sort_order: optimisticMovedTask.sort_order };
    const updateResult = await updateProjectTask(taskId, payload);
    if (updateResult.error) {
      setTasks(previousTasks);
      onTaskChanged?.(movingTask);
      setNotice(humanizeError(updateResult.error, 'Nie udało się zmienić sekcji zadania'));
      return false;
    }

    const savedMovedTask = updateResult.data ?? optimisticMovedTask;
    const orderedTargetTasks = targetTasks.map((item) => (
      getTaskKey(item) === getTaskKey(movedTask)
        ? { ...savedMovedTask, sort_order: nextOrderMap.get(getTaskKey(item)) }
        : { ...item, sort_order: nextOrderMap.get(getTaskKey(item)) }
    ));
    const reorderResult = await reorderProjectTasksInSection(projectId, targetSectionId || null, orderedTargetTasks);
    if (reorderResult.error) {
      await updateProjectTask(taskId, { ...movingTask, section_id: sourceSectionKey || null, sort_order: movingTask.sort_order });
      setTasks(previousTasks);
      onTaskChanged?.(movingTask);
      setNotice(humanizeError(reorderResult.error, 'Nie udało się zapisać kolejności zadań'));
      return false;
    }

    const finalMovedTask = { ...savedMovedTask, section_id: targetSectionId || null, sort_order: optimisticMovedTask.sort_order };
    setTasks((current) => current.map((item) => getTaskKey(item) === getTaskKey(finalMovedTask) ? { ...item, ...finalMovedTask } : item));
    onTaskChanged?.(finalMovedTask);
    setNotice('');
    return true;
  };

  const finishTaskDrop = async (event, sectionId, sectionTasks) => {
    if (!canEditProjectItems) {
      event.preventDefault();
      return;
    }
    const sectionKey = getSectionKey(sectionId);
    const drag = taskDragRef.current;
    if (!drag) return;
    event.preventDefault();
    event.stopPropagation();
    const movedTask = tasks.find((task) => getTaskKey(task) === drag.taskKey);
    const fromSectionKey = drag.sectionKey;
    const targetSectionKey = sectionKey;
    const fromIndex = sectionTasks.findIndex((task) => getTaskKey(task) === drag.taskKey);
    const rawTargetIndex = Number.isFinite(drag.dropTargetIndex) ? drag.dropTargetIndex : sectionTasks.length;
    const sameSection = fromSectionKey === targetSectionKey;
    const targetIndex = sameSection && rawTargetIndex > fromIndex ? rawTargetIndex - 1 : rawTargetIndex;
    const targetTask = sectionTasks[Math.min(rawTargetIndex, sectionTasks.length - 1)] ?? null;
    console.info('[Project task reorder] drop', {
      draggedTaskId: drag.taskKey,
      targetTaskId: targetTask ? getTaskKey(targetTask) : null,
      sourceIndex: fromIndex,
      targetIndex,
      rawTargetIndex,
      sectionId: sectionId || null
    });
    setTaskDragState(null);
    taskDragRef.current = null;
    window.setTimeout(() => { suppressTaskClickRef.current = false; }, 0);
    if (!movedTask || targetIndex < 0) return;
    if (!sameSection) {
      await moveProjectTaskToSection(movedTask, sectionId || null, rawTargetIndex);
      return;
    }
    if (fromIndex < 0 || fromIndex === targetIndex) return;
    const previousTasks = tasks;
    const nextSectionTasks = [...sectionTasks];
    const [reorderedTask] = nextSectionTasks.splice(fromIndex, 1);
    nextSectionTasks.splice(Math.min(targetIndex, nextSectionTasks.length), 0, reorderedTask);
    const nextOrderMap = new Map(nextSectionTasks.map((task, index) => [getTaskKey(task), (index + 1) * 10]));
    console.info('[Project task reorder] next order', {
      sectionId: sectionId || null,
      order: nextSectionTasks.map((task, index) => ({
        taskId: getTaskKey(task),
        title: task.title,
        sort_order: (index + 1) * 10
      }))
    });
    setTasks((current) => current.map((task) => {
      const taskKey = getTaskKey(task);
      return String(task.project_id) === String(projectId)
        && getSectionKey(task.section_id) === sectionKey
        && nextOrderMap.has(taskKey)
          ? { ...task, sort_order: nextOrderMap.get(taskKey) }
          : task;
    }));
    const result = await reorderProjectTasksInSection(projectId, sectionId || null, nextSectionTasks);
    console.info('[Project task reorder] save result', {
      sectionId: sectionId || null,
      error: result.error ?? null,
      local: result.local ?? false
    });
    if (result.error) {
      console.error('[Project task reorder] Supabase error', result.error);
      setTasks(previousTasks);
      setNotice(humanizeError(result.error, 'Nie udało się zapisać kolejności zadań'));
      return;
    }
    setNotice('');
    await loadPanelData();
  };

  const endTaskDrag = () => {
    setTaskDragState(null);
    taskDragRef.current = null;
    window.setTimeout(() => { suppressTaskClickRef.current = false; }, 0);
  };

  const handleSectionItemMainClick = (task) => {
    if (suppressTaskClickRef.current) return;
    onSelectTask?.(task);
    if (taskInspectorOpen && String(selectedTaskKey ?? '') !== getTaskKey(task)) {
      onOpenTask?.(task);
    }
  };

  const handleSectionItemMainDoubleClick = (event, task) => {
    if (suppressTaskClickRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    onOpenTask?.(task);
  };

  const progressTasks = tasks.filter((task) => !task.archived);
  const progressTotal = progressTasks.length;
  const progressDone = progressTasks.filter((task) => isCompletedStatus(task.status)).length;

  const renderTask = (task, sectionId, index) => {
    const taskKey = String(task.id ?? task.localId);
    const sectionKey = getSectionKey(sectionId);
    const comments = commentCounts[taskKey] ?? 0;
    const latestComment = latestComments[taskKey] ?? null;
    const hasComments = comments > 0;
    const done = isCompletedStatus(task.status);
    const dragging = taskDragState?.taskKey === taskKey;
    const activeDropSectionKey = taskDragState?.targetSectionKey ?? taskDragState?.sectionKey;
    const dropTargetIndex = activeDropSectionKey === sectionKey ? taskDragState.dropTargetIndex : null;
    const dropBefore = dropTargetIndex === index;
    const dropAfter = dropTargetIndex === index + 1;
    return <div
      className={`project-detail-task-item ${done ? 'is-done' : ''} ${String(selectedTaskKey ?? '') === taskKey ? 'is-selected' : ''} ${dragging ? 'is-dragging' : ''} ${dropBefore ? 'is-drop-before' : ''} ${dropAfter ? 'is-drop-after' : ''}`}
      key={taskKey}
      draggable={canEditProjectItems}
      onDragStart={(event) => startTaskDrag(event, task, sectionId)}
      onDragOver={(event) => updateTaskDragTarget(event, sectionId, getTaskDropIndex(event, sectionId))}
      onDragEnd={endTaskDrag}
      data-task-key={taskKey}
      data-section-key={sectionKey}
    >
      <div
        className="project-detail-task-row"
        onContextMenu={(event) => openTaskContextMenu(event, task)}
      >
        {canEditProjectItems && <TaskDoneToggle done={done} onToggle={() => toggleTaskDone(task)} />}
        <button
          type="button"
          className="project-detail-task-main"
          onClick={() => handleSectionItemMainClick(task)}
          onDoubleClick={(event) => handleSectionItemMainDoubleClick(event, task)}
          onKeyDown={(event) => { if (event.key === 'Enter') openEditSectionItem(task); }}
        >
          <strong>{task.title}</strong>
          <span className="project-detail-task-meta">{task.status || '—'}{task.due_date ? ` · ${formatDashboardDate(task.due_date)}` : ''}</span>
          {latestComment?.body && <span className="project-detail-task-comment-preview">{latestComment.author ? `${latestComment.author}: ` : ''}{latestComment.body}</span>}
        </button>
        {team.supported && task.assignee_id && <UserAvatar member={findMember(team.members, task.assignee_id)} />}
        {hasComments && <TaskCommentsBadge count={comments} comments={taskComments[taskKey] ?? []} onOpenAll={() => onOpenTask?.(task, { focusComments: true })} />}
      </div>
    </div>;
  };

  // Menu prawego kliku karty: zmiany zapisywane od razu (workMenu.js).
  const patchPanelTask = async (task, patch) => {
    if (patch.status !== undefined) { await moveTaskToStatus(getTaskKey(task), patch.status); return; }
    if (!canEditProjectItems) { setNotice('Brak uprawnienia projects.edit.'); return; }
    const taskKey = getTaskKey(task);
    const current = tasks.find((item) => getTaskKey(item) === taskKey) ?? task;
    const nextTask = { ...current, ...patch };
    const previousTasks = tasks;
    setTasks((list) => list.map((item) => getTaskKey(item) === taskKey ? nextTask : item));
    const result = await updateProjectTask(current.id ?? current.localId, nextTask);
    if (result.error) {
      setTasks(previousTasks);
      setNotice(humanizeError(result.error, 'Nie udało się zapisać zadania'));
      return;
    }
    onTaskChanged?.(result.data ?? nextTask);
  };

  const moveTaskToStatus = async (taskKey, status) => {
    const task = tasks.find((item) => getTaskKey(item) === taskKey);
    if (!task || task.status === status) return;
    if (!canEditProjectItems) { setNotice('Brak uprawnienia projects.edit.'); return; }
    const done = isCompletedStatus(status);
    const nextTask = { ...task, status, archived: false, completed_at: done ? task.completed_at || new Date().toISOString() : null };
    const previousTasks = tasks;
    setTasks((current) => current.map((item) => getTaskKey(item) === taskKey ? nextTask : item));
    const result = await updateProjectTask(task.id ?? task.localId, nextTask);
    if (result.error) {
      setTasks(previousTasks);
      setNotice(humanizeError(result.error, 'Nie udało się zmienić statusu zadania'));
      return;
    }
    onTaskChanged?.(result.data ?? nextTask);
    onRefreshProject?.();
  };

  const renderStatusBoard = () => {
    const sectionNames = new Map(sections.map((section) => [String(section.id ?? section.localId), section.name]));
    const columns = WORK_STATUSES.filter((status) => status !== 'Anulowane' || displayTasks.some((task) => task.status === status));
    const knownStatuses = new Set(columns);
    return <div className="project-status-board">
      {columns.map((status) => {
        const columnTasks = displayTasks
          .filter((task) => (knownStatuses.has(task.status) ? task.status : WORK_STATUSES[0]) === status)
          .sort(comparePanelTasks);
        const isTarget = statusDrag?.over === status;
        return <section
          key={status}
          className={`project-status-column ${isTarget ? 'is-drag-target' : ''}`}
          onDragOver={(event) => { if (!statusDrag) return; event.preventDefault(); if (statusDrag.over !== status) setStatusDrag({ ...statusDrag, over: status }); }}
          onDrop={(event) => { event.preventDefault(); const key = statusDrag?.taskKey; setStatusDrag(null); if (key) moveTaskToStatus(key, status); }}
        >
          <header className="project-status-column-head">
            <StatusPill value={status} />
            <em>{columnTasks.length}</em>
            {canCreateProjectItems && status === WORK_STATUSES[0] && <button type="button" className="project-detail-section-action" onClick={() => openNewTask(null)} aria-label="Dodaj zadanie" title="Dodaj zadanie"><Plus size={13} /></button>}
          </header>
          <div className="project-status-column-list">
            {columnTasks.map((task) => {
              const taskKey = getTaskKey(task);
              const comments = commentCounts[taskKey] ?? 0;
              const sectionName = task.section_id ? sectionNames.get(String(task.section_id)) : '';
              const member = team.supported ? findMember(team.members, task.assignee_id) : null;
              return <div
                key={taskKey}
                className={`project-status-card ${isCompletedStatus(task.status) ? 'is-done' : ''} ${String(selectedTaskKey ?? '') === taskKey ? 'is-selected' : ''} ${statusDrag?.taskKey === taskKey ? 'is-dragging' : ''}`}
                draggable={canEditProjectItems}
                onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', taskKey); setStatusDrag({ taskKey, over: null }); }}
                onDragEnd={() => setStatusDrag(null)}
                onContextMenu={(event) => openTaskContextMenu(event, task)}
              >
                <button type="button" className="project-status-card-main" onClick={() => handleSectionItemMainClick(task)} onDoubleClick={(event) => handleSectionItemMainDoubleClick(event, task)}>
                  <strong>{task.title}</strong>
                  {sectionName && <span className="project-status-card-section">{sectionName}</span>}
                </button>
                <div className="project-status-card-foot">
                  <span>{task.due_date ? formatDashboardDate(task.due_date) : ''}</span>
                  {comments > 0 && <TaskCommentsBadge count={comments} comments={taskComments[taskKey] ?? []} onOpenAll={() => onOpenTask?.(task, { focusComments: true })} />}
                  {member && <UserAvatar member={member} />}
                </div>
              </div>;
            })}
            {!columnTasks.length && <div className="project-detail-empty">{statusDrag ? 'Upuść tutaj' : 'Brak zadań.'}</div>}
          </div>
        </section>;
      })}
    </div>;
  };

  const renderTaskList = (sectionTasks, sectionId) => {
    const sectionKey = getSectionKey(sectionId);
    const activeDropSectionKey = taskDragState?.targetSectionKey ?? taskDragState?.sectionKey;
    const dropTargetIndex = activeDropSectionKey === sectionKey ? taskDragState.dropTargetIndex : null;
    const items = sectionTasks.map((task, index) => renderTask(task, sectionId, index));
    if (!sectionTasks.length) items.push(<div className="project-detail-empty" key={`empty-${sectionKey}`}>Brak zadań.</div>);
    return <div
      className={`project-detail-task-list ${activeDropSectionKey === sectionKey ? 'is-drag-target' : ''} ${dropTargetIndex === sectionTasks.length ? 'is-drop-at-end' : ''}`}
      onDragOver={(event) => {
        if (!event.target.closest?.('.project-detail-task-item')) updateTaskDragTarget(event, sectionId, sectionTasks.length);
      }}
      onDrop={(event) => finishTaskDrop(event, sectionId, sectionTasks)}
    >
      {items}
    </div>;
  };

  if (!embedded && collapsed) {
    return <aside className="project-details-collapsed" onClick={onToggleCollapse}>
      <button type="button" onClick={(event) => { event.stopPropagation(); onToggleCollapse(); }} title="Pokaż szczegóły"><ChevronRight size={15} /></button>
    </aside>;
  }

  const PanelTag = embedded ? 'section' : 'aside';
  const showUnsectionedSection = sections.length === 0 || unsectionedTasks.length > 0 || Boolean(taskDragState);
  return <PanelTag className={`project-details-panel ${embedded ? 'project-board-panel' : ''}`} style={{ ...(style ?? {}), ...(embedded ? {} : { width: `${width}px` }), ...(projectAccentColor ? { '--project-accent-color': projectAccentColor } : {}) }}>
    {embedded
      ? onResizeStart && <div className="projects-columns-splitter" onMouseDown={onResizeStart} title="Zmień szerokość kolumn" />
      : <div className="project-details-splitter" onMouseDown={onResizeStart} title="Zmień szerokość panelu" />}
    {projectAccentColor && <div className="project-accent-bar" aria-hidden="true" />}
    <div className="project-details-header">
      {!embedded && <button type="button" className="project-icon-action" onClick={onToggleCollapse} aria-label="Zwiń panel" title="Zwiń panel"><ChevronLeft size={15} /></button>}
      <div className="project-board-heading">
        <span className="project-details-type">Projekt</span>
        <strong className="project-details-title"><span>{project ? projectTitle : 'Wybierz projekt'}</span></strong>
        {project && <span className="project-board-meta">
          <StatusPill value={project.status || 'Planowany'} />
          {project.clients?.name && <span>{project.clients.name}</span>}
          <span>{project.due_date ? `Termin ${formatDashboardDate(project.due_date)}` : 'Bez terminu'}</span>
        </span>}
        {project && progressTotal > 0 && <span className="project-board-progress" title={`Zrobione ${progressDone} z ${progressTotal}`}>
          <span className="project-board-progress-bar"><span style={{ width: `${Math.round((progressDone / progressTotal) * 100)}%` }} /></span>
          <small>{progressDone} z {progressTotal} zadań</small>
        </span>}
      </div>
      {embedded && project && canEditProjectItems && onEditProject && <button type="button" className="project-icon-action project-board-edit-action" onClick={() => onEditProject(project)} aria-label="Edytuj projekt" title="Edytuj projekt"><Pencil size={14} /></button>}
    </div>
    {!project && <EmptyState title="Wybierz projekt z listy." />}
    {project && <div className="project-details-body">
      <div className="project-details-toolbar project-board-actions">
        {canCreateProjectItems && <AppButton variant="primary" className="module-action-button project-board-action-button" onClick={() => openNewTask(null)}><Plus size={15} />Dodaj zadanie</AppButton>}
        {canCreateProjectItems && boardMode === 'sections' && <AppButton variant="secondary" className="module-action-button project-board-action-button" onClick={() => { setNewSectionName(''); setSectionNameError(''); setSectionModalOpen(true); }}><Columns3 size={15} />Dodaj sekcję</AppButton>}
        <div className="work-type-switch project-board-mode-switch phone-hide" role="group" aria-label="Układ tablicy">
          <button type="button" className={boardMode === 'sections' ? 'active' : ''} aria-pressed={boardMode === 'sections'} onClick={() => setBoardMode('sections')}><Rows3 size={15} />Sekcje</button>
          <button type="button" className={boardMode === 'status' ? 'active' : ''} aria-pressed={boardMode === 'status'} onClick={() => setBoardMode('status')}><KanbanSquare size={15} />Statusy</button>
        </div>
      </div>
      <div className="project-details-body-scroll">
        {notice && <div className="notice">{notice}</div>}
        {showPanelLoading && <div className="loading-line">Ładowanie szczegółów projektu...</div>}
        {!showPanelLoading && boardMode === 'status' && !isPhoneBoard && renderStatusBoard()}
        {!showPanelLoading && (boardMode !== 'status' || isPhoneBoard) && <div className="project-detail-sections">
        {sections.map((section) => {
          const sid = String(section.id ?? section.localId);
          const sectionTasks = tasksBySection(sid);
          const sectionCollapsed = collapsedSections.has(sid);
          return <section className="project-detail-section" key={sid}>
            <div
              className="project-detail-section-head is-colored"
              style={getProjectSectionHeadStyle(section, colorTheme)}
              onDragOver={(event) => updateTaskDragTarget(event, sid, sectionTasks.length)}
              onDrop={(event) => finishTaskDrop(event, sid, sectionTasks)}
              onContextMenu={(event) => openSectionMenu(event, section)}
            >
              <button type="button" className="project-detail-section-toggle" onClick={() => toggleSection(sid)}>
                <span>{sectionCollapsed ? '▸' : '▾'}</span><strong onDoubleClick={(event) => { event.stopPropagation(); openSectionRename(section); }}>{section.name}</strong><em>({sectionTasks.length})</em>
              </button>
              {canCreateProjectItems && <button type="button" className="project-detail-section-action" onClick={(event) => { event.stopPropagation(); openNewTask(sid); }} aria-label={`Dodaj zadanie do sekcji ${section.name}`} title="Dodaj zadanie do sekcji"><Plus size={13} /></button>}
              {(canEditProjectItems || canDeleteProjectItems) && <button type="button" className="project-detail-section-action" onClick={(event) => openSectionMenu(event, section)} aria-label={`Więcej: sekcja ${section.name}`} title="Więcej (zmień nazwę, kolor, usuń)"><MoreHorizontal size={14} /></button>}
            </div>
            {!sectionCollapsed && renderTaskList(sectionTasks, sid)}
          </section>;
        })}
        {showUnsectionedSection && <section className="project-detail-section">
          <div className="project-detail-section-head is-colored" style={getProjectSectionHeadStyle({ name: 'Bez sekcji' }, colorTheme, { unsectioned: true })} onDragOver={(event) => updateTaskDragTarget(event, null, unsectionedTasks.length)} onDrop={(event) => finishTaskDrop(event, null, unsectionedTasks)}>
            <button type="button" className="project-detail-section-toggle" onClick={() => toggleSection('__unsectioned__')}>
              <span>{collapsedSections.has('__unsectioned__') ? '▸' : '▾'}</span><strong>Bez sekcji</strong><em>({unsectionedTasks.length})</em>
            </button>
          </div>
          {!collapsedSections.has('__unsectioned__') && renderTaskList(unsectionedTasks, null)}
        </section>}
      </div>}
      </div>
    </div>}
    {taskEditorOpen && <ProjectTaskEditor task={editingTask} projectId={projectId} sections={sections} workPriorities={workPriorities} onClose={() => { setTaskEditorOpen(false); setEditingTask(null); }} onSave={saveTask} permissions={permissions} commentAuthor={commentAuthor} canManageAllComments={canManageAllComments} />}
    {sectionModalOpen && <ModalFrame className="project-section-modal" title="Nowa sekcja" onClose={() => setSectionModalOpen(false)} footer={<><ButtonSecondary onClick={() => setSectionModalOpen(false)}>Anuluj</ButtonSecondary><ButtonPrimary onClick={addSection}><Plus size={15} />Dodaj</ButtonPrimary></>}>
      <FormField label="Nazwa sekcji" error={sectionNameError}>
        <AppInput value={newSectionName} onChange={(event) => { setNewSectionName(event.target.value.slice(0, 100)); setSectionNameError(''); }} onKeyDown={(event) => { if (event.key === 'Enter') addSection(); }} maxLength={100} autoFocus />
      </FormField>
    </ModalFrame>}
    {sectionMenu && <ProjectSectionContextMenu
      section={sectionMenu.section}
      x={sectionMenu.x}
      y={sectionMenu.y}
      colorTheme={colorTheme}
      onClose={() => setSectionMenu(null)}
      onChangeColor={canEditProjectItems ? (nextColor) => saveSectionColor(sectionMenu.section, nextColor) : null}
      onResetColor={canEditProjectItems ? () => resetSectionColor(sectionMenu.section) : null}
      onAddTask={canCreateProjectItems ? () => {
        const sid = sectionMenu.section.id ?? sectionMenu.section.localId;
        setSectionMenu(null);
        openNewTask(sid);
      } : null}
      onRename={canEditProjectItems ? () => openSectionRename(sectionMenu.section) : null}
      onDelete={canDeleteProjectItems ? () => {
        const section = sectionMenu.section;
        removeSection(section, tasksBySection(String(section.id ?? section.localId)));
      } : null}
    />}
    {sectionRenameTarget && <ProjectSectionRenameModal
      section={sectionRenameTarget}
      onClose={() => setSectionRenameTarget(null)}
      onSave={(nextName) => saveSectionName(sectionRenameTarget, nextName)}
    />}
    {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
    {taskContextMenu && <AppRowContextMenu
      x={taskContextMenu.x}
      y={taskContextMenu.y}
      target={taskContextMenu.target}
      title={String(taskContextMenu.task?.title ?? '').trim() || 'Zadanie'}
      subtitle={[taskContextMenu.task?.status, taskContextMenu.task?.section_id ? sections.find((section) => String(section.id) === String(taskContextMenu.task.section_id))?.name : '', taskContextMenu.task?.due_date ? `termin ${formatDashboardDate(taskContextMenu.task.due_date)}` : ''].filter(Boolean).join(' · ')}
      onClose={() => setTaskContextMenu(null)}
      items={[
        { key: 'edit', label: 'Pokaż szczegóły', icon: FolderOpen, visible: canEditProjectItems, onClick: () => openEditSectionItem(taskContextMenu.task) },
        { key: 'comment', label: 'Dodaj komentarz', icon: MessageSquare, visible: canCreateProjectItems, onClick: () => addCommentToTask(taskContextMenu.task) },
        ...buildWorkQuickItems({
          item: taskContextMenu.task,
          canEdit: canEditProjectItems,
          priorities: workPriorities,
          members: team.members ?? [],
          assigneeSupported: Boolean(team.supported),
          onPatch: (patch) => patchPanelTask(taskContextMenu.task, patch)
        }).map((item, index) => (index === 0 ? { ...item, separator: true } : item)),
        { key: 'move', label: 'Przenieś do sekcji', icon: MoveRight, visible: canEditProjectItems && sections.length > 0, items: [
          ...sections.map((section) => ({ key: `move:${section.id}`, label: section.name || 'Sekcja', active: String(section.id) === String(taskContextMenu.task?.section_id ?? ''), onClick: () => moveProjectTaskToSection(taskContextMenu.task, section.id) })),
          { key: 'move:none', label: 'Bez sekcji', separator: true, active: !taskContextMenu.task?.section_id, onClick: () => moveProjectTaskToSection(taskContextMenu.task, null) }
        ] },
        { key: 'delete', label: 'Usuń', icon: Trash2, danger: true, separator: true, visible: canDeleteProjectItems, onClick: () => deletePanelTask(taskContextMenu.task) }
      ]}
    />}
  </PanelTag>;
}
