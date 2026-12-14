import React, { useState } from 'react';
import { useSaveLock } from './useSaveLock.js';
import { AppButton, AppSelect, ButtonPrimary, ButtonSecondary, ModalFrame, FormField } from '../design-system';

export function ConfirmDialog({ title, message, confirmLabel = 'Tak', cancelLabel = 'Anuluj', variant = 'danger', onConfirm, onCancel }) {
  const { saving, runLocked } = useSaveLock();
  return <ModalFrame
    className="confirm-dialog"
    title={title}
    onClose={onCancel}
    footer={<><ButtonSecondary size="sm" onClick={onCancel}>{cancelLabel}</ButtonSecondary><AppButton variant={variant === 'warning' ? 'primary' : variant} size="sm" onClick={(event) => runLocked(() => onConfirm?.(event))} disabled={saving}>{confirmLabel}</AppButton></>}
  >
    {message && <p className="confirm-dialog-message">{message}</p>}
  </ModalFrame>;
}

export function SelectStatusDialog({ order, statuses, onConfirm, onCancel }) {
  const [selected, setSelected] = useState(order?.status ?? '');
  const { saving, runLocked } = useSaveLock();
  return <ModalFrame
    className="select-status-dialog"
    eyebrow="Serwis"
    title="Zmień status zlecenia"
    onClose={onCancel}
    footer={<><ButtonSecondary size="sm" onClick={onCancel}>Anuluj</ButtonSecondary><ButtonPrimary size="sm" onClick={() => runLocked(() => onConfirm(selected))} disabled={saving || selected === order?.status}>Zmień status</ButtonPrimary></>}
  >
    <FormField label="Nowy status">
      <AppSelect value={selected} onChange={(event) => setSelected(event.target.value)}>
        {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
      </AppSelect>
    </FormField>
  </ModalFrame>;
}

// Okna pytań i komunikatów w stylu programu zamiast systemowych alert()/confirm() przeglądarki.
// Użycie: if (!(await askConfirm({ title: 'Usunąć wpis?' }))) return;   showMessage('Tytuł jest wymagany.');
const dialogListeners = new Set();
let dialogSeq = 0;

export function askConfirm({ title = 'Potwierdź', message = '', confirmLabel = 'Tak', cancelLabel = 'Anuluj', variant = 'danger' } = {}) {
  return new Promise((resolve) => {
    const dialog = { id: ++dialogSeq, kind: 'confirm', title, message, confirmLabel, cancelLabel, variant, resolve };
    if (!dialogListeners.size) { resolve(false); return; }
    dialogListeners.forEach((listener) => listener(dialog));
  });
}

// Pozycja otwierana z powiadomienia (albo z linku) już nie istnieje.
export const MISSING_ITEM_MESSAGE = 'Tej pozycji już nie ma (mogła zostać usunięta).';

export function showMessage(message, title = 'Uwaga') {
  return new Promise((resolve) => {
    const dialog = { id: ++dialogSeq, kind: 'message', title, message, resolve };
    if (!dialogListeners.size) { resolve(); return; }
    dialogListeners.forEach((listener) => listener(dialog));
  });
}

export function GlobalDialogHost() {
  const [queue, setQueue] = useState([]);
  React.useEffect(() => {
    const listener = (dialog) => setQueue((current) => [...current, dialog]);
    dialogListeners.add(listener);
    return () => { dialogListeners.delete(listener); };
  }, []);
  const current = queue[0];
  if (!current) return null;
  const finish = (value) => {
    current.resolve(value);
    setQueue((items) => items.slice(1));
  };
  if (current.kind === 'message') {
    return <ModalFrame className="confirm-dialog" title={current.title} onClose={() => finish()} footer={<ButtonPrimary size="sm" onClick={() => finish()}>OK</ButtonPrimary>}>
      <p className="confirm-dialog-message">{current.message}</p>
    </ModalFrame>;
  }
  return <ConfirmDialog title={current.title} message={current.message} confirmLabel={current.confirmLabel} cancelLabel={current.cancelLabel} variant={current.variant} onConfirm={() => finish(true)} onCancel={() => finish(false)} />;
}
