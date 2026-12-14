import React, { useEffect, useState } from 'react';
import { useSaveLock } from '../../shared/useSaveLock.js';
import { AssigneeSelect, useTeam } from '../../shared/team.jsx';
import { Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { AppInput, AppSelect, AppTabs, AppTextarea, ButtonPrimary, ButtonSecondary, FormField, EmptyState } from '../../design-system';
import { createTaskComment, updateTaskComment, deleteTaskComment, fetchTaskComments, PROJECT_TASK_COMMENT_TYPES, WORK_STATUSES, getDefaultWorkPriority, normalizeWorkPriority, normalizeWorkStatus } from '../../services/projectsService';
import { DEFAULT_WORK_PRIORITIES } from '../../services/workDictionariesService';
import { formatDocumentNumber } from '../../documents/documentSettings.js';
import { DEFAULT_DOCUMENT_NUMBERING } from '../../documents/documentTemplates.js';
import { AppRowContextMenu } from './projectUi.jsx';
import { formatServiceDateTime } from '../service/ServiceOrderEditor.jsx';
import { canManageProjectComment } from '../../shared/comments.js';
import { ConfirmDialog } from '../../shared/dialogs.jsx';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';

/* ══════════════════════════════════════════════════════════════
   MODUŁ PROJEKTY
══════════════════════════════════════════════════════════════ */

export function getNextProjectSequence(projectsList, settings) {
  const formatParts = (settings.format || DEFAULT_DOCUMENT_NUMBERING.projects.format).split('/');
  const nrIndex = formatParts.indexOf('NR');
  const prefixIndex = formatParts.indexOf('PREFIX');
  const expectedPrefix = settings.prefix || DEFAULT_DOCUMENT_NUMBERING.projects.prefix;
  return (projectsList ?? []).reduce((max, project) => {
    const parts = String(project?.project_number ?? '').split('/');
    if (nrIndex < 0 || prefixIndex < 0 || parts[prefixIndex] !== expectedPrefix) return max;
    return Math.max(max, Number(parts[nrIndex]) || 0);
  }, 0) + 1;
}

export function generateNextProjectNumber(projectsList, documentSettings) {
  const settings = documentSettings?.numbering?.projects ?? DEFAULT_DOCUMENT_NUMBERING.projects;
  return formatDocumentNumber(settings, getNextProjectSequence(projectsList, settings));
}

export function ProjectTaskEditor({ task, projectId, sections = [], workPriorities = DEFAULT_WORK_PRIORITIES, onClose, onSave, permissions = { create: true, edit: true, delete: true }, commentAuthor = { author: 'Operator', user_id: null }, canManageAllComments = false }) {
  const { runLocked } = useSaveLock();
  const team = useTeam();
  const taskId = task?.id ?? task?.localId;
  const [activeTab, setActiveTab] = useState('data');
  const [form, setForm] = useState(() => ({
    title: task?.title ?? '',
    description: task?.description ?? '',
    status: normalizeWorkStatus(task?.status) || WORK_STATUSES[0],
    priority: normalizeWorkPriority(task?.priority) || getDefaultWorkPriority(),
    due_date: task?.due_date ?? '',
    reminder_at: task?.reminder_at ? String(task.reminder_at).slice(0, 16) : '',
    section_id: task?.section_id ?? '',
    ...(task?.assignee_id !== undefined ? { assignee_id: task.assignee_id ?? null } : {}),
    ...(task ? { id: task.id, localId: task.localId, project_id: task.project_id, archived: task.archived, completed_at: task.completed_at, created_at: task.created_at } : { project_id: projectId })
  }));
  const set = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [comments, setComments] = useState([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [newCommentType, setNewCommentType] = useState('Komentarz');
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [commentContextMenu, setCommentContextMenu] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const isNewTask = !taskId;
  const canSaveTask = isNewTask ? permissions.create === true : permissions.edit === true;
  const canCreateProjectItems = permissions.create === true;
  const canEditProjectItems = permissions.edit === true;
  const canDeleteProjectItems = permissions.delete === true;
  const canManageComment = (comment) => canManageProjectComment(comment, commentAuthor, canManageAllComments);

  const loadComments = async () => {
    if (!taskId) return;
    setCommentsLoading(true);
    const result = await fetchTaskComments(taskId);
    setComments(result.data ?? []);
    setCommentsLoading(false);
  };

  useEffect(() => { if (activeTab === 'comments') loadComments(); }, [activeTab, taskId]);

  const handleSave = (...args) => runLocked(() => handleSaveNow(...args));
  const handleSaveNow = async () => {
    if (!canSaveTask) { setNotice(`Brak uprawnienia ${isNewTask ? 'projects.create' : 'projects.edit'}.`); return; }
    if (!form.title.trim()) { setNotice('Tytuł zadania jest wymagany.'); return; }
    setBusy(true);
    await onSave({
      ...form,
      section_id: form.section_id || null,
      reminder_at: form.reminder_at ? new Date(form.reminder_at).toISOString() : null
    });
    setBusy(false);
  };

  const addComment = async () => {
    if (!canCreateProjectItems) { setNotice('Brak uprawnienia projects.create.'); return; }
    if (!newComment.trim()) return;
    if (!taskId) { setNotice('Najpierw zapisz zadanie, aby dodać komentarz.'); return; }
    const result = await createTaskComment(taskId, newComment, newCommentType, commentAuthor);
    if (result.error) { setNotice(`Błąd: ${result.error.message}`); return; }
    setNewComment('');
    await loadComments();
  };

  const saveCommentEdit = async (comment) => {
    if (!canManageComment(comment)) { setNotice('Nie możesz edytować tego komentarza.'); return; }
    const result = await updateTaskComment(comment.id ?? comment.localId, editingCommentText, comment);
    if (result.error) { setNotice(`Błąd: ${result.error.message}`); return; }
    setEditingCommentId(null);
    setEditingCommentText('');
    await loadComments();
  };

  const startCommentEdit = (comment) => {
    if (!canManageComment(comment)) return;
    setCommentContextMenu(null);
    setEditingCommentId(comment.id ?? comment.localId);
    setEditingCommentText(comment.body);
  };

  const cancelCommentEdit = () => {
    setEditingCommentId(null);
    setEditingCommentText('');
  };

  const openCommentContextMenu = (event, comment) => {
    if (!canManageComment(comment)) return;
    event.preventDefault();
    event.stopPropagation();
    setCommentContextMenu({ x: event.clientX, y: event.clientY, comment });
  };

  const handleCommentEditKeyDown = (event, comment) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelCommentEdit();
    }
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      saveCommentEdit(comment);
    }
  };

  const removeComment = async (comment) => {
    if (!canManageComment(comment)) { setNotice('Nie możesz usunąć tego komentarza.'); return; }
    setConfirmDialog({
      title: 'Usuń komentarz',
      message: 'Usunąć komentarz?',
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        await deleteTaskComment(comment.id ?? comment.localId, comment);
        await loadComments();
      }
    });
  };

  const tabs = [
    { id: 'data', label: 'Dane zadania' },
    { id: 'comments', label: `Komentarze${task ? '' : ''}` }
  ].filter((tab) => !task ? tab.id === 'data' : true);

  return <ResizableModalFrame storageKey="fixer-project-task-modal" defaultSize={{ width: 680, height: 520 }} minSize={{ width: 500, height: 400 }} eyebrow="Zadanie projektu" title={task ? 'Edytuj zadanie' : 'Nowe zadanie'} onClose={onClose}
    footer={<><ButtonSecondary onClick={onClose} disabled={busy}>Anuluj</ButtonSecondary>{canSaveTask && <ButtonPrimary onClick={handleSave} disabled={busy}><Save size={15} />{task ? 'Zapisz' : 'Dodaj'}</ButtonPrimary>}</>}>
    {notice && <div className="notice">{notice}</div>}
    <AppTabs className="record-tabs" aria-label="Sekcje zadania projektu">
      {tabs.map((tab) => <button key={tab.id} type="button" aria-selected={activeTab === tab.id} className={activeTab === tab.id ? 'active' : ''} onClick={() => setActiveTab(tab.id)}>{tab.label}</button>)}
    </AppTabs>

    {activeTab === 'data' && <div className="project-task-form">
      <FormField label="Tytuł *">
        <AppInput value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="Tytuł zadania" autoFocus readOnly={!canSaveTask} />
      </FormField>
      <FormField label="Opis">
        <AppTextarea resizeKey="fixer:ui-resize:task-editor:description" value={form.description} onChange={(e) => set('description', e.target.value)} rows={3} placeholder="Opis lub notatki do zadania" readOnly={!canSaveTask} />
      </FormField>
      <div className="project-task-meta-grid">
        <div className="project-task-meta-column">
          <FormField label="Status">
            <AppSelect value={normalizeWorkStatus(form.status)} onChange={(e) => set('status', e.target.value)} disabled={!canSaveTask}>
              {WORK_STATUSES.map((s) => <option key={s}>{s}</option>)}
            </AppSelect>
          </FormField>
          <FormField label="Priorytet">
            <AppSelect value={normalizeWorkPriority(form.priority)} onChange={(e) => set('priority', e.target.value)} disabled={!canSaveTask}>
              {workPriorities.map((p) => <option key={p}>{p}</option>)}
            </AppSelect>
          </FormField>
          {team.supported && <FormField label="Osoba odpowiedzialna"><AssigneeSelect members={team.members} value={form.assignee_id} onChange={(id) => set('assignee_id', id)} disabled={!canSaveTask} /></FormField>}
          {sections.length > 0 && <FormField label="Sekcja">
            <AppSelect value={form.section_id ?? ''} onChange={(e) => set('section_id', e.target.value)} disabled={!canSaveTask}>
              <option value="">Brak sekcji</option>
              {sections.map((s) => <option key={s.id ?? s.localId} value={s.id ?? s.localId}>{s.name}</option>)}
            </AppSelect>
          </FormField>}
        </div>
        <div className="project-task-meta-column">
          <FormField label="Termin">
            <AppInput type="date" value={form.due_date} onChange={(e) => set('due_date', e.target.value)} readOnly={!canSaveTask} />
          </FormField>
          <FormField label="Przypomnienie">
            <AppInput type="datetime-local" value={form.reminder_at} onChange={(e) => set('reminder_at', e.target.value)} readOnly={!canSaveTask} />
          </FormField>
        </div>
      </div>
    </div>}

    {activeTab === 'comments' && <div className="service-tab-content">
      {canCreateProjectItems && <div className="service-progress-add">
        <div className="service-estimate-add-bar">
          <AppSelect value={newCommentType} onChange={(e) => setNewCommentType(e.target.value)} style={{ flex: '0 0 auto', width: 130 }}>
            {PROJECT_TASK_COMMENT_TYPES.map((t) => <option key={t}>{t}</option>)}
          </AppSelect>
          <AppInput value={newComment} onChange={(e) => setNewComment(e.target.value)} placeholder="Treść komentarza..." onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && addComment()} style={{ flex: 1 }} />
          <button type="button" className="project-icon-action primary-action" onClick={addComment} disabled={!newComment.trim()} aria-label="Dodaj komentarz" title="Dodaj komentarz"><Plus size={15} /></button>
        </div>
      </div>}
      <div className="service-progress-list">
        {commentsLoading && <div className="loading-line">Ładowanie komentarzy...</div>}
        {!commentsLoading && comments.map((c) => {
          const isEditing = editingCommentId === (c.id ?? c.localId);
          return <div
            className={`service-progress-row project-comment-interactive-row ${isEditing ? 'is-editing' : ''}`}
            key={c.id ?? c.localId}
            onDoubleClick={() => !isEditing && startCommentEdit(c)}
            onContextMenu={(event) => !isEditing && openCommentContextMenu(event, c)}
          >
            <div className="service-progress-meta">
              <strong>{c.author || 'Operator'}</strong>
              <span className="muted" style={{ marginLeft: 6, fontSize: 12 }}>{c.type}</span>
              <span>{formatServiceDateTime(c.created_at)}</span>
            </div>
            {isEditing
              ? <AppTextarea value={editingCommentText} onChange={(e) => setEditingCommentText(e.target.value)} rows={2} autoFocus onKeyDown={(event) => handleCommentEditKeyDown(event, c)} placeholder="Ctrl+Enter — zapisz, Esc — anuluj" />
              : <p style={{ margin: '4px 0' }}>{c.body}</p>}
          </div>;
        })}
        {!commentsLoading && !comments.length && <EmptyState title={task ? 'Brak komentarzy.' : 'Zapisz zadanie, aby dodać komentarze.'} />}
      </div>
    </div>}
    {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
    {commentContextMenu && <AppRowContextMenu
      x={commentContextMenu.x}
      y={commentContextMenu.y}
      onClose={() => setCommentContextMenu(null)}
      items={[
        canManageComment(commentContextMenu.comment) ? { key: 'edit', label: 'Edytuj komentarz', icon: <Pencil size={14} />, onClick: () => startCommentEdit(commentContextMenu.comment) } : null,
        canManageComment(commentContextMenu.comment) ? { key: 'delete', label: 'Usuń komentarz', icon: <Trash2 size={14} />, className: 'danger-action', onClick: () => removeComment(commentContextMenu.comment) } : null
      ].filter(Boolean)}
    />}
  </ResizableModalFrame>;
}
