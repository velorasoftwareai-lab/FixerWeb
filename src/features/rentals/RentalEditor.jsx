import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Barcode, FileText, FolderOpen, Plus, Save, Trash2, X } from 'lucide-react';
import { AppInput, AppSelect, ButtonPrimary, ButtonSecondary, FormField, SectionPanel, EmptyState, AppNotice } from '../../design-system';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { createClientRecord } from '../../services/clientsService';
import { DEFAULT_CONFIG_DICTIONARIES, getActiveConfigDictionaryNames, getRentalNumberingSettings } from '../../documents/numbering.js';
import { ClientEditor } from '../clients/ClientEditor.jsx';
import { isEquipmentSet, isEquipmentSetComponent } from '../equipment/equipmentHelpers.jsx';
import { ClientChoiceCard, ClientPickerModal, EquipmentPickerModal, RentalEquipmentBlockedDialog, RentalEquipmentPreviewModal, RentalManualItemModal } from './RentalPickers.jsx';
import { RENTAL_VAT_RATE_OPTIONS, canCreateRentalAgreement, normalizeRentalVatRate } from './rentalAgreement.js';
import { equipmentMatchesScannerCode, findUnavailableRentalEquipment, getEquipmentUnavailableForRentalMessage, isEquipmentAvailableForRental } from './rentalAvailability.js';
import { RENTAL_SELECTED_EQUIPMENT_COLUMNS, RENTAL_SELECTED_EQUIPMENT_TABLE_KEY } from './rentalHelpers.jsx';
import { buildInitialRentalItemPrices, computeRentalFinancialTotals, formatPolishMoneyAmount, getEquipmentDefaultRentalPrice, getRentalBaseItems, getRentalItemEquipmentId, normalizeRentalItemPriceDraft, roundRentalMoney } from './rentalMoney.js';
import { DataTable } from '../../shared/DataTable.jsx';
import { addDaysToIsoDate } from '../../shared/companyFormatting.js';
import { ResizableModalFrame, getSafeMenuPosition, useRentalItemsSectionHeight } from '../../shared/floatingModal.jsx';
import { humanizeError } from '../../shared/validation.js';

export function RentalItemPriceInput({ value, onChange, disabled = false }) {
  const [draft, setDraft] = useState(String(value ?? ''));
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(String(value ?? ''));
    }
  }, [value]);

  const commitDraft = () => {
    focusedRef.current = false;
    const trimmed = String(draft ?? '').trim();
    if (!trimmed) {
      onChange('');
      setDraft('');
      return;
    }
    const normalized = normalizeRentalItemPriceDraft(trimmed);
    if (!normalized) {
      setDraft(String(value ?? ''));
      return;
    }
    onChange(normalized);
    setDraft(normalized);
  };

  return (
    <AppInput
      className="rental-item-price-input"
      value={draft}
      disabled={disabled}
      placeholder="—"
      onFocus={() => {
        focusedRef.current = true;
        setDraft(String(value ?? ''));
      }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commitDraft}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
}

export function RentalEditor({ rental, nextRentalNumber = '', clients, equipmentRows, rentalTypes = getActiveConfigDictionaryNames('rentalTypes'), rentalSettings = getRentalNumberingSettings(), onClose, onSave, onAgreement }) {
  const selectedBaseItems = getRentalBaseItems(rental);
  const initialManualItems = selectedBaseItems
    .filter((item) => !item.equipment_id)
    .map((item) => ({
      ...item,
      id: item.id ?? `manual:${crypto.randomUUID()}`,
      is_manual: true,
      name: item.name_snapshot || 'Pozycja ręczna',
      serial: item.serial_snapshot ?? '',
      item_type_display: 'Pozycja ręczna'
    }));
  const initialClient = clients.find((client) => client.id === rental?.client_id) ?? null;
  const defaultStartDate = new Date().toISOString().slice(0, 10);
  const safeRentalTypes = [...new Set([...(rentalTypes.length ? rentalTypes : DEFAULT_CONFIG_DICTIONARIES.rentalTypes), rental?.rental_type].filter(Boolean))];
  const [form, setForm] = useState(() => ({
    id: rental?.id ?? null,
    rental_number: rental?.rental_number ?? nextRentalNumber,
    client_id: rental?.client_id ?? '',
    status: rental?.status ?? 'active',
    rental_type: rental?.rental_type ?? safeRentalTypes[0] ?? 'Płatne',
    start_date: rental?.start_date ?? defaultStartDate,
    planned_return_date: rental?.planned_return_date ?? addDaysToIsoDate(defaultStartDate, rentalSettings.defaultReturnDays),
    actual_return_date: rental?.actual_return_date ?? '',
    notes: rental?.notes ?? '',
    total_deposit: rental?.total_deposit ?? '',
    total_price: rental?.total_price ?? '',
    vat_rate: normalizeRentalVatRate(rental?.vat_rate)
  }));
  const [selectedEquipmentIds, setSelectedEquipmentIds] = useState(() => selectedBaseItems.map((item) => item.equipment_id).filter(Boolean));
  const [manualItems, setManualItems] = useState(initialManualItems);
  const [itemPrices, setItemPrices] = useState(() => buildInitialRentalItemPrices(rental));
  const [localClients, setLocalClients] = useState(clients);
  const [selectedClient, setSelectedClient] = useState(initialClient);
  useEffect(() => {
    if (!clients?.length) return;
    setLocalClients((current) => {
      const known = new Set(current.map((client) => client.id));
      const missing = clients.filter((client) => !known.has(client.id));
      return missing.length ? [...current, ...missing] : current;
    });
    setSelectedClient((current) => current ?? clients.find((client) => client.id === form.client_id) ?? null);
  }, [clients, form.client_id]);
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [clientEditorOpen, setClientEditorOpen] = useState(false);
  const [equipmentPickerOpen, setEquipmentPickerOpen] = useState(false);
  const [manualItemEditorOpen, setManualItemEditorOpen] = useState(false);
  const [equipmentPickerInitialQuery, setEquipmentPickerInitialQuery] = useState('');
  const [issueScanValue, setIssueScanValue] = useState('');
  const [issueScanNotice, setIssueScanNotice] = useState(null);
  const [selectedRentalItemIds, setSelectedRentalItemIds] = useState(new Set());
  const [rentalItemContextMenu, setRentalItemContextMenu] = useState(null);
  const [previewEquipment, setPreviewEquipment] = useState(null);
  const issueScannerRef = useRef(null);
  const rentalRecordLayoutRef = useRef(null);
  const { itemsSectionHeight, startItemsSectionResize } = useRentalItemsSectionHeight(rentalRecordLayoutRef);
  const [editorError, setEditorError] = useState('');
  const [equipmentBlockedDialog, setEquipmentBlockedDialog] = useState(null);

  const availableEquipment = equipmentRows.filter((item) => {
    if (!item.id) return false;
    if (isEquipmentSetComponent(item)) return false;
    if (selectedEquipmentIds.includes(item.id)) return true;
    return item.status !== 'Wypożyczony';
  });

  const selectedEquipment = equipmentRows.filter((item) => selectedEquipmentIds.includes(item.id));
  const selectedEquipmentRows = selectedEquipment.map((item) => ({
    ...item,
    item_type_display: isEquipmentSet(item) ? 'Zestaw' : 'Sprzęt',
    code_display: item.barcode || item.inventory_number || item.serial || '—',
    issue_status: 'Do wydania'
  })).concat(manualItems.map((item) => ({
    ...item,
    name: item.name_snapshot || item.name || 'Pozycja ręczna',
    item_type_display: 'Pozycja ręczna',
    brand: '—',
    model: '—',
    serial: item.serial_snapshot || '—',
    code_display: item.inventory_number_snapshot || item.barcode_snapshot || '—',
    category: 'Poza magazynem',
    location: '—',
    issue_status: item.status === 'returned' ? 'Zwrócony' : 'Do wydania',
    is_manual: true
  })));
  const selectedSetCount = selectedEquipment.filter(isEquipmentSet).length;
  const settlementOptional = form.rental_type === 'Bezpłatne' || form.rental_type === 'Wewnętrzne';
  const financialTotals = useMemo(() => computeRentalFinancialTotals({
    equipmentIds: [...selectedEquipmentIds, ...manualItems.map((item) => item.id)],
    itemPrices,
    vatRate: form.vat_rate,
    rentalType: form.rental_type,
    deposit: form.total_deposit
  }), [selectedEquipmentIds, manualItems, itemPrices, form.vat_rate, form.rental_type, form.total_deposit]);
  const formatTermsAmount = (amount) => (settlementOptional ? '0,00' : formatPolishMoneyAmount(roundRentalMoney(amount)));
  const rentalSummary = {
    items: selectedEquipmentRows.length,
    sets: selectedSetCount,
    price: settlementOptional ? '0' : formatTermsAmount(financialTotals.totalGross),
    deposit: form.total_deposit || '0'
  };
  const updateItemPrice = (equipmentId, nextValue) => {
    setItemPrices((current) => {
      if (!nextValue) {
        const next = { ...current };
        delete next[equipmentId];
        return next;
      }
      return { ...current, [equipmentId]: nextValue };
    });
  };
  const applyDefaultPricesForEquipment = (ids) => {
    setItemPrices((current) => {
      const next = { ...current };
      ids.forEach((id) => {
        if (Object.prototype.hasOwnProperty.call(next, id)) return;
        const equipment = equipmentRows.find((item) => item.id === id);
        const defaultPrice = getEquipmentDefaultRentalPrice(equipment);
        if (defaultPrice) next[id] = defaultPrice;
      });
      return next;
    });
  };
  const removeItemPrices = (ids) => {
    setItemPrices((current) => {
      const next = { ...current };
      ids.forEach((id) => delete next[id]);
      return next;
    });
  };
  const rentalEquipmentColumns = useMemo(() => {
    const priceColumn = {
      key: 'price_day',
      label: 'Cena netto / dzień',
      align: 'right',
      renderCell: (row) => (
        <RentalItemPriceInput
          value={itemPrices[row.id] ?? ''}
          onChange={(next) => updateItemPrice(row.id, next)}
          disabled={settlementOptional}
        />
      )
    };
    const insertIndex = RENTAL_SELECTED_EQUIPMENT_COLUMNS.findIndex((column) => column.key === 'code_display') + 1;
    return [
      ...RENTAL_SELECTED_EQUIPMENT_COLUMNS.slice(0, insertIndex),
      priceColumn,
      ...RENTAL_SELECTED_EQUIPMENT_COLUMNS.slice(insertIndex)
    ];
  }, [itemPrices, settlementOptional]);

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const chooseClient = (client) => {
    setSelectedClient(client);
    update('client_id', client.id);
    setClientPickerOpen(false);
  };
  const openNewClientEditor = () => {
    setClientPickerOpen(false);
    setClientEditorOpen(true);
  };
  const saveNewClientFromRental = async (client) => {
    const payload = {
      name: client.name,
      type: client.type,
      client_kind: client.client_kind,
      phone: client.phone,
      email: client.email,
      street: client.street,
      building_number: client.building_number,
      apartment_number: client.apartment_number,
      postal_code: client.postal_code,
      city: client.city,
      country: client.country,
      nip: client.type === 'Firma' ? client.nip : '',
      regon: client.type === 'Firma' ? client.regon : '',
      notes: client.notes
    };
    if (!client.name.trim()) {
      alert('Nazwa klienta jest wymagana.');
      return;
    }
    if (!isSupabaseConfigured) {
      alert('Brak konfiguracji bazy danych Supabase. Dane klientów nie mogą zostać zapisane.');
      return;
    }
    const result = await createClientRecord(payload);
    if (result.error) {
      alert(humanizeError(result.error, 'client'));
      return;
    }
    setClientEditorOpen(false);
    setLocalClients((current) => [result.data, ...current.filter((item) => item.id !== result.data.id)]);
    setSelectedClient(result.data);
    update('client_id', result.data.id);
  };
  const showEquipmentBlockedDialog = (item) => {
    setEquipmentBlockedDialog({ message: getEquipmentUnavailableForRentalMessage(item) });
  };
  const addEquipment = (items) => {
    const newItems = items.filter((item) => item.id && !selectedEquipmentIds.includes(item.id));
    const unavailable = newItems.filter((item) => !isEquipmentAvailableForRental(item));
    if (unavailable.length) {
      showEquipmentBlockedDialog(unavailable[0]);
      return;
    }
    if (!newItems.length) {
      setEquipmentPickerOpen(false);
      setEquipmentPickerInitialQuery('');
      return;
    }
    const ids = newItems.map((item) => item.id);
    setSelectedEquipmentIds((current) => [...new Set([...current, ...ids])]);
    applyDefaultPricesForEquipment(ids);
    setEquipmentPickerOpen(false);
    setEquipmentPickerInitialQuery('');
  };
  const addManualItem = (item) => {
    const id = `manual:${crypto.randomUUID()}`;
    const nextItem = { ...item, id, is_manual: true, item_type: 'single', status: 'issued' };
    setManualItems((current) => [...current, nextItem]);
    if (item.price_day) updateItemPrice(id, item.price_day);
    setManualItemEditorOpen(false);
  };
  const openEquipmentPicker = (initialQuery = '') => {
    setEquipmentPickerInitialQuery(initialQuery);
    setEquipmentPickerOpen(true);
  };
  const focusIssueScanner = () => window.setTimeout(() => issueScannerRef.current?.focus(), 0);
  const showIssueScanNotice = (message, tone = 'info') => {
    setIssueScanNotice({ message, tone });
    window.setTimeout(() => setIssueScanNotice((current) => current?.message === message ? null : current), 2600);
  };
  const handleIssueScan = (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const code = issueScanValue.trim();
    if (!code) {
      focusIssueScanner();
      return;
    }
    const matches = equipmentRows
      .filter((item) => item.id && !isEquipmentSetComponent(item))
      .filter((item) => equipmentMatchesScannerCode(item, code));
    setIssueScanValue('');
    if (!matches.length) {
      showIssueScanNotice('Nie znaleziono sprzętu o podanym kodzie.', 'error');
      focusIssueScanner();
      return;
    }
    if (matches.length > 1) {
      showIssueScanNotice('Znaleziono kilka pozycji. Wybierz właściwy sprzęt z listy.', 'warning');
      openEquipmentPicker(code);
      return;
    }
    const item = matches[0];
    if (selectedEquipmentIds.includes(item.id)) {
      showIssueScanNotice('Ten sprzęt jest już dodany do dokumentu.', 'warning');
      focusIssueScanner();
      return;
    }
    if (!isEquipmentAvailableForRental(item)) {
      setEquipmentBlockedDialog({ message: getEquipmentUnavailableForRentalMessage(item) });
      focusIssueScanner();
      return;
    }
    setSelectedEquipmentIds((current) => [...new Set([...current, item.id])]);
    applyDefaultPricesForEquipment([item.id]);
    showIssueScanNotice('Dodano sprzęt do dokumentu.', 'success');
    focusIssueScanner();
  };
  const toggleRentalItemSelection = (id) => {
    setSelectedRentalItemIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const removeSelectedEquipment = () => {
    const ids = [...selectedRentalItemIds];
    setSelectedEquipmentIds((current) => current.filter((id) => !selectedRentalItemIds.has(id)));
    setManualItems((current) => current.filter((item) => !selectedRentalItemIds.has(item.id)));
    removeItemPrices(ids);
    setSelectedRentalItemIds(new Set());
  };
  const removeRentalEquipment = (id) => {
    setSelectedEquipmentIds((current) => current.filter((itemId) => itemId !== id));
    setManualItems((current) => current.filter((item) => item.id !== id));
    removeItemPrices([id]);
    setSelectedRentalItemIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  };
  const openRentalItemMenu = (event, item) => {
    event.preventDefault();
    event.stopPropagation();
    setRentalItemContextMenu({ ...getSafeMenuPosition(event, 240, 260), item });
  };
  const removeRentalEquipmentRows = async (items) => {
    const ids = items.map((item) => item.id).filter(Boolean);
    if (!ids.length) return;
    setSelectedEquipmentIds((current) => current.filter((itemId) => !ids.includes(itemId)));
    setManualItems((current) => current.filter((item) => !ids.includes(item.id)));
    removeItemPrices(ids);
    setSelectedRentalItemIds(new Set());
  };
  const runRentalItemAction = (action) => {
    const item = rentalItemContextMenu?.item;
    setRentalItemContextMenu(null);
    if (!item) return;
    if (action === 'preview') setPreviewEquipment(item);
    if (action === 'toggle') toggleRentalItemSelection(item.id);
    if (action === 'remove') removeRentalEquipment(item.id);
    if (action === 'removeSelected') removeSelectedEquipment();
  };

  const submit = async () => {
    setEditorError('');
    if (!form.client_id) {
      setEditorError('Wybierz klienta.');
      return;
    }
    if (!selectedEquipmentIds.length && !manualItems.length) {
      setEditorError('Dodaj przynajmniej jedną pozycję sprzętu.');
      return;
    }
    const originalEquipmentIds = new Set(selectedBaseItems.map(getRentalItemEquipmentId).filter(Boolean));
    const unavailableEquipment = findUnavailableRentalEquipment(selectedEquipment, originalEquipmentIds);
    if (unavailableEquipment) {
      setEquipmentBlockedDialog({ message: getEquipmentUnavailableForRentalMessage(unavailableEquipment) });
      return;
    }
    const result = await onSave({ rental: form, originalRental: rental, selectedEquipmentIds, manualItems, itemPrices });
    if (result?.error) {
      const message = String(result.error?.message ?? '');
      if (message.startsWith('Nie można wypożyczyć')) {
        setEquipmentBlockedDialog({ message });
        return;
      }
      setEditorError(humanizeError(result.error, 'rental'));
    }
  };

  useEffect(() => {
    const visibleIds = new Set([...selectedEquipmentIds, ...manualItems.map((item) => item.id)]);
    setSelectedRentalItemIds((current) => new Set([...current].filter((id) => visibleIds.has(id))));
  }, [selectedEquipmentIds, manualItems]);

  useEffect(() => {
    const grossValue = settlementOptional ? '0' : formatPolishMoneyAmount(financialTotals.totalGross);
    setForm((current) => (current.total_price === grossValue ? current : { ...current, total_price: grossValue }));
  }, [financialTotals.totalGross, settlementOptional]);

  useEffect(() => { setLocalClients(clients); }, [clients]);

  useEffect(() => {
    if (!equipmentPickerOpen && !clientPickerOpen && !clientEditorOpen && !previewEquipment) focusIssueScanner();
  }, [equipmentPickerOpen, clientPickerOpen, clientEditorOpen, previewEquipment]);

  useEffect(() => {
    if (!rentalItemContextMenu) return undefined;
    const closeMenu = () => setRentalItemContextMenu(null);
    window.addEventListener('click', closeMenu);
    window.addEventListener('keydown', closeMenu);
    window.addEventListener('resize', closeMenu);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('keydown', closeMenu);
      window.removeEventListener('resize', closeMenu);
    };
  }, [rentalItemContextMenu]);

  if (clientPickerOpen) {
    return <ClientPickerModal clients={localClients} selectedClientId={form.client_id} onClose={() => setClientPickerOpen(false)} onConfirm={chooseClient} onCreateClient={openNewClientEditor} />;
  }

  if (clientEditorOpen) {
    return <ClientEditor client={null} initialTab="data" onClose={() => { setClientEditorOpen(false); setClientPickerOpen(true); }} onSave={saveNewClientFromRental} />;
  }

  if (manualItemEditorOpen) {
    return <RentalManualItemModal onClose={() => setManualItemEditorOpen(false)} onConfirm={addManualItem} />;
  }

  if (equipmentPickerOpen) {
    return <>
      <EquipmentPickerModal
        title="Wybierz sprzęt do wypożyczenia"
        availableItems={availableEquipment}
        selectedIds={selectedEquipmentIds}
        initialQuery={equipmentPickerInitialQuery}
        onClose={() => { setEquipmentPickerOpen(false); setEquipmentPickerInitialQuery(''); }}
        onConfirm={addEquipment}
        onBeforeSelectItem={isEquipmentAvailableForRental}
        onSelectBlocked={showEquipmentBlockedDialog}
      />
      {equipmentBlockedDialog && <RentalEquipmentBlockedDialog message={equipmentBlockedDialog.message} onClose={() => setEquipmentBlockedDialog(null)} />}
    </>;
  }

  if (previewEquipment) {
    return <RentalEquipmentPreviewModal equipment={previewEquipment} onClose={() => setPreviewEquipment(null)} />;
  }

  return <>
    <ResizableModalFrame
      className="rental-record-modal"
      storageKey="fixer-rental-modal"
      defaultSize={{ width: 1160, height: 760 }}
      minSize={{ width: 960, height: 640 }}
      eyebrow="Wypożyczenia"
      title={rental?.id ? 'Kartoteka wypożyczenia' : 'Nowe wypożyczenie'}
      onClose={onClose}
      footer={<>{rental?.id && <ButtonSecondary onClick={() => onAgreement?.(rental)} disabled={!canCreateRentalAgreement(rental)}><FileText size={16} />Umowa</ButtonSecondary>}<ButtonSecondary onClick={onClose}>Anuluj</ButtonSecondary><ButtonPrimary onClick={submit}><Save size={17} />Zapisz dokument</ButtonPrimary></>}
    >
      {editorError && <AppNotice variant="error" className="service-form-notice">{editorError}</AppNotice>}
      <div ref={rentalRecordLayoutRef} className="rental-record-layout">
        <SectionPanel className="rental-record-section rental-record-header-section" title="Dokument">
          <div className="rental-document-grid">
            <div className="rental-document-row rental-document-primary-row">
              <FormField className="rental-number-field" label="Numer"><AppInput value={form.rental_number} onChange={(event) => update('rental_number', event.target.value)} placeholder="automatycznie" /></FormField>
              <FormField className="rental-status-field" label="Status"><AppSelect value={form.status} onChange={(event) => update('status', event.target.value)}><option value="active">Aktywne</option><option value="partially_returned">Częściowo zwrócone</option><option value="returned">Zwrócone</option></AppSelect></FormField>
              <div className="rental-client-field">
                <ClientChoiceCard client={selectedClient} onClick={() => setClientPickerOpen(true)} />
              </div>
            </div>
            <div className="rental-document-row rental-document-secondary-row">
              <FormField className="rental-type-field" label="Typ wypożyczenia">
                <AppSelect value={form.rental_type} onChange={(event) => update('rental_type', event.target.value)}>
                  {safeRentalTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                </AppSelect>
              </FormField>
              <FormField className="rental-date-field rental-issue-date-field" label="Wydanie"><AppInput type="date" value={form.start_date} onChange={(event) => update('start_date', event.target.value)} /></FormField>
              <FormField className="rental-date-field rental-return-date-field" label="Termin zwrotu"><AppInput type="date" value={form.planned_return_date} onChange={(event) => update('planned_return_date', event.target.value)} /></FormField>
              <FormField className="rental-date-field rental-actual-return-date-field" label="Faktyczny zwrot"><AppInput type="date" value={form.actual_return_date || ''} disabled /></FormField>
            </div>
          </div>
        </SectionPanel>
        <div className="rental-items-section-host" style={{ height: `${itemsSectionHeight}px` }}>
        <SectionPanel className="rental-record-section rental-items-section" title="Sprzęt do wydania" actions={<><ButtonSecondary onClick={() => setManualItemEditorOpen(true)}><Plus size={14} />Dodaj ręcznie</ButtonSecondary><ButtonPrimary className="rental-add-equipment-button" onClick={() => openEquipmentPicker()}><Plus size={14} />Dodaj z magazynu</ButtonPrimary></>}>
          <div className="rental-scanner-strip rental-issue-scanner-strip">
            <label className="rental-scanner-field">
              <Barcode size={16} />
              <span>Skanuj kod / numer seryjny / nr inwentarzowy</span>
              <AppInput ref={issueScannerRef} value={issueScanValue} onChange={(event) => setIssueScanValue(event.target.value)} onKeyDown={handleIssueScan} placeholder="Skan + Enter" autoComplete="off" />
            </label>
            {issueScanNotice && <div className={`rental-scanner-notice ${issueScanNotice.tone}`}>{issueScanNotice.message}</div>}
          </div>
          <div className="rental-items-meta">
            <span>{selectedRentalItemIds.size ? `${selectedRentalItemIds.size} zaznaczono` : 'Brak zaznaczenia'}</span>
            <span className="rental-document-summary">{rentalSummary.items} pozycji · {rentalSummary.sets} zestawów · cena {rentalSummary.price} · kaucja {rentalSummary.deposit}</span>
          </div>
          <div className="rental-items-table-shell">
            {selectedEquipmentRows.length ? <DataTable
              storageKey={RENTAL_SELECTED_EQUIPMENT_TABLE_KEY}
              columns={rentalEquipmentColumns}
              rows={selectedEquipmentRows}
              onOpen={(item) => setPreviewEquipment(item)}
              onDelete={(item) => removeRentalEquipment(item.id)}
              onBulkDelete={removeRentalEquipmentRows}
              openLabel="Podgląd sprzętu"
              deleteLabel="Usuń z dokumentu"
              customRowActions={[
                { key: 'preview', label: 'Podgląd sprzętu', icon: FolderOpen, onClick: (item) => setPreviewEquipment(item) }
              ]}
            /> : <EmptyState title="Nie dodano sprzętu do wypożyczenia" description="Dodaj pozycję z magazynu albo wpisz ją ręcznie." />}
          </div>
        </SectionPanel>
        </div>
        <div
          className="rental-items-section-resizer"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Reguluj wysokość sekcji sprzętu"
          title="Przeciągnij, aby zmienić wysokość sekcji"
          onPointerDown={startItemsSectionResize}
        />
        <SectionPanel className="rental-record-section rental-record-terms-section" title="Warunki i rozliczenie">
          <div className="rental-terms-grid">
            <FormField className="rental-settlement-field" label="Typ rozliczenia">
              <AppSelect
                value={settlementOptional ? 'Bezpłatne' : 'Płatne'}
                onChange={(event) => update('rental_type', event.target.value === 'Bezpłatne' ? 'Bezpłatne' : 'Płatne')}
              >
                <option value="Płatne">Płatne</option>
                <option value="Bezpłatne">Bezpłatne</option>
              </AppSelect>
            </FormField>
            <FormField className="rental-net-field" label="Suma netto">
              <AppInput value={formatTermsAmount(financialTotals.totalNet)} readOnly disabled={settlementOptional} placeholder="0,00" />
            </FormField>
            <FormField className="rental-vat-field" label="VAT">
              <AppSelect value={form.vat_rate} onChange={(event) => update('vat_rate', event.target.value)}>
                {RENTAL_VAT_RATE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </AppSelect>
            </FormField>
            <FormField className="rental-vat-amount-field" label="Kwota VAT">
              <AppInput value={formatTermsAmount(financialTotals.vatAmount)} readOnly disabled={settlementOptional} placeholder="0,00" />
            </FormField>
            <FormField className="rental-gross-field" label="Razem brutto">
              <AppInput value={formatTermsAmount(financialTotals.totalGross)} readOnly disabled={settlementOptional} placeholder="0,00" />
            </FormField>
            <FormField className="rental-deposit-field" label="Kaucja">
              <AppInput
                value={form.total_deposit}
                onChange={(event) => update('total_deposit', event.target.value)}
                disabled={settlementOptional}
                placeholder={settlementOptional ? '0' : 'np. 500'}
              />
            </FormField>
          </div>
        </SectionPanel>
      </div>
    </ResizableModalFrame>
    {rentalItemContextMenu && <div className="row-context-menu rental-item-context-menu" style={{ left: rentalItemContextMenu.x, top: rentalItemContextMenu.y }} onClick={(event) => event.stopPropagation()}>
      <div className="context-menu-title">Sprzęt</div>
      <button type="button" onClick={() => runRentalItemAction('preview')}><FolderOpen size={14} />Podgląd sprzętu</button>
      <button type="button" onClick={() => runRentalItemAction('toggle')}>{selectedRentalItemIds.has(rentalItemContextMenu.item?.id) ? <X size={14} /> : <CheckCircle2 size={14} />}{selectedRentalItemIds.has(rentalItemContextMenu.item?.id) ? 'Odznacz pozycję' : 'Zaznacz pozycję'}</button>
      <div className="context-menu-separator" />
      {selectedRentalItemIds.size > 1 && <button type="button" className="danger-action" onClick={() => runRentalItemAction('removeSelected')}><Trash2 size={14} />Usuń zaznaczone</button>}
      <button type="button" className="danger-action" onClick={() => runRentalItemAction('remove')}><Trash2 size={14} />Usuń pozycję</button>
    </div>}
    {equipmentBlockedDialog && <RentalEquipmentBlockedDialog message={equipmentBlockedDialog.message} onClose={() => setEquipmentBlockedDialog(null)} />}
  </>;
}
