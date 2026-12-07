import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, FileText, Plus, RotateCcw } from 'lucide-react';
import { AppButton, AppInput, AppSelect, ButtonPrimary, ButtonSecondary, ModalFrame, AppNotice } from '../../design-system';
import { fetchClients } from '../../services/clientsService';
import { fetchEquipment } from '../../services/equipmentService';
import { createRentalRecord, deleteRentalRecord, fetchRentals, registerRentalReturn, restoreRentalAsActive, updateRentalRecord } from '../../services/rentalsService';
import { generateNextRentalNumber, getActiveConfigDictionaryNames, getRentalNumberingSettings } from '../../documents/numbering.js';
import { RentalAgreementModal } from './RentalDocumentModals.jsx';
import { RentalEditor } from './RentalEditor.jsx';
import { RentalReturnModal } from './RentalReturnModal.jsx';
import { buildRentalExpandedItemRows, canCreateRentalAgreement } from './rentalAgreement.js';
import { findUnavailableRentalEquipment, getEquipmentUnavailableForRentalMessage } from './rentalAvailability.js';
import { RENTALS_TABLE_COLUMNS, RENTALS_TABLE_KEY, RENTAL_EXPANDED_ITEMS_COLUMNS, RENTAL_EXPANDED_ITEMS_TABLE_KEY, formatRentalStatus, getLocalIsoDate, getRentalItemBrand, getRentalItemModel, getRentalOverdueDays, summarizeDistinctValues } from './rentalHelpers.jsx';
import { buildManualRentalItems, buildRentalItemsFromEquipmentSelection, getRentalBaseItems, getRentalItemEquipmentId } from './rentalMoney.js';
import { DataTable } from '../../shared/DataTable.jsx';
import { HistorySection } from '../../shared/HistorySection.jsx';
import { ConfirmDialog } from '../../shared/dialogs.jsx';
import { exportTableToCsv, exportTableToPdf } from '../../shared/exportTable.js';
import { useStoredState } from '../../shared/storage.js';
import { humanizeError } from '../../shared/validation.js';

export function RentalsModule({ isActive = false, dashboardIntent, onConsumeDashboardIntent }) {
  const [rows, setRows] = useState([]);
  const [clients, setClients] = useState([]);
  const [equipmentRows, setEquipmentRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingRental, setEditingRental] = useState(null);
  const [returningRental, setReturningRental] = useState(null);
  const [agreementRental, setAgreementRental] = useState(null);
  const [returnedCollapsed, setReturnedCollapsed] = useState(true);
  const [rentalSettings, setRentalSettings] = useState(getRentalNumberingSettings);
  const [rentalTypes, setRentalTypes] = useState(() => getActiveConfigDictionaryNames('rentalTypes'));
  const [returnConditions, setReturnConditions] = useState(() => getActiveConfigDictionaryNames('returnConditions'));
  const [filters, setFilters] = useStoredState('fixer-rentals-filters', { search: '', status: 'all', type: 'all' });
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
    setDashboardRentalFilter(dashboardIntent.filter ?? 'all');
    if (dashboardIntent.rentalId) setPendingOpenRentalId(dashboardIntent.rentalId);
    if (dashboardIntent.action === 'create') openRentalEditor(dashboardIntent.clientId ? { client_id: dashboardIntent.clientId } : null);
    onConsumeDashboardIntent?.();
  }, [dashboardIntent, onConsumeDashboardIntent]);

  useEffect(() => {
    if (!pendingOpenRentalId || !rows.length) return;
    const rental = rows.find((row) => row.id === pendingOpenRentalId);
    if (!rental) return;
    openRentalEditor(rental);
    setPendingOpenRentalId(null);
  }, [pendingOpenRentalId, rows]);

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
    const { rental, returnedItemIds } = pendingData;
    const result = await registerRentalReturn(rental.id, returnedItemIds, shouldClose);
    if (result.error) { setNotice(humanizeError(result.error, 'rental')); return; }
    await loadRentals();
    await loadRentalDictionaries();
    setReturningRental(null);
    setReturnModalNotice('');
    if (result.data?._return_closed) setReturnedCollapsed(false);
  };

  const handleRegisterReturn = (rental, returnedItemIds, returnedCount, totalCount) => {
    if (!returnedItemIds.length && returnedCount < totalCount) {
      setReturnModalNotice('Zaznacz przynajmniej jedną pozycję do zwrotu.');
      return;
    }
    setReturnModalNotice('');
    setRentalReturnPending({ rental, returnedItemIds, returnedCount, totalCount });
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
    return {
      ...rental,
      _rental: rental,
      _rowTone: overdueDays ? 'overdue' : '',
      rental_number: rental.rental_number,
      rental_type: rental.rental_type ?? '—',
      client: rental.clients?.name ?? '—',
      items_count: baseItems.length,
      items_summary: baseItems.map((item) => item.name_snapshot).filter(Boolean).join(', ') || '—',
      brands_summary: summarizeDistinctValues(baseItems.map(getRentalItemBrand)),
      models_summary: summarizeDistinctValues(baseItems.map(getRentalItemModel)),
      status: overdueDays ? 'Przeterminowane' : formatRentalStatus(rental.status),
      planned_return_date: overdueDays ? `${rental.planned_return_date} · po terminie ${overdueDays} ${overdueDays === 1 ? 'dzień' : 'dni'}` : rental.planned_return_date ?? '—',
      actual_return_date: rental.actual_return_date ?? '—'
    };
  });
  const matchesRentalFilters = (row) => {
    const query = String(filters.search ?? '').trim().toLocaleLowerCase('pl');
    const rental = row._rental;
    if ((filters.status ?? 'all') !== 'all' && rental?.status !== filters.status) return false;
    if ((filters.type ?? 'all') !== 'all' && (rental?.rental_type ?? '') !== filters.type) return false;
    if (query) {
      const searchable = [row.rental_number, row.client, row.items_summary, row.brands_summary, row.models_summary, row.status, row.rental_type, row.start_date, row.planned_return_date, row.actual_return_date].filter(Boolean).join(' ').toLocaleLowerCase('pl');
      if (!searchable.includes(query)) return false;
    }
    return true;
  };
  const activeRows = displayRows.filter((row) => {
    const rental = row._rental;
    if (rental?.status === 'returned') return false;
    if (dashboardRentalFilter === 'overdue') return getRentalOverdueDays(rental) > 0;
    if (dashboardRentalFilter === 'today') return String(rental?.planned_return_date ?? '').slice(0, 10) === getLocalIsoDate();
    return matchesRentalFilters(row);
  });
  const returnedRows = displayRows.filter((row) => row._rental?.status === 'returned' && matchesRentalFilters(row));
  const clearRentalFilters = () => setFilters({ search: '', status: 'all', type: 'all' });
  const canRegisterReturn = (row) => {
    const rental = row._rental ?? row;
    return rental?.status !== 'returned' && getRentalBaseItems(rental).length > 0;
  };
  const canOpenAgreement = (row) => canCreateRentalAgreement(row._rental ?? row);

  const renderRentalItems = (row) => {
    const rental = row._rental ?? row;
    const items = rental.rental_items ?? [];
    if (!items.length) return <div className="expanded-set-empty">Brak pozycji w wypożyczeniu.</div>;
    return <div className="expanded-set-panel">
      <div className="expanded-set-header"><strong>Pozycje wypożyczenia</strong><span>{items.length} pozycji</span></div>
      <DataTable
        nested
        showLpColumn={false}
        enableSelectionActions={false}
        storageKey={RENTAL_EXPANDED_ITEMS_TABLE_KEY}
        columns={RENTAL_EXPANDED_ITEMS_COLUMNS}
        rows={buildRentalExpandedItemRows(items)}
      />
    </div>;
  };

  return <div className="module-page rentals-module-page">
    <section className="panel rentals-command-panel">
      <div className="module-actions">
        <ButtonPrimary onClick={() => openRentalEditor(null)}><Plus size={17} />Nowe wypożyczenie</ButtonPrimary>
        <ButtonSecondary onClick={() => exportTableToCsv(RENTALS_TABLE_KEY, RENTALS_TABLE_COLUMNS, activeRows)} disabled={!activeRows.length}><Download size={15} />CSV</ButtonSecondary>
        <ButtonSecondary onClick={() => exportTableToPdf('Wypożyczenia', RENTALS_TABLE_KEY, RENTALS_TABLE_COLUMNS, activeRows)} disabled={!activeRows.length}><FileText size={15} />PDF</ButtonSecondary>
      </div>
      {notice && <div className="notice rentals-command-notice">{notice}</div>}
      {dashboardRentalFilter !== 'all' && <div className="notice rentals-command-notice">Filtr z Dashboardu: {dashboardRentalFilter === 'overdue' ? 'po terminie' : dashboardRentalFilter === 'today' ? 'zwroty dzisiaj' : 'aktywne wypożyczenia'}. <button type="button" className="inline-notice-button" onClick={() => setDashboardRentalFilter('all')}>Pokaż wszystko</button></div>}
    </section>
    <section className="panel rentals-table-panel rentals-records-section">
      <div className="client-filter-bar rentals-filter-bar">
        <label>Szukaj<AppInput value={filters.search ?? ''} onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} placeholder="Numer, klient, sprzęt, marka, model" /></label>
        <label>Status<AppSelect value={filters.status ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}><option value="all">Wszystkie</option><option value="active">Aktywne</option><option value="partially_returned">Częściowo zwrócone</option><option value="returned">Zwrócone</option></AppSelect></label>
        <label>Typ wypożyczenia<AppSelect value={filters.type ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, type: event.target.value }))}><option value="all">Wszystkie</option>{rentalTypes.map((type) => <option key={type} value={type}>{type}</option>)}</AppSelect></label>
        <AppButton variant="secondary" className="filter-clear-button" onClick={clearRentalFilters}>Wyczyść</AppButton>
        {displayRows.length > 0 && activeRows.length + returnedRows.length < displayRows.length && <span className="filter-count">{activeRows.length + returnedRows.length} z {displayRows.length}</span>}
      </div>
      <DataTable storageKey={RENTALS_TABLE_KEY} loading={loading} columns={RENTALS_TABLE_COLUMNS} rows={activeRows} onOpen={(row) => openRentalEditor(row._rental)} onDelete={handleDelete} onBulkDelete={handleBulkDelete} customRowActions={[{ key: 'agreement', label: 'Umowa', icon: FileText, visible: canOpenAgreement, onClick: (row) => setAgreementRental(row._rental ?? row) }, { key: 'return', label: 'Zarejestruj zwrot', icon: CheckCircle2, visible: canRegisterReturn, onClick: (row) => setReturningRental(row._rental ?? row) }]} isRowExpandable={(row) => Boolean((row._rental?.rental_items ?? []).length)} renderExpandedRow={renderRentalItems} />
    </section>
    <HistorySection
      title="Historia wypożyczeń"
      resizeStorageKey="rentals"
      count={returnedRows.length}
      collapsed={returnedCollapsed}
      onToggle={() => setReturnedCollapsed((value) => !value)}
      className="panel rentals-table-panel rentals-records-section returned-rentals-section"
    >
      <DataTable storageKey={`${RENTALS_TABLE_KEY}-returned`} loading={loading} columns={RENTALS_TABLE_COLUMNS} rows={returnedRows} onOpen={(row) => openRentalEditor(row._rental)} onDelete={handleDeleteReturnedRental} openLabel="Podgląd wypożyczenia" deleteLabel="Usuń z historii" customRowActions={[{ key: 'agreement', label: 'Umowa', icon: FileText, visible: canOpenAgreement, onClick: (row) => setAgreementRental(row._rental ?? row) }, { key: 'restore', label: 'Przywróć jako aktywne wypożyczenie', icon: RotateCcw, onClick: handleRestoreReturnedRental }]} isRowExpandable={(row) => Boolean((row._rental?.rental_items ?? []).length)} renderExpandedRow={renderRentalItems} />
    </HistorySection>
    {editorOpen && <RentalEditor rental={editingRental} nextRentalNumber={generateNextRentalNumber(rows)} clients={clients} equipmentRows={equipmentRows} rentalTypes={rentalTypes} rentalSettings={rentalSettings} onClose={() => setEditorOpen(false)} onSave={handleSave} onAgreement={(rentalRecord) => setAgreementRental(rentalRecord)} />}
    {returningRental && <RentalReturnModal rental={returningRental} returnConditions={returnConditions} onClose={() => { setReturningRental(null); setReturnModalNotice(''); }} onConfirm={handleRegisterReturn} notice={returnModalNotice} />}
    {agreementRental && <RentalAgreementModal rental={agreementRental} onClose={() => setAgreementRental(null)} />}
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
