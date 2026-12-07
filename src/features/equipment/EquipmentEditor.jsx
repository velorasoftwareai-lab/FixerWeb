import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Save } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTabs, AppTextarea, FormField, AppNotice } from '../../design-system';
import { fetchRentals } from '../../services/rentalsService';
import { getLocalEquipmentDictionaryNames } from '../../services/equipmentDictionariesService';
import { DEFAULT_CONFIG_DICTIONARIES, getActiveConfigDictionaryNames } from '../../documents/numbering.js';
import { formatDashboardDate } from '../dashboard/dashboardHelpers.js';
import { EQUIPMENT_AVAILABLE_STATUS, EQUIPMENT_SET_CATEGORY, EQUIPMENT_SET_COMPONENT_STATUS, getEquipmentKey, getEquipmentSetStatus, getSetItemKey, isEquipmentSet, isEquipmentSetComponent, isItemUsedInOtherSet, normalizeSetItemFromEquipment, sameEquipmentKey } from './equipmentHelpers.jsx';
import { EquipmentPickerModal } from '../rentals/RentalPickers.jsx';
import { formatRentalStatus } from '../rentals/rentalHelpers.jsx';
import { DataTable } from '../../shared/DataTable.jsx';
import { ConfirmDialog } from '../../shared/dialogs.jsx';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';
import { StatusPill } from '../../shared/statusColors.jsx';
import { humanizeError } from '../../shared/validation.js';

export const EQUIPMENT_CARD_MARKER = '__fixerEquipmentCard';

export function parseEquipmentCardNotes(notes) {
  const raw = String(notes ?? '').trim();
  const fallback = {
    description: raw,
    condition: 'Bardzo dobry',
    purchase_value: '',
    deposit: '',
    price_day: '',
    price_week: '',
    gallery: [],
    attachments: [],
    set_items: [],
    service_notes: '',
    history_notes: ''
  };

  if (!raw) return fallback;

  try {
    const parsed = JSON.parse(raw);
    if (!parsed || parsed[EQUIPMENT_CARD_MARKER] !== 1) return fallback;
    return {
      description: parsed.description ?? '',
      condition: parsed.condition ?? 'Bardzo dobry',
      purchase_value: parsed.purchase_value ?? '',
      deposit: parsed.deposit ?? '',
      price_day: parsed.price_day ?? '',
      price_week: parsed.price_week ?? '',
      gallery: Array.isArray(parsed.gallery) ? parsed.gallery : [],
      attachments: Array.isArray(parsed.attachments) ? parsed.attachments : [],
      set_items: Array.isArray(parsed.set_items) ? parsed.set_items : [],
      service_notes: parsed.service_notes ?? '',
      history_notes: parsed.history_notes ?? ''
    };
  } catch {
    return fallback;
  }
}

export function buildEquipmentCardNotes(form) {
  return JSON.stringify({
    [EQUIPMENT_CARD_MARKER]: 1,
    description: form.description ?? '',
    condition: form.condition ?? 'Bardzo dobry',
    purchase_value: form.purchase_value ?? '',
    deposit: form.deposit ?? '',
    price_day: form.price_day ?? '',
    price_week: form.price_week ?? '',
    gallery: Array.isArray(form.gallery) ? form.gallery : [],
    attachments: Array.isArray(form.attachments) ? form.attachments : [],
    set_items: Array.isArray(form.set_items) ? form.set_items : [],
    service_notes: form.service_notes ?? '',
    history_notes: form.history_notes ?? ''
  });
}


export function EquipmentEditor({ equipment, equipmentRows = [], categories = getLocalEquipmentDictionaryNames('category'), statuses = getLocalEquipmentDictionaryNames('status'), locations = getLocalEquipmentDictionaryNames('location'), conditions = getActiveConfigDictionaryNames('equipmentConditions'), initialTab = 'basic', onClose, onSave, onOpenRental }) {
  const cardData = parseEquipmentCardNotes(equipment?.notes);
  const isInitialSetCard = equipment?.category === EQUIPMENT_SET_CATEGORY || Array.isArray(equipment?.set_items) && equipment.set_items.length > 0;
  const [activeTab, setActiveTab] = useState(initialTab);
  const [rentalHistoryRows, setRentalHistoryRows] = useState([]);
  const [rentalHistoryLoading, setRentalHistoryLoading] = useState(false);
  const [rentalHistoryError, setRentalHistoryError] = useState('');
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [newGalleryItem, setNewGalleryItem] = useState('');
  const [newAttachmentName, setNewAttachmentName] = useState('');
  const [newAttachmentUrl, setNewAttachmentUrl] = useState('');
  const [setPickerOpen, setSetPickerOpen] = useState(false);
  const [form, setForm] = useState(() => ({
    id: equipment?.id ?? null,
    localId: equipment?.localId ?? null,
    name: equipment?.name ?? '',
    category: isInitialSetCard ? EQUIPMENT_SET_CATEGORY : equipment?.category ?? categories[0] ?? 'Kamera',
    brand: isInitialSetCard ? '' : equipment?.brand ?? '',
    model: isInitialSetCard ? '' : equipment?.model ?? '',
    serial: equipment?.serial ?? '',
    inventory_number: equipment?.inventory_number ?? '',
    barcode: equipment?.barcode ?? equipment?.serial ?? '',
    status: isInitialSetCard ? getEquipmentSetStatus(equipment?.set_items ?? cardData.set_items) : equipment?.status ?? statuses[0] ?? 'Dostępny',
    location: equipment?.location ?? 'Magazyn',
    purchase_date: equipment?.purchase_date ?? '',
    condition: equipment?.condition ?? cardData.condition,
    purchase_value: isInitialSetCard ? '' : equipment?.purchase_value ?? cardData.purchase_value,
    deposit: isInitialSetCard ? '' : equipment?.deposit ?? cardData.deposit,
    price_day: isInitialSetCard ? '' : equipment?.price_day ?? cardData.price_day,
    price_week: isInitialSetCard ? '' : equipment?.price_week ?? cardData.price_week,
    description: equipment?.description ?? cardData.description,
    gallery: isInitialSetCard ? [] : Array.isArray(equipment?.gallery) ? equipment.gallery : cardData.gallery,
    attachments: isInitialSetCard ? [] : Array.isArray(equipment?.attachments) ? equipment.attachments : cardData.attachments,
    set_items: Array.isArray(equipment?.set_items) ? equipment.set_items : cardData.set_items,
    service_notes: isInitialSetCard ? '' : equipment?.service_notes ?? cardData.service_notes,
    history_notes: isInitialSetCard ? '' : equipment?.history_notes ?? cardData.history_notes
  }));

  const isSetCard = form.category === EQUIPMENT_SET_CATEGORY;
  const calculatedSetStatus = isSetCard ? getEquipmentSetStatus(form.set_items) : form.status;
  const setItemKeys = useMemo(() => new Set((form.set_items ?? []).map(getSetItemKey).filter(Boolean).map(String)), [form.set_items]);
  const availableSetComponents = useMemo(() => equipmentRows.filter((item) => {
    if (sameEquipmentKey(item, form)) return false;
    if (isEquipmentSet(item)) return false;
    if (isEquipmentSetComponent(item) && !setItemKeys.has(String(getEquipmentKey(item)))) return false;
    if (setItemKeys.has(String(getEquipmentKey(item)))) return false;
    if (isItemUsedInOtherSet(item, equipmentRows, form)) return false;
    return true;
  }), [equipmentRows, form, setItemKeys]);

  const safeStatuses = statuses.includes(EQUIPMENT_SET_COMPONENT_STATUS) ? statuses : [...statuses, EQUIPMENT_SET_COMPONENT_STATUS];
  const safeConditions = [...new Set([...(conditions?.length ? conditions : DEFAULT_CONFIG_DICTIONARIES.equipmentConditions), form.condition].filter(Boolean))];
  const safeLocations = [...new Set([...(locations?.length ? locations : ['Magazyn']), form.location].filter(Boolean))];

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const addGalleryItem = () => {
    const value = newGalleryItem.trim();
    if (!value) return;
    update('gallery', [...form.gallery, value]);
    setNewGalleryItem('');
  };

  const removeGalleryItem = (index) => {
    update('gallery', form.gallery.filter((_, itemIndex) => itemIndex !== index));
  };

  const addAttachment = () => {
    const name = newAttachmentName.trim();
    const url = newAttachmentUrl.trim();
    if (!name && !url) return;
    update('attachments', [...form.attachments, { name: name || url, url }]);
    setNewAttachmentName('');
    setNewAttachmentUrl('');
  };

  const removeAttachment = (index) => {
    update('attachments', form.attachments.filter((_, itemIndex) => itemIndex !== index));
  };

  const addSetItems = (items) => {
    const existingKeys = new Set((form.set_items ?? []).map(getSetItemKey).filter(Boolean).map(String));
    const nextItems = items
      .filter((item) => !existingKeys.has(String(getEquipmentKey(item))))
      .map(normalizeSetItemFromEquipment);
    if (!nextItems.length) return;
    update('set_items', [...form.set_items, ...nextItems]);
  };

  const removeSetItem = (index) => {
    const item = form.set_items[index];
    const itemName = item?.name || 'wybrany składnik';
    setConfirmDialog({
      title: 'Usuń składnik z zestawu',
      message: `Usunąć składnik „${itemName}" z zestawu? Po zapisaniu sprzęt wróci do magazynu ze statusem „${EQUIPMENT_AVAILABLE_STATUS}".`,
      confirmLabel: 'Usuń składnik',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: () => {
        setConfirmDialog(null);
        update('set_items', form.set_items.filter((_, itemIndex) => itemIndex !== index));
      }
    });
  };

  const saveEquipment = async () => {
    setSaveError('');
    const nextErrors = {};
    if (!form.name.trim()) nextErrors.name = isSetCard ? 'Nazwa zestawu jest wymagana.' : 'Nazwa sprzętu jest wymagana.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      setActiveTab('basic');
      return;
    }

    const result = await onSave({
      id: form.id,
      localId: form.localId,
      name: form.name.trim(),
      category: isSetCard ? EQUIPMENT_SET_CATEGORY : form.category,
      brand: isSetCard ? '' : form.brand.trim(),
      model: isSetCard ? '' : form.model.trim(),
      serial: form.serial.trim(),
      inventory_number: form.inventory_number.trim(),
      barcode: form.barcode.trim(),
      status: isSetCard ? calculatedSetStatus : form.status,
      location: form.location.trim(),
      purchase_date: isSetCard ? '' : form.purchase_date,
      notes: buildEquipmentCardNotes({
        ...form,
        category: isSetCard ? EQUIPMENT_SET_CATEGORY : form.category,
        status: isSetCard ? calculatedSetStatus : form.status,
        brand: isSetCard ? '' : form.brand,
        model: isSetCard ? '' : form.model,
        purchase_value: isSetCard ? '' : form.purchase_value,
        deposit: isSetCard ? '' : form.deposit,
        price_day: isSetCard ? '' : form.price_day,
        price_week: isSetCard ? '' : form.price_week,
        gallery: isSetCard ? [] : form.gallery,
        attachments: isSetCard ? [] : form.attachments,
        service_notes: isSetCard ? '' : form.service_notes,
        history_notes: isSetCard ? '' : form.history_notes
      }),
      description: form.description,
      condition: form.condition,
      purchase_value: isSetCard ? '' : form.purchase_value,
      deposit: isSetCard ? '' : form.deposit,
      price_day: isSetCard ? '' : form.price_day,
      price_week: isSetCard ? '' : form.price_week,
      gallery: isSetCard ? [] : form.gallery,
      attachments: isSetCard ? [] : form.attachments,
      set_items: isSetCard ? form.set_items.map((item) => ({ ...item, location: form.location.trim() || item.location || 'Magazyn' })) : [],
      service_notes: isSetCard ? '' : form.service_notes,
      history_notes: isSetCard ? '' : form.history_notes
    });
    if (result?.error) setSaveError(result.error.message ?? humanizeError(result.error, 'equipment'));
  };

  const fieldClass = (key) => errors[key] ? 'field-error' : undefined;

  useEffect(() => {
    if (activeTab !== 'history') return undefined;
    if (!form.id) {
      setRentalHistoryRows([]);
      setRentalHistoryError('');
      return undefined;
    }
    let active = true;
    setRentalHistoryLoading(true);
    setRentalHistoryError('');
    fetchRentals().then(({ data, error }) => {
      if (!active) return;
      const equipmentId = String(form.id);
      const historyRows = (data ?? []).flatMap((rental) => {
        const matchedItems = (rental.rental_items ?? []).filter((item) =>
          String(item.equipment_id ?? '') === equipmentId || String(item.parent_set_equipment_id ?? '') === equipmentId
        );
        if (!matchedItems.length) return [];
        return [{
          id: `equipment-rental-${rental.id}`,
          date: formatDashboardDate(rental.start_date ?? rental.created_at),
          completed: formatDashboardDate(rental.actual_return_date),
          document: rental.rental_number || 'Wypożyczenie',
          client: rental.clients?.name || '—',
          quantity: matchedItems.length,
          status: formatRentalStatus(rental.status),
          _rentalId: rental.id,
          _sortDate: rental.start_date ?? rental.created_at ?? ''
        }];
      }).sort((left, right) => String(right._sortDate).localeCompare(String(left._sortDate)));
      setRentalHistoryRows(historyRows);
      setRentalHistoryError(error ? `Nie udało się pobrać historii wypożyczeń: ${error.message}` : '');
    }).catch((error) => {
      if (!active) return;
      setRentalHistoryRows([]);
      setRentalHistoryError(error?.message || 'Nie udało się pobrać historii wypożyczeń sprzętu.');
    }).finally(() => {
      if (active) setRentalHistoryLoading(false);
    });
    return () => { active = false; };
  }, [activeTab, form.id]);

  const renderEquipmentHistory = () => <div className="equipment-section-panel equipment-rental-history-panel">
    <div className="section-title">Historia wypożyczeń</div>
    {rentalHistoryError && <AppNotice variant="warning">{rentalHistoryError}</AppNotice>}
    {rentalHistoryLoading
      ? <div className="loading-line">Pobieranie historii sprzętu...</div>
      : rentalHistoryRows.length
        ? <DataTable
            storageKey={`equipment-rental-history-${form.id ?? form.localId ?? 'new'}`}
            columns={[{ key: 'date', label: 'Wydano' }, { key: 'completed', label: 'Zwrócono' }, { key: 'document', label: 'Wypożyczenie' }, { key: 'client', label: 'Klient' }, { key: 'quantity', label: 'Liczba' }, { key: 'status', label: 'Status' }]}
            rows={rentalHistoryRows}
            onRowClick={(row) => onOpenRental?.(row._rentalId)}
            onOpen={(row) => onOpenRental?.(row._rentalId)}
            openLabel="Otwórz wypożyczenie"
          />
        : !rentalHistoryError && <div className="notice">Brak wypożyczeń powiązanych z tym sprzętem.</div>}
    {!isSetCard && <FormField label="Uwagi ręczne"><AppTextarea resizeKey="fixer:ui-resize:equipment-editor:historyNotes" value={form.history_notes} onChange={(event) => update('history_notes', event.target.value)} placeholder="Dodatkowe uwagi niezależne od historii systemowej." /></FormField>}
  </div>;

  const tabs = [
    { id: 'basic', label: 'Dane podstawowe' },
    { id: 'gallery', label: 'Galeria' },
    { id: 'attachments', label: 'Załączniki' },
    { id: 'history', label: 'Historia' },
    { id: 'service', label: 'Serwis' },
    { id: 'relations', label: 'Powiązania / Zestawy' }
  ];

  if (isSetCard) {
    return (
      <ResizableModalFrame
        className="equipment-card-modal set-card-modal"
        storageKey="fixer-equipment-modal"
        defaultSize={{ width: 1120, height: 720 }}
        minSize={{ width: 860, height: 560 }}
        eyebrow="Zestaw sprzętu"
        title="Karta zestawu"
        onClose={onClose}
        footer={<><AppButton variant="secondary" onClick={onClose}>Anuluj</AppButton><AppButton variant="primary" onClick={saveEquipment}><Save size={18} />Zapisz zestaw</AppButton></>}
      >
        {saveError && <AppNotice variant="error" className="service-form-notice">{saveError}</AppNotice>}
        <AppTabs className="record-tabs" aria-label="Sekcje karty zestawu">
          <button type="button" aria-selected={activeTab !== 'history'} className={activeTab !== 'history' ? 'active' : ''} onClick={() => setActiveTab('basic')}>Dane zestawu</button>
          <button type="button" aria-selected={activeTab === 'history'} className={activeTab === 'history' ? 'active' : ''} onClick={() => setActiveTab('history')}>Historia</button>
        </AppTabs>
        {activeTab !== 'history' && <div className="set-card-content">
          <div className="equipment-section-panel set-details-panel">
            <div className="section-title">Dane zestawu</div>
            <div className="set-basic-grid">
              <FormField className="set-name-field" label="Nazwa zestawu *" error={errors.name}><AppInput className={fieldClass('name')} value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="np. Walizka streamingowa" /></FormField>
              <FormField label="Numer seryjny"><AppInput value={form.serial} onChange={(event) => update('serial', event.target.value)} placeholder="opcjonalnie" /></FormField>
              <FormField label="Kod kreskowy / QR"><AppInput value={form.barcode} onChange={(event) => update('barcode', event.target.value)} placeholder="opcjonalnie" /></FormField>
              <FormField label="Status"><AppInput value={calculatedSetStatus} readOnly className="readonly-input" /></FormField>
              <FormField label="Lokalizacja"><AppSelect value={form.location} onChange={(event) => update('location', event.target.value)}>{safeLocations.map((location) => <option key={location} value={location}>{location}</option>)}</AppSelect></FormField>
              <FormField label="Stan techniczny"><AppSelect value={form.condition} onChange={(event) => update('condition', event.target.value)}>{safeConditions.map((condition) => <option key={condition} value={condition}>{condition}</option>)}</AppSelect></FormField>
              <FormField className="set-description-field" label="Opis zestawu"><AppTextarea resizeKey="fixer:ui-resize:set-editor:description" value={form.description} onChange={(event) => update('description', event.target.value)} placeholder="Krótki opis, przeznaczenie lub zawartość zestawu." /></FormField>
            </div>
          </div>
          <div className="equipment-section-panel set-builder-panel set-card-components-panel">
            <div className="set-builder-header">
              <div>
                <div className="section-title">Składniki zestawu</div>
                <p className="muted">Składniki wybierasz z magazynu. Po zapisaniu zostaną zablokowane jako „Składnik zestawu".</p>
              </div>
              <div className="set-card-action-row">
                <AppButton variant="secondary" size="sm" className="compact-table-button" onClick={() => setSetPickerOpen(true)}><Plus size={15} />Dodaj składniki</AppButton>
              </div>
            </div>
            {form.set_items.length ? <div className="set-components-table-shell">
              <table className="set-components-table">
                <thead><tr><th>Nazwa</th><th>Kategoria</th><th>Marka</th><th>Model</th><th>Numer seryjny</th><th>Kod / Nr inw.</th><th>Status</th><th>Lokalizacja</th><th></th></tr></thead>
                <tbody>{form.set_items.map((item, index) => <tr key={`${getSetItemKey(item)}-${index}`}><td><strong>{item.name}</strong></td><td>{item.category || '—'}</td><td>{item.brand || '—'}</td><td>{item.model || '—'}</td><td>{item.serial || '—'}</td><td>{item.barcode || item.inventory_number || '—'}</td><td><StatusPill value={item.status || EQUIPMENT_SET_COMPONENT_STATUS} /></td><td>{item.location || '—'}</td><td><button type="button" className="ghost-mini-button" onClick={() => removeSetItem(index)}>Usuń</button></td></tr>)}</tbody>
              </table>
            </div> : <div className="empty-set-box">Brak składników zestawu. Użyj przycisku „Dodaj składniki", żeby wybrać pozycje z magazynu.</div>}
          </div>
        </div>}
        {activeTab === 'history' && renderEquipmentHistory()}
        {setPickerOpen && <EquipmentSetPicker availableItems={availableSetComponents} onClose={() => setSetPickerOpen(false)} onConfirm={(items) => { addSetItems(items); setSetPickerOpen(false); }} />}
        {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
      </ResizableModalFrame>
    );
  }

  return (
    <ResizableModalFrame
      className="equipment-card-modal"
      storageKey="fixer-equipment-modal"
      defaultSize={{ width: 1120, height: 720 }}
      minSize={{ width: 860, height: 560 }}
      eyebrow="Sprzęt"
      title="Karta sprzętu"
      onClose={onClose}
        footer={<><AppButton variant="secondary" onClick={onClose}>Anuluj</AppButton><AppButton variant="primary" onClick={saveEquipment}><Save size={18} />Zapisz sprzęt</AppButton></>}
      >
      {saveError && <AppNotice variant="error" className="service-form-notice">{saveError}</AppNotice>}
      <AppTabs className="record-tabs" aria-label="Sekcje karty sprzętu">
        {tabs.map((tab) => (
          <button key={tab.id} type="button" aria-selected={activeTab === tab.id} className={activeTab === tab.id ? 'active' : ''} onClick={() => setActiveTab(tab.id)}>{tab.label}</button>
        ))}
      </AppTabs>
      <div className="equipment-tab-panel">
        {activeTab === 'basic' && <div className="equipment-basic-grid">
          <FormField className="equipment-name-field" label="Nazwa sprzętu *" error={errors.name}><AppInput className={fieldClass('name')} value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="np. Mikser Video" /></FormField>
          <FormField label="Marka"><AppInput value={form.brand} onChange={(event) => update('brand', event.target.value)} placeholder="np. Blackmagic" /></FormField>
          <FormField label="Model"><AppInput value={form.model} onChange={(event) => update('model', event.target.value)} placeholder="np. ATEM Mini Pro" /></FormField>
          <FormField label="Numer seryjny"><AppInput value={form.serial} onChange={(event) => update('serial', event.target.value)} /></FormField>
          <FormField label="Kod kreskowy / QR"><AppInput value={form.barcode} onChange={(event) => update('barcode', event.target.value)} /></FormField>
          <FormField label="Kategoria"><AppSelect value={form.category} onChange={(event) => update('category', event.target.value)}>{categories.filter((option) => option !== EQUIPMENT_SET_CATEGORY).map((option) => <option key={option}>{option}</option>)}</AppSelect></FormField>
          <FormField label="Status"><AppSelect value={form.status} onChange={(event) => update('status', event.target.value)}>{safeStatuses.map((option) => <option key={option}>{option}</option>)}</AppSelect></FormField>
          <FormField label="Stan techniczny"><AppSelect value={form.condition} onChange={(event) => update('condition', event.target.value)}>{safeConditions.map((condition) => <option key={condition} value={condition}>{condition}</option>)}</AppSelect></FormField>
          <FormField label="Lokalizacja"><AppSelect value={form.location} onChange={(event) => update('location', event.target.value)}>{safeLocations.map((location) => <option key={location} value={location}>{location}</option>)}</AppSelect></FormField>
          <FormField label="Wartość zakupu"><AppInput value={form.purchase_value} onChange={(event) => update('purchase_value', event.target.value)} placeholder="np. 2500" /></FormField>
          <FormField label="Kaucja"><AppInput value={form.deposit} onChange={(event) => update('deposit', event.target.value)} placeholder="np. 500" /></FormField>
          <FormField label="Cena / dzień"><AppInput value={form.price_day} onChange={(event) => update('price_day', event.target.value)} placeholder="np. 120" /></FormField>
          <FormField label="Cena / tydzień"><AppInput value={form.price_week} onChange={(event) => update('price_week', event.target.value)} placeholder="np. 600" /></FormField>
          <FormField className="equipment-description-field" label="Opis / zawartość"><AppTextarea resizeKey="fixer:ui-resize:equipment-editor:description" value={form.description} onChange={(event) => update('description', event.target.value)} /></FormField>
        </div>}
        {activeTab === 'gallery' && <div className="equipment-section-panel">
          <div className="section-title">Galeria sprzętu</div>
          <div className="inline-add-row"><AppInput value={newGalleryItem} onChange={(event) => setNewGalleryItem(event.target.value)} placeholder="Adres zdjęcia lub opis zdjęcia" /><AppButton variant="secondary" size="sm" className="compact-table-button" onClick={addGalleryItem}>Dodaj</AppButton></div>
          <div className="equipment-list-box">
            {form.gallery.length ? form.gallery.map((item, index) => <div key={`${item}-${index}`} className="equipment-list-row"><span>{item}</span><button type="button" className="ghost-mini-button" onClick={() => removeGalleryItem(index)}>Usuń</button></div>) : <p className="muted">Brak zdjęć w galerii.</p>}
          </div>
        </div>}
        {activeTab === 'attachments' && <div className="equipment-section-panel">
          <div className="section-title">Załączniki</div>
          <div className="attachment-add-grid"><AppInput value={newAttachmentName} onChange={(event) => setNewAttachmentName(event.target.value)} placeholder="Nazwa załącznika" /><AppInput value={newAttachmentUrl} onChange={(event) => setNewAttachmentUrl(event.target.value)} placeholder="Link lub numer dokumentu" /><AppButton variant="secondary" size="sm" className="compact-table-button" onClick={addAttachment}>Dodaj</AppButton></div>
          <div className="equipment-list-box">
            {form.attachments.length ? form.attachments.map((item, index) => <div key={`${item.name}-${index}`} className="equipment-list-row"><span><strong>{item.name}</strong>{item.url ? ` — ${item.url}` : ''}</span><button type="button" className="ghost-mini-button" onClick={() => removeAttachment(index)}>Usuń</button></div>) : <p className="muted">Brak załączników.</p>}
          </div>
        </div>}
        {activeTab === 'history' && renderEquipmentHistory()}
        {activeTab === 'service' && <div className="equipment-section-panel">
          <div className="section-title">Serwis</div>
          <AppTextarea resizeKey="fixer:ui-resize:equipment-editor:serviceNotes" className="large-notes" value={form.service_notes} onChange={(event) => update('service_notes', event.target.value)} placeholder="Historia napraw, przeglądów, usterek i zaleceń serwisowych." />
        </div>}
        {activeTab === 'relations' && <div className="equipment-section-panel">
          <div className="section-title">Powiązania / zestawy</div>
          <div className="notice">Ten ekran służy do sprzętu pojedynczego. Zestawy tworzy się przez przycisk „Dodaj zestaw" w module Sprzęt.</div>
        </div>}
      </div>
      {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
    </ResizableModalFrame>
  );
}

export function EquipmentSetPicker({ availableItems, onClose, onConfirm }) {
  return <EquipmentPickerModal title="Wybierz składniki z magazynu" availableItems={availableItems} selectedIds={[]} onClose={onClose} onConfirm={onConfirm} />;
}
