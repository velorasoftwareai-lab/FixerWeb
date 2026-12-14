import React, { useEffect, useMemo, useState } from 'react';
import { ExportMenu } from '../../shared/ExportMenu.jsx';
import { useRecordRoute } from '../../shared/useRecordRoute.js';
import { FilterToggle, PhoneViewSelect } from '../../shared/FilterToggle.jsx';
import { ArrowRightFromLine, Ban, MapPin, Package, Download, FileText, Plus, Wrench } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTabs, AppSearchInput } from '../../design-system';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { createEquipmentRecord, deleteEquipmentRecord, fetchEquipment, updateEquipmentRecord } from '../../services/equipmentService';
import { fetchRentals } from '../../services/rentalsService';
import { fetchEquipmentDictionary, getLocalEquipmentDictionaryNames } from '../../services/equipmentDictionariesService';
import { getActiveConfigDictionaryNames } from '../../documents/numbering.js';
import { normalizeStatusText } from '../dashboard/dashboardHelpers.js';
import { EquipmentEditor } from './EquipmentEditor.jsx';
import { EQUIPMENT_AVAILABLE_STATUS, EQUIPMENT_SET_CATEGORY, EQUIPMENT_SET_COMPONENT_STATUS, EQUIPMENT_TABLE_COLUMNS, EQUIPMENT_TABLE_KEY, getEquipmentKey, getSetItemKey, isEquipmentSet, isEquipmentSetComponent, sameEquipmentKey } from './equipmentHelpers.jsx';
import { DataTable } from '../../shared/DataTable.jsx';
import { ConfirmDialog } from '../../shared/dialogs.jsx';
import { exportTableToCsv, exportTableToPdf } from '../../shared/exportTable.js';
import { StatusPill } from '../../shared/statusColors.jsx';
import { useStoredState } from '../../shared/storage.js';
import { humanizeError, isForeignKeyError } from '../../shared/validation.js';

const EQUIPMENT_VIEWS = [
  ['all', 'Wszystko', () => true],
  ['available', 'Dostępne', (status) => status.includes('dostęp')],
  ['out', 'U klientów', (status) => status.includes('wypożycz') || status.includes('rezerw') || status.includes('wydan')],
  ['service', 'Serwis i usterki', (status) => status.includes('serwis') || status.includes('uszkodz')],
  ['retired', 'Wycofane', (status) => status.includes('wycofan') || status.includes('zagubi')],
  ['sets', 'Zestawy', null]
];

export function EquipmentModule({ isActive = false, dashboardIntent, onConsumeDashboardIntent, onNavigate }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEquipment, setEditingEquipment] = useState(null);
  const [editorInitialTab, setEditorInitialTab] = useState('basic');
  const [notice, setNotice] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [equipmentCategories, setEquipmentCategories] = useState(() => getLocalEquipmentDictionaryNames('category'));
  const [equipmentStatuses, setEquipmentStatuses] = useState(() => getLocalEquipmentDictionaryNames('status'));
  const [equipmentLocations, setEquipmentLocations] = useState(() => getLocalEquipmentDictionaryNames('location'));
  const [equipmentConditions, setEquipmentConditions] = useState(() => getActiveConfigDictionaryNames('equipmentConditions'));
  const [filters, setFilters] = useStoredState('fixer-equipment-filters', { search: '', category: 'all', status: 'all', location: 'all', brand: 'all', type: 'all' });
  const [view, setView] = useStoredState('fixer-equipment-view', 'all');
  const [dashboardStatusFilter, setDashboardStatusFilter] = useState('all');
  const [pendingOpenEquipmentId, setPendingOpenEquipmentId] = useState(null);

  const loadEquipmentDictionaries = async () => {
    const [categoriesResult, statusesResult, locationsResult] = await Promise.all([fetchEquipmentDictionary('category'),fetchEquipmentDictionary('status'),fetchEquipmentDictionary('location')]);
    setEquipmentCategories(categoriesResult.data.map((item) => item.name));
    setEquipmentStatuses(statusesResult.data.map((item) => item.name));
    setEquipmentLocations((locationsResult.data||[]).map((item)=>item.name));
  };

  const loadEquipment = async () => {
    setLoading(true);
    setNotice('');
    const { data, error } = await fetchEquipment();
    if (error) {
      setRows([]);
      setNotice(`Nie udało się pobrać sprzętu z bazy danych: ${error.message ?? 'nieznany błąd'}. Odśwież stronę za chwilę.`);
    } else {
      setRows(data ?? []);
      setNotice('');
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!isActive) return;
    loadEquipment();
    loadEquipmentDictionaries();
    setEquipmentConditions(getActiveConfigDictionaryNames('equipmentConditions'));
  }, [isActive]);

  useEffect(() => {
    if (dashboardIntent?.type !== 'equipment') return;
    setDashboardStatusFilter(dashboardIntent.status ?? 'all');
    if (dashboardIntent.status || dashboardIntent.equipmentId) setView('all');
    if (dashboardIntent.equipmentId) setPendingOpenEquipmentId(dashboardIntent.equipmentId);
    if (dashboardIntent.action === 'create') openEquipmentEditor(null);
    onConsumeDashboardIntent?.();
  }, [dashboardIntent, onConsumeDashboardIntent]);

  useEffect(() => {
    if (!pendingOpenEquipmentId || !rows.length) return;
    const item = rows.find((row) => String(row.id ?? row.localId) === String(pendingOpenEquipmentId));
    if (item) openEquipmentEditor(item, { force: true });
    setPendingOpenEquipmentId(null);
  }, [pendingOpenEquipmentId, rows]);

  useRecordRoute('magazyn', editorOpen ? String(editingEquipment?.id ?? editingEquipment?.localId ?? 'nowe') : null, () => setEditorOpen(false), isActive);

  const openEquipmentEditor = (item = null, options = {}) => {
    if (item && isEquipmentSetComponent(item) && !options.force) {
      setNotice('Ten sprzęt jest składnikiem zestawu. Najpierw usuń go z zestawu, żeby można było go edytować.');
      return;
    }
    setEditingEquipment(item);
    setEditorInitialTab(options.tab);
    setEditorOpen(true);
  };

  const openSetEditor = () => {
    openEquipmentEditor({
      name: '',
      category: EQUIPMENT_SET_CATEGORY,
      status: EQUIPMENT_AVAILABLE_STATUS,
      location: 'Magazyn',
      condition: 'Bardzo dobry',
      set_items: [],
      description: ''
    }, { force: true });
  };

  const duplicateEquipment = (item) => {
    if (isEquipmentSetComponent(item)) {
      setNotice('Nie można duplikować składnika zestawu.');
      return;
    }
    const copy = {
      ...item,
      id: null,
      localId: null,
      name: `${item.name || 'Sprzęt'} kopia`,
      serial: '',
      inventory_number: '',
      barcode: ''
    };
    openEquipmentEditor(copy);
  };

  const normalizePayload = (item) => ({
    name: item.name,
    category: item.category,
    brand: item.brand,
    model: item.model,
    serial: item.serial,
    inventory_number: item.inventory_number,
    barcode: item.barcode,
    status: item.status,
    location: item.location,
    purchase_date: item.purchase_date || null,
    notes: item.notes,
    description: item.description ?? '',
    condition: item.condition ?? 'Bardzo dobry',
    purchase_value: item.purchase_value ?? '',
    deposit: item.deposit ?? '',
    price_day: item.price_day ?? '',
    price_week: item.price_week ?? '',
    gallery: Array.isArray(item.gallery) ? item.gallery : [],
    attachments: Array.isArray(item.attachments) ? item.attachments : [],
    set_items: Array.isArray(item.set_items) ? item.set_items : [],
    service_notes: item.service_notes ?? '',
    history_notes: item.history_notes ?? ''
  });

  const updateSetComponentStatuses = async (previousItems = [], nextItems = [], parentItem = null) => {
    const previousKeys = new Set(previousItems.map(getSetItemKey).filter(Boolean).map(String));
    const nextKeys = new Set(nextItems.map(getSetItemKey).filter(Boolean).map(String));
    const toRelease = [...previousKeys].filter((key) => !nextKeys.has(key));
    const setLocation = String(parentItem?.location ?? '').trim();

    const findRowByKey = (key) => rows.find((row) => sameEquipmentKey(row, key));

    if (isSupabaseConfigured) {
      for (const key of nextKeys) {
        const row = findRowByKey(key);
        if (!row?.id) continue;
        const updatePayload = { status: EQUIPMENT_SET_COMPONENT_STATUS };
        if (setLocation) updatePayload.location = setLocation;
        const { error } = await updateEquipmentRecord(row.id, updatePayload);
        if (error) throw error;
      }
      for (const key of toRelease) {
        const row = findRowByKey(key);
        if (!row?.id) continue;
        const stillUsed = rows.some((candidate) => {
          if (!isEquipmentSet(candidate)) return false;
          if (parentItem && sameEquipmentKey(candidate, parentItem)) return false;
          return (candidate.set_items ?? []).some((setItem) => sameEquipmentKey(setItem, key));
        });
        if (stillUsed) continue;
        const { error } = await updateEquipmentRecord(row.id, { status: EQUIPMENT_AVAILABLE_STATUS, location: 'Magazyn' });
        if (error) throw error;
      }
      return;
    }

    setRows((current) => current.map((row) => {
      const key = String(getEquipmentKey(row) ?? '');
      if (nextKeys.has(key)) return { ...row, status: EQUIPMENT_SET_COMPONENT_STATUS, ...(setLocation ? { location: setLocation } : {}) };
      if (toRelease.includes(key)) return { ...row, status: EQUIPMENT_AVAILABLE_STATUS, location: 'Magazyn' };
      return row;
    }));
  };

  const handleSave = async (item) => {
    if (!item.name.trim()) return { error: new Error('Nazwa sprzętu jest wymagana.') };
    if (isEquipmentSetComponent(item)) return { error: new Error('Ten sprzęt jest składnikiem zestawu i nie może być edytowany bez usunięcia go z zestawu.') };

    const previousSetItems = editingEquipment?.set_items ?? [];
    const nextSetItems = item.category === EQUIPMENT_SET_CATEGORY ? item.set_items ?? [] : [];
    const payload = normalizePayload({ ...item, set_items: nextSetItems });

    try {
      if (isSupabaseConfigured) {
        const result = item.id ? await updateEquipmentRecord(item.id, payload) : await createEquipmentRecord(payload);
        if (result.error) return { error: result.error };
        await updateSetComponentStatuses(previousSetItems, nextSetItems, result.data ?? item);
        await loadEquipment();
      } else {
        const savedItem = item.localId
          ? item
          : { ...item, localId: crypto.randomUUID() };
        setRows((current) => item.localId
          ? current.map((row) => row.localId === item.localId ? savedItem : row)
          : [savedItem, ...current]);
        await updateSetComponentStatuses(previousSetItems, nextSetItems, savedItem);
      }
      setEditorOpen(false);
      return { error: null };
    } catch (error) {
      return { error };
    }
  };

  // Menu prawego kliku: szybkie akcje sprzętu (STANDARD_WYGLADU 6k).
  const isRentedOut = (item) => String(item?.status ?? '').toLocaleLowerCase('pl').startsWith('wypożycz');
  const canChangeStatusManually = (item) => Boolean(item?.id) && !isRentedOut(item) && !isEquipmentSetComponent(item);
  const setEquipmentStatus = async (item, status) => {
    if (!item?.id || status === item.status) return;
    const { error } = await updateEquipmentRecord(item.id, { status });
    if (error) { setNotice(humanizeError(error, 'equipment')); return; }
    await loadEquipment();
  };
  const showCurrentRental = async (item) => {
    const { data, error } = await fetchRentals();
    if (error) { setNotice(humanizeError(error, 'rental')); return; }
    const rental = (data ?? []).find((candidate) => candidate.status !== 'returned' && (candidate.rental_items ?? []).some((rentalItem) => String(rentalItem.equipment_id) === String(item.id) && (!rentalItem.status || rentalItem.status === 'issued')));
    if (!rental) { setNotice(`Nie znaleziono aktywnego wypożyczenia dla: ${item.name}.`); return; }
    onNavigate?.('rentals', { type: 'rentals', filter: 'all', rentalId: rental.id });
  };
  const equipmentRowActions = [
    { key: 'rent', label: 'Wypożycz', icon: ArrowRightFromLine, visible: (item) => Boolean(onNavigate && item.id) && normalizeStatusText(item.status) === normalizeStatusText(EQUIPMENT_AVAILABLE_STATUS), onClick: (item) => onNavigate('rentals', { type: 'rentals', action: 'create', equipmentId: item.id }) },
    { key: 'service', label: 'Przyjmij do serwisu', icon: Wrench, visible: (item) => Boolean(onNavigate && item.id) && !isEquipmentSet(item), onClick: (item) => onNavigate('service', { type: 'service', action: 'create', equipment: { id: item.id, name: item.name, brand: item.brand, model: item.model, serial: item.serial, barcode: item.barcode, inventory_number: item.inventory_number, category: item.category } }) },
    { key: 'where', label: 'Pokaż wypożyczenie', icon: MapPin, visible: (item) => Boolean(onNavigate && item.id) && isRentedOut(item), onClick: showCurrentRental },
    { key: 'status', label: 'Zmień stan', icon: Ban, visible: canChangeStatusManually, items: (item) => equipmentStatuses.filter((status) => !String(status).toLocaleLowerCase('pl').startsWith('wypożycz') && status !== EQUIPMENT_SET_COMPONENT_STATUS).map((status) => ({ key: `status:${status}`, label: status, active: status === item.status, onClick: () => setEquipmentStatus(item, status) })) }
  ];

  const handleDelete = async (item) => {
    if (isEquipmentSetComponent(item)) {
      setNotice('Nie można usunąć składnika zestawu. Najpierw usuń go z zestawu.');
      return;
    }
    setConfirmDialog({
      title: 'Usuń sprzęt',
      message: `Usunąć sprzęt: ${item.name}?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          if (isEquipmentSet(item)) await updateSetComponentStatuses(item.set_items ?? [], [], item);
        } catch {
          setNotice('Nie udało się zwolnić składników zestawu.');
          return;
        }
        if (item.id && isSupabaseConfigured) {
          const { error } = await deleteEquipmentRecord(item.id);
          if (error) {
            if (isForeignKeyError(error)) {
              setConfirmDialog({
                title: 'Nie można usunąć sprzętu',
                message: 'Sprzęt posiada historię wypożyczeń, serwisów lub innych dokumentów i nie może być usunięty.\n\nCzy zmienić status na „Wycofany"?',
                confirmLabel: 'Wycofaj sprzęt',
                cancelLabel: 'Anuluj',
                variant: 'danger',
                onConfirm: async () => {
                  setConfirmDialog(null);
                  const { error: retireError } = await updateEquipmentRecord(item.id, { status: 'Wycofany' });
                  if (retireError) { setNotice(humanizeError(retireError, 'equipment')); return; }
                  await loadEquipment();
                }
              });
            } else {
              setNotice(humanizeError(error, 'equipment'));
            }
            return;
          }
          await loadEquipment();
        } else {
          setRows((current) => current.filter((row) => row !== item));
        }
      }
    });
  };

  const handleBulkDelete = async (items) => {
    const locked = items.filter(isEquipmentSetComponent);
    const selected = items.filter((item) => !isEquipmentSetComponent(item) && (item?.id || item?.localId || item?.name || item?.serial));
    if (!selected.length) {
      if (locked.length) setNotice(`Nie można usunąć składników zestawu (${locked.length}). Najpierw usuń je z zestawu.`);
      return;
    }
    if (locked.length) setNotice(`Pominięto składniki zestawu, których nie można usunąć: ${locked.length}.`);
    setConfirmDialog({
      title: 'Usuń sprzęt',
      message: `Usunąć zaznaczone pozycje sprzętu: ${selected.length}?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        if (isSupabaseConfigured) {
          for (const item of selected) {
            if (isEquipmentSet(item)) {
              try { await updateSetComponentStatuses(item.set_items ?? [], [], item); } catch { setNotice('Nie udało się zwolnić składników zestawu.'); return; }
            }
          }
          const skipped = [];
          for (const item of selected) {
            if (!item.id) continue;
            const { error } = await deleteEquipmentRecord(item.id);
            if (error) {
              if (isForeignKeyError(error)) {
                skipped.push(item.name);
              } else {
                setNotice(humanizeError(error, 'equipment'));
                await loadEquipment();
                return;
              }
            }
          }
          if (skipped.length) setNotice(`Nie można usunąć pozycji z historią w systemie (pominięto): ${skipped.join(', ')}.`);
          await loadEquipment();
          return;
        }

        for (const item of selected) {
          if (isEquipmentSet(item)) {
            try { await updateSetComponentStatuses(item.set_items ?? [], [], item); } catch { setNotice('Nie udało się zwolnić składników zestawu.'); return; }
          }
        }
        setRows((current) => current.filter((row) => !selected.includes(row)));
      }
    });
  };


  const equipmentFilterOptions = useMemo(() => ({
    categories: [...new Set([...equipmentCategories, ...rows.map((item) => item.category).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'pl')),
    statuses: [...new Set([...equipmentStatuses, ...rows.map((item) => item.status).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'pl')),
    locations: [...new Set([...equipmentLocations, ...rows.map((item) => item.location).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'pl')),
    brands: [...new Set(rows.map((item) => item.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pl'))
  }), [rows, equipmentCategories, equipmentStatuses, equipmentLocations]);

  const baseRows = useMemo(() => rows
    .filter((item) => !isEquipmentSetComponent(item))
    .map((item) => ({ ...item, item_type: isEquipmentSet(item) ? 'Zestaw' : 'Sprzęt', set_items_count: Array.isArray(item.set_items) && item.set_items.length ? item.set_items.length : '' })), [rows]);

  const matchesView = (item, key) => {
    const entry = EQUIPMENT_VIEWS.find(([viewKey]) => viewKey === key);
    if (!entry) return true;
    if (key === 'sets') return item.item_type === 'Zestaw';
    return entry[2](normalizeStatusText(item.status));
  };

  const viewCounts = useMemo(() => Object.fromEntries(EQUIPMENT_VIEWS.map(([key]) => [key, baseRows.filter((item) => matchesView(item, key)).length])), [baseRows]);

  const displayRows = useMemo(() => baseRows
    .filter((item) => matchesView(item, view))
    .filter((item) => {
      if (dashboardStatusFilter === 'all') return true;
      const status = normalizeStatusText(item.status);
      const filter = normalizeStatusText(dashboardStatusFilter);
      return status === filter || status.includes(filter);
    })
    .filter((item) => {
      const query = String(filters.search ?? '').trim().toLocaleLowerCase('pl');
      if ((filters.category ?? 'all') !== 'all' && item.category !== filters.category) return false;
      if ((filters.location ?? 'all') !== 'all' && item.location !== filters.location) return false;
      if ((filters.brand ?? 'all') !== 'all' && item.brand !== filters.brand) return false;
      if (query) {
        const searchable = [item.name, item.category, item.brand, item.model, item.serial, item.inventory_number, item.barcode, item.status, item.location, item.item_type].filter(Boolean).join(' ').toLocaleLowerCase('pl');
        if (!searchable.includes(query)) return false;
      }
      return true;
    }), [baseRows, dashboardStatusFilter, filters, view]);

  const clearEquipmentFilters = () => setFilters({ search: '', category: 'all', status: 'all', location: 'all', brand: 'all', type: 'all' });

  const renderSetContents = (setRow) => {
    const components = Array.isArray(setRow.set_items) ? setRow.set_items : [];
    if (!components.length) return <div className="expanded-set-empty">Ten zestaw nie ma jeszcze przypisanych składników.</div>;
    const resolveComponent = (setItem) => rows.find((row) => sameEquipmentKey(row, setItem)) ?? setItem;
    return <div className="expanded-set-panel">
      <div className="expanded-set-header"><strong>Zawartość zestawu</strong><span>{components.length} pozycji</span></div>
      <table className="expanded-set-table">
        <thead><tr><th>Kategoria</th><th>Nazwa</th><th>Marka</th><th>Model</th><th>Numer seryjny</th><th>Kod / Nr inw.</th><th>Status</th><th>Lokalizacja</th></tr></thead>
        <tbody>{components.map((setItem, index) => {
          const item = resolveComponent(setItem);
          return <tr key={`${getSetItemKey(setItem)}-${index}`}><td>{item.category || '—'}</td><td><strong>{item.name || '—'}</strong></td><td>{item.brand || '—'}</td><td>{item.model || '—'}</td><td>{item.serial || '—'}</td><td>{item.barcode || item.inventory_number || '—'}</td><td><StatusPill value={item.status || EQUIPMENT_SET_COMPONENT_STATUS} /></td><td>{item.location || '—'}</td></tr>;
        })}</tbody>
      </table>
    </div>;
  };

  return (
    <div className="module-page">
      <section className="panel hero-panel">
        <div className="module-actions">
          <AppButton variant="primary" onClick={() => openEquipmentEditor(null)}><Plus size={18} />Nowy sprzęt</AppButton>
          <AppButton variant="secondary" onClick={openSetEditor}><Package size={18} />Nowy zestaw</AppButton>
          <ExportMenu onCsv={() => exportTableToCsv(EQUIPMENT_TABLE_KEY, EQUIPMENT_TABLE_COLUMNS, displayRows)} onPdf={() => exportTableToPdf('Sprzęt', EQUIPMENT_TABLE_KEY, EQUIPMENT_TABLE_COLUMNS, displayRows)} disabled={!displayRows.length} />
        </div>
        {notice && <div className="notice">{notice}</div>}
        {dashboardStatusFilter !== 'all' && <div className="notice">Filtr z Dashboardu: status {dashboardStatusFilter}. <button type="button" className="inline-notice-button" onClick={() => setDashboardStatusFilter('all')}>Pokaż wszystko</button></div>}
      </section>
      <section className="panel">
        <AppTabs className="record-tabs rentals-view-tabs module-view-tabs" aria-label="Widok magazynu">
          {EQUIPMENT_VIEWS.map(([key, label]) => <button key={key} type="button" aria-selected={view === key} className={view === key ? 'active' : ''} onClick={() => { setView(key); setDashboardStatusFilter('all'); }}>{label}<span className="tab-count">{viewCounts[key] ?? 0}</span></button>)}
        </AppTabs>
        <div className="client-filter-bar equipment-filter-bar"><FilterToggle active={view !== EQUIPMENT_VIEWS[0][0]} />
          <label>Szukaj<AppSearchInput value={filters.search ?? ''} onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} placeholder="Nazwa, marka, model, nr seryjny, kod" /></label>
          <PhoneViewSelect value={view} onChange={(key) => { setView(key); setDashboardStatusFilter('all'); }} items={EQUIPMENT_VIEWS.map(([key, label]) => ({ value: key, label, count: viewCounts[key] ?? 0 }))} />
          <label>Kategoria<AppSelect value={filters.category ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, category: event.target.value }))}><option value="all">Wszystkie</option>{equipmentFilterOptions.categories.map((item) => <option key={item} value={item}>{item}</option>)}</AppSelect></label>
          <label>Lokalizacja<AppSelect value={filters.location ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, location: event.target.value }))}><option value="all">Wszystkie</option>{equipmentFilterOptions.locations.map((item) => <option key={item} value={item}>{item}</option>)}</AppSelect></label>
          <label>Producent<AppSelect value={filters.brand ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, brand: event.target.value }))}><option value="all">Wszyscy</option>{equipmentFilterOptions.brands.map((item) => <option key={item} value={item}>{item}</option>)}</AppSelect></label>
          <AppButton variant="secondary" className="filter-clear-button" onClick={clearEquipmentFilters}>Wyczyść</AppButton>
        </div>
        <DataTable storageKey={EQUIPMENT_TABLE_KEY} loading={loading} columns={EQUIPMENT_TABLE_COLUMNS} rows={displayRows} onRowClick={(row) => openEquipmentEditor(row)} onOpen={openEquipmentEditor} onHistory={(item) => openEquipmentEditor(item, { force: true, tab: 'history' })} onDuplicate={duplicateEquipment} onDelete={handleDelete} onBulkDelete={handleBulkDelete} isRowLocked={isEquipmentSetComponent}
          customRowActions={equipmentRowActions}
          getRowMenuTitle={(item) => ({ title: item.name || 'Sprzęt', subtitle: [item.status, item.serial ? `nr ser. ${item.serial}` : '', item.location].filter(Boolean).join(' · ') })}
          getRowCopyFields={(item) => [{ key: 'name', label: 'Nazwę', value: item.name }, { key: 'serial', label: 'Nr seryjny', value: item.serial }, { key: 'inventory', label: 'Nr inwentarzowy', value: item.inventory_number }, { key: 'barcode', label: 'Kod kreskowy', value: item.barcode }]} isRowExpandable={isEquipmentSet} renderExpandedRow={renderSetContents} />
      </section>
      {editorOpen && <EquipmentEditor equipment={editingEquipment} equipmentRows={rows} categories={equipmentCategories} statuses={equipmentStatuses} locations={equipmentLocations} conditions={equipmentConditions} initialTab={editorInitialTab} onClose={() => setEditorOpen(false)} onSave={handleSave} onOpenRental={(rentalId) => { setEditorOpen(false); onNavigate?.('rentals', { type: 'rentals', filter: 'all', rentalId }); }} />}
      {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
    </div>
  );
}
