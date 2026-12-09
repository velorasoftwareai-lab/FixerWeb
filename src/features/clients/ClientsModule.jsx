import React, { useEffect, useMemo, useState } from 'react';
import { ExportMenu } from '../../shared/ExportMenu.jsx';
import { useRecordRoute } from '../../shared/useRecordRoute.js';
import { FilterToggle, PhoneViewSelect } from '../../shared/FilterToggle.jsx';
import { ArrowRightFromLine, Download, FileText, Plus, Wrench } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppSearchInput, AppTabs } from '../../design-system';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { createClientRecord, deleteClientRecord, fetchClients, updateClientRecord } from '../../services/clientsService';
import { ClientEditor } from './ClientEditor.jsx';
import { saveClientRecord } from './clientSave.js';
import { DEFAULT_CLIENT_TYPES } from './clientTypes.js';
import { DataTable } from '../../shared/DataTable.jsx';
import { ConfirmDialog } from '../../shared/dialogs.jsx';
import { exportTableToCsv, exportTableToPdf } from '../../shared/exportTable.js';
import { useStoredState } from '../../shared/storage.js';
import { humanizeError } from '../../shared/validation.js';

export const CLIENTS_TABLE_KEY = 'clients-table';
export const CLIENTS_TABLE_COLUMNS = [
  { key: 'name', mobile: 'title', label: 'Nazwa', align: 'left' },
  { key: 'type', label: 'Typ', align: 'left', width: 130 },
  { key: 'client_kind', mobile: 'badge', label: 'Rodzaj klienta', align: 'left', width: 150 },
  { key: 'phone', mobile: 'sub', label: 'Telefon', align: 'left', width: 135 },
  { key: 'email', label: 'Email', align: 'left' },
  { key: 'city', mobile: 'meta', label: 'Miasto', align: 'left', width: 120 },
  { key: 'nip', label: 'NIP', align: 'left', width: 110 }
];

export function ClientsModule({ isActive = false, dashboardIntent, onConsumeDashboardIntent, onNavigate }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [editorInitialTab, setEditorInitialTab] = useState('data');
  const [notice, setNotice] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [filters, setFilters] = useStoredState('fixer-clients-filters', { search: '', type: 'all', kind: 'all' });
  const [pendingOpenClientId, setPendingOpenClientId] = useState(null);

  const clientKinds = useMemo(() => {
    const values = [...DEFAULT_CLIENT_TYPES, ...rows.map((client) => client.client_kind).filter(Boolean)];
    return [...new Set(values)];
  }, [rows]);

  const filteredRows = useMemo(() => {
    const query = String(filters.search ?? '').trim().toLocaleLowerCase('pl');
    return rows.filter((client) => {
      const matchesType = filters.type === 'all' || client.type === filters.type;
      const matchesKind = filters.kind === 'all' || client.client_kind === filters.kind;
      const searchable = [client.name, client.contact_person, client.type, client.client_kind, client.phone, client.email, client.city, client.nip]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('pl');
      return matchesType && matchesKind && (!query || searchable.includes(query));
    });
  }, [rows, filters]);

  const clearClientFilters = () => {
    setFilters((current) => ({ search: '', type: current.type ?? 'all', kind: 'all' }));
  };

  const loadClients = async () => {
    setLoading(true);
    setNotice('');
    const { data, error } = await fetchClients();
    if (error) {
      setRows([]);
      setNotice(`Nie udało się pobrać klientów z bazy: ${error.message}`);
    } else {
      setRows(data);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (isActive) loadClients();
  }, [isActive]);

  useEffect(() => {
    if (dashboardIntent?.type !== 'clients') return;
    if (dashboardIntent.clientId) setPendingOpenClientId(dashboardIntent.clientId);
    if (dashboardIntent.action === 'create') openClientEditor(null, 'data');
    onConsumeDashboardIntent?.();
  }, [dashboardIntent, onConsumeDashboardIntent]);

  useEffect(() => {
    if (!pendingOpenClientId || !rows.length) return;
    const client = rows.find((row) => String(row.id ?? row.localId) === String(pendingOpenClientId));
    if (client) openClientEditor(client, 'data');
    setPendingOpenClientId(null);
  }, [pendingOpenClientId, rows]);

  useRecordRoute('klienci', editorOpen ? String(editingClient?.id ?? editingClient?.localId ?? 'nowe') : null, () => setEditorOpen(false), isActive);

  const openClientEditor = (client = null, tab = 'data') => {
    setEditingClient(client);
    setEditorInitialTab(tab);
    setEditorOpen(true);
  };

  const duplicateClient = (client) => {
    const copy = {
      ...client,
      id: null,
      localId: null,
      name: `${client.name || 'Klient'} kopia`
    };
    openClientEditor(copy, 'data');
  };

  const handleSave = async (client) => {
    const result = await saveClientRecord(client);
    if (result.error) return { error: result.error };
    await loadClients();
    setEditorOpen(false);
    return { error: null };
  };

  const handleDelete = async (client) => {
    setConfirmDialog({
      title: 'Usuń klienta',
      message: `Usunąć klienta: ${client.name}?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        if (!client.id || !isSupabaseConfigured) {
          setNotice('Brak konfiguracji bazy danych Supabase. Nie można usunąć klienta.');
          return;
        }
        const { error } = await deleteClientRecord(client.id);
        if (error) { setNotice(humanizeError(error, 'client')); return; }
        await loadClients();
      }
    });
  };

  const handleBulkDelete = async (clients) => {
    const selected = clients.filter((client) => client?.id);
    if (!selected.length) {
      setNotice('Zaznaczone pozycje nie mają identyfikatorów w bazie.');
      return;
    }
    setConfirmDialog({
      title: 'Usuń klientów',
      message: `Usunąć zaznaczone pozycje: ${selected.length}?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: async () => {
        setConfirmDialog(null);
        if (!isSupabaseConfigured) {
          setNotice('Brak konfiguracji bazy danych Supabase. Nie można usunąć klientów.');
          return;
        }
        for (const client of selected) {
          const { error } = await deleteClientRecord(client.id);
          if (error) {
            setNotice(`Nie udało się usunąć klienta ${client.name}: ${humanizeError(error, 'client')}`);
            return;
          }
        }
        await loadClients();
      }
    });
  };


  return (
    <div className="module-page">
      <section className="panel hero-panel">
        <div className="module-actions">
          <AppButton variant="primary" className="module-action-button" onClick={() => openClientEditor(null, 'data')}><Plus size={18} />Nowy klient</AppButton>
          <ExportMenu onCsv={() => exportTableToCsv(CLIENTS_TABLE_KEY, CLIENTS_TABLE_COLUMNS, filteredRows)} onPdf={() => exportTableToPdf('Baza klientów', CLIENTS_TABLE_KEY, CLIENTS_TABLE_COLUMNS, filteredRows)} disabled={!filteredRows.length} />
        </div>
        {notice && <div className="notice">{notice}</div>}
      </section>
      <section className="panel clients-list-panel">
        <AppTabs className="record-tabs rentals-view-tabs module-view-tabs" aria-label="Widok klientów">
          {[['all', 'Wszyscy'], ['Firma', 'Firmy'], ['Osoba prywatna', 'Osoby prywatne']].map(([key, label]) => {
            const count = key === 'all' ? rows.length : rows.filter((client) => client.type === key).length;
            const active = (filters.type ?? 'all') === key;
            return <button key={key} type="button" aria-selected={active} className={active ? 'active' : ''} onClick={() => setFilters((current) => ({ ...current, type: key }))}>{label}<span className="tab-count">{count}</span></button>;
          })}
        </AppTabs>
        <div className="client-filter-bar"><FilterToggle active={(filters.type ?? 'all') !== 'all'} />
          <label>
            Szukaj
            <AppSearchInput value={filters.search ?? ''} onChange={(event) => setFilters((current) => ({ ...current, search: event.target.value }))} placeholder="Nazwa, miasto, telefon, email, NIP" />
          </label>
          <PhoneViewSelect label="Rodzaj" value={filters.type ?? 'all'} onChange={(key) => setFilters((current) => ({ ...current, type: key }))} items={[['all', 'Wszyscy'], ['Firma', 'Firmy'], ['Osoba prywatna', 'Osoby prywatne']].map(([key, label]) => ({ value: key, label, count: key === 'all' ? rows.length : rows.filter((client) => client.type === key).length }))} />
          <label>
            Rodzaj klienta
            <AppSelect value={filters.kind ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, kind: event.target.value }))}>
              <option value="all">Wszystkie rodzaje</option>
              {clientKinds.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
            </AppSelect>
          </label>
          <AppButton variant="secondary" className="filter-clear-button" onClick={clearClientFilters}>Wyczyść</AppButton>
          {rows.length > 0 && filteredRows.length < rows.length && <span className="filter-count">{filteredRows.length} z {rows.length}</span>}
        </div>
        <DataTable storageKey={CLIENTS_TABLE_KEY} loading={loading} columns={CLIENTS_TABLE_COLUMNS} rows={filteredRows} onRowClick={(client) => openClientEditor(client, 'data')} onOpen={(client) => openClientEditor(client, 'data')} onHistory={(client) => openClientEditor(client, 'history')} onDuplicate={duplicateClient} onDelete={handleDelete} onBulkDelete={handleBulkDelete}
          openLabel="Otwórz kartotekę"
          getRowMenuTitle={(client) => ({ title: client.name || 'Klient', subtitle: [client.client_kind, client.city].filter(Boolean).join(' · ') })}
          getRowCopyFields={(client) => [
            { key: 'phone', label: 'Telefon', value: client.phone },
            { key: 'email', label: 'E-mail', value: client.email },
            { key: 'nip', label: 'NIP', value: client.nip },
            { key: 'address', label: 'Adres', value: [client.street, [client.postal_code, client.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') },
            { key: 'name', label: 'Nazwę', value: client.name }
          ]}
          customRowActions={onNavigate ? [
            { key: 'newRental', label: 'Nowe wypożyczenie', icon: ArrowRightFromLine, visible: (client) => Boolean(client.id), onClick: (client) => onNavigate('rentals', { type: 'rentals', action: 'create', clientId: client.id }) },
            { key: 'newService', label: 'Nowe zlecenie serwisowe', icon: Wrench, visible: (client) => Boolean(client.id), onClick: (client) => onNavigate('service', { type: 'service', action: 'create', clientId: client.id }) }
          ] : []} />
      </section>
      {editorOpen && <ClientEditor client={editingClient} initialTab={editorInitialTab} onClose={() => setEditorOpen(false)} onSave={handleSave} onNavigate={(moduleId, intent) => { setEditorOpen(false); onNavigate?.(moduleId, intent); }} />}
      {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
    </div>
  );
}
