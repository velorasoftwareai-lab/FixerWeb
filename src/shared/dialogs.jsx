import React, { useState } from 'react';
import { AppButton, AppSelect, ButtonPrimary, ButtonSecondary, ModalFrame, FormField } from '../design-system';

export function ConfirmDialog({ title, message, confirmLabel = 'Tak', cancelLabel = 'Anuluj', variant = 'danger', onConfirm, onCancel }) {
  return <ModalFrame
    className="confirm-dialog"
    title={title}
    onClose={onCancel}
    footer={<><ButtonSecondary size="sm" onClick={onCancel}>{cancelLabel}</ButtonSecondary><AppButton variant={variant === 'warning' ? 'primary' : variant} size="sm" onClick={onConfirm}>{confirmLabel}</AppButton></>}
  >
    {message && <p className="confirm-dialog-message">{message}</p>}
  </ModalFrame>;
}

export function SelectStatusDialog({ order, statuses, onConfirm, onCancel }) {
  const [selected, setSelected] = useState(order?.status ?? '');
  return <ModalFrame
    className="select-status-dialog"
    eyebrow="Serwis"
    title="Zmień status zlecenia"
    onClose={onCancel}
    footer={<><ButtonSecondary size="sm" onClick={onCancel}>Anuluj</ButtonSecondary><ButtonPrimary size="sm" onClick={() => onConfirm(selected)} disabled={selected === order?.status}>Zmień status</ButtonPrimary></>}
  >
    <FormField label="Nowy status">
      <AppSelect value={selected} onChange={(event) => setSelected(event.target.value)}>
        {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
      </AppSelect>
    </FormField>
  </ModalFrame>;
}
