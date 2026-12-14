import React, { useEffect, useState } from 'react';
import { useSaveLock } from '../../shared/useSaveLock.js';
import { Mail, MapPin, Pencil, Phone, Plus, Save, UserRound, Wrench } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTabs, AppTextarea, FormField, AppNotice } from '../../design-system';
import { fetchClientTypes } from '../../services/clientTypesService';
import { fetchRentals } from '../../services/rentalsService';
import { fetchServiceOrders } from '../../services/serviceOrdersService';
import { DEFAULT_CLIENT_TYPES, getClientTypes } from './clientTypes.js';
import { formatDashboardDate } from '../dashboard/dashboardHelpers.js';
import { formatRentalStatus } from '../rentals/rentalHelpers.jsx';
import { DataTable } from '../../shared/DataTable.jsx';
import { StatusPill as DsStatusPill } from '../../shared/statusColors.jsx';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';
import { humanizeError, validateClientForm } from '../../shared/validation.js';

export function ClientEditor({ client, initialTab = 'data', onClose, onSave, onNavigate }) {
  const { saving, runLocked } = useSaveLock();
  const [activeTab, setActiveTab] = useState(() => (client?.id && (!initialTab || initialTab === 'data') ? 'overview' : (initialTab === 'notes' ? 'data' : initialTab)));
  const [clientTypes, setClientTypes] = useState(DEFAULT_CLIENT_TYPES);
  const [clientHistoryRows, setClientHistoryRows] = useState([]);
  const [clientHistoryLoading, setClientHistoryLoading] = useState(false);
  const [clientHistoryError, setClientHistoryError] = useState('');
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState('');
  const [form, setForm] = useState(() => ({
    id: client?.id ?? null,
    localId: client?.localId ?? null,
    name: client?.name ?? '',
    type: client?.type ?? 'Firma',
    client_kind: client?.client_kind ?? client?.rating ?? getClientTypes()[0],
    contact_person: client?.contact_person ?? '',
    phone: client?.phone ?? '',
    email: client?.email ?? '',
    street: client?.street ?? '',
    building_number: client?.building_number ?? '',
    apartment_number: client?.apartment_number ?? '',
    postal_code: client?.postal_code ?? '',
    city: client?.city ?? '',
    country: client?.country ?? 'Polska',
    nip: client?.nip ?? '',
    regon: client?.regon ?? '',
    notes: client?.notes ?? ''
  }));

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const saveClient = (...args) => runLocked(() => saveClientNow(...args));
  const saveClientNow = async () => {
    setSaveError('');
    const nextErrors = validateClientForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    const result = await onSave(form);
    if (result?.error) setSaveError(result.error.message ?? humanizeError(result.error, 'client'));
  };

  const fieldClass = (key) => errors[key] ? 'field-error' : undefined;

  useEffect(() => {
    let active = true;
    fetchClientTypes().then(({ data }) => {
      if (!active) return;
      const names = data.map((item) => item.name).filter(Boolean);
      setClientTypes(names.length ? names : getClientTypes());
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!form.id) {
      setClientHistoryRows([]);
      setClientHistoryError('');
      return undefined;
    }

    let active = true;
    setClientHistoryLoading(true);
    setClientHistoryError('');
    Promise.all([fetchRentals(), fetchServiceOrders()]).then(([rentalsResult, servicesResult]) => {
      if (!active) return;
      const clientId = String(form.id);
      const matchesClient = (record) => String(record?.client_id ?? record?.clients?.id ?? '') === clientId;
      const rentalRows = (rentalsResult.data ?? []).filter(matchesClient).map((rental) => {
        const itemNames = [...new Set((rental.rental_items ?? []).map((item) => item.name_snapshot).filter(Boolean))];
        return {
          id: `rental-${rental.id}`,
          date: formatDashboardDate(rental.start_date ?? rental.created_at),
          completed: formatDashboardDate(rental.actual_return_date),
          type: 'Wypożyczenie',
          description: `${rental.rental_number || 'Wypożyczenie'} — ${itemNames.join(', ') || 'Brak pozycji'}`,
          status: formatRentalStatus(rental.status),
          _sortDate: rental.start_date ?? rental.created_at ?? '',
          _targetModule: 'rentals',
          _targetId: rental.id,
          _open: ['active', 'partially_returned'].includes(rental.status)
        };
      });
      const serviceRows = (servicesResult.data ?? []).filter(matchesClient).map((order) => ({
        id: `service-${order.id}`,
        date: formatDashboardDate(order.accepted_date ?? order.created_at),
        completed: formatDashboardDate(order.completed_date),
        type: 'Serwis',
        description: `${order.service_number || 'Zlecenie serwisowe'} — ${order.customer_device_name || [order.customer_device_brand, order.customer_device_model].filter(Boolean).join(' ') || 'Sprzęt klienta'}`,
        status: order.status || '—',
        _sortDate: order.accepted_date ?? order.created_at ?? '',
        _targetModule: 'service',
        _targetId: order.id,
        _open: !order.completed_date
      }));
      setClientHistoryRows([...rentalRows, ...serviceRows].sort((left, right) => String(right._sortDate).localeCompare(String(left._sortDate))));
      const errors = [rentalsResult.error ? 'wypożyczeń' : '', servicesResult.error ? 'serwisu' : ''].filter(Boolean);
      setClientHistoryError(errors.length ? `Nie udało się pobrać pełnej historii ${errors.join(' i ')}.` : '');
    }).catch((error) => {
      if (!active) return;
      setClientHistoryRows([]);
      setClientHistoryError(error?.message || 'Nie udało się pobrać historii klienta.');
    }).finally(() => {
      if (active) setClientHistoryLoading(false);
    });
    return () => { active = false; };
  }, [form.id]);

  const isNew = !form.id && !form.localId;
  const isCompany = form.type === 'Firma';
  const openHistoryRow = (row) => onNavigate?.(row._targetModule, row._targetModule === 'rentals' ? { type: 'rentals', filter: 'all', rentalId: row._targetId } : { type: 'service', serviceOrderId: row._targetId });
  const footer = activeTab !== 'data'
    ? <AppButton variant="secondary" className="phone-hide" onClick={onClose}>Zamknij</AppButton>
    : <><AppButton variant="secondary" className="phone-hide" onClick={onClose}>Anuluj</AppButton><AppButton variant="primary" onClick={saveClient} disabled={saving}><Save size={18} />{saving ? 'Zapisywanie…' : 'Zapisz'}</AppButton></>;

  return (
    <ResizableModalFrame
      className="client-modal client-card"
      storageKey="fixer-client-card-v3"
      defaultSize={{ width: 760, height: 780 }}
      minSize={{ width: 600, height: 420 }}
      eyebrow={isNew ? 'Klient' : 'Kartoteka klienta'}
      title={isNew ? 'Nowy klient' : (client?.name || 'Klient bez nazwy')}
      onClose={onClose}
      footer={footer}
    >
      {saveError && <AppNotice variant="error" className="client-card-notice">{saveError}</AppNotice>}
      {!isNew && <AppTabs className="record-tabs client-card-tabs" aria-label="Sekcje kartoteki klienta">
        <button type="button" aria-selected={activeTab === 'overview'} className={activeTab === 'overview' ? 'active' : ''} onClick={() => setActiveTab('overview')}>Przegląd</button>
        <button type="button" aria-selected={activeTab === 'data'} className={activeTab === 'data' ? 'active' : ''} onClick={() => setActiveTab('data')}>Dane<span className="phone-hide"> i edycja</span></button>
        <button type="button" aria-selected={activeTab === 'history'} className={activeTab === 'history' ? 'active' : ''} onClick={() => setActiveTab('history')}>Historia{clientHistoryRows.length ? ` (${clientHistoryRows.length})` : ''}</button>
      </AppTabs>}
      <div className="client-card-body">
        {activeTab === 'overview' && <ClientOverview
          client={form}
          historyRows={clientHistoryRows}
          historyLoading={clientHistoryLoading}
          historyError={clientHistoryError}
          onEdit={() => setActiveTab('data')}
          onShowHistory={() => setActiveTab('history')}
          onOpenRow={onNavigate ? openHistoryRow : null}
          onNewRental={onNavigate ? () => onNavigate('rentals', { type: 'rentals', action: 'create', clientId: form.id }) : null}
          onNewService={onNavigate ? () => onNavigate('service', { type: 'service', action: 'create', clientId: form.id }) : null}
        />}
        {activeTab === 'data' && <div className="client-card-form">
          <section className="client-card-section">
            <h3 className="client-card-section-title">Dane podstawowe</h3>
            <div className="client-card-grid">
              <FormField className="cc-span-2" label="Nazwa klienta" required error={errors.name}><AppInput className={fieldClass('name')} value={form.name} onChange={(event) => update('name', event.target.value)} autoFocus={isNew} /></FormField>
              <FormField label="Typ"><AppSelect value={form.type} onChange={(event) => update('type', event.target.value)}><option>Firma</option><option>Osoba prywatna</option></AppSelect></FormField>
              <FormField label="Rodzaj klienta"><AppSelect value={form.client_kind} onChange={(event) => update('client_kind', event.target.value)}>{clientTypes.map((type) => <option key={type}>{type}</option>)}</AppSelect></FormField>
              {isCompany && <FormField label="NIP" error={errors.nip}><AppInput className={fieldClass('nip')} inputMode="numeric" value={form.nip} onChange={(event) => update('nip', event.target.value)} /></FormField>}
              {isCompany && <FormField label="REGON" error={errors.regon}><AppInput className={fieldClass('regon')} inputMode="numeric" value={form.regon} onChange={(event) => update('regon', event.target.value)} /></FormField>}
            </div>
          </section>
          <section className="client-card-section">
            <h3 className="client-card-section-title">Kontakt</h3>
            <div className="client-card-grid">
              <FormField label="Telefon" error={errors.phone}><AppInput className={fieldClass('phone')} type="tel" value={form.phone} onChange={(event) => update('phone', event.target.value)} /></FormField>
              <FormField className="cc-span-2" label="Email" error={errors.email}><AppInput className={fieldClass('email')} type="email" value={form.email} onChange={(event) => update('email', event.target.value)} /></FormField>
              <FormField label="Osoba kontaktowa"><AppInput value={form.contact_person} onChange={(event) => update('contact_person', event.target.value)} /></FormField>
            </div>
          </section>
          <section className="client-card-section">
            <h3 className="client-card-section-title">Adres</h3>
            <div className="client-card-grid">
              <FormField className="cc-span-2" label="Ulica"><AppInput value={form.street} onChange={(event) => update('street', event.target.value)} /></FormField>
              <FormField label="Nr budynku"><AppInput value={form.building_number} onChange={(event) => update('building_number', event.target.value)} /></FormField>
              <FormField label="Nr lokalu"><AppInput value={form.apartment_number} onChange={(event) => update('apartment_number', event.target.value)} /></FormField>
              <FormField label="Kod pocztowy" error={errors.postal_code}><AppInput className={fieldClass('postal_code')} value={form.postal_code} placeholder="00-000" onChange={(event) => update('postal_code', event.target.value)} /></FormField>
              <FormField className="cc-span-2" label="Miasto"><AppInput value={form.city} onChange={(event) => update('city', event.target.value)} /></FormField>
              <FormField label="Kraj"><AppInput value={form.country} onChange={(event) => update('country', event.target.value)} /></FormField>
            </div>
          </section>
          <section className="client-card-section">
            <h3 className="client-card-section-title">Notatki</h3>
            <div className="client-card-grid">
              <div className="app-form-field cc-span-4"><AppTextarea aria-label="Notatki wewnętrzne o kliencie" placeholder="Informacje wewnętrzne, widoczne tylko w programie" resizeKey="fixer:ui-resize:client-editor:notes" value={form.notes} onChange={(event) => update('notes', event.target.value)} /></div>
            </div>
          </section>
        </div>}
        {activeTab === 'history' && <div className="client-card-history">
          {clientHistoryError && <AppNotice variant="warning">{clientHistoryError}</AppNotice>}
          {clientHistoryLoading
            ? <div className="loading-line">Pobieranie historii klienta...</div>
            : clientHistoryRows.length
              ? <DataTable
                  storageKey="client-history"
                  columns={[{ key: 'date', label: 'Data', width: 100 },{ key: 'completed', label: 'Zakończenie', width: 110 },{ key: 'type', label: 'Typ', width: 110 },{ key: 'description', label: 'Opis', align: 'left' },{ key: 'status', label: 'Status', width: 130 }]}
                  rows={clientHistoryRows}
                  onRowClick={openHistoryRow}
                  onOpen={openHistoryRow}
                  openLabel="Otwórz dokument"
                />
              : !clientHistoryError && <AppNotice variant="info">Brak powiązanych wypożyczeń lub zleceń serwisowych dla tego klienta.</AppNotice>}
        </div>}
      </div>
    </ResizableModalFrame>
  );
}

function formatClientAddress(client) {
  const streetLine = [client.street, [client.building_number, client.apartment_number].filter(Boolean).join('/')].filter(Boolean).join(' ');
  const cityLine = [client.postal_code, client.city].filter(Boolean).join(' ');
  return [streetLine, cityLine, client.country && client.country !== 'Polska' ? client.country : ''].filter(Boolean).join(', ');
}

function ClientOverview({ client, historyRows, historyLoading, historyError, onEdit, onShowHistory, onOpenRow, onNewRental, onNewService }) {
  const rentals = historyRows.filter((row) => row._targetModule === 'rentals');
  const services = historyRows.filter((row) => row._targetModule === 'service');
  const openRentals = rentals.filter((row) => row._open).length;
  const openServices = services.filter((row) => row._open).length;
  const lastActivity = historyRows[0]?.date || '—';
  const address = formatClientAddress(client);
  const contactRows = [
    { icon: Phone, label: 'Telefon', value: client.phone, href: client.phone ? `tel:${String(client.phone).replace(/\s+/g, '')}` : '' },
    { icon: Mail, label: 'Email', value: client.email, href: client.email ? `mailto:${client.email}` : '' },
    { icon: UserRound, label: 'Osoba kontaktowa', value: client.contact_person },
    { icon: MapPin, label: 'Adres', value: address }
  ];
  return <div className="client-overview">
    <div className="client-overview-head">
      <div className="client-overview-tags">
        <DsStatusPill value={client.client_kind} />
        <span className="client-overview-type">{client.type}{client.type === 'Firma' && client.nip ? ` · NIP ${client.nip}` : ''}</span>
      </div>
      <div className="client-overview-actions">
        <AppButton variant="secondary" size="sm" onClick={onEdit}><Pencil size={15} />Edytuj dane</AppButton>
        {onNewService && <AppButton variant="secondary" size="sm" onClick={onNewService}><Wrench size={15} />Nowy serwis</AppButton>}
        {onNewRental && <AppButton variant="primary" size="sm" onClick={onNewRental}><Plus size={15} />Nowe wypożyczenie</AppButton>}
      </div>
    </div>

    <dl className="client-overview-contact">
      {contactRows.map(({ icon: Icon, label, value, href }) => <div key={label}>
        <dt><Icon size={15} aria-hidden="true" />{label}</dt>
        <dd>{value ? (href ? <a href={href}>{value}</a> : value) : <span className="client-overview-empty">brak</span>}</dd>
      </div>)}
    </dl>

    <div className="client-overview-stats">
      <div><span>Wypożyczenia</span><strong>{historyLoading ? '…' : rentals.length}</strong><small>{openRentals ? `w toku: ${openRentals}` : 'brak w toku'}</small></div>
      <div><span>Zlecenia serwisowe</span><strong>{historyLoading ? '…' : services.length}</strong><small>{openServices ? `otwarte: ${openServices}` : 'brak otwartych'}</small></div>
      <div><span>Ostatnia aktywność</span><strong>{historyLoading ? '…' : lastActivity}</strong><small>{historyRows[0]?.type ?? 'brak historii'}</small></div>
    </div>

    {client.notes && <div className="client-overview-notes"><h3 className="client-card-section-title">Notatki</h3><p>{client.notes}</p></div>}

    <div className="client-overview-recent">
      <div className="client-overview-recent-head">
        <h3 className="client-card-section-title">Ostatnie dokumenty</h3>
        {historyRows.length > 5 && <AppButton variant="ghost" size="sm" onClick={onShowHistory}>Pokaż wszystkie ({historyRows.length})</AppButton>}
      </div>
      {historyError && <AppNotice variant="warning">{historyError}</AppNotice>}
      {historyLoading
        ? <div className="loading-line">Pobieranie historii klienta...</div>
        : historyRows.length
          ? <ul className="client-overview-list">
              {historyRows.slice(0, 5).map((row) => <li key={row.id}>
                <button type="button" onClick={() => onOpenRow?.(row)} disabled={!onOpenRow}>
                  <span className="client-overview-list-date">{row.date}</span>
                  <span className="client-overview-list-type">{row.type}</span>
                  <span className="client-overview-list-desc">{row.description}</span>
                  <DsStatusPill value={row.status} />
                </button>
              </li>)}
            </ul>
          : !historyError && <p className="client-overview-empty">Ten klient nie ma jeszcze wypożyczeń ani zleceń serwisowych.</p>}
    </div>
  </div>;
}
