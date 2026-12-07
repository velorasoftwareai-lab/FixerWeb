import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTabs, AppTextarea, ButtonPrimary, ButtonSecondary, FormField, SectionPanel, EmptyState, AppNotice } from '../../design-system';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { createClientRecord } from '../../services/clientsService';
import { createServiceOrderProgress, deleteServiceOrderProgress, fetchServiceOrderProgress, SERVICE_ESTIMATE_STATUSES, SERVICE_PRIORITIES, SERVICE_STATUSES, updateServiceOrderProgress } from '../../services/serviceOrdersService';
import { DEFAULT_SERVICE_DEVICE_CATEGORIES, DEFAULT_SERVICE_EXTERNAL_SERVICES, DEFAULT_SERVICE_INTAKE_CONDITIONS, DEFAULT_SERVICE_PROGRESS_TEMPLATES } from '../../services/serviceDictionariesService';
import { ClientEditor } from '../clients/ClientEditor.jsx';
import { isEquipmentSetComponent } from '../equipment/equipmentHelpers.jsx';
import { ClientChoiceCard, ClientPickerModal, EquipmentPickerModal } from '../rentals/RentalPickers.jsx';
import { getLocalIsoDate } from '../rentals/rentalHelpers.jsx';
import { formatServiceMoney, generateServiceNumber } from './serviceHelpers.js';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';
import { demoUser } from '../../shared/users.js';
import { humanizeError } from '../../shared/validation.js';

export function formatServiceDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function parseServiceAmount(value) {
  if (value === '' || value === null || value === undefined) return 0;
  const number = Number(String(value).replace(',', '.'));
  return Number.isFinite(number) ? number : 0;
}

export function buildServiceEstimateItems(order) {
  if (Array.isArray(order?.estimate_items) && order.estimate_items.length) {
    return order.estimate_items.map((item) => ({
      id: item.id || crypto.randomUUID(),
      name: String(item.name ?? '').trim(),
      amount: item.amount ?? ''
    })).filter((item) => item.name || String(item.amount ?? '').trim());
  }
  return [
    { name: 'Koszt części', amount: order?.parts_cost },
    { name: 'Koszt robocizny', amount: order?.labor_cost },
    { name: 'Inne koszty', amount: order?.other_cost }
  ].filter((item) => parseServiceAmount(item.amount) > 0).map((item) => ({ ...item, id: crypto.randomUUID() }));
}

export function ServiceOrderEditor({ order, clients, equipmentRows, existingRows, serviceStatuses = SERVICE_STATUSES, servicePriorities = SERVICE_PRIORITIES, serviceDeviceCategories = DEFAULT_SERVICE_DEVICE_CATEGORIES, serviceIntakeConditions = DEFAULT_SERVICE_INTAKE_CONDITIONS, serviceExternalServices = DEFAULT_SERVICE_EXTERNAL_SERVICES, serviceProgressTemplates = DEFAULT_SERVICE_PROGRESS_TEMPLATES, currentUserName = '', onClose, onSave }) {
  const [activeTab, setActiveTab] = useState('basic');
  const [form, setForm] = useState(() => ({
    service_number: order?.service_number || generateServiceNumber(existingRows),
    claim_type: order?.claim_type || 'Pogwarancyjna',
    status: order?.status || serviceStatuses[0] || 'Przyjęte',
    priority: order?.priority || (servicePriorities.includes('Normalny') ? 'Normalny' : servicePriorities[0]) || 'Normalny',
    client_id: order?.client_id || order?.clients?.id || '',
    equipment_id: order?.equipment_id || order?.equipment?.id || '',
    accepted_date: order?.accepted_date || getLocalIsoDate(),
    planned_date: order?.planned_date || '',
    completed_date: order?.completed_date || '',
    customer_device_name: order?.customer_device_name || order?.equipment?.name || '',
    customer_device_brand: order?.customer_device_brand || '',
    customer_device_model: order?.customer_device_model || '',
    customer_device_serial: order?.customer_device_serial || order?.equipment?.serial || '',
    customer_device_code: order?.customer_device_code || order?.equipment?.barcode || order?.equipment?.inventory_number || '',
    customer_device_category: order?.customer_device_category || '',
    intake_condition: order?.intake_condition || (serviceIntakeConditions.includes('Dobry') ? 'Dobry' : serviceIntakeConditions[0]) || 'Dobry',
    intake_accessories: order?.intake_accessories || '',
    intake_visual_notes: order?.intake_visual_notes || '',
    fault_description: order?.fault_description || '',
    diagnosis: order?.diagnosis || '',
    work_performed: order?.work_performed || '',
    parts_materials: order?.parts_materials || '',
    external_service: order?.external_service || '',
    external_rma_number: order?.external_rma_number || '',
    external_sent_date: order?.external_sent_date || '',
    external_return_date: order?.external_return_date || '',
    external_cost: order?.external_cost ?? '',
    external_notes: order?.external_notes || '',
    labor_cost: order?.labor_cost ?? '',
    parts_cost: order?.parts_cost ?? '',
    other_cost: order?.other_cost ?? '',
    total_cost: order?.total_cost ?? '',
    estimate_items: buildServiceEstimateItems(order),
    estimate_status: order?.estimate_status || 'Roboczy',
    internal_notes: order?.internal_notes || order?.notes || '',
    attachments: Array.isArray(order?.attachments) ? order.attachments : [],
    notes: order?.notes || '',
    id: order?.id,
    localId: order?.localId
  }));
  const [localClients, setLocalClients] = useState(clients);
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [clientEditorOpen, setClientEditorOpen] = useState(false);
  const [equipmentPickerOpen, setEquipmentPickerOpen] = useState(false);
  const [progressRows, setProgressRows] = useState([]);
  const [progressNotice, setProgressNotice] = useState('');
  const [newProgressText, setNewProgressText] = useState('');
  const [editingProgressId, setEditingProgressId] = useState(null);
  const [editingProgressText, setEditingProgressText] = useState('');
  const [newAttachmentName, setNewAttachmentName] = useState('');
  const [newAttachmentUrl, setNewAttachmentUrl] = useState('');
  const [newAttachmentType, setNewAttachmentType] = useState('Zdjęcie');
  const [newEstimateItemName, setNewEstimateItemName] = useState('');
  const [newEstimateItemAmount, setNewEstimateItemAmount] = useState('');
  const [formError, setFormError] = useState('');

  const orderId = form.id ?? form.localId;
  const selectedClient = localClients.find((client) => client.id === form.client_id) ?? order?.clients ?? null;
  const selectedEquipment = equipmentRows.find((item) => item.id === form.equipment_id) ?? order?.equipment ?? null;
  const categories = [...new Set([...serviceDeviceCategories, ...equipmentRows.map((item) => item.category).filter(Boolean), form.customer_device_category].filter(Boolean))];
  const conditions = [...new Set([...serviceIntakeConditions, form.intake_condition].filter(Boolean))];
  const externalServices = [...new Set([...serviceExternalServices, form.external_service].filter(Boolean))];
  const calculatedTotal = form.estimate_items.reduce((sum, item) => sum + parseServiceAmount(item.amount), 0);

  const update = (key, value) => {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === 'estimate_items') next.total_cost = value.reduce((sum, item) => sum + parseServiceAmount(item.amount), 0).toFixed(2);
      if (key === 'status' && value === 'Wydane' && !next.completed_date) next.completed_date = getLocalIsoDate();
      return next;
    });
  };

  const addEstimateItem = () => {
    update('estimate_items', [...form.estimate_items, { id: crypto.randomUUID(), name: '', amount: '' }]);
  };

  const updateEstimateItem = (id, key, value) => {
    update('estimate_items', form.estimate_items.map((item) => item.id === id ? { ...item, [key]: value } : item));
  };

  const removeEstimateItem = (id) => {
    update('estimate_items', form.estimate_items.filter((item) => item.id !== id));
  };

  const commitNewEstimateItem = () => {
    if (!newEstimateItemName.trim() || !String(newEstimateItemAmount).trim()) return;
    update('estimate_items', [...form.estimate_items, { id: crypto.randomUUID(), name: newEstimateItemName.trim(), amount: newEstimateItemAmount }]);
    setNewEstimateItemName('');
    setNewEstimateItemAmount('');
  };

  const loadProgress = async () => {
    if (!orderId) return;
    const { data, error, local } = await fetchServiceOrderProgress(orderId);
    if (error) {
      setProgressNotice(`Nie udało się pobrać postępów z Supabase: ${error.message}`);
      return;
    }
    setProgressRows(data ?? []);
    setProgressNotice('');
  };

  useEffect(() => { loadProgress(); }, [orderId]);
  useEffect(() => { setLocalClients(clients); }, [clients]);

  const chooseClient = (client) => {
    update('client_id', client.id);
    setClientPickerOpen(false);
  };

  const openNewClientEditor = () => {
    setClientPickerOpen(false);
    setClientEditorOpen(true);
  };

  const saveNewClientFromService = async (client) => {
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
    setForm((current) => ({ ...current, client_id: result.data.id }));
  };

  const chooseEquipment = (items) => {
    const item = Array.isArray(items) ? items[0] : items;
    if (!item) return;
    setForm((current) => ({
      ...current,
      equipment_id: item.id,
      customer_device_name: current.customer_device_name || item.name || '',
      customer_device_brand: current.customer_device_brand || item.brand || '',
      customer_device_model: current.customer_device_model || item.model || '',
      customer_device_serial: current.customer_device_serial || item.serial || '',
      customer_device_code: current.customer_device_code || item.barcode || item.inventory_number || '',
      customer_device_category: current.customer_device_category || item.category || ''
    }));
    setEquipmentPickerOpen(false);
  };

  const clearEquipmentLink = () => update('equipment_id', '');

  const submit = async () => {
    setFormError('');
    if (!String(form.service_number ?? '').trim()) {
      setFormError('Numer zlecenia jest wymagany.');
      return;
    }
    if (!String(form.customer_device_name ?? '').trim() && !form.equipment_id) {
      setFormError('Podaj nazwę serwisowanego urządzenia albo wybierz powiązany sprzęt z bazy.');
      return;
    }
    if (!String(form.fault_description ?? '').trim()) {
      setFormError('Opis usterki jest wymagany.');
      return;
    }
    const result = await onSave({ ...order, ...form, total_cost: calculatedTotal.toFixed(2) });
    if (result?.error) {
      setFormError(humanizeError(result.error, 'service'));
    }
  };

  const addProgress = async () => {
    if (!orderId) {
      setProgressNotice('Najpierw zapisz zlecenie, potem dodaj wpis postępu.');
      return;
    }
    const { error, local } = await createServiceOrderProgress(orderId, newProgressText, currentUserName || demoUser.name);
    if (error) {
      setProgressNotice(`Nie udało się zapisać postępu w Supabase: ${error.message}`);
      return;
    }
    setNewProgressText('');
    setProgressNotice('');
    await loadProgress();
  };

  const addProgressTemplate = async (template) => {
    if (!orderId) {
      setProgressNotice('Najpierw zapisz zlecenie, potem dodaj wpis z szablonu.');
      return;
    }
    const { error, local } = await createServiceOrderProgress(orderId, template, currentUserName || demoUser.name);
    if (error) {
      setProgressNotice(`Nie udało się zapisać wpisu z szablonu w Supabase: ${error.message}`);
      return;
    }
    setProgressNotice('');
    await loadProgress();
  };

  const saveProgressEdit = async (entry) => {
    const { error, local } = await updateServiceOrderProgress(entry.id ?? entry.localId, editingProgressText, entry);
    if (error) {
      setProgressNotice(`Nie udało się zaktualizować wpisu w Supabase: ${error.message}`);
      return;
    }
    setEditingProgressId(null);
    setEditingProgressText('');
    setProgressNotice('');
    await loadProgress();
  };

  const removeProgress = async (entry) => {
    if (!confirm('Usunąć wpis postępu?')) return;
    const { error, local } = await deleteServiceOrderProgress(entry.id ?? entry.localId, entry);
    if (error) {
      setProgressNotice(`Nie udało się usunąć wpisu w Supabase: ${error.message}`);
      return;
    }
    setProgressNotice('');
    await loadProgress();
  };

  const addAttachment = () => {
    const name = newAttachmentName.trim();
    const url = newAttachmentUrl.trim();
    if (!name && !url) return;
    update('attachments', [...form.attachments, { name: name || url, url, type: newAttachmentType }]);
    setNewAttachmentName('');
    setNewAttachmentUrl('');
    setNewAttachmentType('Zdjęcie');
  };

  const removeAttachment = (index) => update('attachments', form.attachments.filter((_, itemIndex) => itemIndex !== index));

  const tabs = [
    { id: 'basic', label: 'Dane podstawowe' },
    { id: 'progress', label: 'Postępy' },
    { id: 'external', label: 'Serwis zewnętrzny' },
    { id: 'estimate', label: 'Kosztorys' },
    { id: 'notes', label: 'Notatki' }
  ];

  if (clientPickerOpen) {
    return <ClientPickerModal clients={localClients} selectedClientId={form.client_id} onClose={() => setClientPickerOpen(false)} onConfirm={chooseClient} onCreateClient={openNewClientEditor} />;
  }

  if (clientEditorOpen) {
    return <ClientEditor client={null} initialTab="data" onClose={() => { setClientEditorOpen(false); setClientPickerOpen(true); }} onSave={saveNewClientFromService} />;
  }

  if (equipmentPickerOpen) {
    return <EquipmentPickerModal title="Opcjonalnie powiąż ze sprzętem z magazynu" availableItems={equipmentRows.filter((item) => !isEquipmentSetComponent(item))} selectedIds={form.equipment_id ? [form.equipment_id] : []} onClose={() => setEquipmentPickerOpen(false)} onConfirm={chooseEquipment} />;
  }

  return <ResizableModalFrame
    className="service-order-modal"
    storageKey="fixer-service-order-modal"
    defaultSize={{ width: 1160, height: 740 }}
    minSize={{ width: 820, height: 580 }}
    eyebrow="Serwis"
    title={form.service_number || 'Nowe zlecenie'}
    description="Kartoteka zlecenia serwisowego"
    onClose={onClose}
    footer={<><ButtonSecondary onClick={onClose}>Anuluj</ButtonSecondary><ButtonPrimary onClick={submit}><Save size={16} />Zapisz</ButtonPrimary></>}
  >
    {formError && <AppNotice variant="error" className="service-form-notice">{formError}</AppNotice>}
    <div className="service-document-strip">
      <FormField label="Numer zlecenia"><AppInput value={form.service_number} onChange={(event) => update('service_number', event.target.value)} /></FormField>
      <FormField label="Typ zgłoszenia"><AppSelect value={form.claim_type} onChange={(event) => update('claim_type', event.target.value)}><option>Gwarancyjna</option><option>Pogwarancyjna</option></AppSelect></FormField>
      <FormField label="Status"><AppSelect value={form.status} onChange={(event) => update('status', event.target.value)}>{serviceStatuses.map((status) => <option key={status} value={status}>{status}</option>)}</AppSelect></FormField>
      <FormField label="Priorytet"><AppSelect value={form.priority} onChange={(event) => update('priority', event.target.value)}>{servicePriorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}</AppSelect></FormField>
      <FormField label="Data przyjęcia"><AppInput type="date" value={form.accepted_date} onChange={(event) => update('accepted_date', event.target.value)} /></FormField>
      <FormField label="Planowany termin"><AppInput type="date" value={form.planned_date || ''} onChange={(event) => update('planned_date', event.target.value)} /></FormField>
      <FormField label="Data zakończenia"><AppInput type="date" value={form.completed_date || ''} onChange={(event) => update('completed_date', event.target.value)} /></FormField>
    </div>
    <AppTabs className="service-order-tabs" aria-label="Sekcje zlecenia serwisowego">
      {tabs.map((tab) => <button key={tab.id} type="button" aria-selected={activeTab === tab.id} className={activeTab === tab.id ? 'active' : ''} onClick={() => setActiveTab(tab.id)}>{tab.label}</button>)}
    </AppTabs>
    <div className="service-order-tab-panel">
      {activeTab === 'basic' && <div className="service-tab-content service-tab-basic">
        <SectionPanel className="service-record-section" title="Klient i sprzęt klienta">
          <div className="service-customer-device-grid">
            <div className="service-link-row">
              <ClientChoiceCard client={selectedClient} onClick={() => setClientPickerOpen(true)} className="service-client-chip" />
              <div className="service-linked-equipment-box">
                <span>Powiązanie z magazynem</span>
                <strong>{selectedEquipment?.name || 'Brak powiązania'}</strong>
                <div className="service-inline-actions"><AppButton variant="secondary" size="sm" onClick={() => setEquipmentPickerOpen(true)}>Wybierz</AppButton>{form.equipment_id && <AppButton variant="secondary" size="sm" onClick={clearEquipmentLink}>Odłącz</AppButton>}</div>
              </div>
            </div>
            <div className="service-device-fields-grid">
              <FormField label="Nazwa urządzenia"><AppInput value={form.customer_device_name} onChange={(event) => update('customer_device_name', event.target.value)} placeholder="np. Sony PXW-Z190 klienta" /></FormField>
              <FormField label="Marka"><AppInput value={form.customer_device_brand} onChange={(event) => update('customer_device_brand', event.target.value)} /></FormField>
              <FormField label="Model"><AppInput value={form.customer_device_model} onChange={(event) => update('customer_device_model', event.target.value)} /></FormField>
              <FormField label="Numer seryjny"><AppInput value={form.customer_device_serial} onChange={(event) => update('customer_device_serial', event.target.value)} /></FormField>
              <FormField label="Kod / numer"><AppInput value={form.customer_device_code} onChange={(event) => update('customer_device_code', event.target.value)} /></FormField>
              <FormField label="Kategoria"><AppSelect value={form.customer_device_category} onChange={(event) => update('customer_device_category', event.target.value)}><option value="">Wybierz</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</AppSelect></FormField>
            </div>
            <div className="service-intake-fields-grid">
              <FormField label="Stan przyjęcia"><AppSelect value={form.intake_condition} onChange={(event) => update('intake_condition', event.target.value)}>{conditions.map((condition) => <option key={condition} value={condition}>{condition}</option>)}</AppSelect></FormField>
              <FormField label="Akcesoria"><AppTextarea resizeKey="fixer:ui-resize:service-editor:intakeAccessories" value={form.intake_accessories} onChange={(event) => update('intake_accessories', event.target.value)} placeholder="np. zasilacz, futerał, karta pamięci" /></FormField>
              <FormField label="Opis wizualny / uwagi"><AppTextarea resizeKey="fixer:ui-resize:service-editor:intakeVisualNotes" value={form.intake_visual_notes} onChange={(event) => update('intake_visual_notes', event.target.value)} placeholder="np. rysy na obudowie, brak zaślepki, ślady zalania" /></FormField>
            </div>
          </div>
        </SectionPanel>
        <SectionPanel className="service-record-section service-fault-section" title="Opis usterki">
          <FormField label="Opis usterki"><AppTextarea resizeKey="fixer:ui-resize:service-editor:faultDescription" value={form.fault_description} onChange={(event) => update('fault_description', event.target.value)} placeholder="Co zgłasza klient / operator?" /></FormField>
        </SectionPanel>
      </div>}

      {activeTab === 'external' && <div className="service-tab-content">
        <SectionPanel className="service-record-section service-external-section" title="Obsługa zewnętrzna">
          <div className="service-external-grid">
            <FormField label="Serwis zewnętrzny"><AppSelect value={form.external_service} onChange={(event) => update('external_service', event.target.value)}><option value="">Brak</option>{externalServices.map((service) => <option key={service} value={service}>{service}</option>)}</AppSelect></FormField>
            <FormField label="Numer zgłoszenia / RMA"><AppInput value={form.external_rma_number} onChange={(event) => update('external_rma_number', event.target.value)} /></FormField>
            <FormField label="Data wysłania"><AppInput type="date" value={form.external_sent_date || ''} onChange={(event) => update('external_sent_date', event.target.value)} /></FormField>
            <FormField label="Data powrotu"><AppInput type="date" value={form.external_return_date || ''} onChange={(event) => update('external_return_date', event.target.value)} /></FormField>
            <FormField label="Koszt zewnętrzny"><div className="money-input"><AppInput value={form.external_cost} onChange={(event) => update('external_cost', event.target.value)} placeholder="0,00" /><span>zł</span></div></FormField>
            <FormField className="service-external-notes-field" label="Uwagi do serwisu zewnętrznego"><AppTextarea resizeKey="fixer:ui-resize:service-editor:externalNotes" value={form.external_notes} onChange={(event) => update('external_notes', event.target.value)} /></FormField>
          </div>
        </SectionPanel>
      </div>}

      {activeTab === 'progress' && <div className="service-tab-content">
        <SectionPanel className="service-record-section" title="Postępy serwisowania">
          {progressNotice && <div className="notice">{progressNotice}</div>}
          <div className="service-progress-add">
            <FormField label="Nowy wpis"><AppTextarea value={newProgressText} onChange={(event) => setNewProgressText(event.target.value)} placeholder="Krótki opis wykonanej czynności lub statusu prac" /></FormField>
            <AppButton variant="primary" size="sm" onClick={addProgress}>Dodaj wpis</AppButton>
          </div>
          <div className="service-progress-list">
            {progressRows.map((entry) => {
              const isEditing = editingProgressId === (entry.id ?? entry.localId);
              return <div className="service-progress-row" key={entry.id ?? entry.localId}>
                <div className="service-progress-meta"><strong>{entry.operator_name || 'Operator'}</strong><span>{formatServiceDateTime(entry.created_at)}{entry.updated_at && entry.updated_at !== entry.created_at ? ` · ed. ${formatServiceDateTime(entry.updated_at)}` : ''}</span></div>
                {isEditing ? <AppTextarea value={editingProgressText} onChange={(event) => setEditingProgressText(event.target.value)} /> : <p>{entry.entry_text}</p>}
                <div className="service-inline-actions">{isEditing ? <><AppButton variant="secondary" size="sm" onClick={() => saveProgressEdit(entry)}>Zapisz</AppButton><AppButton variant="secondary" size="sm" onClick={() => { setEditingProgressId(null); setEditingProgressText(''); }}>Anuluj</AppButton></> : <><AppButton variant="secondary" size="sm" onClick={() => { setEditingProgressId(entry.id ?? entry.localId); setEditingProgressText(entry.entry_text); }}>Edytuj</AppButton><AppButton variant="secondary" size="sm" onClick={() => removeProgress(entry)}>Usuń</AppButton></>}</div>
              </div>;
            })}
            {!progressRows.length && <EmptyState title={orderId ? 'Brak wpisów postępu.' : 'Zapisz zlecenie, aby dodać postępy.'} />}
          </div>
        </SectionPanel>
      </div>}

      {activeTab === 'estimate' && <div className="service-tab-content">
        <SectionPanel className="service-record-section" title="Kosztorys">
          <div className="service-estimate-list">
            <div className="service-estimate-add-bar">
              <AppInput value={newEstimateItemName} onChange={(event) => setNewEstimateItemName(event.target.value)} placeholder="Nazwa pozycji" onKeyDown={(e) => e.key === 'Enter' && commitNewEstimateItem()} />
              <div className="money-input"><AppInput value={newEstimateItemAmount} onChange={(event) => setNewEstimateItemAmount(event.target.value)} placeholder="0,00" onKeyDown={(e) => e.key === 'Enter' && commitNewEstimateItem()} /><span>zł</span></div>
              <AppButton variant="secondary" size="sm" onClick={commitNewEstimateItem} disabled={!newEstimateItemName.trim() || !String(newEstimateItemAmount).trim()}>Dodaj</AppButton>
            </div>
            <div className="service-estimate-items">
              {form.estimate_items.map((item) => <div className="service-estimate-item-row" key={item.id}>
                <span className="service-estimate-item-name">{item.name}</span>
                <span className="service-estimate-item-amount">{formatServiceMoney(item.amount)}</span>
                <button type="button" className="ghost-mini-button" onClick={() => removeEstimateItem(item.id)}>Usuń</button>
              </div>)}
              {!form.estimate_items.length && <p className="muted">Brak pozycji kosztorysu.</p>}
            </div>
            <div className="service-estimate-footer">
              <FormField label="Status kosztorysu"><AppSelect value={form.estimate_status} onChange={(event) => update('estimate_status', event.target.value)}>{SERVICE_ESTIMATE_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</AppSelect></FormField>
              <div className="service-total-box"><span>Koszt końcowy / suma</span><strong>{formatServiceMoney(calculatedTotal)}</strong></div>
            </div>
          </div>
        </SectionPanel>
      </div>}

      {activeTab === 'notes' && <div className="service-tab-content">
        <SectionPanel className="service-record-section" title="Notatki wewnętrzne">
          <FormField label="Opis czynności serwisowych"><AppTextarea resizeKey="fixer:ui-resize:service-editor:workPerformed" className="large-notes" value={form.work_performed} onChange={(event) => update('work_performed', event.target.value)} /></FormField>
          <FormField label="Notatki operatora"><AppTextarea resizeKey="fixer:ui-resize:service-editor:internalNotes" className="large-notes" value={form.internal_notes} onChange={(event) => update('internal_notes', event.target.value)} placeholder="Wewnętrzne informacje dla obsługi. Nie mieszać z postępami serwisowymi." /></FormField>
        </SectionPanel>
        <SectionPanel className="service-record-section" title="Zdjęcia i załączniki">
          <div className="attachment-add-grid service-attachment-add-grid">
            <AppInput value={newAttachmentName} onChange={(event) => setNewAttachmentName(event.target.value)} placeholder="Nazwa zdjęcia / załącznika" />
            <AppInput value={newAttachmentUrl} onChange={(event) => setNewAttachmentUrl(event.target.value)} placeholder="Link, opis lub identyfikator pliku" />
            <AppSelect value={newAttachmentType} onChange={(event) => setNewAttachmentType(event.target.value)}><option>Zdjęcie</option><option>Protokół</option><option>Inny</option></AppSelect>
            <AppButton variant="secondary" size="sm" onClick={addAttachment}>Dodaj</AppButton>
          </div>
          <div className="equipment-list-box">
            {form.attachments.length ? form.attachments.map((item, index) => <div key={`${item.name}-${index}`} className="equipment-list-row"><span><strong>{item.type || 'Załącznik'}:</strong> {item.name || item.url}{item.url && item.name ? ` — ${item.url}` : ''}</span><button type="button" className="ghost-mini-button" onClick={() => removeAttachment(index)}>Usuń</button></div>) : <p className="muted">Możesz zapisać opis, link lub numer dokumentu.</p>}
          </div>
        </SectionPanel>
      </div>}
    </div>
  </ResizableModalFrame>;
}
