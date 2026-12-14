import React, { useEffect, useRef, useState } from 'react';
import { useSaveLock } from '../../shared/useSaveLock.js';
import { AssigneeSelect, useTeam } from '../../shared/team.jsx';
import { CheckCheck, Search, Plus, RotateCcw, Save, X } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTabs, AppTextarea, ButtonPrimary, ButtonSecondary, ModalFrame, FormField, EmptyState } from '../../design-system';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { createClientRecord } from '../../services/clientsService';
import { createProjectTask, deleteProjectTask, createProjectSection, updateProjectSection, deleteProjectSection, fetchProjectSections, fetchProjectAllComments, fetchProjectTasks, WORK_STATUSES, WORK_DONE_STATUS, getDefaultWorkPriority, isCompletedStatus, normalizeWorkPriority, normalizeWorkStatus, normalizeAccentColor, updateProjectTask } from '../../services/projectsService';
import { DEFAULT_WORK_PRIORITIES } from '../../services/workDictionariesService';
import { ClientEditor } from '../clients/ClientEditor.jsx';
import { saveClientRecord } from '../clients/clientSave.js';
import { formatDashboardDate } from '../dashboard/dashboardHelpers.js';
import { ProjectTaskEditor, generateNextProjectNumber } from './ProjectTaskEditor.jsx';
import { ProjectColorPicker, ProjectSectionContextMenu, ProjectSectionRenameModal, getDefaultProjectSectionAccentColor, resolveProjectAccentColor } from './projectUi.jsx';
import { ClientChoiceCard, ClientPickerModal } from '../rentals/RentalPickers.jsx';
import { ServiceStatusCell } from '../service/ServiceStatusCell.jsx';
import { buildWorkRowActions } from './workMenu.js';
import { DataTable } from '../../shared/DataTable.jsx';
import { HistorySection } from '../../shared/HistorySection.jsx';
import { ConfirmDialog } from '../../shared/dialogs.jsx';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';
import { StatusPill } from '../../shared/statusColors.jsx';
import { humanizeError } from '../../shared/validation.js';

export function ProjectEditor({ project, clients = [], allProjects = [], documentSettings, workPriorities = DEFAULT_WORK_PRIORITIES, onClose, onSave, colorTheme = 'dark', permissions = { create: true, edit: true, delete: true }, commentAuthor = { author: 'Operator', user_id: null }, canManageAllComments = false }) {
  const { runLocked } = useSaveLock();
  const team = useTeam();
  const isNew = !project;
  const canSaveProject = isNew ? permissions.create === true : permissions.edit === true;
  const canCreateProjectItems = permissions.create === true;
  const canEditProjectItems = permissions.edit === true;
  const canDeleteProjectItems = permissions.delete === true;
  const [activeTab, setActiveTab] = useState('data');
  const projectTasksListRef = useRef(null);
  const [form, setForm] = useState(() => {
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
  });
  const [tasks, setTasks] = useState([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [taskEditorOpen, setTaskEditorOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [clientCardOpen, setClientCardOpen] = useState(false);
  const [clientEditorOpen, setClientEditorOpen] = useState(false);
  const [historyTasksCollapsed, setHistoryTasksCollapsed] = useState(true);
  const [localClients, setLocalClients] = useState(() => Array.isArray(clients) ? clients : []);

  useEffect(() => { setLocalClients(Array.isArray(clients) ? clients : []); }, [clients]);

  const set = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));
  const projectId = project?.id ?? project?.localId;

  const selectedClient = localClients.find((c) => c.id === form.client_id || c.localId === form.client_id) ?? null;

  const openNewClientEditor = () => { setClientPickerOpen(false); setClientEditorOpen(true); };

  const applySavedClient = (saved) => {
    setLocalClients((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
    set('client_id', saved.id);
  };
  const saveNewClientFromProject = async (clientForm) => {
    const result = await saveClientRecord(clientForm);
    if (result.error) return { error: result.error };
    setClientEditorOpen(false);
    applySavedClient(result.data);
    return { error: null };
  };
  const saveClientFromCard = async (clientForm) => {
    const result = await saveClientRecord(clientForm);
    if (result.error) return { error: result.error };
    setClientCardOpen(false);
    applySavedClient(result.data);
    return { error: null };
  };

  const [sections, setSections] = useState([]);
  const [sectionRenameTarget, setSectionRenameTarget] = useState(null);
  const [collapsedSections, setCollapsedSections] = useState(new Set());
  const [commentCounts, setCommentCounts] = useState({});
  const [sectionMenu, setSectionMenu] = useState(null);
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [newSectionName, setNewSectionName] = useState('');
  const [sectionNameError, setSectionNameError] = useState('');

  const loadTasks = async () => {
    if (!projectId) return;
    setTasksLoading(true);
    const [tasksResult, sectionsResult, commentsResult] = await Promise.all([
      fetchProjectTasks(projectId),
      fetchProjectSections(projectId),
      fetchProjectAllComments(projectId)
    ]);
    const counts = {};
    (commentsResult.data ?? []).forEach((c) => {
      const tid = String(c.task_id);
      counts[tid] = (counts[tid] ?? 0) + 1;
    });
    setTasks(tasksResult.data ?? []);
    setSections(sectionsResult.data ?? []);
    setCommentCounts(counts);
    setTasksLoading(false);
  };

  useEffect(() => { if (activeTab === 'tasks') loadTasks(); }, [activeTab, projectId]);

  const handleSave = (...args) => runLocked(() => handleSaveNow(...args));
  const handleSaveNow = async () => {
    if (!canSaveProject) { setNotice(`Brak uprawnienia ${isNew ? 'projects.create' : 'projects.edit'}.`); return; }
    if (!form.name.trim()) { setNotice('Nazwa projektu jest wymagana.'); return; }
    setBusy(true);
    await onSave({
      ...form,
      project_number: String(form.project_number ?? '').trim() || generateNextProjectNumber(allProjects, documentSettings),
      client_id: form.client_id || null
    });
    setBusy(false);
  };

  const openNewTask = (sectionId = null) => {
    if (!canCreateProjectItems) { setNotice('Brak uprawnienia projects.create.'); return; }
    setEditingTask(sectionId ? { section_id: sectionId, project_id: projectId } : null);
    setTaskEditorOpen(true);
  };
  const openEditTask = (row) => {
    if (!canEditProjectItems) { setNotice('Brak uprawnienia projects.edit.'); return; }
    setEditingTask(row._task ?? row);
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
    await loadTasks();
  };

  const setTaskStatus = async (task, newStatus) => {
    if (newStatus === task.status) return;
    if (!canEditProjectItems) { setNotice('Brak uprawnienia projects.edit.'); return; }
    const tid = task.id ?? task.localId;
    const completed = isCompletedStatus(newStatus);
    await updateProjectTask(tid, {
      ...task,
      status: newStatus,
      archived: false,
      completed_at: completed ? (task.completed_at || new Date().toISOString()) : null
    });
    await loadTasks();
  };

  const deleteTask = async (row) => {
    if (!canDeleteProjectItems) { setNotice('Brak uprawnienia projects.delete.'); return; }
    const task = row._task ?? row;
    setConfirmDialog({
      title: 'Usuń zadanie',
      message: `Usunąć zadanie "${task.title}"?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        await deleteProjectTask(task.id ?? task.localId, task);
        await loadTasks();
      }
    });
  };

  const openSectionModal = () => {
    if (!canCreateProjectItems) { setNotice('Brak uprawnienia projects.create.'); return; }
    setNewSectionName('');
    setSectionNameError('');
    setSectionModalOpen(true);
  };

  const closeSectionModal = () => {
    setSectionModalOpen(false);
    setNewSectionName('');
    setSectionNameError('');
  };

  const addSection = async () => {
    if (!canCreateProjectItems) { setNotice('Brak uprawnienia projects.create.'); return; }
    const sectionName = newSectionName.trim();
    if (!sectionName) { setSectionNameError('Podaj nazwę sekcji.'); return; }
    if (sectionName.length > 100) { setSectionNameError('Nazwa sekcji może mieć maksymalnie 100 znaków.'); return; }
    if (!projectId) { setNotice('Najpierw zapisz projekt.'); return; }
    await createProjectSection(projectId, sectionName, (sections.length + 1) * 10, getDefaultProjectSectionAccentColor(sectionName));
    setNewSectionName('');
    setSectionModalOpen(false);
    await loadTasks();
    window.requestAnimationFrame(() => projectTasksListRef.current?.focus?.());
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
    await loadTasks();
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
    if (result.error) { setNotice(humanizeError(result.error, 'Nie udało się zapisać koloru sekcji')); return; }
    setSectionMenu(null);
    await loadTasks();
  };

  const resetSectionColor = async (section) => {
    if (!canEditProjectItems) { setNotice('Brak uprawnienia projects.edit.'); return; }
    const sid = section.id ?? section.localId;
    const result = await updateProjectSection(sid, { header_color: null }, section);
    if (result.error) { setNotice(humanizeError(result.error, 'Nie udało się przywrócić koloru sekcji')); return; }
    setSectionMenu(null);
    await loadTasks();
  };

  const removeSection = async (section) => {
    if (!canDeleteProjectItems) { setNotice('Brak uprawnienia projects.delete.'); return; }
    const sid = section.id ?? section.localId;
    const sectionTasks = tasks.filter((t) => !t.archived && String(t.section_id) === String(sid));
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
      message: `Usunąć sekcję "${section.name}"?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        await deleteProjectSection(sid);
        await loadTasks();
      }
    });
  };

  const toggleSectionCollapse = (sid) => {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(String(sid))) next.delete(String(sid)); else next.add(String(sid));
      return next;
    });
  };

  const openSectionMenu = (e, section) => {
    e.preventDefault();
    e.stopPropagation();
    setSectionMenu({ x: e.clientX, y: e.clientY, section });
  };

  const activeTasks = tasks.filter((t) => !t.archived || isCompletedStatus(t.status));
  const historyTasks = tasks.filter((t) => t.archived && !isCompletedStatus(t.status));

  const tasksBySection = (sectionId) =>
    activeTasks.filter((t) => String(t.section_id ?? '') === String(sectionId ?? ''));
  const unsectionedTasks = activeTasks.filter((t) => !t.section_id);

  const makeTaskColumns = (storageKeyPrefix) => [
    {
      key: 'title',
      label: 'Nazwa',
      renderCell: (row) => isCompletedStatus(row._task?.status ?? row.status)
        ? <span className="work-title-done">{row._task?.title ?? row.title}</span>
        : (row._task?.title ?? row.title)
    },
    {
      key: 'status', label: 'Status',
            renderCell: (row) => canEditProjectItems ? <ServiceStatusCell value={row.status} statuses={WORK_STATUSES} onStatusChange={(s) => setTaskStatus(row._task, s)} /> : <StatusPill value={row.status} />
    },
    { key: 'priority', label: 'Priorytet', renderCell: (row) => <StatusPill value={row.priority} /> },
    { key: 'due_date', label: 'Termin' },
    { key: 'comment_count', label: 'Kom.', align: 'right' },
    { key: 'created_display', label: 'Utworzono' }
  ];

  const makeTaskRows = (taskList) => taskList.map((t) => ({
    ...t,
    _task: t,
    comment_count: commentCounts[String(t.id ?? t.localId)] ?? 0,
    created_display: t.created_at ? formatDashboardDate(t.created_at) : '—'
  }));

  const patchTask = async (task, patch) => {
    if (!canEditProjectItems) { setNotice('Brak uprawnienia projects.edit.'); return; }
    if (patch.status !== undefined) { await setTaskStatus(task, patch.status); return; }
    await updateProjectTask(task.id ?? task.localId, { ...task, ...patch });
    await loadTasks();
  };
  const taskCustomActions = buildWorkRowActions({
    getItem: (row) => row._task ?? row,
    priorities: workPriorities,
    members: team.members ?? [],
    assigneeSupported: Boolean(team.supported),
    canEdit: canEditProjectItems,
    onPatchRow: (row, patch) => patchTask(row._task ?? row, patch)
  });
  const taskMenuTitle = (row) => ({ title: row.title || 'Zadanie', subtitle: [row.status, row.due_date ? `termin ${formatDashboardDate(row.due_date)}` : ''].filter(Boolean).join(' · ') });

  const historyTaskColumns = [
    { key: 'title', label: 'Nazwa' },
    { key: 'status', label: 'Status' },
    { key: 'priority', label: 'Priorytet', renderCell: (row) => <StatusPill value={row.priority} /> },
    { key: 'due_date', label: 'Termin' },
    { key: 'created_display', label: 'Utworzono' }
  ];
  const historyTaskRows = historyTasks.map((t) => ({
    ...t,
    _task: t,
    created_display: t.created_at ? formatDashboardDate(t.created_at) : '—'
  }));

  const tabs = [
    { id: 'data', label: 'Dane projektu' },
    { id: 'tasks', label: `Zadania${activeTasks.length ? ` (${activeTasks.length})` : ''}` },
    { id: 'notes', label: 'Notatki' }
  ].filter((tab) => !isNew || tab.id === 'data');

  return <>
    <ResizableModalFrame className="project-card service-card" storageKey="fixer-project-card" defaultSize={{ width: 900, height: 700 }} minSize={{ width: 640, height: 480 }} eyebrow="Projekt" title={isNew ? 'Nowy projekt' : String(project?.name || 'Projekt bez nazwy')} onClose={onClose}
      footer={<><ButtonSecondary className="phone-hide" onClick={onClose} disabled={busy}>Anuluj</ButtonSecondary>{canSaveProject && <ButtonPrimary onClick={handleSave} disabled={busy}><Save size={15} />{isNew ? 'Utwórz projekt' : 'Zapisz'}</ButtonPrimary>}</>}>
      {notice && <div className="notice">{notice}</div>}
      {tabs.length > 1 && <AppTabs className="record-tabs rentals-view-tabs service-card-tabs" aria-label="Sekcje projektu">
        {tabs.map((tab) => <button key={tab.id} type="button" aria-selected={activeTab === tab.id} className={activeTab === tab.id ? 'active' : ''} onClick={() => setActiveTab(tab.id)}>{tab.label}</button>)}
      </AppTabs>}
      <div className="service-card-body">

      {activeTab === 'data' && <div className="service-card-form">
        <section className="service-card-section">
          <div className="service-card-grid">
            <FormField className="sc-span-4" label="Nazwa projektu" required>
              <AppInput value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="np. Transmisja koncertu w Operze" autoFocus={isNew} readOnly={!canSaveProject} />
            </FormField>
          </div>
          <div className="service-card-head project-card-head">
            <div className="service-card-client"><ClientChoiceCard client={selectedClient} onOpen={selectedClient ? () => setClientCardOpen(true) : undefined} onChange={canSaveProject ? () => setClientPickerOpen(true) : undefined} onClear={canSaveProject && selectedClient ? () => set('client_id', '') : null} /></div>
            <div className="service-card-head-grid">
              <FormField label="Status">
                <AppSelect value={normalizeWorkStatus(form.status)} onChange={(e) => set('status', e.target.value)} disabled={!canSaveProject}>
                  {WORK_STATUSES.map((s) => <option key={s}>{s}</option>)}
                </AppSelect>
              </FormField>
              <FormField label="Priorytet">
                <AppSelect value={normalizeWorkPriority(form.priority)} onChange={(e) => set('priority', e.target.value)} disabled={!canSaveProject}>
                  {workPriorities.map((p) => <option key={p}>{p}</option>)}
                </AppSelect>
              </FormField>
              <FormField label="Start"><AppInput type="date" value={form.start_date ?? ''} onChange={(e) => set('start_date', e.target.value)} readOnly={!canSaveProject} /></FormField>
              <FormField label="Termin"><AppInput type="date" value={form.due_date ?? ''} onChange={(e) => set('due_date', e.target.value)} readOnly={!canSaveProject} /></FormField>
              {team.supported && <FormField className="sc-span-2" label="Opiekun projektu"><AssigneeSelect members={team.members} value={form.owner_id} onChange={(id) => set('owner_id', id)} disabled={!canSaveProject} /></FormField>}
              <FormField className="sc-span-2" label="Kolor projektu">
                <ProjectColorPicker value={form.accent_color} onChange={(color) => set('accent_color', color)} disabled={!canSaveProject} />
              </FormField>
            </div>
          </div>
        </section>
        <section className="service-card-section project-card-description">
          <FormField label="Opis">
            <AppTextarea rows={5} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Cel, zakres, ustalenia z klientem" readOnly={!canSaveProject} />
          </FormField>
        </section>
      </div>}

      {activeTab === 'tasks' && <div className="project-tasks-panel">
        <div className="project-tasks-toolbar">
          {canCreateProjectItems && <AppButton variant="primary" className="compact-table-button" size="sm" onClick={() => openNewTask(null)}><Plus size={14} />Nowe zadanie</AppButton>}
          {canCreateProjectItems && <AppButton variant="secondary" className="compact-table-button project-section-add-button" size="sm" onClick={openSectionModal}><Plus size={14} />Sekcja</AppButton>}
        </div>
        {tasksLoading && <div className="loading-line">Ładowanie zadań...</div>}
        {!tasksLoading && <div className="project-sections-list" ref={projectTasksListRef} tabIndex={-1}>
          {sections.map((section) => {
            const sid = String(section.id ?? section.localId);
            const sectionTasks = tasksBySection(sid);
            const collapsed = collapsedSections.has(sid);
            const skey = `pt-s${sid.slice(0,8)}-${projectId?.slice(0,8) ?? 'new'}`;
            return <div key={sid} className="project-section-block">
              <div
                className="project-section-toggle"
                onClick={() => toggleSectionCollapse(sid)}
                onContextMenu={(e) => openSectionMenu(e, section)}
              >
                <span className="project-section-chevron">{collapsed ? '▸' : '▾'}</span>
                <span className="project-section-name" onDoubleClick={(event) => { event.stopPropagation(); openSectionRename(section); }}>{section.name}</span>
                <span className="project-section-count muted">({sectionTasks.length})</span>
              </div>
              {!collapsed && <DataTable
                storageKey={skey}
                columns={makeTaskColumns(skey)}
                rows={makeTaskRows(sectionTasks)}
                onOpen={openEditTask}
                getRowMenuTitle={taskMenuTitle}
                onDelete={canDeleteProjectItems ? deleteTask : null}
                openLabel="Otwórz zadanie"
                editLabel="Edytuj zadanie"
                deleteLabel="Usuń zadanie"
                customRowActions={taskCustomActions}
                enableSelectionActions={false}
              />}
            </div>;
          })}
          {(sections.length === 0 || unsectionedTasks.length > 0) && <div className="project-section-block">
            {sections.length > 0 && <div className="project-section-toggle" onClick={() => toggleSectionCollapse('__unsectioned__')} onContextMenu={(e) => { e.preventDefault(); openNewTask(null); }}>
              <span className="project-section-chevron">{collapsedSections.has('__unsectioned__') ? '▸' : '▾'}</span>
              <span className="project-section-name muted">Bez sekcji</span>
              <span className="project-section-count muted">({unsectionedTasks.length})</span>
            </div>}
            {(!collapsedSections.has('__unsectioned__')) && <DataTable
              storageKey={`pt-unsect-${projectId?.slice(0,8) ?? 'new'}`}
              columns={makeTaskColumns('pt-unsect')}
              rows={makeTaskRows(unsectionedTasks)}
              onOpen={openEditTask}
              getRowMenuTitle={taskMenuTitle}
              onDelete={canDeleteProjectItems ? deleteTask : null}
              openLabel="Otwórz zadanie"
              editLabel="Edytuj zadanie"
              deleteLabel="Usuń zadanie"
              customRowActions={taskCustomActions}
              enableSelectionActions={false}
            />}
          </div>}
          {!activeTasks.length && !tasksLoading && <EmptyState title="Brak aktywnych zadań." />}
        </div>}
        {historyTaskRows.length > 0 && <HistorySection title="Historia zadań" resizeStorageKey="project-tasks" count={historyTaskRows.length} collapsed={historyTasksCollapsed} onToggle={() => setHistoryTasksCollapsed((value) => !value)} className="project-history-section">
          <DataTable storageKey={`pt-hist-${projectId?.slice(0,8) ?? 'new'}`} columns={historyTaskColumns} rows={historyTaskRows} enableSelectionActions={false}
            onOpen={openEditTask} openLabel="Podgląd zadania" getRowMenuTitle={taskMenuTitle}
            customRowActions={canEditProjectItems ? [{ key: 'restore', label: 'Przywróć jako aktywne', icon: RotateCcw, onClick: (row) => { const t = row._task; updateProjectTask(t.id ?? t.localId, { ...t, status: WORK_STATUSES[0], archived: false, completed_at: null }).then(loadTasks); } }] : []}
          />
        </HistorySection>}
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
          onDelete={canDeleteProjectItems ? () => removeSection(sectionMenu.section) : null}
        />}
      </div>}

      {activeTab === 'notes' && <div className="service-card-form">
        <FormField label="Notatki">
          <AppTextarea rows={12} value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Notatki do projektu" readOnly={!canSaveProject} />
        </FormField>
      </div>}
      </div>
    </ResizableModalFrame>

    {clientPickerOpen && <ClientPickerModal clients={localClients} selectedClientId={form.client_id} onClose={() => setClientPickerOpen(false)} onConfirm={(client) => { set('client_id', client.id ?? client.localId); setClientPickerOpen(false); }} onCreateClient={openNewClientEditor} />}

    {clientCardOpen && selectedClient && <ClientEditor client={selectedClient} initialTab="overview" onClose={() => setClientCardOpen(false)} onSave={saveClientFromCard} />}

    {clientEditorOpen && <ClientEditor client={null} initialTab="data" onClose={() => { setClientEditorOpen(false); setClientPickerOpen(true); }} onSave={saveNewClientFromProject} />}

    {taskEditorOpen && <ProjectTaskEditor task={editingTask} projectId={projectId} sections={sections} workPriorities={workPriorities} onClose={() => { setTaskEditorOpen(false); setEditingTask(null); }} onSave={saveTask} permissions={permissions} commentAuthor={commentAuthor} canManageAllComments={canManageAllComments} />}

    {sectionModalOpen && <ModalFrame className="project-section-modal" title="Nowa sekcja" onClose={closeSectionModal} footer={<><ButtonSecondary onClick={closeSectionModal}>Anuluj</ButtonSecondary><ButtonPrimary onClick={addSection}><Plus size={15} />Dodaj</ButtonPrimary></>}>
      <FormField label="Nazwa sekcji" error={sectionNameError}>
        <AppInput value={newSectionName} onChange={(event) => { setNewSectionName(event.target.value.slice(0, 100)); setSectionNameError(''); }} onKeyDown={(event) => { if (event.key === 'Enter') addSection(); }} maxLength={100} autoFocus />
      </FormField>
    </ModalFrame>}
    {sectionRenameTarget && <ProjectSectionRenameModal
      section={sectionRenameTarget}
      onClose={() => setSectionRenameTarget(null)}
      onSave={(nextName) => saveSectionName(sectionRenameTarget, nextName)}
    />}
    {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
  </>;
}
