import React, { useState } from 'react';
import { useSaveLock } from '../../shared/useSaveLock.js';
import { AppTextarea, ButtonPrimary, ButtonSecondary, FormField, AppNotice } from '../../design-system';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';

export function ServiceOrderCloseModal({ order, onClose, onConfirm, notice = '' }) {
  const { saving, runLocked } = useSaveLock();
  const [workPerformed, setWorkPerformed] = useState(order?.work_performed || '');
  const [finalNote, setFinalNote] = useState(order?.notes || '');
  const equipment = order?.equipment ?? null;
  const displayField = (value) => {
    const text = String(value ?? '').trim();
    return text && text !== '—' ? text : '—';
  };
  const serialOrId = [
    order?.customer_device_serial,
    order?.customer_device_code,
    equipment?.serial,
    equipment?.barcode,
    equipment?.inventory_number
  ].map((value) => String(value ?? '').trim()).find(Boolean);
  const orderDetails = [
    ['Numer zlecenia', displayField(order?.service_number)],
    ['Klient', displayField(order?.client_name || order?.clients?.name)],
    ['Sprzęt', displayField(order?.equipment_name || order?.customer_device_name || equipment?.name)],
    ['Marka', displayField(order?.brand_display || order?.customer_device_brand || equipment?.brand)],
    ['Model', displayField(order?.model_display || order?.customer_device_model || equipment?.model)],
    ['Kategoria', displayField(order?.category_display || order?.customer_device_category || equipment?.category)],
    ['Nr seryjny / ID', displayField(serialOrId)]
  ];

  const submit = (...args) => runLocked(() => submitNow(...args));
  const submitNow = (withPrint) => onConfirm({
    workPerformed: workPerformed.trim(),
    notes: finalNote.trim(),
    withPrint
  });

  return <ResizableModalFrame
    className="service-close-modal"
    storageKey="fixer-service-close-modal"
    defaultSize={{ width: 720, height: 560 }}
    minSize={{ width: 520, height: 420 }}
    title="Zamknij zlecenie serwisowe"
    onClose={onClose}
    footer={<><ButtonSecondary size="sm" onClick={onClose}>Anuluj</ButtonSecondary><ButtonSecondary size="sm" onClick={() => submit(false)} disabled={saving}>Zamknij zlecenie</ButtonSecondary><ButtonPrimary size="sm" onClick={() => submit(true)} disabled={saving}>Zamknij i drukuj dokument</ButtonPrimary></>}
  >
    <div className="service-close-modal-body">
      {notice && <AppNotice variant="error" className="service-form-notice">{notice}</AppNotice>}
      <dl className="service-close-order-card">
        {orderDetails.map(([label, value]) => <div className="service-close-order-card-row" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <div className="service-close-modal-fields">
        <FormField label="Opis czynności serwisowych" className="service-close-modal-work-field">
          <AppTextarea className="service-close-modal-work-textarea" value={workPerformed} onChange={(event) => setWorkPerformed(event.target.value)} />
        </FormField>
        <FormField label="Notatka końcowa (opcjonalnie)" className="service-close-modal-note-field">
          <AppTextarea resizeKey="fixer:ui-resize:service-close:finalNote" className="service-close-modal-note-textarea" value={finalNote} onChange={(event) => setFinalNote(event.target.value)} />
        </FormField>
      </div>
    </div>
  </ResizableModalFrame>;
}
