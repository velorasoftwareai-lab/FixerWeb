import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExportMenu } from '../../shared/ExportMenu.jsx';
import { useRecordRoute } from '../../shared/useRecordRoute.js';
import { FilterToggle, PhoneViewSelect } from '../../shared/FilterToggle.jsx';
import { Camera, CheckCircle2, Download, FileText, MessageSquarePlus, Plus, RefreshCw, RotateCcw, UserRound } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTabs, AppSearchInput } from '../../design-system';
import { fetchClients } from '../../services/clientsService';
import { fetchEquipment } from '../../services/equipmentService';
import { createServiceOrderRecord, deleteServiceOrderRecord, fetchServiceOrders, SERVICE_PRIORITIES, SERVICE_STATUSES, updateServiceOrderRecord } from '../../services/serviceOrdersService';
import { DEFAULT_SERVICE_DEVICE_CATEGORIES, DEFAULT_SERVICE_EXTERNAL_SERVICES, DEFAULT_SERVICE_INTAKE_CONDITIONS, DEFAULT_SERVICE_PROGRESS_TEMPLATES, fetchServiceDictionary, SERVICE_DICTIONARY_TYPES } from '../../services/serviceDictionariesService';
import { SERVICE_PRINT_KIND_BY_TYPE } from '../../documents/printDocument.js';
import { formatDashboardDate } from '../dashboard/dashboardHelpers.js';
import { PrintDocumentModal } from '../rentals/RentalDocumentModals.jsx';
import { getLocalIsoDate } from '../rentals/rentalHelpers.jsx';
import { ServiceOrderCloseModal } from './ServiceOrderCloseModal.jsx';
import { ServiceOrderEditor } from './ServiceOrderEditor.jsx';
import { ServiceStatusCell } from './ServiceStatusCell.jsx';
import { formatServiceMoney, generateServiceNumber } from './serviceHelpers.js';
import { DataTable } from '../../shared/DataTable.jsx';
import { ConfirmDialog, MISSING_ITEM_MESSAGE, SelectStatusDialog, showMessage } from '../../shared/dialogs.jsx';
import { exportTableToCsv, exportTableToPdf } from '../../shared/exportTable.js';
import { StatusPill } from '../../shared/statusColors.jsx';
import { useStoredState } from '../../shared/storage.js';
import { humanizeError } from '../../shared/validation.js';
import { CLOSED_SERVICE_STATUSES, getServiceOverdueDays, isClosedServiceOrder } from './serviceStatus.js';

export const SERVICE_TABLE_KEY = 'service-orders-table-v3';

const SERVICE_VIEWS = [['active', 'W realizacji'], ['overdue', 'Po terminie'], ['ready', 'Do wydania'], ['closed', 'Zakończone'], ['all', 'Wszystkie']];

export function ServiceModule({ isActive = false, dashboardIntent, onConsumeDashboardIntent, currentUserName = '', onNavigate }) {
  const [rows, setRows] = useState([]);
  const [clients, setClients] = useState([]);
  const [equipmentRows, setEquipmentRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [selectStatusDialog, setSelectStatusDialog] = useState(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);
  const [editorTab, setEditorTab] = useState('basic');
  const [filters, setFilters] = useStoredState('fixer-service-filters', { search: '', status: 'all', priority: 'all', category: 'all' });
  const [view, setView] = useStoredState('fixer-service-view', 'active');
  const [pendingOpenServiceId, setPendingOpenServiceId] = useState(null);
  const [serviceStatuses, setServiceStatuses] = useState(SERVICE_STATUSES);
  const [servicePriorities, setServicePriorities] = useState(SERVICE_PRIORITIES);
  const [serviceDeviceCategories, setServiceDeviceCategories] = useState(DEFAULT_SERVICE_DEVICE_CATEGORIES);
  const [serviceIntakeConditions, setServiceIntakeConditions] = useState(DEFAULT_SERVICE_INTAKE_CONDITIONS);
  const [serviceExternalServices, setServiceExternalServices] = useState(DEFAULT_SERVICE_EXTERNAL_SERVICES);
  const [serviceProgressTemplates, setServiceProgressTemplates] = useState(DEFAULT_SERVICE_PROGRESS_TEMPLATES);
  const [serviceDocumentPreview, setServiceDocumentPreview] = useState(null);
  const [closingServiceOrder, setClosingServiceOrder] = useState(null);
  const [closeModalNotice, setCloseModalNotice] = useState('');

  const showTransientNotice = (message) => {
    setNotice(message);
    window.setTimeout(() => setNotice((current) => (current === message ? '' : current)), 4000);
  };

  const loadServiceData = async () => {
    setLoading(true);
    const [ordersResult, clientsResult, equipmentResult, statusesResult, prioritiesResult, categoriesResult, conditionsResult, externalServicesResult, progressTemplatesResult] = await Promise.all([
      fetchServiceOrders(),
      fetchClients(),
      fetchEquipment(),
      fetchServiceDictionary(SERVICE_DICTIONARY_TYPES.status),
      fetchServiceDictionary(SERVICE_DICTIONARY_TYPES.priority),
      fetchServiceDictionary(SERVICE_DICTIONARY_TYPES.customerDeviceCategory),
      fetchServiceDictionary(SERVICE_DICTIONARY_TYPES.intakeCondition),
      fetchServiceDictionary(SERVICE_DICTIONARY_TYPES.externalService),
      fetchServiceDictionary(SERVICE_DICTIONARY_TYPES.progressTemplate)
    ]);
    setRows(ordersResult.data ?? []);
    setClients(clientsResult.data ?? []);
    setEquipmentRows(equipmentResult.data ?? []);
    setServiceStatuses((statusesResult.data?.length ? statusesResult.data.map((item) => item.name) : SERVICE_STATUSES));
    setServicePriorities((prioritiesResult.data?.length ? prioritiesResult.data.map((item) => item.name) : SERVICE_PRIORITIES));
    setServiceDeviceCategories((categoriesResult.data?.length ? categoriesResult.data.map((item) => item.name) : DEFAULT_SERVICE_DEVICE_CATEGORIES));
    setServiceIntakeConditions((conditionsResult.data?.length ? conditionsResult.data.map((item) => item.name) : DEFAULT_SERVICE_INTAKE_CONDITIONS));
    setServiceExternalServices((externalServicesResult.data?.length ? externalServicesResult.data.map((item) => item.name) : DEFAULT_SERVICE_EXTERNAL_SERVICES));
    setServiceProgressTemplates((progressTemplatesResult.data?.length ? progressTemplatesResult.data.map((item) => item.name) : DEFAULT_SERVICE_PROGRESS_TEMPLATES));
    if (ordersResult.error) setNotice(`Nie udało się pobrać zleceń serwisowych z Supabase: ${ordersResult.error.message}. Sprawdź migrację 005_service_orders_schema.sql.`);
    else if (statusesResult.error || prioritiesResult.error || categoriesResult.error || conditionsResult.error || externalServicesResult.error || progressTemplatesResult.error) setNotice('Nie udało się pobrać ustawień Serwisu z Supabase. Uruchom migracje słowników Serwisu.');
    else setNotice('');
    setLoading(false);
  };

  useEffect(() => {
    if (isActive) loadServiceData();
  }, [isActive]);

  useEffect(() => {
    if (dashboardIntent?.type !== 'service') return;
    if (dashboardIntent.serviceOrderId) { setView('all'); setPendingOpenServiceId(dashboardIntent.action === 'release' ? `release:${dashboardIntent.serviceOrderId}` : dashboardIntent.serviceOrderId); }
    if (dashboardIntent.filter === 'overdue') setView('overdue');
    if (dashboardIntent.action === 'create') createNewOrder(dashboardIntent.clientId, dashboardIntent.equipment ?? null);
    onConsumeDashboardIntent?.();
  }, [dashboardIntent, onConsumeDashboardIntent]);

  useRecordRoute('serwis', editorOpen ? String(editingOrder?.id ?? editingOrder?.localId ?? 'nowe') : null, () => setEditorOpen(false), isActive);

  // Otwarcie zlecenia (z pulpitu, powiadomienia, czatu). Gdy go nie ma: raz odśwież, potem komunikat.
  const pendingServiceReloadRef = useRef(null);
  useEffect(() => {
    if (!pendingOpenServiceId || loading) return;
    const wantsRelease = String(pendingOpenServiceId).startsWith('release:');
    const orderId = wantsRelease ? String(pendingOpenServiceId).slice(8) : pendingOpenServiceId;
    const order = rows.find((row) => String(row.id) === String(orderId));
    if (!order) {
      if (pendingServiceReloadRef.current !== pendingOpenServiceId) {
        pendingServiceReloadRef.current = pendingOpenServiceId;
        loadServiceData();
        return;
      }
      pendingServiceReloadRef.current = null;
      setPendingOpenServiceId(null);
      showMessage(MISSING_ITEM_MESSAGE);
      return;
    }
    pendingServiceReloadRef.current = null;
    if (wantsRelease && !isClosedServiceOrder(order)) openCloseServiceOrderModal(order);
    else openServiceEditor(order);
    setPendingOpenServiceId(null);
  }, [pendingOpenServiceId, rows, loading]);

  const todayIso = getLocalIsoDate();
  const resolveClient = (order) => order.clients ?? clients.find((client) => client.id === order.client_id) ?? null;
  const resolveEquipment = (order) => order.equipment ?? equipmentRows.find((item) => item.id === order.equipment_id) ?? null;

  const tableRows = useMemo(() => rows.map((order) => {
    const client = resolveClient(order);
    const equipment = resolveEquipment(order);
    const brandModel = [order.customer_device_brand || equipment?.brand, order.customer_device_model || equipment?.model].filter(Boolean).join(' ');
    return {
      ...order,
      number: order.service_number,
      client_name: client?.name ?? '—',
      equipment_name: order.customer_device_name || equipment?.name || '—',
      brand_display: order.customer_device_brand || equipment?.brand || '—',
      model_display: order.customer_device_model || equipment?.model || '—',
      category_display: order.customer_device_category || equipment?.category || '—',
      accepted_date_display: formatDashboardDate(order.accepted_date),
      planned_date_display: formatDashboardDate(order.planned_date),
      completed_date_display: formatDashboardDate(order.completed_date),
      total_cost_display: formatServiceMoney(order.total_cost),
      device_summary: [brandModel, order.customer_device_category || equipment?.category].filter(Boolean).join(' · '),
      _overdueDays: getServiceOverdueDays(order, todayIso)
    };
  }), [rows, clients, equipmentRows, todayIso]);

  const viewCounts = useMemo(() => ({
    active: tableRows.filter((order) => !isClosedServiceOrder(order)).length,
    overdue: tableRows.filter((order) => order._overdueDays > 0).length,
    ready: tableRows.filter((order) => order.status === 'Gotowe do odbioru').length,
    closed: tableRows.filter(isClosedServiceOrder).length,
    all: tableRows.length
  }), [tableRows]);

  const filteredRows = useMemo(() => {
    const query = String(filters.search ?? '').trim().toLocaleLowerCase('pl');
    return tableRows.filter((order) => {
      if (view === 'active' && isClosedServiceOrder(order)) return false;
      if (view === 'overdue' && !(order._overdueDays > 0)) return false;
      if (view === 'ready' && order.status !== 'Gotowe do odbioru') return false;
      if (view === 'closed' && !isClosedServiceOrder(order)) return false;
      const matchesStatus = filters.status === 'all' || order.status === filters.status;
      const matchesPriority = filters.priority === 'all' || order.priority === filters.priority;
      const matchesCategory = filters.category === 'all' || order.category_display === filters.category || order.customer_device_category === filters.category;
      const searchable = [order.service_number, order.client_name, order.equipment_name, order.device_summary, order.category_display, order.customer_device_serial, order.customer_device_code, order.external_service, order.external_rma_number, order.status, order.priority, order.fault_description, order.diagnosis]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('pl');
      return matchesStatus && matchesPriority && matchesCategory && (!query || searchable.includes(query));
    });
  }, [tableRows, filters, view]);

  const serviceCategoryOptions = useMemo(() => [...new Set([...serviceDeviceCategories, ...tableRows.map((order) => order.category_display).filter((item) => item && item !== '—')])].sort((a, b) => a.localeCompare(b, 'pl')), [serviceDeviceCategories, tableRows]);

  const openServiceEditor = (order = null, tab = 'basic') => {
    setEditorTab(tab);
    setEditingOrder(order);
    setEditorOpen(true);
  };

  const createNewOrder = (clientId = '', equipment = null) => {
    openServiceEditor({
      ...(clientId ? { client_id: clientId } : {}),
      ...(equipment?.id ? {
        equipment_id: equipment.id,
        customer_device_name: equipment.name || '',
        customer_device_brand: equipment.brand || '',
        customer_device_model: equipment.model || '',
        customer_device_serial: equipment.serial || '',
        customer_device_code: equipment.barcode || equipment.inventory_number || '',
        customer_device_category: equipment.category || ''
      } : {}),
      service_number: generateServiceNumber(rows),
      claim_type: 'Pogwarancyjna',
      status: serviceStatuses[0] ?? 'Przyjęte',
      priority: servicePriorities.includes('Normalny') ? 'Normalny' : (servicePriorities[0] ?? 'Normalny'),
      accepted_date: getLocalIsoDate(),
      planned_date: '',
      completed_date: '',
      fault_description: '',
      diagnosis: '',
      work_performed: '',
      parts_materials: '',
      labor_cost: '',
      parts_cost: '',
      other_cost: '',
      total_cost: '',
      estimate_items: [],
      estimate_status: 'Roboczy',
      internal_notes: '',
      attachments: [],
      notes: ''
    });
  };

  const saveServiceOrder = async (order) => {
    const result = order.id || order.localId
      ? await updateServiceOrderRecord(order.id ?? order.localId, order)
      : await createServiceOrderRecord(order);
    if (result.error) {
      return { error: result.error };
    }
    setEditorOpen(false);
    await loadServiceData();
    return { error: null };
  };

  const deleteServiceOrder = (order) => {
    if (order.status === 'Wydane') {
      setNotice('Nie można usunąć zlecenia wydanego. Znajdziesz je w zakładce Zakończone.');
      return;
    }
    setConfirmDialog({
      title: 'Usuń zlecenie serwisowe',
      message: `Usunąć zlecenie ${order.service_number}? Operacja jest nieodwracalna.`,
      confirmLabel: 'Usuń zlecenie',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        const { error } = await deleteServiceOrderRecord(order.id ?? order.localId, order);
        if (error) { setNotice(humanizeError(error, 'service')); return; }
        await loadServiceData();
      }
    });
  };

  const changeServiceStatus = (order) => {
    setSelectStatusDialog({ order });
  };

  const handleRestoreServiceOrder = (order) => {
    setConfirmDialog({
      title: 'Przywróć zlecenie',
      message: `Przywrócić zlecenie ${order.service_number} jako aktywne?`,
      confirmLabel: 'Przywróć',
      cancelLabel: 'Anuluj',
      onConfirm: async () => {
        setConfirmDialog(null);
        const restoredStatus = serviceStatuses.find((s) => !CLOSED_SERVICE_STATUSES.includes(s)) ?? 'Przyjęte';
        const result = await saveServiceOrder({ ...order, status: restoredStatus, completed_date: null });
        if (result?.error) setNotice(humanizeError(result.error, 'service'));
      }
    });
  };

  const handleDeleteCompletedServiceOrder = (order) => {
    if (order.status !== 'Wydane') return;
    setConfirmDialog({
      title: 'Usuń zlecenie z historii',
      message: `Usunąć wydane zlecenie ${order.service_number}? Operacja jest nieodwracalna.`,
      confirmLabel: 'Usuń zlecenie',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        const { error } = await deleteServiceOrderRecord(order.id ?? order.localId, order);
        if (error) { setNotice(humanizeError(error, 'service')); return; }
        await loadServiceData();
      }
    });
  };

  const openServiceDocumentPreview = (order, type) => {
    setServiceDocumentPreview({ kindId: SERVICE_PRINT_KIND_BY_TYPE[type] ?? 'serviceIntake', record: order, client: resolveClient(order) });
  };

  const clearFilters = () => {
    setFilters({ search: '', status: 'all', priority: 'all', category: 'all' });
  };

  const openCloseServiceOrderModal = (order) => {
    setCloseModalNotice('');
    setClosingServiceOrder(order);
  };

  const executeCloseServiceOrder = async (order, { workPerformed, notes, withPrint }) => {
    const updatedOrder = {
      ...order,
      status: 'Wydane',
      completed_date: order.completed_date || getLocalIsoDate(),
      work_performed: workPerformed,
      notes: notes || order.notes || ''
    };
    const result = await saveServiceOrder(updatedOrder);
    if (result?.error) {
      setCloseModalNotice(humanizeError(result.error, 'service'));
      return;
    }
    setClosingServiceOrder(null);
    setCloseModalNotice('');
    if (withPrint) openServiceDocumentPreview(updatedOrder, 'release');
  };

  const setServiceOrderStatus = async (order, newStatus) => {
    if (newStatus === order.status) return;
    if (newStatus === 'Wydane') {
      openCloseServiceOrderModal(order);
      return;
    }
    const result = await saveServiceOrder({ ...order, status: newStatus, completed_date: order.completed_date ?? null });
    if (result?.error) setNotice(humanizeError(result.error, 'service'));
  };

  const serviceColumns = [
    { key: 'service_number', mobile: 'meta', label: 'Numer', width: 140 },
    { key: 'client_name', mobile: 'title', label: 'Klient' },
    { key: 'equipment_name', mobile: 'sub', label: 'Urządzenie', renderCell: (row) => <span className="service-device-cell"><strong>{row.equipment_name}</strong>{row.device_summary && <small>{row.device_summary}</small>}</span> },
    { key: 'status', mobile: 'badge', label: 'Status', width: 165, renderCell: (row) => <ServiceStatusCell value={row.status} statuses={serviceStatuses} onStatusChange={(newStatus) => setServiceOrderStatus(row, newStatus)} /> },
    { key: 'priority', label: 'Priorytet', width: 96, renderCell: (row) => <StatusPill value={row.priority} /> },
    { key: 'accepted_date_display', label: 'Przyjęcie', width: 100 },
    { key: 'planned_date_display', mobile: 'meta', mobileValue: (row) => row._overdueDays > 0 ? `${row._overdueDays} ${row._overdueDays === 1 ? 'dzień' : 'dni'} po terminie` : (row.planned_date_display ? `termin ${row.planned_date_display}` : ''), label: 'Termin', width: 124, renderCell: (row) => row._overdueDays > 0 ? <span className="rental-overdue-date">{row.planned_date_display}<small>{row._overdueDays} {row._overdueDays === 1 ? 'dzień' : 'dni'} po terminie</small></span> : (row.status === 'Wydane' ? row.completed_date_display : row.planned_date_display) },
    { key: 'total_cost_display', label: 'Suma', width: 104, align: 'right' }
  ];

  return <div className="module-page service-module-page">
    <section className="panel hero-panel service-hero-panel">
      <div className="module-actions">
        <AppButton variant="primary" className="module-action-button" onClick={() => createNewOrder()}><Plus size={18} />Nowe zlecenie</AppButton>
        <ExportMenu onCsv={() => exportTableToCsv(SERVICE_TABLE_KEY, serviceColumns, filteredRows)} onPdf={() => exportTableToPdf('Zlecenia serwisowe', SERVICE_TABLE_KEY, serviceColumns, filteredRows)} disabled={!filteredRows.length} />
      </div>
      {notice && <div className="notice">{notice}</div>}
    </section>
    <section className="panel service-list-panel rentals-records-section">
      <AppTabs className="record-tabs rentals-view-tabs module-view-tabs" aria-label="Widok zleceń serwisowych">
        {SERVICE_VIEWS.map(([key, label]) => <button key={key} type="button" aria-selected={view === key} className={`${view === key ? 'active' : ''}${key === 'overdue' && viewCounts.overdue ? ' has-alert' : ''}`.trim()} onClick={() => setView(key)}>{label}<span className="tab-count">{viewCounts[key]}</span></button>)}
      </AppTabs>
      <div className="client-filter-bar service-filter-bar"><FilterToggle active={view !== SERVICE_VIEWS[0][0]} />
        <label>Szukaj<AppSearchInput value={filters.search ?? ''} onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} placeholder="Numer, klient, urządzenie, nr seryjny, opis" /></label>
        <PhoneViewSelect value={view} onChange={setView} items={SERVICE_VIEWS.map(([key, label]) => ({ value: key, label, count: viewCounts[key] }))} />
        <label>Status<AppSelect value={filters.status ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}><option value="all">Wszystkie</option>{serviceStatuses.map((status) => <option key={status} value={status}>{status}</option>)}</AppSelect></label>
        <label>Priorytet<AppSelect value={filters.priority ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, priority: event.target.value }))}><option value="all">Wszystkie</option>{servicePriorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}</AppSelect></label>
        <label>Kategoria<AppSelect value={filters.category ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, category: event.target.value }))}><option value="all">Wszystkie</option>{serviceCategoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}</AppSelect></label>
        <AppButton variant="secondary" className="filter-clear-button" onClick={clearFilters}>Wyczyść</AppButton>
      </div>
      <DataTable
        storageKey={SERVICE_TABLE_KEY}
        loading={loading}
        columns={serviceColumns}
        rows={filteredRows}
        onRowClick={(row) => openServiceEditor(row)}
        onOpen={openServiceEditor}
        onDelete={(row) => (row.status === 'Wydane' ? handleDeleteCompletedServiceOrder(row) : deleteServiceOrder(row))}
        openLabel="Otwórz"
        editLabel="Otwórz zlecenie"
        deleteLabel="Usuń zlecenie"
        getRowMenuTitle={(row) => ({ title: row.service_number || 'Zlecenie serwisowe', subtitle: [row.status, row.equipment_name, row.client_name].filter((value) => value && value !== '—').join(' · ') })}
        getRowCopyFields={(row) => [{ key: 'number', label: 'Numer', value: row.service_number }, { key: 'client', label: 'Nazwę klienta', value: row.client_name !== '—' ? row.client_name : '' }, { key: 'serial', label: 'Nr seryjny', value: row.customer_device_serial }]}
        customRowActions={[
          { key: 'status', label: 'Zmień status', icon: RefreshCw, visible: (row) => !isClosedServiceOrder(row), items: (row) => serviceStatuses.map((status) => ({ key: `status:${status}`, label: status, active: status === row.status, onClick: () => setServiceOrderStatus(row, status) })) },
          { key: 'progress', label: 'Dodaj wpis postępu', icon: MessageSquarePlus, visible: (row) => !isClosedServiceOrder(row), onClick: (row) => openServiceEditor(row, 'progress') },
          { key: 'close', label: 'Wydaj klientowi', icon: CheckCircle2, visible: (row) => !isClosedServiceOrder(row), onClick: (row) => openCloseServiceOrderModal(row) },
          { key: 'restore', label: 'Przywróć jako aktywne', icon: RotateCcw, visible: isClosedServiceOrder, onClick: handleRestoreServiceOrder },
          { key: 'client', label: 'Pokaż klienta', icon: UserRound, separator: true, visible: (row) => Boolean(onNavigate && row.client_id), onClick: (row) => onNavigate('clients', { type: 'clients', clientId: row.client_id }) },
          { key: 'equipment', label: 'Pokaż sprzęt', icon: Camera, visible: (row) => Boolean(onNavigate && row.equipment_id), onClick: (row) => onNavigate('equipment', { type: 'equipment', equipmentId: row.equipment_id }) },
          { key: 'acceptance', group: 'print', label: 'Przyjęcie do serwisu', icon: FileText, onClick: (order) => openServiceDocumentPreview(order, 'acceptance') },
          { key: 'release', group: 'print', label: 'Wydanie z serwisu', icon: FileText, onClick: (order) => openServiceDocumentPreview(order, 'release') },
          { key: 'estimate', group: 'print', label: 'Kosztorys', icon: FileText, onClick: (order) => openServiceDocumentPreview(order, 'estimate') }
        ]}
      />
    </section>
    {editorOpen && <ServiceOrderEditor key={`${editingOrder?.id ?? 'new'}:${editorTab}`} initialTab={editorTab} order={editingOrder} clients={clients} equipmentRows={equipmentRows} existingRows={rows} serviceStatuses={serviceStatuses} servicePriorities={servicePriorities} serviceDeviceCategories={serviceDeviceCategories} serviceIntakeConditions={serviceIntakeConditions} serviceExternalServices={serviceExternalServices} serviceProgressTemplates={serviceProgressTemplates} currentUserName={currentUserName} onClose={() => setEditorOpen(false)} onSave={saveServiceOrder} onDocument={(record, type) => openServiceDocumentPreview(record, type)} onRelease={(record) => { setEditorOpen(false); openCloseServiceOrderModal(record); }} />}
    {confirmDialog && <ConfirmDialog
      title={confirmDialog.title}
      message={confirmDialog.message}
      confirmLabel={confirmDialog.confirmLabel}
      cancelLabel={confirmDialog.cancelLabel}
      variant={confirmDialog.variant}
      onConfirm={confirmDialog.onConfirm}
      onCancel={() => setConfirmDialog(null)}
    />}
    {selectStatusDialog && <SelectStatusDialog
      order={selectStatusDialog.order}
      statuses={serviceStatuses}
      onConfirm={async (newStatus) => {
        const order = selectStatusDialog.order;
        setSelectStatusDialog(null);
        if (newStatus === 'Wydane') {
          openCloseServiceOrderModal(order);
          return;
        }
        const result = await saveServiceOrder({
          ...order,
          status: newStatus,
          completed_date: order.completed_date ?? null
        });
        if (result?.error) setNotice(humanizeError(result.error, 'service'));
      }}
      onCancel={() => setSelectStatusDialog(null)}
    />}
    {closingServiceOrder && <ServiceOrderCloseModal
      order={closingServiceOrder}
      notice={closeModalNotice}
      onClose={() => { setClosingServiceOrder(null); setCloseModalNotice(''); }}
      onConfirm={(payload) => executeCloseServiceOrder(closingServiceOrder, payload)}
    />}
    {serviceDocumentPreview && <PrintDocumentModal kindId={serviceDocumentPreview.kindId} record={serviceDocumentPreview.record} client={serviceDocumentPreview.client} onClose={() => setServiceDocumentPreview(null)} />}
  </div>;
}
