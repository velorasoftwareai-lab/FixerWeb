import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AssigneeSelect, useTeam } from '../../shared/team.jsx';
import { CheckCheck, ChevronLeft, ChevronRight, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTextarea, SaveStatusIndicator, FormField, EmptyState } from '../../design-system';
import { DEFAULT_ORGANIZER_CATEGORIES } from '../../services/organizerService';
import { fetchProjectSections, WORK_STATUSES, WORK_DONE_STATUS, getDefaultWorkPriority, isCompletedStatus, normalizeWorkPriority, normalizeWorkStatus } from '../../services/projectsService';
import { DEFAULT_WORK_PRIORITIES } from '../../services/workDictionariesService';
import { formatDashboardDate } from '../dashboard/dashboardHelpers.js';
import { ProjectTaskInlineComments, SimpleTaskComments } from './ProjectTaskComments.jsx';
import { generateNextProjectNumber } from './ProjectTaskEditor.jsx';
import { PROJECT_TASK_INSPECTOR_COLLAPSED_KEY, PROJECT_TASK_INSPECTOR_COMMENTS_COLLAPSED_KEY, PROJECT_TASK_INSPECTOR_DESCRIPTION_KEY, SIMPLE_TASK_INSPECTOR_COMMENTS_COLLAPSED_KEY, getProjectTaskInspectorFieldStorageKey, getProjectTaskInspectorSplitStorageKey, getProjectTaskInspectorTaskStorageKey, getSavedProjectTaskInspectorDetailsCollapsed, useProjectTaskInspectorSplit } from './projectLayout.js';
import { AppRowContextMenu, resolveProjectAccentColor } from './projectUi.jsx';
import { formatServiceDateTime } from '../service/ServiceOrderEditor.jsx';
import { humanizeError } from '../../shared/validation.js';

export function ProjectInspectorPanel({ project, collapsed, width, onResizeStart, onToggleCollapse, onClose, onAutoSaveProject, autosaveRef = null, allProjects = [], documentSettings, workPriorities = DEFAULT_WORK_PRIORITIES, colorTheme = 'dark', permissions = { edit: true } }) {
  const team = useTeam();
  const projectId = project?.id ?? project?.localId;
  const [form, setForm] = useState(() => ({}));
  const [notice, setNotice] = useState('');
  const autosaveTimerRef = useRef(null);
  const formRef = useRef({});
  const dirtyRef = useRef(false);
  const savingRef = useRef(Promise.resolve());
  const canEditProjectItems = permissions.edit === true;

  const buildFormFromProject = () => {
    const safeProject = project ?? {};
    return {
      project_number: String(safeProject.project_number ?? generateNextProjectNumber(allProjects, documentSettings)),
      name: String(safeProject.name ?? ''),
      description: String(safeProject.description ?? ''),
      client_id: safeProject.client_id ?? '',
      status: normalizeWorkStatus(safeProject.status) || WORK_STATUSES[0],
      priority: normalizeWorkPriority(safeProject.priority) || getDefaultWorkPriority(),
      start_date: safeProject.start_date ?? '',
      due_date: safeProject.due_date ?? '',
      notes: String(safeProject.notes ?? ''),
      accent_color: resolveProjectAccentColor(safeProject) ?? '',
      archived: Boolean(safeProject.archived),
      completed_at: safeProject.completed_at ?? null,
      ...(safeProject.owner_id !== undefined ? { owner_id: safeProject.owner_id ?? null } : {}),
      ...(project ? { id: project.id, localId: project.localId, created_at: project.created_at } : {})
    };
  };

  const clearAutosaveTimer = () => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  };

  const saveDraft = (draft = formRef.current) => {
    if (!canEditProjectItems) return savingRef.current;
    const draftProjectId = draft?.id ?? draft?.localId;
    if (!draftProjectId || !dirtyRef.current) return savingRef.current;
    if (!String(draft.name ?? '').trim()) {
      setNotice('Nazwa projektu jest wymagana.');
      return savingRef.current;
    }

    dirtyRef.current = false;
    const payload = {
      ...draft,
      project_number: String(draft.project_number ?? '').trim() || generateNextProjectNumber(allProjects, documentSettings),
      client_id: draft.client_id || null
    };
    savingRef.current = savingRef.current.then(async () => {
      try {
        const result = await onAutoSaveProject?.(payload);
        if (result?.error) {
          dirtyRef.current = true;
          setNotice(humanizeError(result.error, 'Błąd zapisu projektu'));
          return;
        }
        setNotice('');
      } catch (error) {
        dirtyRef.current = true;
        setNotice(humanizeError(error, 'Błąd zapisu projektu'));
      }
    });
    return savingRef.current;
  };

  const flushPendingChanges = () => {
    clearAutosaveTimer();
    return saveDraft(formRef.current);
  };

  useEffect(() => {
    flushPendingChanges();
    const nextForm = buildFormFromProject();
    formRef.current = nextForm;
    dirtyRef.current = false;
    setForm(nextForm);
    setNotice('');
    return () => { flushPendingChanges(); };
  }, [projectId]);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    if (!autosaveRef) return undefined;
    autosaveRef.current = { flush: flushPendingChanges };
    return () => {
      flushPendingChanges();
      autosaveRef.current = null;
    };
  }, [autosaveRef, projectId]);

  useEffect(() => {
    const handleBeforeUnload = () => { flushPendingChanges(); };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const scheduleSave = (delay = 700) => {
    clearAutosaveTimer();
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      saveDraft(formRef.current);
    }, delay);
  };

  const set = (field, value, options = {}) => {
    if (!canEditProjectItems) return;
    const next = { ...formRef.current, [field]: value };
    formRef.current = next;
    dirtyRef.current = true;
    setForm(next);
    if (options.immediate) {
      window.setTimeout(() => {
        clearAutosaveTimer();
        saveDraft(formRef.current);
      }, 0);
      return;
    }
    scheduleSave();
  };

  if (collapsed) {
    return <aside className="project-details-collapsed" onClick={onToggleCollapse}>
      <button type="button" onClick={(event) => { event.stopPropagation(); onToggleCollapse(); }} title="Pokaż szczegóły"><ChevronRight size={15} /></button>
    </aside>;
  }

  return <aside className="project-details-panel project-inspector-panel" style={{ width: `${width}px` }}>
    <div className="project-details-splitter" onMouseDown={onResizeStart} title="Zmień szerokość panelu" />
    <div className="project-details-header">
      <button type="button" className="project-icon-action" onClick={onToggleCollapse} aria-label="Zwiń panel" title="Zwiń panel"><ChevronLeft size={15} /></button>
      <div>
        <span className="project-details-type">Projekt</span>
        <strong className="project-details-title"><span>{project ? (String(project.name ?? '').trim() || 'Projekt bez nazwy') : 'Wybierz projekt'}</span></strong>
        {project && <span>{project.status || '—'} · Termin: {project.due_date || 'brak'}</span>}
      </div>
      <button type="button" className="project-icon-action project-details-close" onClick={onClose} aria-label="Zamknij panel" title="Zamknij panel"><X size={15} /></button>
    </div>
    {!project && <EmptyState title="Wybierz projekt z listy." />}
    {project && <div className="project-details-body">
      <div className="project-details-body-scroll project-inspector-fields">
        {notice && <div className="notice">{notice}</div>}
        {!canEditProjectItems && <div className="notice">Tryb tylko do odczytu: brak uprawnienia projects.edit.</div>}
        <FormField label="Nazwa projektu *">
          <AppInput value={form.name ?? ''} onChange={(event) => set('name', event.target.value)} readOnly={!canEditProjectItems} />
        </FormField>
        <div className="project-inspector-grid">
          <FormField label="Status">
            <AppSelect value={normalizeWorkStatus(form.status)} onChange={(event) => set('status', event.target.value, { immediate: true })} disabled={!canEditProjectItems}>
              {WORK_STATUSES.map((status) => <option key={status}>{status}</option>)}
            </AppSelect>
          </FormField>
          <FormField label="Priorytet">
            <AppSelect value={normalizeWorkPriority(form.priority)} onChange={(event) => set('priority', event.target.value, { immediate: true })} disabled={!canEditProjectItems}>
              {workPriorities.map((priority) => <option key={priority}>{priority}</option>)}
            </AppSelect>
          </FormField>
          {team.supported && <FormField label="Opiekun projektu"><AssigneeSelect members={team.members} value={form.owner_id} onChange={(id) => set('owner_id', id, { immediate: true })} disabled={!canEditProjectItems} /></FormField>}
          <FormField label="Start">
            <AppInput type="date" value={form.start_date ?? ''} onChange={(event) => set('start_date', event.target.value, { immediate: true })} readOnly={!canEditProjectItems} />
          </FormField>
          <FormField label="Termin">
            <AppInput type="date" value={form.due_date ?? ''} onChange={(event) => set('due_date', event.target.value, { immediate: true })} readOnly={!canEditProjectItems} />
          </FormField>
        </div>
        <FormField className="project-inspector-textarea-field" label="Opis">
          <AppTextarea resizeKey={`fixer:ui-resize:project-inspector:${projectId}:description`} value={form.description ?? ''} onChange={(event) => set('description', event.target.value)} rows={5} readOnly={!canEditProjectItems} />
        </FormField>
        <FormField className="project-inspector-textarea-field" label="Notatki">
          <AppTextarea resizeKey={`fixer:ui-resize:project-inspector:${projectId}:notes`} value={form.notes ?? ''} onChange={(event) => set('notes', event.target.value)} rows={5} readOnly={!canEditProjectItems} />
        </FormField>
        {project.clients?.name && <div className="project-inspector-related"><span>Klient</span><strong>{project.clients.name}</strong></div>}
        <div className="project-inspector-related"><span>Utworzono</span><strong>{project.created_at ? formatServiceDateTime(project.created_at) : '—'}</strong></div>
      </div>
    </div>}
  </aside>;
}

export function ProjectTaskInspectorPanel({ task, collapsed, width, onResizeStart, onToggleCollapse, onClose, onAutoSaveTask, autosaveRef = null, onDeleteTask, onChanged, workPriorities = DEFAULT_WORK_PRIORITIES, colorTheme = 'dark', permissions = { edit: true, delete: true }, commentAuthor = { author: 'Operator', user_id: null }, canManageAllComments = false, commentsFocusRequest = null, onCommentsFocusHandled = null }) {
  const team = useTeam();
  const taskId = task?.id ?? task?.localId;
  const taskProjectId = task?.project_id;
  const [form, setForm] = useState(() => ({}));
  const [sections, setSections] = useState([]);
  const [notice, setNotice] = useState('');
  const [saveStatus, setSaveStatus] = useState('idle');
  const autosaveTimerRef = useRef(null);
  const formRef = useRef({});
  const dirtyRef = useRef(false);
  const saveRevisionRef = useRef(0);
  const savingRef = useRef(Promise.resolve());
  const splitLayoutRef = useRef(null);
  const splitStorageKey = useMemo(() => getProjectTaskInspectorSplitStorageKey(commentAuthor?.user_id), [commentAuthor?.user_id]);
  const collapseStorageKey = useMemo(() => getProjectTaskInspectorTaskStorageKey(PROJECT_TASK_INSPECTOR_COLLAPSED_KEY, commentAuthor?.user_id, taskId), [commentAuthor?.user_id, taskId]);
  const commentsCollapseStorageKey = useMemo(() => getProjectTaskInspectorTaskStorageKey(PROJECT_TASK_INSPECTOR_COMMENTS_COLLAPSED_KEY, commentAuthor?.user_id, taskId), [commentAuthor?.user_id, taskId]);
  const descriptionResizeKey = useMemo(() => getProjectTaskInspectorFieldStorageKey(PROJECT_TASK_INSPECTOR_DESCRIPTION_KEY, commentAuthor?.user_id), [commentAuthor?.user_id]);
  const { dataSectionHeight, startDataSectionResize } = useProjectTaskInspectorSplit(splitLayoutRef, splitStorageKey);
  const [taskDetailsCollapsed, setTaskDetailsCollapsed] = useState(() => getSavedProjectTaskInspectorDetailsCollapsed(collapseStorageKey));
  const [commentsCollapsed, setCommentsCollapsed] = useState(() => localStorage.getItem(commentsCollapseStorageKey) === 'true');
  const collapseStorageKeyRef = useRef(collapseStorageKey);
  const commentsCollapseStorageKeyRef = useRef(commentsCollapseStorageKey);
  const done = isCompletedStatus(form.status);
  const canEditProjectItems = permissions.edit === true;
  const canDeleteProjectItems = permissions.delete === true;

  const buildFormFromTask = () => {
    const safeTask = task ?? {};
    return {
      title: safeTask.title ?? '',
      description: safeTask.description ?? '',
      status: normalizeWorkStatus(safeTask.status) || WORK_STATUSES[0],
      priority: normalizeWorkPriority(safeTask.priority) || getDefaultWorkPriority(),
      due_date: safeTask.due_date ?? '',
      reminder_at: safeTask.reminder_at ? String(safeTask.reminder_at).slice(0, 16) : '',
      section_id: safeTask.section_id ?? '',
      project_id: safeTask.project_id,
      archived: safeTask.archived,
      completed_at: safeTask.completed_at,
      created_at: safeTask.created_at,
      ...(safeTask.assignee_id !== undefined ? { assignee_id: safeTask.assignee_id ?? null } : {}),
      ...(task ? { id: task.id, localId: task.localId } : {})
    };
  };

  const clearAutosaveTimer = () => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  };

  const saveDraft = (draft = formRef.current) => {
    if (!canEditProjectItems) return savingRef.current;
    const draftTaskId = draft?.id ?? draft?.localId;
    if (!draftTaskId || !dirtyRef.current) return savingRef.current;
    if (!String(draft.title ?? '').trim()) {
      setNotice('Tytuł zadania jest wymagany.');
      setSaveStatus('error');
      return savingRef.current;
    }

    dirtyRef.current = false;
    const saveRevision = saveRevisionRef.current;
    const payload = {
      ...draft,
      section_id: draft.section_id || null,
      reminder_at: draft.reminder_at ? new Date(draft.reminder_at).toISOString() : null
    };
    savingRef.current = savingRef.current.then(async () => {
      try {
        const result = await onAutoSaveTask?.(payload);
        if (result?.error) {
          dirtyRef.current = true;
          setNotice(humanizeError(result.error, 'Błąd zapisu zadania'));
          setSaveStatus('error');
          return;
        }
        setNotice('');
        if (saveRevisionRef.current === saveRevision) setSaveStatus('saved');
      } catch (error) {
        dirtyRef.current = true;
        setNotice(humanizeError(error, 'Błąd zapisu zadania'));
        setSaveStatus('error');
      }
    });
    return savingRef.current;
  };

  const flushPendingChanges = () => {
    clearAutosaveTimer();
    return saveDraft(formRef.current);
  };

  useEffect(() => {
    flushPendingChanges();
    const nextForm = buildFormFromTask();
    formRef.current = nextForm;
    dirtyRef.current = false;
    setForm(nextForm);
    setNotice('');
    setSaveStatus('idle');
    return () => { flushPendingChanges(); };
  }, [taskId]);

  useEffect(() => {
    let cancelled = false;
    const loadSections = async () => {
      if (!taskProjectId) {
        setSections([]);
        return;
      }
      const result = await fetchProjectSections(taskProjectId);
      if (cancelled) return;
      if (result.error) {
        setSections([]);
        setNotice(humanizeError(result.error, 'Nie udało się pobrać sekcji projektu'));
        return;
      }
      setSections(result.data ?? []);
    };
    loadSections();
    return () => { cancelled = true; };
  }, [taskProjectId]);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    if (!autosaveRef) return undefined;
    autosaveRef.current = { flush: flushPendingChanges };
    return () => {
      flushPendingChanges();
      autosaveRef.current = null;
    };
  }, [autosaveRef, taskId]);

  useEffect(() => {
    const handleBeforeUnload = () => { flushPendingChanges(); };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  useEffect(() => {
    setTaskDetailsCollapsed(getSavedProjectTaskInspectorDetailsCollapsed(collapseStorageKey));
  }, [collapseStorageKey]);

  useEffect(() => {
    if (collapseStorageKeyRef.current !== collapseStorageKey) {
      collapseStorageKeyRef.current = collapseStorageKey;
      return;
    }
    localStorage.setItem(collapseStorageKey, taskDetailsCollapsed ? 'true' : 'false');
  }, [collapseStorageKey, taskDetailsCollapsed]);

  useEffect(() => {
    setCommentsCollapsed(localStorage.getItem(commentsCollapseStorageKey) === 'true');
  }, [commentsCollapseStorageKey]);

  useEffect(() => {
    if (commentsCollapseStorageKeyRef.current !== commentsCollapseStorageKey) {
      commentsCollapseStorageKeyRef.current = commentsCollapseStorageKey;
      return;
    }
    localStorage.setItem(commentsCollapseStorageKey, commentsCollapsed ? 'true' : 'false');
  }, [commentsCollapseStorageKey, commentsCollapsed]);

  const scheduleSave = (delay = 700) => {
    clearAutosaveTimer();
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      saveDraft(formRef.current);
    }, delay);
  };

  const set = (field, value, options = {}) => {
    if (!canEditProjectItems) return;
    const next = { ...formRef.current, [field]: value };
    formRef.current = next;
    dirtyRef.current = true;
    saveRevisionRef.current += 1;
    setForm(next);
    setSaveStatus('saving');
    if (options.immediate) {
      window.setTimeout(() => {
        clearAutosaveTimer();
        saveDraft(formRef.current);
      }, 0);
      return;
    }
    scheduleSave();
  };

  if (collapsed) {
    return <aside className="project-details-collapsed" onClick={onToggleCollapse}>
      <button type="button" onClick={(event) => { event.stopPropagation(); onToggleCollapse(); }} title="Pokaż szczegóły"><ChevronRight size={15} /></button>
    </aside>;
  }

  return <aside className="project-details-panel project-inspector-panel" style={{ width: `${width}px` }}>
    <div className="project-details-splitter" onMouseDown={onResizeStart} title="Zmień szerokość panelu" />
    <div className="project-details-header">
      <button type="button" className="project-icon-action" onClick={onToggleCollapse} aria-label="Zwiń panel" title="Zwiń panel"><ChevronLeft size={15} /></button>
      <div>
        <span className="project-details-type">Zadanie</span>
        {task
          ? <TaskTitleInput value={form.title ?? ''} onChange={(value) => set('title', value)} readOnly={!canEditProjectItems} />
          : <strong>Wybierz zadanie</strong>}
        {task && <span>{form.status || '—'} · {form.due_date ? `Termin ${formatDashboardDate(form.due_date)}` : 'Bez terminu'}</span>}
      </div>
      <button type="button" className="project-icon-action project-details-close" onClick={onClose} aria-label="Zamknij panel" title="Zamknij panel"><X size={15} /></button>
    </div>
    {!task && <EmptyState title="Wybierz zadanie." />}
    {task && <div className="project-details-body">
      <div className={`project-task-inspector-layout ${taskDetailsCollapsed ? 'is-details-collapsed' : ''} ${commentsCollapsed ? 'is-comments-collapsed' : ''}`.trim()} ref={splitLayoutRef}>
        {!taskDetailsCollapsed && <><div className="project-task-inspector-data project-inspector-fields" style={{ height: `${dataSectionHeight}px` }}>
          {notice && <div className="notice">{notice}</div>}
          {!canEditProjectItems && <div className="notice">Tryb tylko do odczytu: brak uprawnienia projects.edit.</div>}
          <div className="project-inspector-grid">
            <FormField label="Status">
              <AppSelect value={normalizeWorkStatus(form.status)} onChange={(event) => set('status', event.target.value, { immediate: true })} disabled={!canEditProjectItems}>
                {WORK_STATUSES.map((status) => <option key={status}>{status}</option>)}
              </AppSelect>
            </FormField>
            {team.supported && <FormField label="Osoba odpowiedzialna"><AssigneeSelect members={team.members} value={form.assignee_id} onChange={(id) => set('assignee_id', id, { immediate: true })} disabled={!canEditProjectItems} /></FormField>}
            <FormField label="Termin">
              <AppInput type="date" value={form.due_date ?? ''} onChange={(event) => set('due_date', event.target.value, { immediate: true })} readOnly={!canEditProjectItems} />
            </FormField>
            <FormField label="Priorytet">
              <AppSelect value={normalizeWorkPriority(form.priority)} onChange={(event) => set('priority', event.target.value, { immediate: true })} disabled={!canEditProjectItems}>
                {workPriorities.map((priority) => <option key={priority}>{priority}</option>)}
              </AppSelect>
            </FormField>
            <FormField label="Sekcja">
              <AppSelect value={form.section_id ?? ''} onChange={(event) => set('section_id', event.target.value, { immediate: true })} disabled={!canEditProjectItems}>
                <option value="">Bez sekcji</option>
                {sections.map((section) => <option key={section.id ?? section.localId} value={section.id ?? section.localId}>{section.name}</option>)}
              </AppSelect>
            </FormField>
            <FormField label="Przypomnienie">
              <AppInput type="datetime-local" value={form.reminder_at ?? ''} onChange={(event) => set('reminder_at', event.target.value, { immediate: true })} readOnly={!canEditProjectItems} />
            </FormField>
          </div>
          <FormField label="Opis">
            <AppTextarea className="project-task-description-textarea" resizeKey={descriptionResizeKey} value={form.description ?? ''} onChange={(event) => set('description', event.target.value)} rows={5} readOnly={!canEditProjectItems} />
          </FormField>
        </div>
        {!commentsCollapsed && <div className="project-task-inspector-resizer" role="separator" aria-orientation="horizontal" onPointerDown={startDataSectionResize} />}</>}
        <ProjectTaskInlineComments key={String(task.id ?? task.localId)} task={task} onChanged={onChanged} colorTheme={colorTheme} permissions={permissions} commentAuthor={commentAuthor} canManageAllComments={canManageAllComments} layout="panel" collapsed={commentsCollapsed} onCollapsedChange={setCommentsCollapsed} focusRequest={commentsFocusRequest} onFocusRequestHandled={onCommentsFocusHandled} />
      </div>
    </div>}
    {task && <TaskWindowFooter done={done} canEdit={canEditProjectItems} canDelete={canDeleteProjectItems} saveStatus={saveStatus} onToggleDone={() => set('status', done ? WORK_STATUSES[0] : WORK_DONE_STATUS, { immediate: true })} onDelete={() => onDeleteTask?.(task)} onSave={() => saveAndClose(form, flushPendingChanges, onClose)} />}
  </aside>;
}

export function SimpleTaskDetailsPanel({ task, collapsed, width, onResizeStart, onToggleCollapse, onClose = null, onAutoSaveTask, autosaveRef = null, onDeleteTask, onChanged, categories = DEFAULT_ORGANIZER_CATEGORIES, workPriorities = DEFAULT_WORK_PRIORITIES, colorTheme = 'dark', permissions = { edit: true, delete: true }, commentAuthor = { author: 'Operator', user_id: null } }) {
  const team = useTeam();
  const taskId = task?.id ?? task?.localId;
  const commentsCollapseStorageKey = useMemo(() => getProjectTaskInspectorTaskStorageKey(SIMPLE_TASK_INSPECTOR_COMMENTS_COLLAPSED_KEY, commentAuthor?.user_id, taskId), [commentAuthor?.user_id, taskId]);
  const [form, setForm] = useState(() => ({}));
  const [notice, setNotice] = useState('');
  const [saveStatus, setSaveStatus] = useState('idle');
  const [commentsCollapsed, setCommentsCollapsed] = useState(() => localStorage.getItem(commentsCollapseStorageKey) === 'true');
  const autosaveTimerRef = useRef(null);
  const formRef = useRef({});
  const dirtyRef = useRef(false);
  const saveRevisionRef = useRef(0);
  const savingRef = useRef(Promise.resolve());
  const commentsCollapseStorageKeyRef = useRef(commentsCollapseStorageKey);
  const [taskContextMenu, setTaskContextMenu] = useState(null);
  const canEditProjectItems = permissions.edit === true;
  const canDeleteProjectItems = permissions.delete === true;
  const done = Boolean(form.archived) || isCompletedStatus(form.status);
  const title = String(form.title ?? task?.title ?? '').trim() || 'Zadanie bez tytułu';

  const buildFormFromTask = () => {
    const safeTask = task ?? {};
    return {
      title: safeTask.title ?? '',
      description: safeTask.description ?? '',
      status: normalizeWorkStatus(safeTask.status) || WORK_STATUSES[0],
      priority: normalizeWorkPriority(safeTask.priority) || getDefaultWorkPriority(),
      due_date: safeTask.due_date ?? '',
      reminder_at: safeTask.reminder_at ? String(safeTask.reminder_at).slice(0, 16) : '',
      category: safeTask.category ?? '',
      linked_module: safeTask.linked_module ?? '',
      linked_id: safeTask.linked_id ?? null,
      linked_label: safeTask.linked_label ?? '',
      archived: Boolean(safeTask.archived),
      completed_date: safeTask.completed_date ?? null,
      ...(safeTask.assignee_id !== undefined ? { assignee_id: safeTask.assignee_id ?? null } : {}),
      created_at: safeTask.created_at,
      ...(task ? { id: task.id, localId: task.localId } : {})
    };
  };

  const clearAutosaveTimer = () => {
    if (!autosaveTimerRef.current) return;
    window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = null;
  };

  const saveDraft = (draft = formRef.current) => {
    if (!canEditProjectItems) return savingRef.current;
    const draftTaskId = draft?.id ?? draft?.localId;
    if (!draftTaskId || !dirtyRef.current) return savingRef.current;
    if (!String(draft.title ?? '').trim()) {
      setNotice('Tytuł zadania jest wymagany.');
      setSaveStatus('error');
      return savingRef.current;
    }

    dirtyRef.current = false;
    const saveRevision = saveRevisionRef.current;
    const payload = {
      ...draft,
      due_date: draft.due_date || null,
      reminder_at: draft.reminder_at ? new Date(draft.reminder_at).toISOString() : null,
      category: draft.category || null,
      linked_module: draft.linked_module || null,
      linked_label: draft.linked_label || null
    };
    savingRef.current = savingRef.current.then(async () => {
      try {
        const result = await onAutoSaveTask?.(payload);
        if (result?.error) {
          dirtyRef.current = true;
          setNotice(humanizeError(result.error, 'Błąd zapisu zadania'));
          setSaveStatus('error');
          return;
        }
        setNotice('');
        if (saveRevisionRef.current === saveRevision) setSaveStatus('saved');
      } catch (error) {
        dirtyRef.current = true;
        setNotice(humanizeError(error, 'Błąd zapisu zadania'));
        setSaveStatus('error');
      }
    });
    return savingRef.current;
  };

  const flushPendingChanges = () => {
    clearAutosaveTimer();
    return saveDraft(formRef.current);
  };

  useEffect(() => {
    flushPendingChanges();
    const nextForm = buildFormFromTask();
    formRef.current = nextForm;
    dirtyRef.current = false;
    setForm(nextForm);
    setNotice('');
    setSaveStatus('idle');
    return () => { flushPendingChanges(); };
  }, [taskId]);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    setCommentsCollapsed(localStorage.getItem(commentsCollapseStorageKey) === 'true');
  }, [commentsCollapseStorageKey]);

  useEffect(() => {
    if (commentsCollapseStorageKeyRef.current !== commentsCollapseStorageKey) {
      commentsCollapseStorageKeyRef.current = commentsCollapseStorageKey;
      return;
    }
    localStorage.setItem(commentsCollapseStorageKey, commentsCollapsed ? 'true' : 'false');
  }, [commentsCollapseStorageKey, commentsCollapsed]);

  useEffect(() => {
    if (!autosaveRef) return undefined;
    autosaveRef.current = { flush: flushPendingChanges };
    return () => {
      flushPendingChanges();
      autosaveRef.current = null;
    };
  }, [autosaveRef, taskId]);

  useEffect(() => {
    const handleBeforeUnload = () => { flushPendingChanges(); };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const scheduleSave = (delay = 700) => {
    clearAutosaveTimer();
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      saveDraft(formRef.current);
    }, delay);
  };

  const set = (field, value, options = {}) => {
    if (!canEditProjectItems) return;
    const next = { ...formRef.current, [field]: value };
    formRef.current = next;
    dirtyRef.current = true;
    saveRevisionRef.current += 1;
    setForm(next);
    setSaveStatus('saving');
    if (options.immediate) {
      window.setTimeout(() => {
        clearAutosaveTimer();
        saveDraft(formRef.current);
      }, 0);
      return;
    }
    scheduleSave();
  };

  const openTaskContextMenu = (event) => {
    if (!task) return;
    if (!canEditProjectItems && !canDeleteProjectItems) return;
    event.preventDefault();
    event.stopPropagation();
    setTaskContextMenu({ x: event.clientX, y: event.clientY });
  };

  const handleDeleteTask = () => {
    if (!task) return;
    if (!canDeleteProjectItems) return;
    setTaskContextMenu(null);
    onDeleteTask?.(task);
  };

  if (collapsed) {
    return <aside className="project-details-collapsed" onClick={onToggleCollapse}>
      <button type="button" onClick={(event) => { event.stopPropagation(); onToggleCollapse(); }} title="Pokaż szczegóły"><ChevronRight size={15} /></button>
    </aside>;
  }

  return <aside className="project-details-panel project-inspector-panel simple-task-details-panel" style={{ width: `${width}px` }}>
    <div className="project-details-splitter" onMouseDown={onResizeStart} title="Zmień szerokość panelu" />
    <div className="project-details-header">
      <button type="button" className="project-icon-action" onClick={onToggleCollapse} aria-label="Zwiń panel" title="Zwiń panel"><ChevronLeft size={15} /></button>
      <div>
        <span className="project-details-type">Zadanie</span>
        {task
          ? <TaskTitleInput value={form.title ?? ''} onChange={(value) => set('title', value)} readOnly={!canEditProjectItems} />
          : <strong>Wybierz zadanie</strong>}
        {task && <span>{form.status || '—'} · {form.due_date ? `Termin ${formatDashboardDate(form.due_date)}` : 'Bez terminu'}</span>}
      </div>
      {onClose && <button type="button" className="project-icon-action project-details-close" onClick={onClose} aria-label="Zamknij panel" title="Zamknij panel"><X size={15} /></button>}
    </div>
    {!task && <EmptyState title="Wybierz zadanie lub projekt z listy." />}
    {task && <div className="project-details-body">
      <div className="project-details-body-scroll project-inspector-fields">
        {notice && <div className="notice">{notice}</div>}
        {!canEditProjectItems && <div className="notice">Tryb tylko do odczytu: brak uprawnienia projects.edit.</div>}
        <div className="project-inspector-grid">
          <FormField label="Status">
            <AppSelect value={normalizeWorkStatus(form.status)} onChange={(event) => set('status', event.target.value, { immediate: true })} disabled={!canEditProjectItems}>
              {WORK_STATUSES.map((status) => <option key={status}>{status}</option>)}
            </AppSelect>
          </FormField>
          {team.supported && <FormField label="Osoba odpowiedzialna"><AssigneeSelect members={team.members} value={form.assignee_id} onChange={(id) => set('assignee_id', id, { immediate: true })} disabled={!canEditProjectItems} /></FormField>}
          <FormField label="Termin">
            <AppInput type="date" value={form.due_date ?? ''} onChange={(event) => set('due_date', event.target.value, { immediate: true })} readOnly={!canEditProjectItems} />
          </FormField>
          <FormField label="Priorytet">
            <AppSelect value={normalizeWorkPriority(form.priority)} onChange={(event) => set('priority', event.target.value, { immediate: true })} disabled={!canEditProjectItems}>
              {workPriorities.map((priority) => <option key={priority}>{priority}</option>)}
            </AppSelect>
          </FormField>
          <FormField label="Kategoria">
            <AppSelect value={form.category ?? ''} onChange={(event) => set('category', event.target.value, { immediate: true })} disabled={!canEditProjectItems}>
              <option value="">Brak kategorii</option>
              {categories.map((category) => <option key={category} value={category}>{category}</option>)}
            </AppSelect>
          </FormField>
          <FormField label="Powiązanie z modułem">
            <AppSelect value={form.linked_module ?? ''} onChange={(event) => set('linked_module', event.target.value, { immediate: true })} disabled={!canEditProjectItems}>
              <option value="">Brak</option><option value="service">Serwis</option><option value="rental">Wypożyczenie</option><option value="client">Klient</option><option value="equipment">Sprzęt</option>
            </AppSelect>
          </FormField>
          {form.linked_module && <FormField label="Opis powiązania"><AppInput value={form.linked_label ?? ''} onChange={(event) => set('linked_label', event.target.value)} readOnly={!canEditProjectItems} /></FormField>}
          <FormField label="Przypomnienie">
            <AppInput type="datetime-local" value={form.reminder_at ?? ''} onChange={(event) => set('reminder_at', event.target.value, { immediate: true })} readOnly={!canEditProjectItems} />
          </FormField>
        </div>
        <FormField label="Opis">
          <AppTextarea resizeKey={`fixer:ui-resize:simple-task-inspector:${taskId}:description`} value={form.description ?? ''} onChange={(event) => set('description', event.target.value)} rows={5} readOnly={!canEditProjectItems} />
        </FormField>
        <SimpleTaskComments key={String(task.id ?? task.localId)} task={task} onChanged={onChanged} collapsed={commentsCollapsed} onCollapsedChange={setCommentsCollapsed} colorTheme={colorTheme} permissions={permissions} commentAuthor={commentAuthor} />
      </div>
    </div>}
    {task && <TaskWindowFooter done={done} canEdit={canEditProjectItems} canDelete={canDeleteProjectItems} saveStatus={saveStatus} onContextMenu={openTaskContextMenu} onToggleDone={() => set('status', done ? WORK_STATUSES[0] : WORK_DONE_STATUS, { immediate: true })} onDelete={() => onDeleteTask?.(task)} onSave={() => saveAndClose(form, flushPendingChanges, onClose)} />}
    {taskContextMenu && <AppRowContextMenu
      x={taskContextMenu.x}
      y={taskContextMenu.y}
      colorTheme={colorTheme}
      onClose={() => setTaskContextMenu(null)}
      items={[
        {
          key: 'toggle-done',
          label: done ? 'Przywróć do zrobienia' : 'Oznacz jako zakończone',
          icon: <CheckCheck size={14} />,
          visible: canEditProjectItems,
          onClick: () => set('status', done ? WORK_STATUSES[0] : WORK_DONE_STATUS, { immediate: true })
        },
        canDeleteProjectItems ? { key: 'delete', label: 'Usuń', icon: <Trash2 size={14} />, className: 'danger-action', onClick: handleDeleteTask } : null
      ].filter(Boolean)}
    />}
  </aside>;
}

// Tytuł zadania w nagłówku okna: wygląda jak tytuł, a kliknięcie pozwala go zmienić (bez drugiego pola „Nazwa zadania”).
function TaskTitleInput({ value, onChange, readOnly = false }) {
  if (readOnly) return <strong>{String(value ?? '').trim() || 'Zadanie bez tytułu'}</strong>;
  return <input
    className="project-details-title-input"
    value={value}
    onChange={(event) => onChange(event.target.value)}
    placeholder="Nazwa zadania"
    aria-label="Nazwa zadania"
    title="Kliknij, aby zmienić nazwę"
  />;
}

// Stopka okna zadania (jak w innych oknach): akcje zadania po lewej, stan zapisu i „Zapisz” po prawej.
function TaskWindowFooter({ done, canEdit, canDelete, saveStatus, onToggleDone, onDelete, onSave, onContextMenu }) {
  return <div className="modal-actions ds-modal-footer project-details-footer" onContextMenu={onContextMenu}>
    {canEdit && <AppButton variant="secondary" className="project-task-done-button" onClick={onToggleDone}>{done ? <><RotateCcw size={16} /><span className="phone-hide">Przywróć do zrobienia</span><span className="phone-only">Przywróć</span></> : <><CheckCheck size={16} /><span className="phone-hide">Oznacz jako zakończone</span><span className="phone-only">Zakończ</span></>}</AppButton>}
    {canDelete && <AppButton variant="secondary" className="danger-action" onClick={onDelete}><Trash2 size={16} />Usuń</AppButton>}
    <SaveStatusIndicator status={saveStatus} className="project-task-save-status" />
    {canEdit && <AppButton variant="primary" onClick={onSave}><Save size={16} />Zapisz</AppButton>}
  </div>;
}

function saveAndClose(form, flush, onClose) {
  if (!String(form?.title ?? '').trim()) { flush(); return; }
  Promise.resolve(flush()).finally(() => { onClose?.(); });
}
