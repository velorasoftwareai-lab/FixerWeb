import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTabs, AppTextarea, FormField, AppNotice } from '../../design-system';
import { fetchClientTypes } from '../../services/clientTypesService';
import { fetchRentals } from '../../services/rentalsService';
import { fetchServiceOrders } from '../../services/serviceOrdersService';
import { DEFAULT_CLIENT_TYPES, getClientTypes } from './clientTypes.js';
import { formatDashboardDate } from '../dashboard/dashboardHelpers.js';
import { formatRentalStatus } from '../rentals/rentalHelpers.jsx';
import { DataTable } from '../../shared/DataTable.jsx';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';
import { humanizeError, validateClientForm } from '../../shared/validation.js';

export function ClientEditor({ client, initialTab = 'data', onClose, onSave, onNavigate }) {
  const [activeTab, setActiveTab] = useState(initialTab);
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

  const saveClient = async () => {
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
    if (activeTab !== 'history') return undefined;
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
          _targetId: rental.id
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
        _targetId: order.id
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
  }, [activeTab, form.id]);

  return (
    <ResizableModalFrame
      className="client-modal"
      storageKey="fixer-client-modal"
      defaultSize={{ width: 940, height: 560 }}
      minSize={{ width: 720, height: 420 }}
      eyebrow="Klient"
      title={client ? 'Kartoteka klienta' : 'Nowy klient'}
      onClose={onClose}
      footer={<><AppButton variant="secondary" onClick={onClose}>Anuluj</AppButton><AppButton variant="primary" onClick={saveClient}><Save size={18} />Zapisz</AppButton></>}
    >
      {saveError && <AppNotice variant="error" className="service-form-notice">{saveError}</AppNotice>}
      <AppTabs className="record-tabs" aria-label="Sekcje kartoteki klienta">
        <button type="button" aria-selected={activeTab === 'data'} className={activeTab === 'data' ? 'active' : ''} onClick={() => setActiveTab('data')}>Dane klienta</button>
        <button type="button" aria-selected={activeTab === 'history'} className={activeTab === 'history' ? 'active' : ''} onClick={() => setActiveTab('history')}>Historia</button>
        <button type="button" aria-selected={activeTab === 'notes'} className={activeTab === 'notes' ? 'active' : ''} onClick={() => setActiveTab('notes')}>Notatki</button>
      </AppTabs>
      <div className="client-tab-panel">
        {activeTab === 'data' && <div className="client-form-compact">
          <div className="form-section flat-form-section">
            <div className="section-title">Dane podstawowe</div>
            <div className="form-grid client-basic-grid">
              <FormField className="client-name-field" label="Nazwa klienta" error={errors.name}><AppInput className={fieldClass('name')} value={form.name} onChange={(event) => update('name', event.target.value)} /></FormField>
              <FormField className="client-type-field" label="Typ"><AppSelect value={form.type} onChange={(event) => update('type', event.target.value)}><option>Firma</option><option>Osoba prywatna</option></AppSelect></FormField>
              <FormField className="client-kind-field" label="Rodzaj klienta"><AppSelect value={form.client_kind} onChange={(event) => update('client_kind', event.target.value)}>{clientTypes.map((type) => <option key={type}>{type}</option>)}</AppSelect></FormField>
            </div>
          </div>
          <div className="form-section flat-form-section">
            <div className="section-title">Adres</div>
            <div className="form-grid compact-address-grid">
              <FormField className="street-field" label="Ulica"><AppInput value={form.street} onChange={(event) => update('street', event.target.value)} /></FormField>
              <FormField className="building-field" label="Nr budynku"><AppInput value={form.building_number} onChange={(event) => update('building_number', event.target.value)} /></FormField>
              <FormField className="apartment-field" label="Nr lokalu"><AppInput value={form.apartment_number} onChange={(event) => update('apartment_number', event.target.value)} /></FormField>
              <FormField className="postal-field" label="Kod pocztowy" error={errors.postal_code}><AppInput className={fieldClass('postal_code')} value={form.postal_code} onChange={(event) => update('postal_code', event.target.value)} /></FormField>
              <FormField className="city-field" label="Miasto"><AppInput value={form.city} onChange={(event) => update('city', event.target.value)} /></FormField>
              <FormField className="country-field" label="Kraj"><AppInput value={form.country} onChange={(event) => update('country', event.target.value)} /></FormField>
              <FormField className="phone-field" label="Telefon" error={errors.phone}><AppInput className={fieldClass('phone')} value={form.phone} onChange={(event) => update('phone', event.target.value)} /></FormField>
              <FormField className="email-field" label="Email" error={errors.email}><AppInput className={fieldClass('email')} value={form.email} onChange={(event) => update('email', event.target.value)} /></FormField>
            </div>
          </div>
          {form.type === 'Firma' && <div className="form-section flat-form-section">
            <div className="section-title">Dane firmowe</div>
            <div className="form-grid company-data-grid">
              <FormField label="NIP" error={errors.nip}><AppInput className={fieldClass('nip')} value={form.nip} onChange={(event) => update('nip', event.target.value)} /></FormField>
              <FormField label="REGON" error={errors.regon}><AppInput className={fieldClass('regon')} value={form.regon} onChange={(event) => update('regon', event.target.value)} /></FormField>
            </div>
          </div>}
        </div>}
        {activeTab === 'notes' && <div className="notes-panel">
          <div className="form-section notes-section">
            <div className="section-title">Notatki</div>
            <FormField label="Informacje wewnętrzne o kliencie"><AppTextarea resizeKey="fixer:ui-resize:client-editor:notes" value={form.notes} onChange={(event) => update('notes', event.target.value)} /></FormField>
          </div>
        </div>}
        {activeTab === 'history' && <div className="history-panel">
          <div className="summary-box"><strong>Informacje o kliencie</strong><span>{form.notes || 'Brak notatek.'}</span></div>
          {clientHistoryError && <AppNotice variant="warning">{clientHistoryError}</AppNotice>}
          {clientHistoryLoading
            ? <div className="loading-line">Pobieranie historii klienta...</div>
            : clientHistoryRows.length
              ? <DataTable
                  storageKey={`client-history-${form.id ?? form.localId ?? 'new'}`}
                  columns={[{ key: 'date', label: 'Data' },{ key: 'completed', label: 'Zakończenie' },{ key: 'type', label: 'Typ' },{ key: 'description', label: 'Opis' },{ key: 'status', label: 'Status' }]}
                  rows={clientHistoryRows}
                  onRowClick={(row) => onNavigate?.(row._targetModule, row._targetModule === 'rentals' ? { type: 'rentals', filter: 'all', rentalId: row._targetId } : { type: 'service', serviceOrderId: row._targetId })}
                  onOpen={(row) => onNavigate?.(row._targetModule, row._targetModule === 'rentals' ? { type: 'rentals', filter: 'all', rentalId: row._targetId } : { type: 'service', serviceOrderId: row._targetId })}
                  openLabel="Otwórz dokument"
                />
              : !clientHistoryError && <div className="notice">Brak powiązanych wypożyczeń lub zleceń serwisowych dla tego klienta.</div>}
        </div>}
      </div>
    </ResizableModalFrame>
  );
}
