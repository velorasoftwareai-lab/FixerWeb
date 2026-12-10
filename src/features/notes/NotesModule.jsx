import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, FilePlus2, FolderOpen, Palette, Pin, PinOff, Plus, StickyNote, Trash2, List, Columns3 } from 'lucide-react';
import { ContextMenu, copyToClipboard } from '../../shared/ContextMenu.jsx';
import { AppButton, AppInput, SaveStatusIndicator, FormField, EmptyState, AppSearchInput } from '../../design-system';
import { createNote, deleteNote, fetchNotes, NOTE_COLORS, NOTE_STATUSES, reorderNotes, updateNote } from '../../services/notesService';
import NoteRichTextEditor from '../../components/NoteRichTextEditor.jsx';
import { noteContentPreviewText, noteMatchesSearch } from '../../utils/noteContent.js';
import { NOTES_TABLE_KEY } from '../../app/storageKeys.js';
import { formatDashboardDate } from '../dashboard/dashboardHelpers.js';
import { NOTES_AUTOSAVE_DELAY_MS, NOTES_DETAILS_COLLAPSED_KEY, NOTES_DETAILS_SELECTED_KEY, NOTES_DETAILS_WIDTH_KEY, clampNotesDetailsWidth, getSavedNotesDetailsCollapsed, getSavedNotesDetailsWidth } from './notesLayout.js';
import { DataTable } from '../../shared/DataTable.jsx';
import { ConfirmDialog, showMessage } from '../../shared/dialogs.jsx';
import { useStoredState } from '../../shared/storage.js';
import { humanizeError } from '../../shared/validation.js';
import { useMediaQuery } from '../../shared/useMediaQuery.js';

// Telefon i tablet (menu ☰): notatka otwiera się na pełnym ekranie zamiast panelu z boku.
export const NOTES_FULLSCREEN_QUERY = '(max-width: 1024px)';

export function NoteColorPicker({ value, onChange, disabled = false }) {
  const legacyColors = {
    default: '#64748B',
    blue: '#3B82F6',
    green: '#22C55E',
    yellow: '#EAB308',
    orange: '#F97316',
    red: '#EF4444',
    purple: '#A855F7',
    gray: '#64748B'
  };
  const normalizedValue = /^#[0-9a-f]{6}$/i.test(String(value ?? ''))
    ? String(value).toUpperCase()
    : legacyColors[value] ?? legacyColors.default;
  return <input
    type="color"
    className="system-color-input"
    value={normalizedValue}
    onChange={(event) => onChange?.(event.target.value.toUpperCase())}
    disabled={disabled}
    aria-label="Wybierz kolor notatki"
    title="Wybierz kolor notatki"
  />;
}

export function noteColorClass(noteColor, prefix) {
  if (/^#[0-9a-f]{6}$/i.test(String(noteColor ?? ''))) return `${prefix}-custom`;
  const color = NOTE_COLORS.some((item) => item.id === noteColor) ? noteColor : 'default';
  return `${prefix}-${color}`;
}

export function noteColorStyle(noteColor) {
  return /^#[0-9a-f]{6}$/i.test(String(noteColor ?? ''))
    ? { '--note-accent': String(noteColor).toUpperCase() }
    : undefined;
}

export function NoteDetailsPanel({ note, collapsed, fullscreen = false, width, onResizeStart, onToggleCollapse, onSave, onDelete, onRegisterSave, onColorPreview, busy = false }) {
  const [form, setForm] = useState(() => ({
    title: note?.title ?? '',
    content: note?.content ?? '',
    status: note?.status ?? NOTE_STATUSES[0],
    pinned: Boolean(note?.pinned),
    note_color: note?.note_color ?? 'default'
  }));
  const [saveStatus, setSaveStatus] = useState('idle');
  const noteKey = String(note?.id ?? note?.localId ?? '');
  const formRef = useRef(form);
  const skipAutosaveRef = useRef(true);
  const colorSaveTimerRef = useRef(null);
  formRef.current = form;

  useEffect(() => {
    skipAutosaveRef.current = true;
    setSaveStatus('idle');
    setForm({
      title: note?.title ?? '',
      content: note?.content ?? '',
      status: note?.status ?? NOTE_STATUSES[0],
      pinned: Boolean(note?.pinned),
      note_color: note?.note_color ?? 'default'
    });
  }, [noteKey]);

  const update = useCallback((key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setSaveStatus('dirty');
  }, []);
  const updateContent = useCallback((content) => update('content', content), [update]);

  const buildPayload = (overrides = {}) => ({
    ...note,
    ...formRef.current,
    ...overrides,
    priority: note?.priority ?? 'Normalny'
  });

  const persistNote = async ({ autosave = false, overrides = {} } = {}) => {
    if (!note) return null;
    if (!String(formRef.current.title ?? '').trim()) {
      if (!autosave) showMessage('Tytuł notatki jest wymagany.');
      setSaveStatus('error');
      return null;
    }
    setSaveStatus('saving');
    const result = await onSave?.(buildPayload(overrides), { autosave });
    if (result?.error) {
      setSaveStatus('error');
      return result;
    }
    setSaveStatus('saved');
    return result;
  };

  useEffect(() => {
    if (!onRegisterSave) return undefined;
    onRegisterSave(() => persistNote({ autosave: false }));
    return () => onRegisterSave(null);
  }, [noteKey, onRegisterSave]);

  useEffect(() => {
    if (!note) return undefined;
    if (skipAutosaveRef.current) {
      skipAutosaveRef.current = false;
      return undefined;
    }
    const timer = window.setTimeout(() => {
      if (!String(formRef.current.title ?? '').trim()) return;
      persistNote({ autosave: true });
    }, NOTES_AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [form, noteKey]);

  useEffect(() => () => {
    if (colorSaveTimerRef.current) window.clearTimeout(colorSaveTimerRef.current);
  }, [noteKey]);

  const changeNoteColor = (noteColor) => {
    skipAutosaveRef.current = true;
    update('note_color', noteColor);
    onColorPreview?.(noteKey, noteColor);
    if (colorSaveTimerRef.current) window.clearTimeout(colorSaveTimerRef.current);
    colorSaveTimerRef.current = window.setTimeout(() => {
      colorSaveTimerRef.current = null;
      persistNote({ autosave: true, overrides: { note_color: noteColor } });
    }, 150);
  };

  const renderBody = () => <div className="project-details-body notes-details-body">
      <div className="project-details-toolbar">
        <button type="button" className={`project-icon-action ${form.pinned ? 'is-active' : ''}`} onClick={() => update('pinned', !form.pinned)} aria-label={form.pinned ? 'Odepnij notatkę' : 'Przypnij notatkę'} title={form.pinned ? 'Odepnij' : 'Przypnij'}><Pin size={15} /></button>
        <div className="notes-details-color-control">
          <span>Kolor</span>
          <NoteColorPicker value={form.note_color} onChange={changeNoteColor} disabled={busy} />
        </div>
      </div>
      <div className="notes-details-fields">
        <FormField label="Tytuł *"><AppInput value={form.title} onChange={(e) => update('title', e.target.value)} placeholder="Tytuł notatki" /></FormField>
        <div className="app-form-field ds-form-field notes-details-content-field">
          <span>Treść</span>
          <NoteRichTextEditor
            noteKey={noteKey}
            value={form.content}
            onChange={updateContent}
            disabled={busy}
            placeholder="Treść notatki..."
          />
        </div>
      </div>
      <div className="notes-details-footer">
        <div className="notes-details-actions">
          <AppButton variant="secondary" className="notes-form-action-button danger-action" onClick={() => onDelete?.(note)} disabled={busy || saveStatus === 'saving'}><Trash2 size={16} />Usuń</AppButton>
          <SaveStatusIndicator status={saveStatus} className="notes-save-status" />
        </div>
      </div>
    </div>;

  const closeFullscreen = () => {
    if (saveStatus === 'dirty' && String(formRef.current.title ?? '').trim()) persistNote({ autosave: true });
    onToggleCollapse?.();
  };

  if (fullscreen) {
    return <aside className="project-details-panel notes-details-panel notes-details-fullscreen">
      <div className="project-details-header notes-fullscreen-header">
        <button type="button" className="app-button app-button-secondary notes-back-button" onClick={closeFullscreen}><ChevronLeft size={18} />Notatki</button>
        <SaveStatusIndicator status={saveStatus} className="notes-save-status" />
      </div>
      {note && renderBody()}
    </aside>;
  }

  if (collapsed) {
    return <aside className="project-details-collapsed" onClick={onToggleCollapse}>
      <button type="button" onClick={(event) => { event.stopPropagation(); onToggleCollapse(); }} title="Pokaż szczegóły"><ChevronLeft size={15} /><span>Szczegóły</span></button>
    </aside>;
  }

  return <aside className="project-details-panel notes-details-panel" style={{ width: `${width}px` }}>
    <div className="project-details-splitter" onMouseDown={onResizeStart} title="Zmień szerokość panelu" />
    <div className="project-details-header notes-details-header">
      <div className="notes-details-heading">
        <span className="notes-details-eyebrow">Notatka</span>
        <strong>{note ? (String(form.title ?? '').trim() || 'Notatka bez tytułu') : 'Wybierz notatkę'}</strong>
        {note && <span>Edycja: {note.updated_at ? formatDashboardDate(note.updated_at) : '—'}</span>}
      </div>
      <button type="button" className="project-icon-action" onClick={onToggleCollapse} aria-label="Zwiń panel" title="Zwiń panel"><ChevronRight size={15} /></button>
    </div>
    {!note && <div className="notes-details-empty"><EmptyState title="Wybierz notatkę z listy lub kart." /></div>}
    {note && renderBody()}
  </aside>;
}

export function NotesBoardCard({ note, selected, onSelect, onContextMenu = null }) {
  const title = String(note.title ?? '').trim() || 'Notatka bez tytułu';
  const preview = noteContentPreviewText(note.content, { keepLines: true }).slice(0, 400);
  return <button type="button" className={`notes-board-card ${noteColorClass(note.note_color, 'notes-card-color')} ${selected ? 'is-selected' : ''}`.trim()} style={noteColorStyle(note.note_color)} onClick={() => onSelect(note)} onContextMenu={onContextMenu ? (event) => { event.preventDefault(); onContextMenu(event, note); } : undefined}>
    <strong>{title}</strong>
    {preview && <span>{preview}</span>}
    <em>{note.updated_at ? formatDashboardDate(note.updated_at) : '—'}</em>
  </button>;
}

export function NotesBoardView({ notes, selectedNoteId, onSelectNote, onNoteContextMenu = null }) {
  const pinnedNotes = notes.filter((note) => note.pinned);
  const remainingNotes = notes.filter((note) => !note.pinned);
  // Kolumna „Przypięte” pokazuje się tylko, gdy są przypięte notatki; inaczej wszystkie karty mają całą szerokość.
  const columns = pinnedNotes.length
    ? [
      { id: 'pinned', label: 'Przypięte', icon: Pin, items: pinnedNotes },
      { id: 'remaining', label: 'Pozostałe', icon: StickyNote, items: remainingNotes }
    ]
    : [{ id: 'remaining', label: 'Wszystkie', icon: StickyNote, items: remainingNotes }];

  return <div className={`notes-board ${columns.length === 2 ? 'notes-board-two-columns' : 'notes-board-single-column'}`}>
    {columns.map((column) => <section className="notes-board-column" key={column.id}>
      <header><strong><column.icon size={14} aria-hidden="true" />{column.label}</strong><span>{column.items.length}</span></header>
      <div className="notes-board-column-list">
        {column.items.map((note) => <NotesBoardCard key={note.id ?? note.localId} note={note} selected={String(note.id ?? note.localId) === String(selectedNoteId)} onSelect={onSelectNote} onContextMenu={onNoteContextMenu} />)}
        {!column.items.length && <div className="notes-board-empty">Brak notatek.</div>}
      </div>
    </section>)}
  </div>;
}

export function NotatkiModule({ isActive = false }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [filters, setFilters] = useStoredState('fixer-notes-filters', { search: '', view: 'list' });
  const [selectedNoteId, setSelectedNoteId] = useState(() => localStorage.getItem(NOTES_DETAILS_SELECTED_KEY));
  const [detailsCollapsed, setDetailsCollapsed] = useState(getSavedNotesDetailsCollapsed);
  const [detailsWidth, setDetailsWidth] = useState(getSavedNotesDetailsWidth);
  const isFullscreenLayout = useMediaQuery(NOTES_FULLSCREEN_QUERY);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const notesWorkspaceRef = useRef(null);
  const detailsWidthRef = useRef(detailsWidth);
  detailsWidthRef.current = detailsWidth;
  const searchInputRef = useRef(null);
  const saveCurrentNoteRef = useRef(null);
  const [noteRevision, setNoteRevision] = useState(0);
  const [boardMenu, setBoardMenu] = useState(null);

  const loadData = async () => {
    setLoading(true);
    const result = await fetchNotes();
    setRows(result.data ?? []);
    if (result.error) setNotice(`Nie udało się pobrać notatek: ${humanizeError(result.error)}`);
    else setNotice('');
    setLoading(false);
  };

  useEffect(() => {
    if (isActive) loadData();
  }, [isActive]);

  useEffect(() => {
    localStorage.setItem(NOTES_DETAILS_COLLAPSED_KEY, detailsCollapsed ? 'true' : 'false');
  }, [detailsCollapsed]);

  useEffect(() => {
    if (selectedNoteId) localStorage.setItem(NOTES_DETAILS_SELECTED_KEY, selectedNoteId);
    else localStorage.removeItem(NOTES_DETAILS_SELECTED_KEY);
  }, [selectedNoteId]);

  useEffect(() => {
    if (!isActive) return undefined;
    const syncDetailsWidth = () => {
      const workspaceWidth = notesWorkspaceRef.current?.getBoundingClientRect().width;
      if (!Number.isFinite(workspaceWidth) || workspaceWidth <= 0) return;
      const currentWidth = detailsWidthRef.current;
      const nextWidth = clampNotesDetailsWidth(currentWidth, workspaceWidth);
      if (nextWidth !== Math.round(currentWidth)) {
        detailsWidthRef.current = nextWidth;
        setDetailsWidth(nextWidth);
      }
      const storedWidth = Number(localStorage.getItem(NOTES_DETAILS_WIDTH_KEY));
      if (!Number.isFinite(storedWidth) || Math.round(storedWidth) !== nextWidth) {
        localStorage.setItem(NOTES_DETAILS_WIDTH_KEY, String(nextWidth));
      }
    };
    syncDetailsWidth();
    const workspace = notesWorkspaceRef.current;
    const observer = workspace && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncDetailsWidth) : null;
    if (workspace && observer) observer.observe(workspace);
    window.addEventListener('resize', syncDetailsWidth);
    window.visualViewport?.addEventListener('resize', syncDetailsWidth);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncDetailsWidth);
      window.visualViewport?.removeEventListener('resize', syncDetailsWidth);
    };
  }, [isActive]);

  const filteredRows = useMemo(() => {
    const q = String(filters.search ?? '').trim();
    return rows.filter((row) => noteMatchesSearch(row, q));
  }, [rows, filters.search]);

  const sortedRows = useMemo(() => [...filteredRows].sort((a, b) => {
    const aOrder = Number(a.sort_order);
    const bOrder = Number(b.sort_order);
    const aHasOrder = Number.isFinite(aOrder);
    const bHasOrder = Number.isFinite(bOrder);
    if (aHasOrder && bHasOrder && aOrder !== bOrder) return aOrder - bOrder;
    if (aHasOrder !== bHasOrder) return aHasOrder ? -1 : 1;
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    return new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime();
  }), [filteredRows]);

  const tableRows = useMemo(() => sortedRows.map((note) => ({
    ...note,
    _note: note,
    note_key: String(note.id ?? note.localId),
    title_display: String(note.title ?? '').trim() || 'Notatka bez tytułu',
    note_color: note.note_color ?? 'default',
    created_display: note.created_at ? formatDashboardDate(note.created_at) : '—',
    updated_display: note.updated_at ? formatDashboardDate(note.updated_at) : '—'
  })), [sortedRows]);

  const tableRowsSignature = tableRows.map((row) => row.note_key).join('\u0001');

  useEffect(() => {
    setSelectedNoteId((currentId) => {
      if (!tableRows.length) return null;
      const matching = tableRows.find((row) => row.note_key === String(currentId));
      if (matching) return matching.note_key;
      return tableRows[0].note_key;
    });
  }, [tableRowsSignature]);

  const selectedNote = tableRows.find((row) => row.note_key === String(selectedNoteId))?._note
    ?? tableRows[0]?._note
    ?? null;

  const selectNote = (note) => {
    setSelectedNoteId(String(note.id ?? note.localId));
    setFullscreenOpen(true);
  };
  const noteOpenFullscreen = isFullscreenLayout && fullscreenOpen && Boolean(selectedNote);

  const upsertRow = (saved) => {
    if (!saved) return;
    const key = String(saved.id ?? saved.localId);
    setRows((current) => {
      const exists = current.some((row) => String(row.id ?? row.localId) === key);
      return exists
        ? current.map((row) => String(row.id ?? row.localId) === key ? { ...row, ...saved } : row)
        : [saved, ...current];
    });
    setSelectedNoteId(key);
  };

  const handleCreate = async () => {
    setBusy(true);
    const existingOrders = rows.map((row) => Number(row.sort_order)).filter(Number.isFinite);
    const sortOrder = existingOrders.length ? Math.min(...existingOrders) - 100 : 100;
    const result = await createNote({ title: 'Nowa notatka', content: '', status: 'Aktywna', priority: 'Normalny', pinned: false, note_color: 'default', sort_order: sortOrder });
    setBusy(false);
    if (result.error) { setNotice(humanizeError(result.error, 'Błąd tworzenia notatki')); return; }
    upsertRow(result.data);
    setFullscreenOpen(true);
  };

  const handleSave = async (note, { autosave = false } = {}) => {
    if (!String(note.title ?? '').trim()) {
      return { error: new Error('Tytuł notatki jest wymagany.') };
    }
    if (!autosave) setBusy(true);
    const result = await updateNote(note.id ?? note.localId, note);
    if (!autosave) setBusy(false);
    if (result.error) {
      if (!autosave) setNotice(humanizeError(result.error, 'Błąd zapisu notatki'));
      return result;
    }
    upsertRow(result.data);
    return result;
  };

  const handleDelete = (note) => {
    setConfirmDialog({
      title: 'Usuń notatkę',
      message: `Usunąć notatkę "${note.title}"?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        setBusy(true);
        const result = await deleteNote(note.id ?? note.localId, note);
        setBusy(false);
        if (result.error) { setNotice(humanizeError(result.error, 'Błąd usuwania notatki')); return; }
        setRows((current) => current.filter((row) => String(row.id ?? row.localId) !== String(note.id ?? note.localId)));
        setFullscreenOpen(false);
      }
    });
  };

  // Menu prawego kliku notatki (lista i karty): Otwórz, Przypnij, Kolor ▸, Kopiuj treść, Duplikuj, Usuń.
  const isSelectedNote = (note) => String(note.id ?? note.localId) === String(selectedNote?.id ?? selectedNote?.localId ?? '');
  const patchNote = async (note, patch) => {
    if (isSelectedNote(note)) await saveCurrentNoteRef.current?.();
    const key = String(note.id ?? note.localId);
    const latest = rows.find((row) => String(row.id ?? row.localId) === key) ?? note;
    const result = await updateNote(latest.id ?? latest.localId, { ...latest, ...patch });
    if (result.error) { setNotice(humanizeError(result.error, 'Błąd zapisu notatki')); return; }
    setRows((current) => current.map((row) => String(row.id ?? row.localId) === key ? { ...row, ...patch, ...(result.data ?? {}) } : row));
    if (isSelectedNote(note)) setNoteRevision((value) => value + 1);
  };
  const duplicateNote = async (note) => {
    const existingOrders = rows.map((row) => Number(row.sort_order)).filter(Number.isFinite);
    const result = await createNote({ title: `${String(note.title ?? '').trim() || 'Notatka'} (kopia)`, content: note.content ?? '', status: note.status ?? 'Aktywna', priority: note.priority ?? 'Normalny', pinned: false, note_color: note.note_color ?? 'default', sort_order: existingOrders.length ? Math.min(...existingOrders) - 100 : 100 });
    if (result.error) { setNotice(humanizeError(result.error, 'Błąd tworzenia notatki')); return; }
    upsertRow(result.data);
  };
  const noteQuickItems = (note) => [
    { key: 'pin', label: note.pinned ? 'Odepnij' : 'Przypnij', icon: note.pinned ? PinOff : Pin, separator: true, onClick: () => patchNote(note, { pinned: !note.pinned }) },
    { key: 'color', label: 'Kolor', icon: Palette, items: NOTE_COLORS.map((color) => ({ key: `color:${color.id}`, label: color.label, active: (note.note_color ?? 'default') === color.id, onClick: () => patchNote(note, { note_color: color.id }) })) }
  ];
  const noteMenuTitle = (note) => ({ title: String(note.title ?? '').trim() || 'Notatka bez tytułu', subtitle: [note.pinned ? 'Przypięta' : 'Notatka', note.updated_at ? `zmieniona ${formatDashboardDate(note.updated_at)}` : ''].filter(Boolean).join(' · ') });
  const noteCopyText = (note) => noteContentPreviewText(note.content);
  const noteRowActions = [
    { key: 'pin', label: (row) => (row.pinned ? 'Odepnij' : 'Przypnij'), iconFor: (row) => (row.pinned ? PinOff : Pin), icon: Pin, onClick: (row) => patchNote(row._note ?? row, { pinned: !(row._note ?? row).pinned }) },
    { key: 'color', label: 'Kolor', icon: Palette, items: (row) => noteQuickItems(row._note ?? row)[1].items }
  ];

  const handleReorderNotes = async (orderedTableRows) => {
    const orderedNotes = orderedTableRows.map((row) => row._note ?? row);
    const previousRows = rows;
    const orderById = new Map(orderedNotes.map((note, index) => [String(note.id ?? note.localId), (index + 1) * 100]));
    setRows((current) => current.map((note) => {
      const sortOrder = orderById.get(String(note.id ?? note.localId));
      return sortOrder == null ? note : { ...note, sort_order: sortOrder };
    }));
    const result = await reorderNotes(orderedNotes);
    if (result.error) {
      setRows(previousRows);
      setNotice(`Nie udało się zapisać kolejności notatek: ${humanizeError(result.error)}`);
      return;
    }
    setNotice('');
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      const inTiptap = Boolean(event.target?.closest?.('.notes-rich-text-editor .ProseMirror'));

      if (key === 's') {
        if (selectedNote && saveCurrentNoteRef.current) {
          event.preventDefault();
          saveCurrentNoteRef.current();
        }
        return;
      }

      if (inTiptap) return;

      if (key === 'n') {
        event.preventDefault();
        handleCreate();
      } else if (key === 'f') {
        event.preventDefault();
        searchInputRef.current?.focus?.();
        searchInputRef.current?.select?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedNote]);

  const startDetailsResize = (event) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = detailsWidth;
    const workspaceWidth = notesWorkspaceRef.current?.getBoundingClientRect().width;
    const onMouseMove = (moveEvent) => {
      const nextWidth = clampNotesDetailsWidth(startWidth - (moveEvent.clientX - startX), workspaceWidth);
      detailsWidthRef.current = nextWidth;
      setDetailsWidth(nextWidth);
      localStorage.setItem(NOTES_DETAILS_WIDTH_KEY, String(Math.round(nextWidth)));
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

  const listColumns = [
    {
      key: 'title_display',
      label: 'Tytuł',
      renderCell: (row) => row.pinned
        ? <span className="notes-title-pinned"><Pin size={14} aria-hidden="true" /><span>{row.title_display}</span></span>
        : <span className="notes-title-cell" title={row.title_display}>{row.title_display}</span>
    },
    { key: 'updated_display', label: 'Ostatnia zmiana', width: 130 },
    { key: 'created_display', label: 'Utworzono', width: 110 }
  ];

  return <div className={`module-page projects-module-page notes-module-page ${detailsCollapsed ? 'details-collapsed' : ''} ${isFullscreenLayout ? 'notes-fullscreen-layout' : ''} ${noteOpenFullscreen ? 'notes-note-open' : ''}`}>
    <div className="projects-workspace" ref={notesWorkspaceRef}>
      {!noteOpenFullscreen && <div className="projects-list-pane">
        <section className="panel hero-panel projects-actions-panel">
          <div className="module-actions">
            <AppButton variant="primary" className="module-action-button" onClick={handleCreate} disabled={busy}><Plus size={16} />Nowa notatka</AppButton>
            <div className="work-type-switch notes-view-switch" role="group" aria-label="Widok notatek">
              {[['list', 'Lista', List], ['board', 'Karty', Columns3]].map(([value, label, Icon]) => (
                <button key={value} type="button" className={(filters.view ?? 'list') === value ? 'active' : ''} onClick={() => setFilters((current) => ({ ...current, view: value }))}><Icon size={14} />{label}</button>
              ))}
            </div>
          </div>
          {notice && <div className="notice">{notice}</div>}
        </section>

        <section className="panel service-list-panel rentals-records-section projects-list-panel notes-list-panel">
          <div className="module-filters project-filter-bar">
            <AppSearchInput ref={searchInputRef} placeholder="Szukaj..." value={filters.search ?? ''} onChange={(e) => setFilters((current) => ({ ...current, search: e.target.value }))} />
          </div>
          {(filters.view ?? 'list') === 'board'
            ? <NotesBoardView notes={sortedRows} selectedNoteId={selectedNoteId} onSelectNote={selectNote} onNoteContextMenu={(event, note) => setBoardMenu({ x: event.clientX, y: event.clientY, note, target: event.currentTarget })} />
            : <DataTable storageKey={NOTES_TABLE_KEY} loading={loading} columns={listColumns} rows={tableRows}
              onReorderRows={handleReorderNotes}
              rowReorderDisabled={busy || loading || Boolean(String(filters.search ?? '').trim())}
              enableSorting={false}
              getRowClassName={(row) => {
                const classes = [noteColorClass(row.note_color, 'notes-row-color')];
                if (row.note_key === String(selectedNoteId)) classes.push('active-row');
                return classes.join(' ');
              }}
              getRowStyle={(row) => noteColorStyle(row.note_color)}
              onRowClick={(row) => selectNote(row._note ?? row)}
              onOpen={(row) => selectNote(row._note ?? row)}
              onDelete={(row) => handleDelete(row._note ?? row)}
              onDuplicate={(row) => duplicateNote(row._note ?? row)}
              customRowActions={noteRowActions}
              getRowMenuTitle={(row) => noteMenuTitle(row._note ?? row)}
              getRowCopyFields={(row) => [{ key: 'content', label: 'Treść', value: noteCopyText(row._note ?? row) }, { key: 'title', label: 'Tytuł', value: row.title }]}
              openLabel="Otwórz" editLabel="Edytuj" deleteLabel="Usuń"
            />}
        </section>
      </div>}
      {(!isFullscreenLayout || noteOpenFullscreen) && <NoteDetailsPanel
        key={selectedNote ? `${String(selectedNote.id ?? selectedNote.localId)}:${noteRevision}` : 'no-note'}
        note={selectedNote}
        collapsed={detailsCollapsed}
        fullscreen={noteOpenFullscreen}
        width={detailsWidth}
        onResizeStart={startDetailsResize}
        onToggleCollapse={() => (noteOpenFullscreen ? setFullscreenOpen(false) : setDetailsCollapsed((value) => !value))}
        onSave={handleSave}
        onDelete={handleDelete}
        onRegisterSave={(fn) => { saveCurrentNoteRef.current = fn; }}
        onColorPreview={(noteId, noteColor) => setRows((current) => current.map((row) => (
          String(row.id ?? row.localId) === String(noteId) ? { ...row, note_color: noteColor } : row
        )))}
        busy={busy}
      />}
    </div>
    {boardMenu && <ContextMenu x={boardMenu.x} y={boardMenu.y} target={boardMenu.target} {...noteMenuTitle(boardMenu.note)} onClose={() => setBoardMenu(null)} items={[
      { key: 'open', label: 'Otwórz', icon: FolderOpen, shortcut: 'Enter', onClick: () => selectNote(boardMenu.note) },
      ...noteQuickItems(boardMenu.note),
      { key: 'copy', label: 'Kopiuj treść', icon: Copy, separator: true, visible: Boolean(noteCopyText(boardMenu.note)), onClick: () => copyToClipboard(noteCopyText(boardMenu.note)) },
      { key: 'duplicate', label: 'Duplikuj', icon: FilePlus2, onClick: () => duplicateNote(boardMenu.note) },
      { key: 'delete', label: 'Usuń', icon: Trash2, danger: true, separator: true, onClick: () => handleDelete(boardMenu.note) }
    ]} />}
    {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
  </div>;
}
