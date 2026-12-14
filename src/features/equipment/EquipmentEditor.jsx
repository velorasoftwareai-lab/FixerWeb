import React, { useEffect, useMemo, useState } from 'react';
import { useSaveLock } from '../../shared/useSaveLock.js';
import { Barcode, CalendarDays, Hash, MapPin, Package, Pencil, Plus, Save, Tag, X } from 'lucide-react';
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
import { useIsPhone } from '../../shared/useMediaQuery.js';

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


export function EquipmentEditor({ equipment, equipmentRows = [], categories = getLocalEquipmentDictionaryNames('category'), statuses = getLocalEquipmentDictionaryNames('status'), locations = getLocalEquipmentDictionaryNames('location'), conditions = getActiveConfigDictionaryNames('equipmentConditions'), initialTab, onClose, onSave, onOpenRental }) {
  const { saving, runLocked } = useSaveLock();
  const cardData = parseEquipmentCardNotes(equipment?.notes);
  const isInitialSetCard = equipment?.category === EQUIPMENT_SET_CATEGORY || Array.isArray(equipment?.set_items) && equipment.set_items.length > 0;
  const isNewRecord = !equipment?.id && !equipment?.localId;
  const isPhone = useIsPhone();
  const [activeTab, setActiveTab] = useState(initialTab || (isNewRecord || isInitialSetCard ? 'basic' : 'overview'));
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

  const saveEquipment = (...args) => runLocked(() => saveEquipmentNow(...args));
  const saveEquipmentNow = async () => {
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
  }, [form.id]);

  const renderEquipmentHistory = () => <div className="equipment-card-form">
    <section className="equipment-card-section">
    <h3 className="equipment-card-section-title">Historia wypożyczeń</h3>
    {rentalHistoryError && <AppNotice variant="warning">{rentalHistoryError}</AppNotice>}
    {rentalHistoryLoading
      ? <div className="loading-line">Pobieranie historii sprzętu...</div>
      : rentalHistoryRows.length
        ? <DataTable
            storageKey="equipment-rental-history-v2"
            columns={[{ key: 'date', label: 'Wydano', width: 104 }, { key: 'completed', label: 'Zwrócono', width: 104 }, { key: 'document', label: 'Wypożyczenie', width: 170 }, { key: 'client', label: 'Klient' }, { key: 'status', label: 'Status', width: 160, renderCell: (row) => <StatusPill value={row.status} /> }]}
            rows={rentalHistoryRows}
            onRowClick={(row) => onOpenRental?.(row._rentalId)}
            onOpen={(row) => onOpenRental?.(row._rentalId)}
            openLabel="Otwórz wypożyczenie"
          />
        : !rentalHistoryError && <p className="client-overview-empty">Ten sprzęt nie był jeszcze wypożyczany.</p>}
    </section>
    {!isSetCard && <section className="equipment-card-section"><FormField label="Uwagi do historii"><AppTextarea rows={3} value={form.history_notes} onChange={(event) => update('history_notes', event.target.value)} placeholder="Dodatkowe uwagi niezależne od historii systemowej." /></FormField></section>}
  </div>;

  const tabs = [
    ...(isNewRecord ? [] : [{ id: 'overview', label: 'Przegląd' }]),
    { id: 'basic', label: isNewRecord ? 'Dane' : <>Dane<span className="phone-hide"> i edycja</span></> },
    ...(isNewRecord ? [] : [{ id: 'history', label: 'Historia', count: rentalHistoryRows.length }]),
    // Telefon: tylko podstawowe zakładki (Przegląd, Dane, Historia).
    { id: 'service', label: 'Serwis i uwagi', phoneHide: true },
    { id: 'files', label: 'Zdjęcia i pliki', phoneHide: true, count: form.gallery.length + form.attachments.length }
  ];
  const isEditTab = activeTab !== 'overview' && activeTab !== 'history';
  const cardFooter = (saveLabel) => isEditTab
    ? <><AppButton variant="secondary" className="phone-hide" onClick={onClose}>Anuluj</AppButton><AppButton variant="primary" onClick={saveEquipment} disabled={saving}><Save size={18} />{saving ? 'Zapisywanie…' : saveLabel}</AppButton></>
    : <AppButton variant="secondary" className="phone-hide" onClick={onClose}>Zamknij</AppButton>;
  const subtitle = [form.brand, form.model, form.serial ? `SN ${form.serial}` : ''].filter(Boolean).join(' · ');
  const tabButtons = (items, label) => items.filter((tab) => !(isPhone && tab.phoneHide)).length > 1 && <AppTabs className="record-tabs rentals-view-tabs equipment-card-tabs" aria-label={label}>
    {items.map((tab) => <button key={tab.id} type="button" aria-selected={activeTab === tab.id} className={`${activeTab === tab.id ? 'active' : ''}${tab.phoneHide ? ' phone-hide' : ''}`.trim()} onClick={() => setActiveTab(tab.id)}>{tab.label}{tab.count > 0 && <span className="tab-count">{tab.count}</span>}</button>)}
  </AppTabs>;

  if (isSetCard) {
    return (
      <ResizableModalFrame
        className="equipment-card-modal set-card-modal equipment-card"
        storageKey="fixer-equipment-card"
        defaultSize={{ width: 1040, height: 780 }}
        minSize={{ width: 720, height: 520 }}
        eyebrow="Zestaw sprzętu"
        title={isNewRecord ? 'Nowy zestaw' : (form.name || 'Zestaw bez nazwy')}
        description={`${form.set_items.length} ${form.set_items.length === 1 ? 'składnik' : 'składników'} · ${calculatedSetStatus}`}
        onClose={onClose}
        footer={cardFooter('Zapisz zestaw')}
      >
        {saveError && <AppNotice variant="error" className="equipment-card-notice">{saveError}</AppNotice>}
        {tabButtons([{ id: 'basic', label: 'Dane zestawu' }, ...(isNewRecord ? [] : [{ id: 'history', label: 'Historia', count: rentalHistoryRows.length }])], 'Sekcje karty zestawu')}
        <div className="equipment-card-body">
          {activeTab !== 'history' && <div className="equipment-card-form">
            <section className="equipment-card-section">
              <h3 className="equipment-card-section-title">Dane zestawu</h3>
              <div className="equipment-card-grid">
                <FormField className="ec-span-2" label="Nazwa zestawu" required error={errors.name}><AppInput className={fieldClass('name')} value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="np. Walizka streamingowa" /></FormField>
                <FormField label="Numer seryjny"><AppInput value={form.serial} onChange={(event) => update('serial', event.target.value)} placeholder="opcjonalnie" /></FormField>
                <FormField label="Kod kreskowy / QR"><AppInput value={form.barcode} onChange={(event) => update('barcode', event.target.value)} placeholder="opcjonalnie" /></FormField>
                <FormField label="Status (ze składników)"><AppInput value={calculatedSetStatus} readOnly className="readonly-input" /></FormField>
                <FormField label="Lokalizacja"><AppSelect value={form.location} onChange={(event) => update('location', event.target.value)}>{safeLocations.map((location) => <option key={location} value={location}>{location}</option>)}</AppSelect></FormField>
                <FormField label="Stan techniczny"><AppSelect value={form.condition} onChange={(event) => update('condition', event.target.value)}>{safeConditions.map((condition) => <option key={condition} value={condition}>{condition}</option>)}</AppSelect></FormField>
                <FormField label="Nr inwentarzowy"><AppInput value={form.inventory_number} onChange={(event) => update('inventory_number', event.target.value)} placeholder="opcjonalnie" /></FormField>
                <FormField className="ec-span-4" label="Opis zestawu"><AppTextarea rows={2} value={form.description} onChange={(event) => update('description', event.target.value)} placeholder="Krótki opis, przeznaczenie lub zawartość zestawu." /></FormField>
              </div>
            </section>
            <section className="equipment-card-section">
              <div className="equipment-card-section-head">
                <h3 className="equipment-card-section-title">Składniki zestawu <span>{form.set_items.length}</span></h3>
                <AppButton variant="secondary" size="sm" onClick={() => setSetPickerOpen(true)}><Plus size={15} />Dodaj składniki</AppButton>
              </div>
              {form.set_items.length ? <div className="equipment-card-table">
                <table>
                  <thead><tr><th>Nazwa</th><th>Kategoria</th><th>Nr seryjny</th><th>Kod / Nr inw.</th><th>Status</th><th aria-label="Akcje" /></tr></thead>
                  <tbody>{form.set_items.map((item, index) => <tr key={`${getSetItemKey(item)}-${index}`}>
                    <td><span className="service-device-cell"><strong>{item.name}</strong><small>{[item.brand, item.model].filter(Boolean).join(' ')}</small></span></td>
                    <td>{item.category || '—'}</td><td>{item.serial || '—'}</td><td>{item.barcode || item.inventory_number || '—'}</td>
                    <td><StatusPill value={item.status || EQUIPMENT_SET_COMPONENT_STATUS} /></td>
                    <td className="is-actions"><AppButton variant="ghost" size="sm" aria-label="Usuń z zestawu" title="Usuń z zestawu" onClick={() => removeSetItem(index)}><X size={14} /></AppButton></td>
                  </tr>)}</tbody>
                </table>
              </div> : <p className="client-overview-empty">Brak składników. Użyj „Dodaj składniki”, żeby wybrać sprzęt z magazynu. Po zapisaniu składniki dostaną status „Składnik zestawu”.</p>}
            </section>
          </div>}
          {activeTab === 'history' && renderEquipmentHistory()}
        </div>
        {setPickerOpen && <EquipmentSetPicker availableItems={availableSetComponents} onClose={() => setSetPickerOpen(false)} onConfirm={(items) => { addSetItems(items); setSetPickerOpen(false); }} />}
        {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
      </ResizableModalFrame>
    );
  }

  const field = (key, label, props = {}) => <FormField className={props.span ? `ec-span-${props.span}` : ''} label={label} required={props.required} error={errors[key]}><AppInput className={`${fieldClass(key) ?? ''}${props.amount ? ' is-amount' : ''}`.trim() || undefined} type={props.type || 'text'} inputMode={props.amount ? 'decimal' : undefined} value={form[key] ?? ''} onChange={(event) => update(key, event.target.value)} placeholder={props.placeholder} /></FormField>;
  const selectField = (key, label, options) => <FormField label={label}><AppSelect value={form[key]} onChange={(event) => update(key, event.target.value)}>{options.map((option) => <option key={option} value={option}>{option}</option>)}</AppSelect></FormField>;

  return (
    <ResizableModalFrame
      className="equipment-card-modal equipment-card"
      storageKey="fixer-equipment-card"
      defaultSize={{ width: 880, height: 780 }}
      minSize={{ width: 640, height: 480 }}
      eyebrow={isNewRecord ? 'Sprzęt' : 'Karta sprzętu'}
      title={isNewRecord ? 'Nowy sprzęt' : (form.name || 'Sprzęt bez nazwy')}
      description={isNewRecord ? 'Uzupełnij nazwę, kategorię i ceny wypożyczenia.' : (subtitle || form.category)}
      onClose={onClose}
      footer={cardFooter('Zapisz')}
    >
      {saveError && <AppNotice variant="error" className="equipment-card-notice">{saveError}</AppNotice>}
      {tabButtons(tabs, 'Sekcje karty sprzętu')}
      <div className="equipment-card-body">
        {activeTab === 'overview' && <EquipmentOverview item={form} historyRows={rentalHistoryRows} historyLoading={rentalHistoryLoading} historyError={rentalHistoryError} onEdit={() => setActiveTab('basic')} onShowHistory={() => setActiveTab('history')} onOpenRental={onOpenRental} />}
        {activeTab === 'basic' && <div className="equipment-card-form">
          <section className="equipment-card-section">
            <h3 className="equipment-card-section-title">Identyfikacja</h3>
            <div className="equipment-card-grid">
              {field('name', 'Nazwa sprzętu', { span: 2, required: true, placeholder: 'np. Mikser wideo' })}
              {field('brand', 'Marka', { placeholder: 'np. Blackmagic' })}
              {field('model', 'Model', { placeholder: 'np. ATEM Mini Pro' })}
              {selectField('category', 'Kategoria', categories.filter((option) => option !== EQUIPMENT_SET_CATEGORY))}
              {field('serial', 'Numer seryjny')}
              {field('barcode', 'Kod kreskowy / QR')}
              {field('inventory_number', 'Nr inwentarzowy')}
            </div>
          </section>
          <section className="equipment-card-section">
            <h3 className="equipment-card-section-title">Stan i miejsce</h3>
            <div className="equipment-card-grid">
              {selectField('status', 'Status', safeStatuses)}
              {selectField('condition', 'Stan techniczny', safeConditions)}
              {selectField('location', 'Lokalizacja', safeLocations)}
              {field('purchase_date', 'Data zakupu', { type: 'date' })}
            </div>
          </section>
          <section className="equipment-card-section">
            <h3 className="equipment-card-section-title">Ceny (zł)</h3>
            <div className="equipment-card-grid">
              {field('price_day', 'Cena za dzień', { amount: true, placeholder: '0' })}
              {field('price_week', 'Cena za tydzień', { amount: true, placeholder: '0' })}
              {field('deposit', 'Kaucja', { amount: true, placeholder: '0' })}
              {field('purchase_value', 'Wartość zakupu', { amount: true, placeholder: '0' })}
            </div>
          </section>
          <section className="equipment-card-section">
            <FormField label="Opis / zawartość"><AppTextarea rows={3} value={form.description} onChange={(event) => update('description', event.target.value)} placeholder="Co wchodzi w skład, na co uważać przy wydaniu." /></FormField>
          </section>
        </div>}
        {activeTab === 'history' && renderEquipmentHistory()}
        {activeTab === 'service' && <div className="equipment-card-form">
          <section className="equipment-card-section">
            <FormField label="Historia napraw, przeglądów i zalecenia serwisowe"><AppTextarea rows={10} value={form.service_notes} onChange={(event) => update('service_notes', event.target.value)} placeholder="np. 03.2026 wymiana wentylatora, przegląd co 12 miesięcy" /></FormField>
          </section>
        </div>}
        {activeTab === 'files' && <div className="equipment-card-form">
          <section className="equipment-card-section">
            <h3 className="equipment-card-section-title">Zdjęcia</h3>
            <div className="equipment-card-add"><AppInput value={newGalleryItem} onChange={(event) => setNewGalleryItem(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && addGalleryItem()} placeholder="Link do zdjęcia lub opis zdjęcia" aria-label="Nowe zdjęcie" /><AppButton variant="secondary" size="sm" onClick={addGalleryItem}><Plus size={14} />Dodaj</AppButton></div>
            {form.gallery.length ? <ul className="service-attachment-list equipment-card-list">{form.gallery.map((item, index) => <li key={`${item}-${index}`}><span className="service-attachment-type">Zdjęcie</span><span className="service-attachment-name">{item}</span><AppButton variant="ghost" size="sm" aria-label="Usuń zdjęcie" title="Usuń zdjęcie" onClick={() => removeGalleryItem(index)}><X size={14} /></AppButton></li>)}</ul> : <p className="client-overview-empty">Brak zdjęć.</p>}
          </section>
          <section className="equipment-card-section">
            <h3 className="equipment-card-section-title">Załączniki</h3>
            <div className="equipment-card-add is-double"><AppInput value={newAttachmentName} onChange={(event) => setNewAttachmentName(event.target.value)} placeholder="Nazwa, np. Instrukcja" aria-label="Nazwa załącznika" /><AppInput value={newAttachmentUrl} onChange={(event) => setNewAttachmentUrl(event.target.value)} placeholder="Link lub numer dokumentu" aria-label="Link załącznika" /><AppButton variant="secondary" size="sm" onClick={addAttachment}><Plus size={14} />Dodaj</AppButton></div>
            {form.attachments.length ? <ul className="service-attachment-list equipment-card-list">{form.attachments.map((item, index) => <li key={`${item.name}-${index}`}><span className="service-attachment-type">Plik</span><span className="service-attachment-name">{item.name}{item.url && item.url !== item.name ? <small>{item.url}</small> : null}</span><AppButton variant="ghost" size="sm" aria-label="Usuń załącznik" title="Usuń załącznik" onClick={() => removeAttachment(index)}><X size={14} /></AppButton></li>)}</ul> : <p className="client-overview-empty">Brak załączników.</p>}
          </section>
        </div>}
      </div>
      {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
    </ResizableModalFrame>
  );
}

function formatPrice(value) {
  if (value === '' || value === null || value === undefined) return '—';
  const number = Number(String(value).replace(',', '.'));
  return Number.isFinite(number) ? `${number.toLocaleString('pl-PL', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} zł` : String(value);
}

function EquipmentOverview({ item, historyRows, historyLoading, historyError, onEdit, onShowHistory, onOpenRental }) {
  const details = [
    { icon: Tag, label: 'Kategoria', value: item.category },
    { icon: MapPin, label: 'Lokalizacja', value: item.location },
    { icon: Hash, label: 'Numer seryjny', value: item.serial },
    { icon: Barcode, label: 'Kod / nr inwentarzowy', value: [item.barcode, item.inventory_number].filter(Boolean).join(' · ') },
    { icon: Package, label: 'Stan techniczny', value: item.condition },
    { icon: CalendarDays, label: 'Data zakupu', value: item.purchase_date ? formatDashboardDate(item.purchase_date) : '' }
  ];
  const current = historyRows.find((row) => !row.completed || row.completed === '—');
  return <div className="client-overview">
    <div className="client-overview-head">
      <div className="client-overview-tags">
        <StatusPill value={item.status} />
        {current && <span className="client-overview-type">u klienta: {current.client} ({current.document})</span>}
      </div>
      <div className="client-overview-actions">
        <AppButton variant="secondary" size="sm" onClick={onEdit}><Pencil size={15} />Edytuj dane</AppButton>
      </div>
    </div>
    <div className="client-overview-stats equipment-overview-prices phone-hide">
      <div><span>Cena za dzień</span><strong>{formatPrice(item.price_day)}</strong></div>
      <div><span>Cena za tydzień</span><strong>{formatPrice(item.price_week)}</strong></div>
      <div><span>Kaucja</span><strong>{formatPrice(item.deposit)}</strong></div>
      <div><span>Wypożyczeń</span><strong>{historyLoading ? '…' : historyRows.length}</strong><small>{historyRows[0] ? `ostatnio ${historyRows[0].date}` : 'jeszcze nie wypożyczany'}</small></div>
    </div>
    <dl className="client-overview-contact">
      {details.map(({ icon: Icon, label, value }) => <div key={label}>
        <dt><Icon size={15} aria-hidden="true" />{label}</dt>
        <dd>{value || <span className="client-overview-empty">brak</span>}</dd>
      </div>)}
    </dl>
    {item.description && <div className="client-overview-notes"><h3 className="equipment-card-section-title">Opis</h3><p>{item.description}</p></div>}
    <div className="client-overview-recent">
      <div className="client-overview-recent-head">
        <h3 className="equipment-card-section-title">Ostatnie wypożyczenia</h3>
        {historyRows.length > 5 && <AppButton variant="ghost" size="sm" onClick={onShowHistory}>Pokaż wszystkie ({historyRows.length})</AppButton>}
      </div>
      {historyError && <AppNotice variant="warning">{historyError}</AppNotice>}
      {historyLoading
        ? <div className="loading-line">Pobieranie historii sprzętu...</div>
        : historyRows.length
          ? <ul className="client-overview-list">
              {historyRows.slice(0, 5).map((row) => <li key={row.id}>
                <button type="button" onClick={() => onOpenRental?.(row._rentalId)}>
                  <span className="client-overview-list-date">{row.date}</span>
                  <span className="client-overview-list-type">{row.document}</span>
                  <span className="client-overview-list-desc">{row.client}</span>
                  <StatusPill value={row.status} />
                </button>
              </li>)}
            </ul>
          : !historyError && <p className="client-overview-empty">Ten sprzęt nie był jeszcze wypożyczany.</p>}
    </div>
  </div>;
}

export function EquipmentSetPicker({ availableItems, onClose, onConfirm }) {
  return <EquipmentPickerModal title="Wybierz składniki z magazynu" availableItems={availableItems} selectedIds={[]} onClose={onClose} onConfirm={onConfirm} />;
}
