import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { AppButton, AppInput } from '../../design-system';
import { StatusColorPicker } from '../../shared/statusColors.jsx';

export const normalizeDictionaryEditorItem = (item, index, fallbackPrefix = 'item') => {
  if (typeof item === 'string') return { id: `${fallbackPrefix}-${index}-${item}`, name: item, readonly: true, readonlyLabel: 'Systemowy' };
  return {
    id: item?.id ?? item?.key ?? `${fallbackPrefix}-${index}-${item?.name ?? ''}`,
    name: String(item?.name ?? item?.label ?? ''),
    active: item?.active,
    readonly: Boolean(item?.readonly),
    readonlyLabel: item?.readonlyLabel || (item?.readonly ? 'Tylko odczyt' : ''),
    raw: item?.raw ?? item
  };
};

export function DictionaryEditor({
  title,
  description,
  items = [],
  onAdd,
  onEdit,
  onDelete,
  onMove,
  onReset,
  onToggleActive,
  supportsColor = false,
  supportsActiveState = false,
  readonlyItems = [],
  emptyText = 'Brak pozycji w słowniku.',
  addLabel = 'Dodaj',
  nameLabel = 'Nazwa',
  statusColors = {},
  onColorChange = () => {}
}) {
  const normalizedItems = items.map((item, index) => normalizeDictionaryEditorItem(item, index, title));
  const normalizedReadonlyItems = readonlyItems.map((item, index) => normalizeDictionaryEditorItem(item, index, `${title}-readonly`));
  const rows = [...normalizedItems, ...normalizedReadonlyItems];
  const [newValue, setNewValue] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editingValue, setEditingValue] = useState('');
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState('');

  const names = rows.map((row) => row.name.trim().toLocaleLowerCase('pl')).filter(Boolean);
  const validateName = (value, currentId = null) => {
    const normalized = value.trim();
    if (!normalized) return 'Wpisz nazwę pozycji.';
    const duplicate = rows.some((row) => row.id !== currentId && row.name.trim().toLocaleLowerCase('pl') === normalized.toLocaleLowerCase('pl'));
    if (duplicate || names.filter((name) => name === normalized.toLocaleLowerCase('pl')).length > (currentId ? 1 : 0)) return 'Taka pozycja już istnieje w tym słowniku.';
    return '';
  };

  const runAction = async (action, fallbackMessage) => {
    try {
      const result = await action();
      if (typeof result === 'string' && result) throw new Error(result);
      if (result?.error) throw new Error(result.error.message || result.error || fallbackMessage);
      return true;
    } catch (actionError) {
      setError(actionError.message || fallbackMessage);
      return false;
    } finally {
      setBusyKey('');
    }
  };

  const addItem = async () => {
    if (!onAdd) return;
    const value = newValue.trim();
    const validation = validateName(value);
    if (validation) { setError(validation); return; }
    setBusyKey('add');
    const ok = await runAction(() => onAdd(value), 'Nie udało się dodać pozycji.');
    if (ok) {
      setNewValue('');
      setError('');
    }
  };

  const startEdit = (row) => {
    if (row.readonly || !onEdit) return;
    setEditingId(row.id);
    setEditingValue(row.name);
    setError('');
  };

  const saveEdit = async (row) => {
    if (!onEdit) return;
    const value = editingValue.trim();
    const validation = validateName(value, row.id);
    if (validation) { setError(validation); return; }
    setBusyKey(`edit-${row.id}`);
    const ok = await runAction(() => onEdit(row.raw, value, row), 'Nie udało się zapisać pozycji.');
    if (ok) {
      setEditingId(null);
      setEditingValue('');
      setError('');
    }
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditingValue('');
    setError('');
  };

  const deleteItem = async (row) => {
    if (row.readonly || !onDelete) return;
    setBusyKey(`delete-${row.id}`);
    await runAction(() => onDelete(row.raw, row), 'Nie udało się usunąć pozycji.');
  };

  const moveItem = async (row, direction) => {
    if (row.readonly || !onMove) return;
    setBusyKey(`move-${row.id}`);
    await runAction(() => onMove(row.raw, direction, row), 'Nie udało się zmienić kolejności.');
  };

  const toggleActive = async (row) => {
    if (row.readonly || !onToggleActive) return;
    setBusyKey(`active-${row.id}`);
    await runAction(() => onToggleActive(row.raw, row), 'Nie udało się zmienić aktywności pozycji.');
  };

  return <div className="settings-card compact-admin-card settings-dictionary-card dictionary-card-compact-list dictionary-editor">
    <div className="settings-card-header compact-card-header dictionary-card-header dictionary-editor-header">
      <div>
        <h3>{title}</h3>
        {description && <p className="muted">{description}</p>}
      </div>
      {onReset && <AppButton variant="secondary" size="sm" className="dictionary-reset-button" onClick={onReset}><RotateCcw size={13} />Domyślne</AppButton>}
    </div>
    {onAdd && <div className="dictionary-add-compact dictionary-editor-add">
      <AppInput aria-label={nameLabel} value={newValue} onChange={(event) => { setNewValue(event.target.value); if (error) setError(''); }} onKeyDown={(event) => { if (event.key === 'Enter') addItem(); if (event.key === 'Escape') { setNewValue(''); setError(''); } }} placeholder={addLabel} disabled={busyKey === 'add'} />
      <button type="button" className="dictionary-icon-button add" onClick={addItem} aria-label="Dodaj" title="Dodaj" disabled={busyKey === 'add'}><Plus size={16} /></button>
    </div>}
    {error && <p className="dictionary-field-error">{error}</p>}
    <div className="dictionary-list dictionary-list-compact dictionary-editor-list">
      {rows.length === 0 && <div className="dictionary-empty-row">{emptyText}</div>}
      {rows.map((row, index) => {
        const isEditing = editingId === row.id;
        const canMove = Boolean(onMove) && !row.readonly && index < normalizedItems.length;
        return <div className={`dictionary-row dictionary-row-compact dictionary-editor-row ${isEditing ? 'editing' : ''} ${row.active === false ? 'inactive' : ''} ${row.readonly ? 'readonly' : ''}`} key={row.id}>
          <div className="dictionary-editor-name-cell">
            {isEditing
              ? <AppInput value={editingValue} onChange={(event) => { setEditingValue(event.target.value); if (error) setError(''); }} onKeyDown={(event) => { if (event.key === 'Enter') saveEdit(row); if (event.key === 'Escape') cancelEdit(); }} autoFocus disabled={busyKey === `edit-${row.id}`} />
              : <button type="button" className={`dictionary-name-button ${row.readonly ? 'readonly' : ''}`} onClick={() => startEdit(row)} title={row.readonly ? row.readonlyLabel || 'Tylko do odczytu' : 'Edytuj'} disabled={row.readonly || !onEdit}>{row.name}</button>}
            {row.readonly && <span className="dictionary-readonly-badge" title="Pozycja systemowa nie może mieć zmienionej nazwy ani zostać usunięta.">{row.readonlyLabel || 'Systemowy'}</span>}
          </div>
          <div className="dictionary-row-actions dictionary-icon-actions">
            {supportsColor && <StatusColorPicker statusName={row.name} currentHex={statusColors[row.name.toLowerCase()]} onSelect={onColorChange} />}
            {isEditing
              ? <>
                <button type="button" className="dictionary-icon-button save" onClick={() => saveEdit(row)} aria-label="Zapisz" title="Zapisz" disabled={busyKey === `edit-${row.id}`}><Save size={15} /></button>
                <button type="button" className="dictionary-icon-button cancel" onClick={cancelEdit} aria-label="Anuluj" title="Anuluj"><X size={15} /></button>
              </>
              : <>
                {supportsActiveState && <button type="button" className={`dictionary-icon-button ${row.active === false ? 'cancel' : 'save'}`} onClick={() => toggleActive(row)} disabled={row.readonly || !onToggleActive || busyKey === `active-${row.id}`} aria-label={row.active === false ? 'Nieaktywna' : 'Aktywna'} title={row.active === false ? 'Nieaktywna' : 'Aktywna'}>{row.active === false ? '○' : '✓'}</button>}
                {onMove && <button type="button" className="dictionary-icon-button order" onClick={() => moveItem(row, -1)} disabled={!canMove || index === 0 || busyKey === `move-${row.id}`} aria-label="Przesuń wyżej" title="Przesuń wyżej"><ArrowUp size={14} /></button>}
                {onMove && <button type="button" className="dictionary-icon-button order" onClick={() => moveItem(row, 1)} disabled={!canMove || index >= normalizedItems.length - 1 || busyKey === `move-${row.id}`} aria-label="Przesuń niżej" title="Przesuń niżej"><ArrowDown size={14} /></button>}
                {onEdit && <button type="button" className="dictionary-icon-button edit" onClick={() => startEdit(row)} disabled={row.readonly} aria-label="Edytuj" title={row.readonly ? row.readonlyLabel || 'Tylko do odczytu' : 'Edytuj'}><Pencil size={13} /></button>}
                {onDelete && <button type="button" className="dictionary-icon-button remove" onClick={() => deleteItem(row)} disabled={row.readonly || busyKey === `delete-${row.id}`} aria-label="Usuń" title={row.readonly ? row.readonlyLabel || 'Tylko do odczytu' : 'Usuń'}><Trash2 size={14} /></button>}
              </>}
          </div>
        </div>;
      })}
    </div>
  </div>;
}
