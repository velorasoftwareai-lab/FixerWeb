import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { AppTextarea, ButtonPrimary, ButtonSecondary } from '../../design-system';
import { supabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import { createOrganizerTaskComment, deleteOrganizerTaskComment, fetchOrganizerTaskComments, updateOrganizerTaskComment } from '../../services/organizerService';
import { createTaskComment, updateTaskComment, deleteTaskComment, fetchTaskComments, PROJECT_TASK_COMMENT_TYPES } from '../../services/projectsService';
import { PROJECT_TASK_INSPECTOR_COMMENT_KEY, SIMPLE_TASK_INSPECTOR_COMMENT_KEY, getProjectTaskInspectorFieldStorageKey } from './projectLayout.js';
import { AppRowContextMenu } from './projectUi.jsx';
import { formatServiceDateTime } from '../service/ServiceOrderEditor.jsx';
import { canManageProjectComment, getCommentAuthorAccentColor, normalizeRealtimeTaskCommentFallback, removeTaskCommentRow, resolveRealtimeTaskComment, upsertTaskCommentRows } from '../../shared/comments.js';
import { ConfirmDialog } from '../../shared/dialogs.jsx';
import { MentionText, MentionTextarea } from '../../shared/team.jsx';

export const PROJECT_TASK_COMMENTS_SYNC_EVENT = 'fixer:project-task-comments-changed';

export function ProjectTaskInlineComments({ task, onChanged, colorTheme = 'dark', permissions = { create: true, edit: true, delete: true }, commentAuthor = { author: 'Operator', user_id: null }, canManageAllComments = false, layout = 'inline', collapsed = false, onCollapsedChange = null, focusRequest = null, onFocusRequestHandled = null }) {
  const taskId = task?.id ?? task?.localId;
  const isPanelLayout = layout === 'panel';
  const commentResizeKey = useMemo(() => (
    isPanelLayout ? getProjectTaskInspectorFieldStorageKey(PROJECT_TASK_INSPECTOR_COMMENT_KEY, commentAuthor?.user_id) : undefined
  ), [isPanelLayout, commentAuthor?.user_id]);
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [notice, setNotice] = useState('');
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [commentContextMenu, setCommentContextMenu] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const commentsSyncSourceRef = useRef(Symbol('project-task-comments'));
  const commentsRootRef = useRef(null);
  const commentsCollapsed = isPanelLayout && collapsed;
  const canCreateProjectItems = permissions.create === true;
  const canManageComment = (comment) => canManageProjectComment(comment, commentAuthor, canManageAllComments);

  useEffect(() => {
    setNewComment('');
    setEditingCommentId(null);
    setEditingCommentText('');
    setCommentContextMenu(null);
    setNotice('');
  }, [taskId]);

  const loadComments = async () => {
    if (!taskId) return;
    setLoading(true);
    const result = await fetchTaskComments(taskId);
    if (result.error) setNotice(`Nie udało się pobrać komentarzy: ${result.error.message}`);
    setComments(result.data ?? []);
    setLoading(false);
  };

  const notifyCommentsChanged = () => {
    window.dispatchEvent(new CustomEvent(PROJECT_TASK_COMMENTS_SYNC_EVENT, {
      detail: { taskId: String(taskId), source: commentsSyncSourceRef.current }
    }));
  };

  useEffect(() => { loadComments(); }, [taskId]);

  useEffect(() => {
    const syncComments = (event) => {
      if (event.detail?.source === commentsSyncSourceRef.current) return;
      if (String(event.detail?.taskId ?? '') !== String(taskId ?? '')) return;
      loadComments();
    };
    window.addEventListener(PROJECT_TASK_COMMENTS_SYNC_EVENT, syncComments);
    return () => window.removeEventListener(PROJECT_TASK_COMMENTS_SYNC_EVENT, syncComments);
  }, [taskId]);

  useEffect(() => {
    if (!isPanelLayout || !focusRequest || String(focusRequest.taskId) !== String(taskId)) return undefined;
    if (commentsCollapsed) {
      onCollapsedChange?.(false);
      return undefined;
    }
    const frame = window.requestAnimationFrame(() => {
      commentsRootRef.current?.querySelector('.project-comment-field textarea')?.focus();
      onFocusRequestHandled?.();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [commentsCollapsed, focusRequest, isPanelLayout, onCollapsedChange, onFocusRequestHandled, taskId]);

  useEffect(() => {
    if (!isSupabaseConfigured || !taskId || task?.localId || permissions.view !== true) return undefined;
    let active = true;
    const taskCommentsFilter = `task_id=eq.${taskId}`;
    const upsertRealtimeComment = (payload) => {
      const fallbackComment = normalizeRealtimeTaskCommentFallback(payload.new);
      setComments((current) => upsertTaskCommentRows(current, fallbackComment));
      resolveRealtimeTaskComment(payload.new).then((nextComment) => {
        if (!active) return;
        setComments((current) => upsertTaskCommentRows(current, nextComment));
      }).catch(() => {});
    };
    const channel = supabase
      .channel(`project-task-comments:${taskId}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'project_task_comments',
        filter: taskCommentsFilter
      }, (payload) => {
        if (!active) return;
        upsertRealtimeComment(payload);
      })
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'project_task_comments',
        filter: taskCommentsFilter
      }, (payload) => {
        if (!active) return;
        upsertRealtimeComment(payload);
      })
      .on('postgres_changes', {
        event: 'DELETE',
        schema: 'public',
        table: 'project_task_comments'
      }, (payload) => {
        if (!active) return;
        setComments((current) => removeTaskCommentRow(current, payload.old));
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [taskId, task?.localId, permissions.view]);

  const addComment = async () => {
    if (!canCreateProjectItems) { setNotice('Brak uprawnienia projects.create.'); return; }
    if (!newComment.trim()) return;
    const result = await createTaskComment(taskId, newComment, PROJECT_TASK_COMMENT_TYPES[0] ?? 'Komentarz', commentAuthor);
    if (result.error) { setNotice(`Błąd: ${result.error.message}`); return; }
    setNewComment('');
    await loadComments();
    notifyCommentsChanged();
    onChanged?.();
  };

  const removeComment = async (comment) => {
    if (!canManageComment(comment)) { setNotice('Nie możesz usunąć tego komentarza.'); return; }
    setCommentContextMenu(null);
    setConfirmDialog({
      title: 'Usuń komentarz',
      message: 'Czy na pewno usunąć ten komentarz/postęp?',
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        const result = await deleteTaskComment(comment.id ?? comment.localId, comment);
        if (result.error) { setNotice(`Błąd: ${result.error.message}`); return; }
        await loadComments();
        notifyCommentsChanged();
        onChanged?.();
      }
    });
  };

  const saveCommentEdit = async (comment) => {
    if (!canManageComment(comment)) { setNotice('Nie możesz edytować tego komentarza.'); return; }
    const nextBody = editingCommentText.trim();
    if (!nextBody) return;
    const result = await updateTaskComment(comment.id ?? comment.localId, nextBody, comment);
    if (result.error) { setNotice(`Błąd: ${result.error.message}`); return; }
    setEditingCommentId(null);
    setEditingCommentText('');
    await loadComments();
    notifyCommentsChanged();
    onChanged?.();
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

  const commentsList = <div className="project-comments-list">
    {loading && <div className="loading-line">Ładowanie komentarzy...</div>}
    {!loading && comments.map((comment, index) => {
      const isEditing = editingCommentId === (comment.id ?? comment.localId);
      return <div
        className={`project-comment-row project-comment-interactive-row ${index % 2 === 1 ? 'is-alt' : ''} ${isEditing ? 'is-editing' : ''}`.trim()}
        style={{ '--project-comment-author-color': getCommentAuthorAccentColor(comment) }}
        key={comment.id ?? comment.localId}
        onDoubleClick={() => !isEditing && startCommentEdit(comment)}
        onContextMenu={(event) => !isEditing && openCommentContextMenu(event, comment)}
      >
        <div className="project-comment-header"><strong>{comment.author || 'Operator'}</strong><span>{formatServiceDateTime(comment.created_at)}</span></div>
        {isEditing
          ? <div className="project-comment-edit">
            <AppTextarea value={editingCommentText} onChange={(event) => setEditingCommentText(event.target.value)} rows={3} autoFocus onKeyDown={(event) => handleCommentEditKeyDown(event, comment)} placeholder="Ctrl+Enter — zapisz, Esc — anuluj" />
            <div className="project-comment-edit-actions">
              <ButtonSecondary onClick={cancelCommentEdit}>Anuluj</ButtonSecondary>
              <ButtonPrimary onClick={() => saveCommentEdit(comment)} disabled={!editingCommentText.trim()}>Zapisz</ButtonPrimary>
            </div>
          </div>
          : <p><MentionText text={comment.body} /></p>}
      </div>;
    })}
    {!loading && !comments.length && <div className="project-detail-empty">Brak komentarzy.</div>}
  </div>;

  const commentComposer = canCreateProjectItems && <div className="project-comments-add">
    <div className="project-comment-field">
      {!isPanelLayout && <span className="project-comment-label">Komentarz</span>}
      <MentionTextarea resizeKey={commentResizeKey} value={newComment} onChange={(event) => setNewComment(event.target.value)} placeholder={isPanelLayout ? 'Napisz komentarz… (@ oznacza osobę)' : 'Treść komentarza… (@ oznacza osobę)'} rows={3} onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) addComment(); }} />
      <ButtonPrimary className="project-comment-submit-button" onClick={addComment} disabled={!newComment.trim()}>Skomentuj</ButtonPrimary>
    </div>
  </div>;

  return <div ref={commentsRootRef} className={`project-task-inline-comments ${isPanelLayout ? 'project-task-inline-comments-panel' : ''} ${isPanelLayout && commentsCollapsed ? 'is-comments-collapsed' : ''}`.trim()}>
    {notice && <div className="notice">{notice}</div>}
    {isPanelLayout && <div className="project-comments-section-header">
      <button
        type="button"
        className={`project-icon-action project-task-details-toggle ${commentsCollapsed ? 'is-collapsed' : ''}`}
        onClick={() => onCollapsedChange?.(!commentsCollapsed)}
        aria-expanded={!commentsCollapsed}
        aria-label={commentsCollapsed ? 'Rozwiń komentarze' : 'Zwiń komentarze'}
        title={commentsCollapsed ? 'Rozwiń komentarze' : 'Zwiń komentarze'}
      >
        {commentsCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
      </button>
      <button type="button" className="project-comments-section-toggle" onClick={() => onCollapsedChange?.(!commentsCollapsed)} aria-expanded={!commentsCollapsed}>
        Komentarze <em>({comments.length})</em>
      </button>
    </div>}
    {!commentsCollapsed && <>
      {isPanelLayout ? commentsList : commentComposer}
      {isPanelLayout ? commentComposer : commentsList}
    </>}
    {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
    {commentContextMenu && <AppRowContextMenu
      x={commentContextMenu.x}
      y={commentContextMenu.y}
      colorTheme={colorTheme}
      onClose={() => setCommentContextMenu(null)}
      items={[
        canManageComment(commentContextMenu.comment) ? { key: 'edit', label: 'Edytuj komentarz', icon: <Pencil size={14} />, onClick: () => startCommentEdit(commentContextMenu.comment) } : null,
        canManageComment(commentContextMenu.comment) ? { key: 'delete', label: 'Usuń komentarz', icon: <Trash2 size={14} />, className: 'danger-action', onClick: () => removeComment(commentContextMenu.comment) } : null
      ].filter(Boolean)}
    />}
  </div>;
}

export function SimpleTaskComments({ task, onChanged, collapsed = false, onCollapsedChange = null, colorTheme = 'dark', permissions = { create: true, edit: true, delete: true }, commentAuthor = { author: 'Operator', user_id: null } }) {
  const taskId = task?.id ?? task?.localId;
  const commentResizeKey = useMemo(() => getProjectTaskInspectorFieldStorageKey(SIMPLE_TASK_INSPECTOR_COMMENT_KEY, commentAuthor?.user_id), [commentAuthor?.user_id]);
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [notice, setNotice] = useState('');
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [commentContextMenu, setCommentContextMenu] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const canCreateProjectItems = permissions.create === true;
  const canEditProjectItems = permissions.edit === true;
  const canDeleteProjectItems = permissions.delete === true;

  useEffect(() => {
    setNewComment('');
    setEditingCommentId(null);
    setEditingCommentText('');
    setCommentContextMenu(null);
    setNotice('');
  }, [taskId]);

  const loadComments = async () => {
    if (!taskId) return;
    setLoading(true);
    const result = await fetchOrganizerTaskComments(taskId);
    if (result.error) setNotice(`Nie udało się pobrać komentarzy: ${result.error.message}`);
    else setNotice('');
    setComments(result.data ?? []);
    setLoading(false);
  };

  useEffect(() => { loadComments(); }, [taskId]);

  const addComment = async () => {
    if (!canCreateProjectItems) { setNotice('Brak uprawnienia projects.create.'); return; }
    if (!newComment.trim()) return;
    const result = await createOrganizerTaskComment(taskId, newComment, PROJECT_TASK_COMMENT_TYPES[0] ?? 'Komentarz', commentAuthor.author);
    if (result.error) { setNotice(`Błąd: ${result.error.message}`); return; }
    setNewComment('');
    await loadComments();
    onChanged?.();
  };

  const removeComment = async (comment) => {
    if (!canDeleteProjectItems) { setNotice('Brak uprawnienia projects.delete.'); return; }
    setCommentContextMenu(null);
    setConfirmDialog({
      title: 'Usuń komentarz',
      message: 'Czy na pewno usunąć ten komentarz/postęp?',
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        const result = await deleteOrganizerTaskComment(comment.id ?? comment.localId, comment);
        if (result.error) { setNotice(`Błąd: ${result.error.message}`); return; }
        await loadComments();
        onChanged?.();
      }
    });
  };

  const saveCommentEdit = async (comment) => {
    if (!canEditProjectItems) { setNotice('Brak uprawnienia projects.edit.'); return; }
    const nextBody = editingCommentText.trim();
    if (!nextBody) return;
    const result = await updateOrganizerTaskComment(comment.id ?? comment.localId, nextBody, comment);
    if (result.error) { setNotice(`Błąd: ${result.error.message}`); return; }
    setEditingCommentId(null);
    setEditingCommentText('');
    await loadComments();
    onChanged?.();
  };

  const startCommentEdit = (comment) => {
    if (!canEditProjectItems) return;
    setCommentContextMenu(null);
    setEditingCommentId(comment.id ?? comment.localId);
    setEditingCommentText(comment.body);
  };

  const cancelCommentEdit = () => {
    setEditingCommentId(null);
    setEditingCommentText('');
  };

  const openCommentContextMenu = (event, comment) => {
    if (!canEditProjectItems && !canDeleteProjectItems) return;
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

  return <div className={`simple-task-comments project-task-inline-comments-panel ${comments.length > 0 ? 'has-comments' : ''} ${collapsed ? 'is-comments-collapsed' : ''}`.trim()}>
    <div className="project-comments-section-header">
      <button
        type="button"
        className={`project-icon-action project-task-details-toggle ${collapsed ? 'is-collapsed' : ''}`}
        onClick={() => onCollapsedChange?.(!collapsed)}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Rozwiń komentarze' : 'Zwiń komentarze'}
        title={collapsed ? 'Rozwiń komentarze' : 'Zwiń komentarze'}
      >
        {collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
      </button>
      <button type="button" className="project-comments-section-toggle simple-task-comments-title" onClick={() => onCollapsedChange?.(!collapsed)} aria-expanded={!collapsed}>
        Komentarze / postęp <span>({comments.length})</span>
      </button>
    </div>
    {!collapsed && <>
    {notice && <div className="notice">{notice}</div>}
    {canCreateProjectItems && <div className="project-comments-add">
      <div className="project-comment-field">
        <span className="project-comment-label">Komentarz</span>
        <MentionTextarea resizeKey={commentResizeKey} value={newComment} onChange={(event) => setNewComment(event.target.value)} placeholder="Komentarz lub postęp… (@ oznacza osobę)" rows={3} onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) addComment(); }} />
        <ButtonPrimary className="project-comment-submit-button" onClick={addComment} disabled={!newComment.trim()}>Skomentuj</ButtonPrimary>
      </div>
    </div>}
    <div className="project-comments-list">
      {loading && <div className="loading-line">Ładowanie komentarzy...</div>}
      {!loading && comments.map((comment, index) => {
        const isEditing = editingCommentId === (comment.id ?? comment.localId);
        return <div
          className={`project-comment-row project-comment-interactive-row ${index % 2 === 1 ? 'is-alt' : ''} ${isEditing ? 'is-editing' : ''}`.trim()}
          style={{ '--project-comment-author-color': getCommentAuthorAccentColor(comment) }}
          key={comment.id ?? comment.localId}
          onDoubleClick={() => !isEditing && startCommentEdit(comment)}
          onContextMenu={(event) => !isEditing && openCommentContextMenu(event, comment)}
        >
          <div className="project-comment-header"><strong>{comment.author || 'Operator'}</strong><span>{comment.type} · {formatServiceDateTime(comment.created_at)}</span></div>
          {isEditing
            ? <div className="project-comment-edit">
              <AppTextarea value={editingCommentText} onChange={(event) => setEditingCommentText(event.target.value)} rows={3} autoFocus onKeyDown={(event) => handleCommentEditKeyDown(event, comment)} placeholder="Ctrl+Enter — zapisz, Esc — anuluj" />
              <div className="project-comment-edit-actions">
                <ButtonSecondary onClick={cancelCommentEdit}>Anuluj</ButtonSecondary>
                <ButtonPrimary onClick={() => saveCommentEdit(comment)} disabled={!editingCommentText.trim()}>Zapisz</ButtonPrimary>
              </div>
            </div>
            : <p><MentionText text={comment.body} /></p>}
        </div>;
      })}
      {!loading && !comments.length && <div className="project-detail-empty">Brak komentarzy.</div>}
    </div>
    </>}
    {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
    {commentContextMenu && <AppRowContextMenu
      x={commentContextMenu.x}
      y={commentContextMenu.y}
      colorTheme={colorTheme}
      onClose={() => setCommentContextMenu(null)}
      items={[
        canEditProjectItems ? { key: 'edit', label: 'Edytuj komentarz', icon: <Pencil size={14} />, onClick: () => startCommentEdit(commentContextMenu.comment) } : null,
        canDeleteProjectItems ? { key: 'delete', label: 'Usuń komentarz', icon: <Trash2 size={14} />, className: 'danger-action', onClick: () => removeComment(commentContextMenu.comment) } : null
      ].filter(Boolean)}
    />}
  </div>;
}

export function TaskDoneToggle({ done, onToggle }) {
  return <button
    type="button"
    className={`project-task-done-toggle ${done ? 'checked' : ''}`}
    onClick={(event) => {
      event.stopPropagation();
      onToggle?.();
    }}
    aria-label={done ? 'Przywróć zadanie jako aktywne' : 'Oznacz zadanie jako wykonane'}
    title={done ? 'Przywróć jako aktywne' : 'Oznacz jako wykonane'}
  >
    {done && <Check size={12} />}
  </button>;
}
