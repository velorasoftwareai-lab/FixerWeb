import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExportMenu } from '../../shared/ExportMenu.jsx';
import { useRecordRoute } from '../../shared/useRecordRoute.js';
import { FilterToggle, PhoneViewSelect } from '../../shared/FilterToggle.jsx';
import { CalendarPlus, CheckCircle2, Download, FileText, Plus, Repeat, RotateCcw, UserRound } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTabs, ButtonPrimary, ButtonSecondary, ModalFrame, AppNotice, AppSearchInput } from '../../design-system';
import { fetchClients } from '../../services/clientsService';
import { fetchEquipment } from '../../services/equipmentService';
import { createRentalRecord, deleteRentalRecord, fetchRentals, registerRentalReturn, restoreRentalAsActive, updateRentalPlannedReturnDate, updateRentalRecord } from '../../services/rentalsService';
import { generateNextRentalNumber, getActiveConfigDictionaryNames, getRentalNumberingSettings } from '../../documents/numbering.js';
import { PrintDocumentModal } from './RentalDocumentModals.jsx';
import { RentalEditor } from './RentalEditor.jsx';
import { RentalReturnModal } from './RentalReturnModal.jsx';
import { buildRentalExpandedItemRows, canCreateRentalAgreement } from './rentalAgreement.js';
import { findUnavailableRentalEquipment, getEquipmentUnavailableForRentalMessage } from './rentalAvailability.js';
import { RENTALS_TABLE_COLUMNS, RENTALS_TABLE_KEY, RENTAL_EXPANDED_ITEMS_TABLE_KEY, getRentalExpandedItemColumns, formatRentalStatus, getLocalIsoDate, getRentalItemBrand, getRentalItemModel, getRentalOverdueDays, summarizeDistinctValues } from './rentalHelpers.jsx';
import { buildManualRentalItems, buildRentalItemsFromEquipmentSelection, getRentalBaseItems, getRentalItemEquipmentId } from './rentalMoney.js';
import { DataTable } from '../../shared/DataTable.jsx';
import { formatDashboardDate } from '../dashboard/dashboardHelpers.js';
import { ConfirmDialog, MISSING_ITEM_MESSAGE, showMessage } from '../../shared/dialogs.jsx';
import { extendBaseDate, shiftIsoDate } from '../../shared/ContextMenu.jsx';
import { exportTableToCsv, exportTableToPdf } from '../../shared/exportTable.js';
import { useStoredState } from '../../shared/storage.js';
import { humanizeError } from '../../shared/validation.js';

export function RentalsModule({ isActive = false, dashboardIntent, onConsumeDashboardIntent, onNavigate }) {
  const [rows, setRows] = useState([]);
  const [clients, setClients] = useState([]);
  const [equipmentRows, setEquipmentRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRental, setEditingRental] = useState(null);
  const [returningRental, setReturningRental] = useState(null);
  const [printDocument, setPrintDocument] = useState(null);
  const [view, setView] = useStoredState('fixer-rentals-view', 'active');
  const [rentalSettings, setRentalSettings] = useState(getRentalNumberingSettings);
  const [rentalTypes, setRentalTypes] = useState(() => getActiveConfigDictionaryNames('rentalTypes'));
  const [returnConditions, setReturnConditions] = useState(() => getActiveConfigDictionaryNames('returnConditions'));
  const [filters, setFilters] = useStoredState('fixer-rentals-filters', { search: '', type: 'all' });
  const [dashboardRentalFilter, setDashboardRentalFilter] = useState('all');
  const [pendingOpenRentalId, setPendingOpenRentalId] = useState(null);
  const [notice, setNotice] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [rentalReturnPending, setRentalReturnPending] = useState(null);
  const [returnModalNotice, setReturnModalNotice] = useState('');

  const loadRentals = async () => {
    setLoading(true);
    setNotice('');
    const { data, error } = await fetchRentals();
    if (error) {
      setRows([]);
      setNotice(`Nie udało się pobrać wypożyczeń z bazy: ${error.message}`);
    } else {
      setRows(data);
    }
    setLoading(false);
  };

  const loadRentalDictionaries = async () => {
    const [clientsResult, equipmentResult] = await Promise.all([fetchClients(), fetchEquipment()]);
    if (clientsResult.error || equipmentResult.error) {
      setNotice('Nie udało się pobrać klientów lub sprzętu z bazy. Sprawdź konfigurację Supabase i schemat.');
    }
    setClients(clientsResult.data ?? []);
    setEquipmentRows(equipmentResult.data ?? []);
  };

  useEffect(() => {
    if (!isActive) return;
    loadRentals();
    loadRentalDictionaries();
    setRentalSettings(getRentalNumberingSettings());
    setRentalTypes(getActiveConfigDictionaryNames('rentalTypes'));
    setReturnConditions(getActiveConfigDictionaryNames('returnConditions'));
  }, [isActive]);

  useEffect(() => {
    if (dashboardIntent?.type !== 'rentals') return;
    const intentFilter = dashboardIntent.filter ?? 'all';
    if (intentFilter === 'overdue') { setView('overdue'); setDashboardRentalFilter('all'); }
    else if (intentFilter === 'today') { setView('active'); setDashboardRentalFilter('today'); }
    else { if (!dashboardIntent.rentalId && dashboardIntent.action !== 'create') setView('active'); setDashboardRentalFilter('all'); }
    if (dashboardIntent.rentalId) setView('all');
    if (dashboardIntent.rentalId) setPendingOpenRentalId(dashboardIntent.action === 'return' ? `return:${dashboardIntent.rentalId}` : dashboardIntent.rentalId);
    if (dashboardIntent.action === 'create') {
      const preset = {
        ...(dashboardIntent.clientId ? { client_id: dashboardIntent.clientId } : {}),
        ...(dashboardIntent.equipmentId ? { rental_items: [{ equipment_id: dashboardIntent.equipmentId, status: 'issued' }] } : {}),
        ...(dashboardIntent.startDate ? { start_date: dashboardIntent.startDate } : {})
      };
      openRentalEditor(Object.keys(preset).length ? preset : null);
    }
    onConsumeDashboardIntent?.();
  }, [dashboardIntent, onConsumeDashboardIntent]);

  // Otwarcie wypożyczenia (z pulpitu, powiadomienia, czatu). Gdy go nie ma na liście: raz odśwież,
  // a jeśli nadal go nie ma — krótki komunikat (mogło zostać usunięte).
  const pendingRentalReloadRef = useRef(null);
  useEffect(() => {
    if (!pendingOpenRentalId || loading) return;
    const wantsReturn = String(pendingOpenRentalId).startsWith('return:');
    const rentalId = wantsReturn ? String(pendingOpenRentalId).slice(7) : pendingOpenRentalId;
    const rental = rows.find((row) => String(row.id) === String(rentalId));
    if (!rental) {
      if (pendingRentalReloadRef.current !== pendingOpenRentalId) {
        pendingRentalReloadRef.current = pendingOpenRentalId;
        loadRentals();
        return;
      }
      pendingRentalReloadRef.current = null;
      setPendingOpenRentalId(null);
      showMessage(MISSING_ITEM_MESSAGE);
      return;
    }
    pendingRentalReloadRef.current = null;
    if (wantsReturn && rental.status !== 'returned') setReturningRental(rental);
    else openRentalEditor(rental);
    setPendingOpenRentalId(null);
  }, [pendingOpenRentalId, rows, loading]);

  useRecordRoute('wypozyczenia', editorOpen ? String(editingRental?.id ?? editingRental?.localId ?? 'nowe') : null, () => setEditorOpen(false), isActive);

  const openRentalEditor = (rental = null) => {
    setEditingRental(rental);
    setEditorOpen(true);
  };

  const handleSave = async ({ rental, originalRental = null, selectedEquipmentIds, manualItems = [], itemPrices = {} }) => {
    const selectedEquipment = equipmentRows.filter((item) => selectedEquipmentIds.includes(item.id));
    if (!rental.client_id) return { error: new Error('Wybierz klienta.') };
    if (!selectedEquipment.length && !manualItems.length) return { error: new Error('Dodaj przynajmniej jedną pozycję sprzętu.') };
    const originalEquipmentIds = new Set(
      rental?.id ? getRentalBaseItems(originalRental).map(getRentalItemEquipmentId).filter(Boolean) : []
    );
    const unavailableEquipment = findUnavailableRentalEquipment(selectedEquipment, originalEquipmentIds);
    if (unavailableEquipment) return { error: new Error(getEquipmentUnavailableForRentalMessage(unavailableEquipment)) };
    const items = [
      ...buildRentalItemsFromEquipmentSelection(selectedEquipment, equipmentRows, itemPrices),
      ...buildManualRentalItems(manualItems, itemPrices)
    ];
    const rentalToSave = {
      ...rental,
      rental_number: String(rental.rental_number ?? '').trim() || generateNextRentalNumber(rows)
    };
    const result = rental.id
      ? await updateRentalRecord(rental.id, rentalToSave, items)
      : await createRentalRecord(rentalToSave, items);
    if (result.error) return { error: result.error };
    await loadRentals();
    await loadRentalDictionaries();
    setEditorOpen(false);
    return { error: null };
  };

  const handleDelete = (row) => {
    const rental = row._rental ?? row;
    setConfirmDialog({
      title: 'Usuń wypożyczenie',
      message: `Usunąć wypożyczenie ${rental.rental_number}? Sprzęt wróci do statusu „Dostępny".`,
      confirmLabel: 'Usuń wypożyczenie',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        const { error } = await deleteRentalRecord(rental.id);
        if (error) { setNotice(humanizeError(error, 'rental')); return; }
        await loadRentals();
        await loadRentalDictionaries();
      }
    });
  };

  const handleBulkDelete = (items) => {
    if (!items.length) return;
    setConfirmDialog({
      title: 'Usuń zaznaczone wypożyczenia',
      message: `Usunąć zaznaczone wypożyczenia: ${items.length}? Sprzęt wróci do statusu „Dostępny".`,
      confirmLabel: `Usuń ${items.length} ${items.length === 1 ? 'wypożyczenie' : 'wypożyczeń'}`,
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        for (const row of items) {
          const rental = row._rental ?? row;
          const { error } = await deleteRentalRecord(rental.id);
          if (error) {
            setNotice(`Nie udało się usunąć wypożyczenia ${rental.rental_number}: ${humanizeError(error, 'rental')}`);
            break;
          }
        }
        await loadRentals();
        await loadRentalDictionaries();
      }
    });
  };

  const executeReturn = async (pendingData, shouldClose) => {
    setRentalReturnPending(null);
    const { rental, returnedItemIds, options = {} } = pendingData;
    const result = await registerRentalReturn(rental.id, returnedItemIds, shouldClose, options.details);
    if (result.error) { setNotice(humanizeError(result.error, 'rental')); return; }
    await loadRentals();
    await loadRentalDictionaries();
    setReturningRental(null);
    setReturnModalNotice('');
    if (options.printProtocol && result.data) setPrintDocument({ kindId: 'returnProtocol', record: result.data });
  };

  const handleRegisterReturn = (rental, returnedItemIds, returnedCount, totalCount, options = {}) => {
    if (!returnedItemIds.length && returnedCount < totalCount) {
      setReturnModalNotice('Zaznacz przynajmniej jedną pozycję do zwrotu.');
      return;
    }
    setReturnModalNotice('');
    setRentalReturnPending({ rental, returnedItemIds, returnedCount, totalCount, options });
  };
  const handleRestoreReturnedRental = (row) => {
    const rental = row._rental ?? row;
    setConfirmDialog({
      title: 'Przywróć wypożyczenie',
      message: `Przywrócić wypożyczenie ${rental.rental_number} jako aktywne?`,
      confirmLabel: 'Przywróć',
      cancelLabel: 'Anuluj',
      variant: 'secondary',
      onConfirm: async () => {
        setConfirmDialog(null);
        const result = await restoreRentalAsActive(rental.id);
        if (result.error) { setNotice(humanizeError(result.error, 'rental')); return; }
        await loadRentals();
        await loadRentalDictionaries();
      }
    });
  };
  const handleDeleteReturnedRental = (row) => {
    const rental = row._rental ?? row;
    setConfirmDialog({
      title: 'Usuń wypożyczenie z historii',
      message: `Usunąć wypożyczenie ${rental.rental_number} z historii?`,
      confirmLabel: 'Usuń z historii',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        const { error } = await deleteRentalRecord(rental.id);
        if (error) { setNotice(humanizeError(error, 'rental')); return; }
        await loadRentals();
        await loadRentalDictionaries();
      }
    });
  };

  const equipmentById = useMemo(() => new Map(equipmentRows.map((item) => [String(item.id), item])), [equipmentRows]);
  const enrichedRows = useMemo(() => rows.map((rental) => ({
    ...rental,
    rental_items: (rental.rental_items ?? []).map((item) => ({
      ...item,
      equipment: item.equipment ?? equipmentById.get(String(item.equipment_id)) ?? null
    }))
  })), [rows, equipmentById]);

  const displayRows = enrichedRows.map((rental) => {
    const baseItems = getRentalBaseItems(rental);
    const overdueDays = getRentalOverdueDays(rental);
    const itemNames = baseItems.map((item) => item.name_snapshot).filter(Boolean);
    return {
      ...rental,
      _rental: rental,
      _rowTone: overdueDays ? 'overdue' : '',
      _overdueDays: overdueDays,
      rental_number: rental.rental_number,
      rental_type: rental.rental_type ?? '—',
      client: rental.clients?.name ?? '—',
      items_count: baseItems.length,
      items_summary: itemNames.length ? `${itemNames[0]}${itemNames.length > 1 ? ` +${itemNames.length - 1}` : ''}` : '—',
      _items_search: itemNames.join(' '),
      brands_summary: summarizeDistinctValues(baseItems.map(getRentalItemBrand)),
      models_summary: summarizeDistinctValues(baseItems.map(getRentalItemModel)),
      status: overdueDays ? 'Przeterminowane' : formatRentalStatus(rental.status),
      start_date_display: formatDashboardDate(rental.start_date),
      planned_return_display: formatDashboardDate(rental.planned_return_date),
      actual_return_date: rental.actual_return_date ?? '—'
    };
  });
  const matchesRentalFilters = (row) => {
    const query = String(filters.search ?? '').trim().toLocaleLowerCase('pl');
    const rental = row._rental;
    if ((filters.type ?? 'all') !== 'all' && (rental?.rental_type ?? '') !== filters.type) return false;
    if (query) {
      const searchable = [row.rental_number, row.client, row._items_search, row.brands_summary, row.models_summary, row.status, row.rental_type, row.start_date_display, row.planned_return_display].filter(Boolean).join(' ').toLocaleLowerCase('pl');
      if (!searchable.includes(query)) return false;
    }
    return true;
  };
  const isReturned = (row) => row._rental?.status === 'returned';
  const viewCounts = {
    active: displayRows.filter((row) => !isReturned(row)).length,
    overdue: displayRows.filter((row) => row._overdueDays > 0).length,
    returned: displayRows.filter(isReturned).length,
    all: displayRows.length
  };
  const visibleRows = displayRows.filter((row) => {
    const rental = row._rental;
    if (dashboardRentalFilter === 'today') return !isReturned(row) && String(rental?.planned_return_date ?? '').slice(0, 10) === getLocalIsoDate();
    if (view === 'active' && isReturned(row)) return false;
    if (view === 'overdue' && !(row._overdueDays > 0)) return false;
    if (view === 'returned' && !isReturned(row)) return false;
    return matchesRentalFilters(row);
  });
  const clearRentalFilters = () => setFilters({ search: '', type: 'all' });
  const handleDeleteRow = (row) => (isReturned(row) ? handleDeleteReturnedRental(row) : handleDelete(row));
  const canRestore = (row) => isReturned(row);
  const canRegisterReturn = (row) => {
    const rental = row._rental ?? row;
    return rental?.status !== 'returned' && getRentalBaseItems(rental).length > 0;
  };
  const canOpenAgreement = (row) => canCreateRentalAgreement(row._rental ?? row);
  const hasReturnedItems = (row) => getRentalBaseItems(row._rental ?? row).some((item) => item.status && item.status !== 'issued');

  const extendRental = async (row, days) => {
    const rental = row._rental ?? row;
    const nextDate = shiftIsoDate(extendBaseDate(rental.planned_return_date), days);
    const { error } = await updateRentalPlannedReturnDate(rental.id, nextDate);
    if (error) { setNotice(humanizeError(error, 'rental')); return; }
    const message = `Termin zwrotu ${rental.rental_number} przesunięty na ${formatDashboardDate(nextDate)}.`;
    setNotice(message);
    window.setTimeout(() => setNotice((current) => (current === message ? '' : current)), 4000);
    await loadRentals();
  };
  // „Wypożycz ponownie”: nowe wypożyczenie dla tego samego klienta z tym samym sprzętem z magazynu (bez pozycji ręcznych i bez starych identyfikatorów).
  const rentAgain = (row) => {
    const rental = row._rental ?? row;
    openRentalEditor({
      client_id: rental.client_id,
      rental_type: rental.rental_type,
      vat_rate: rental.vat_rate,
      rental_items: getRentalBaseItems(rental).filter((item) => item.equipment_id).map((item) => ({ equipment_id: item.equipment_id, price_day: item.price_day, status: 'issued' }))
    });
  };
  const extendLabel = (row, days) => {
    const base = extendBaseDate((row._rental ?? row).planned_return_date);
    const word = days === 1 ? 'dzień' : 'dni';
    return `O ${days} ${word} (do ${formatDashboardDate(shiftIsoDate(base, days))})`;
  };
  const rentalRowActions = [
    { key: 'return', label: 'Zarejestruj zwrot', icon: CheckCircle2, visible: canRegisterReturn, onClick: (row) => setReturningRental(row._rental ?? row) },
    { key: 'extend', label: 'Przedłuż termin', icon: CalendarPlus, visible: (row) => !isReturned(row) && Boolean((row._rental ?? row).id), items: (row) => [
      ...[1, 3, 7].map((days) => ({ key: `extend:${days}`, label: extendLabel(row, days), onClick: () => extendRental(row, days) })),
      { key: 'extend:other', label: 'Inna data…', separator: true, onClick: () => openRentalEditor(row._rental) }
    ] },
    { key: 'client', label: 'Pokaż klienta', icon: UserRound, visible: (row) => Boolean(onNavigate && (row._rental ?? row).client_id), onClick: (row) => onNavigate('clients', { type: 'clients', clientId: (row._rental ?? row).client_id }) },
    { key: 'rentAgain', label: 'Wypożycz ponownie', icon: Repeat, visible: (row) => getRentalBaseItems(row._rental ?? row).some((item) => item.equipment_id), onClick: rentAgain },
    { key: 'restore', label: 'Przywróć jako aktywne', icon: RotateCcw, visible: canRestore, onClick: handleRestoreReturnedRental },
    { key: 'agreement', group: 'print', label: 'Umowa', icon: FileText, visible: canOpenAgreement, onClick: (row) => setPrintDocument({ kindId: 'rentalAgreement', record: row._rental ?? row }) },
    { key: 'issue', group: 'print', label: 'Protokół wydania', icon: FileText, visible: canOpenAgreement, onClick: (row) => setPrintDocument({ kindId: 'issueProtocol', record: row._rental ?? row }) },
    { key: 'returnProtocol', group: 'print', label: 'Protokół zwrotu', icon: FileText, visible: hasReturnedItems, onClick: (row) => setPrintDocument({ kindId: 'returnProtocol', record: row._rental ?? row }) }
  ];

  const renderRentalItems = (row) => {
    const rental = row._rental ?? row;
    const items = rental.rental_items ?? [];
    if (!items.length) return <div className="expanded-set-empty">Brak pozycji w wypożyczeniu.</div>;
    const itemRows = buildRentalExpandedItemRows(items);
    return <div className="expanded-set-panel">
      <div className="expanded-set-header"><strong>Pozycje wypożyczenia</strong><span>{items.length} pozycji</span></div>
      <DataTable
        nested
        showLpColumn={false}
        enableSelectionActions={false}
        storageKey={RENTAL_EXPANDED_ITEMS_TABLE_KEY}
        columns={getRentalExpandedItemColumns(itemRows)}
        rows={itemRows}
      />
    </div>;
  };

  return <div className="module-page rentals-module-page">
    <section className="panel rentals-command-panel">
      <div className="module-actions">
        <ButtonPrimary onClick={() => openRentalEditor(null)}><Plus size={17} />Nowe wypożyczenie</ButtonPrimary>
        <ExportMenu onCsv={() => exportTableToCsv(RENTALS_TABLE_KEY, RENTALS_TABLE_COLUMNS, visibleRows)} onPdf={() => exportTableToPdf('Wypożyczenia', RENTALS_TABLE_KEY, RENTALS_TABLE_COLUMNS, visibleRows)} disabled={!visibleRows.length} />
      </div>
      {notice && <div className="notice rentals-command-notice">{notice}</div>}
      {dashboardRentalFilter !== 'all' && <div className="notice rentals-command-notice">Pokazuję tylko zwroty zaplanowane na dziś. <button type="button" className="inline-notice-button" onClick={() => setDashboardRentalFilter('all')}>Pokaż wszystko</button></div>}
    </section>
    <section className="panel rentals-table-panel rentals-records-section">
      <AppTabs className="record-tabs rentals-view-tabs module-view-tabs" aria-label="Widok wypożyczeń">
        {[['active', 'Aktywne'], ['overdue', 'Po terminie'], ['returned', 'Zwrócone'], ['all', 'Wszystkie']].map(([key, label]) => <button key={key} type="button" aria-selected={view === key && dashboardRentalFilter === 'all'} className={`${view === key && dashboardRentalFilter === 'all' ? 'active' : ''}${key === 'overdue' && viewCounts.overdue ? ' has-alert' : ''}`.trim()} onClick={() => { setView(key); setDashboardRentalFilter('all'); }}>{label}<span className="tab-count">{viewCounts[key]}</span></button>)}
      </AppTabs>
      <div className="client-filter-bar rentals-filter-bar"><FilterToggle active={view !== 'active' || dashboardRentalFilter !== 'all'} />
        <label>Szukaj<AppSearchInput value={filters.search ?? ''} onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} placeholder="Numer, klient, sprzęt, marka, model" /></label>
        <PhoneViewSelect value={view} onChange={(key) => { setView(key); setDashboardRentalFilter('all'); }} items={[['active', 'Aktywne'], ['overdue', 'Po terminie'], ['returned', 'Zwrócone'], ['all', 'Wszystkie']].map(([key, label]) => ({ value: key, label, count: viewCounts[key] }))} />
        <label>Typ wypożyczenia<AppSelect value={filters.type ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, type: event.target.value }))}><option value="all">Wszystkie</option>{rentalTypes.map((type) => <option key={type} value={type}>{type}</option>)}</AppSelect></label>
        <AppButton variant="secondary" className="filter-clear-button" onClick={clearRentalFilters}>Wyczyść</AppButton>
      </div>
      <DataTable storageKey={RENTALS_TABLE_KEY} loading={loading} columns={RENTALS_TABLE_COLUMNS} rows={visibleRows} onRowClick={(row) => openRentalEditor(row._rental)} onOpen={(row) => openRentalEditor(row._rental)} onDelete={handleDeleteRow} onBulkDelete={handleBulkDelete}
        getRowMenuTitle={(row) => ({ title: row.rental_number || 'Wypożyczenie', subtitle: [row.status, row._rental?.planned_return_date && !isReturned(row) ? `zwrot ${row.planned_return_display}` : '', row.client !== '—' ? row.client : ''].filter(Boolean).join(' · ') })}
        getRowCopyFields={(row) => [{ key: 'number', label: 'Numer', value: row.rental_number }, { key: 'client', label: 'Nazwę klienta', value: row.client !== '—' ? row.client : '' }]}
        customRowActions={rentalRowActions}
        isRowExpandable={(row) => Boolean((row._rental?.rental_items ?? []).length)} renderExpandedRow={renderRentalItems} />
    </section>
    {editorOpen && <RentalEditor rental={editingRental} nextRentalNumber={generateNextRentalNumber(rows)} clients={clients} equipmentRows={equipmentRows} rentalTypes={rentalTypes} rentalSettings={rentalSettings} onClose={() => setEditorOpen(false)} onSave={handleSave} onDocument={(kindId, rentalRecord) => setPrintDocument({ kindId, record: rentalRecord })} onRegisterReturn={(rentalRecord) => { setEditorOpen(false); setReturningRental(rentalRecord); }} />}
    {returningRental && <RentalReturnModal rental={returningRental} returnConditions={returnConditions} onClose={() => { setReturningRental(null); setReturnModalNotice(''); }} onConfirm={handleRegisterReturn} notice={returnModalNotice} />}
    {printDocument && <PrintDocumentModal kindId={printDocument.kindId} record={printDocument.record} onClose={() => setPrintDocument(null)} />}
    {confirmDialog && <ConfirmDialog
      title={confirmDialog.title}
      message={confirmDialog.message}
      confirmLabel={confirmDialog.confirmLabel}
      cancelLabel={confirmDialog.cancelLabel}
      variant={confirmDialog.variant}
      onConfirm={confirmDialog.onConfirm}
      onCancel={() => setConfirmDialog(null)}
    />}
    {rentalReturnPending && <ModalFrame
      className="confirm-dialog"
      title="Rejestracja zwrotu"
      onClose={() => setRentalReturnPending(null)}
      footer={<><ButtonSecondary size="sm" onClick={() => executeReturn(rentalReturnPending, false)}>Zarejestruj zwrot</ButtonSecondary><ButtonPrimary size="sm" onClick={() => executeReturn(rentalReturnPending, true)}>Zamknij wypożyczenie</ButtonPrimary></>}
    >
      <p className="confirm-dialog-message">Czy zamknąć wypożyczenie <strong>{rentalReturnPending.rental.rental_number}</strong> i przenieść je do historii?</p>
      {rentalReturnPending.returnedCount < rentalReturnPending.totalCount && <AppNotice variant="warning" className="service-form-notice">Nie wszystkie pozycje są oznaczone jako zwrócone. Przy zamknięciu wypożyczenie zostanie oznaczone jako częściowo zwrócone.</AppNotice>}
    </ModalFrame>}
  </div>;
}
