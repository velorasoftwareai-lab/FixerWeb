import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Barcode, FolderOpen, Plus, Save, Trash2, X } from 'lucide-react';
import { AppInput, AppSelect, ButtonPrimary, ButtonSecondary, FormField, SectionPanel, EmptyState, AppNotice } from '../../design-system';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { createClientRecord } from '../../services/clientsService';
import { DEFAULT_CONFIG_DICTIONARIES, getActiveConfigDictionaryNames, getRentalNumberingSettings } from '../../documents/numbering.js';
import { ClientEditor } from '../clients/ClientEditor.jsx';
import { saveClientRecord } from '../clients/clientSave.js';
import { isEquipmentSet, isEquipmentSetComponent } from '../equipment/equipmentHelpers.jsx';
import { ClientChoiceCard, ClientPickerModal, EquipmentPickerModal, RentalEquipmentBlockedDialog, RentalEquipmentPreviewModal, RentalManualItemModal } from './RentalPickers.jsx';
import { RENTAL_VAT_RATE_OPTIONS, canCreateRentalAgreement, normalizeRentalVatRate } from './rentalAgreement.js';
import { equipmentMatchesScannerCode, findUnavailableRentalEquipment, getEquipmentUnavailableForRentalMessage, isEquipmentAvailableForRental } from './rentalAvailability.js';
import { RENTAL_SELECTED_EQUIPMENT_COLUMNS, RENTAL_SELECTED_EQUIPMENT_TABLE_KEY } from './rentalHelpers.jsx';
import { buildInitialRentalItemPrices, computeRentalFinancialTotals, formatPolishMoneyAmount, getEquipmentDefaultRentalPrice, getRentalBaseItems, getRentalItemEquipmentId, normalizeRentalItemPriceDraft, roundRentalMoney } from './rentalMoney.js';
import { DataTable } from '../../shared/DataTable.jsx';
import { addDaysToIsoDate } from '../../shared/companyFormatting.js';
import { DocumentsMenu } from '../../shared/DocumentsMenu.jsx';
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

export function RentalEditor({ rental, nextRentalNumber = '', clients, equipmentRows, rentalTypes = getActiveConfigDictionaryNames('rentalTypes'), rentalSettings = getRentalNumberingSettings(), onClose, onSave, onDocument, onRegisterReturn = null }) {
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
  const [clientCardOpen, setClientCardOpen] = useState(false);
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
      width: 130,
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
  const applySavedClient = (saved) => {
    setLocalClients((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
    setSelectedClient(saved);
    update('client_id', saved.id);
  };

  const saveNewClientFromRental = async (client) => {
    const result = await saveClientRecord(client);
    if (result.error) return { error: result.error };
    setClientEditorOpen(false);
    applySavedClient(result.data);
    return { error: null };
  };

  const saveClientFromCard = async (client) => {
    const result = await saveClientRecord(client);
    if (result.error) return { error: result.error };
    setClientCardOpen(false);
    applySavedClient(result.data);
    return { error: null };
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
    if (!equipmentPickerOpen && !clientPickerOpen && !clientEditorOpen && !clientCardOpen && !previewEquipment) focusIssueScanner();
  }, [equipmentPickerOpen, clientPickerOpen, clientEditorOpen, clientCardOpen, previewEquipment]);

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

  if (clientCardOpen && selectedClient) {
    return <ClientEditor client={selectedClient} initialTab="overview" onClose={() => setClientCardOpen(false)} onSave={saveClientFromCard} />;
  }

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
      className="rental-record-modal rental-card"
      storageKey="fixer-rental-card"
      defaultSize={{ width: 1120, height: 820 }}
      minSize={{ width: 760, height: 560 }}
      eyebrow={rental?.id ? 'Wypożyczenie' : 'Wypożyczenia'}
      title={rental?.id ? `${form.rental_number || 'Wypożyczenie'}${selectedClient?.name ? ` · ${selectedClient.name}` : ''}` : 'Nowe wypożyczenie'}
      onClose={onClose}
      footer={<>
        <div className="rental-card-footer-summary">
          <span><small>Pozycje</small><strong>{rentalSummary.items}</strong></span>
          {!settlementOptional && <span className="phone-hide"><small>Netto</small><strong>{formatTermsAmount(financialTotals.totalNet) || '0,00'}</strong></span>}
          {!settlementOptional && <span><small>Brutto</small><strong>{formatTermsAmount(financialTotals.totalGross) || '0,00'} zł</strong></span>}
          {settlementOptional && <span><small>Rozliczenie</small><strong>{form.rental_type}</strong></span>}
        </div>
        {rental?.id && onRegisterReturn && rental.status !== 'returned' && getRentalBaseItems(rental).length > 0 && <ButtonSecondary onClick={() => onRegisterReturn(rental)}><CheckCircle2 size={16} /><span className="phone-hide">Zarejestruj zwrot</span><span className="phone-only">Zwrot</span></ButtonSecondary>}
        {rental?.id && onDocument && <DocumentsMenu up className="phone-hide" disabled={!canCreateRentalAgreement(rental)} items={[
          { key: 'agreement', label: 'Umowa wypożyczenia', onClick: () => onDocument('rentalAgreement', rental) },
          { key: 'issue', label: 'Protokół wydania', onClick: () => onDocument('issueProtocol', rental) },
          { key: 'return', label: 'Protokół zwrotu', disabled: !getRentalBaseItems(rental).some((item) => item.status && item.status !== 'issued'), hint: 'Dostępny po zarejestrowaniu zwrotu', onClick: () => onDocument('returnProtocol', rental) }
        ]} />}
        <ButtonSecondary className="phone-hide" onClick={onClose}>Anuluj</ButtonSecondary>
        <ButtonPrimary onClick={submit}><Save size={17} />Zapisz</ButtonPrimary>
      </>}
    >
      {editorError && <AppNotice variant="error" className="service-form-notice">{editorError}</AppNotice>}
      <div ref={rentalRecordLayoutRef} className="rental-record-layout rental-card-layout">
        <section className="rental-card-section rental-card-head">
          <div className="rental-card-client">
            <ClientChoiceCard client={selectedClient} onOpen={() => setClientCardOpen(true)} onChange={() => setClientPickerOpen(true)} />
          </div>
          <div className="rental-card-head-grid">
            <FormField className="phone-hide" label="Numer"><AppInput value={form.rental_number} onChange={(event) => update('rental_number', event.target.value)} placeholder="automatycznie" /></FormField>
            <FormField label="Typ wypożyczenia">
              <AppSelect value={form.rental_type} onChange={(event) => update('rental_type', event.target.value)}>
                {safeRentalTypes.map((type) => <option key={type} value={type}>{type}</option>)}
              </AppSelect>
            </FormField>
            <FormField label="Status"><AppSelect value={form.status} onChange={(event) => update('status', event.target.value)}><option value="active">Aktywne</option><option value="partially_returned">Częściowo zwrócone</option><option value="returned">Zwrócone</option></AppSelect></FormField>
            <FormField label="Wydanie"><AppInput type="date" value={form.start_date} onChange={(event) => update('start_date', event.target.value)} /></FormField>
            <FormField label="Termin zwrotu"><AppInput type="date" value={form.planned_return_date} onChange={(event) => update('planned_return_date', event.target.value)} /></FormField>
            {form.actual_return_date
              ? <FormField label="Zwrócono"><AppInput type="date" value={form.actual_return_date} disabled /></FormField>
              : <div className="rental-card-head-spacer" aria-hidden="true" />}
          </div>
        </section>

        <section className="rental-card-section rental-card-items">
          <div className="rental-card-items-head">
            <h3 className="rental-card-section-title">Sprzęt <span>{rentalSummary.items}</span></h3>
            <label className="rental-card-scanner">
              <Barcode size={16} aria-hidden="true" />
              <AppInput ref={issueScannerRef} value={issueScanValue} onChange={(event) => setIssueScanValue(event.target.value)} onKeyDown={handleIssueScan} placeholder="Skanuj kod, nr seryjny lub nr inw. i naciśnij Enter" autoComplete="off" aria-label="Skaner kodów" />
            </label>
            <div className="rental-card-items-actions">
              <ButtonSecondary onClick={() => setManualItemEditorOpen(true)}><Plus size={15} />Dodaj ręcznie</ButtonSecondary>
              <ButtonPrimary className="rental-add-equipment-button" onClick={() => openEquipmentPicker()}><Plus size={15} />Dodaj z magazynu</ButtonPrimary>
            </div>
          </div>
          {issueScanNotice && <div className={`rental-scanner-notice ${issueScanNotice.tone}`}>{issueScanNotice.message}</div>}
          <div className="rental-items-table-shell rental-card-table">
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
            /> : <EmptyState title="Nie dodano jeszcze sprzętu" description="Zeskanuj kod albo kliknij „Dodaj z magazynu”." />}
          </div>
        </section>

        <section className="rental-card-section rental-card-terms">
          <h3 className="rental-card-section-title">Rozliczenie</h3>
          <div className="rental-card-terms-grid">
            <FormField label="VAT">
              <AppSelect value={form.vat_rate} onChange={(event) => update('vat_rate', event.target.value)} disabled={settlementOptional}>
                {RENTAL_VAT_RATE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </AppSelect>
            </FormField>
            <FormField label="Suma netto"><AppInput className="is-amount" value={formatTermsAmount(financialTotals.totalNet)} readOnly disabled={settlementOptional} placeholder="0,00" /></FormField>
            <FormField label="Kwota VAT"><AppInput className="is-amount" value={formatTermsAmount(financialTotals.vatAmount)} readOnly disabled={settlementOptional} placeholder="0,00" /></FormField>
            <FormField label="Razem brutto"><AppInput className="is-amount" value={formatTermsAmount(financialTotals.totalGross)} readOnly disabled={settlementOptional} placeholder="0,00" /></FormField>
            <FormField label="Kaucja">
              <AppInput className="is-amount" value={form.total_deposit} onChange={(event) => update('total_deposit', event.target.value)} disabled={settlementOptional} placeholder={settlementOptional ? '0' : 'np. 500'} />
            </FormField>
          </div>
        </section>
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
