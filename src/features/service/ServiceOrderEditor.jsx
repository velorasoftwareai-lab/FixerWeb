import React, { useEffect, useState } from 'react';
import { useSaveLock } from '../../shared/useSaveLock.js';
import { CheckCircle2, FileText, Link2, Pencil, Plus, Save, Trash2, Unlink, X } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTabs, AppTextarea, ButtonPrimary, ButtonSecondary, FormField, EmptyState, AppNotice } from '../../design-system';
import { StatusPill } from '../../shared/statusColors.jsx';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { createClientRecord } from '../../services/clientsService';
import { createServiceOrderProgress, deleteServiceOrderProgress, fetchServiceOrderProgress, SERVICE_ESTIMATE_STATUSES, SERVICE_PRIORITIES, SERVICE_STATUSES, updateServiceOrderProgress } from '../../services/serviceOrdersService';
import { DEFAULT_SERVICE_DEVICE_CATEGORIES, DEFAULT_SERVICE_EXTERNAL_SERVICES, DEFAULT_SERVICE_INTAKE_CONDITIONS, DEFAULT_SERVICE_PROGRESS_TEMPLATES } from '../../services/serviceDictionariesService';
import { ClientEditor } from '../clients/ClientEditor.jsx';
import { saveClientRecord } from '../clients/clientSave.js';
import { isEquipmentSetComponent } from '../equipment/equipmentHelpers.jsx';
import { ClientChoiceCard, ClientPickerModal, EquipmentPickerModal } from '../rentals/RentalPickers.jsx';
import { getLocalIsoDate } from '../rentals/rentalHelpers.jsx';
import { formatServiceMoney, generateServiceNumber } from './serviceHelpers.js';
import { DocumentsMenu } from '../../shared/DocumentsMenu.jsx';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';
import { demoUser } from '../../shared/users.js';
import { humanizeError } from '../../shared/validation.js';
import { useIsPhone } from '../../shared/useMediaQuery.js';
import { askConfirm } from '../../shared/dialogs.jsx';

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

export function ServiceOrderEditor({ order, clients, equipmentRows, existingRows, serviceStatuses = SERVICE_STATUSES, servicePriorities = SERVICE_PRIORITIES, serviceDeviceCategories = DEFAULT_SERVICE_DEVICE_CATEGORIES, serviceIntakeConditions = DEFAULT_SERVICE_INTAKE_CONDITIONS, serviceExternalServices = DEFAULT_SERVICE_EXTERNAL_SERVICES, serviceProgressTemplates = DEFAULT_SERVICE_PROGRESS_TEMPLATES, currentUserName = '', initialTab = 'basic', onClose, onSave, onDocument, onRelease }) {
  const { saving, runLocked } = useSaveLock();
  const [activeTab, setActiveTab] = useState(initialTab || 'basic');
  // Telefon: tylko podstawowe pola i przyciski. Pełny zestaw zostaje na komputerze.
  const isPhone = useIsPhone();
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
  const [clientCardOpen, setClientCardOpen] = useState(false);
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

  const applySavedClient = (saved) => {
    setLocalClients((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
    setForm((current) => ({ ...current, client_id: saved.id }));
  };

  const saveNewClientFromService = async (client) => {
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

  const submit = (...args) => runLocked(() => submitNow(...args));
  const submitNow = async () => {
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

  const addProgress = (...args) => runLocked(() => addProgressNow(...args));
  const addProgressNow = async () => {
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
    if (!(await askConfirm({ title: 'Usunąć wpis postępu?', confirmLabel: 'Usuń' }))) return;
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

  let overlay = null;
  if (clientCardOpen && selectedClient) {
    overlay = <ClientEditor client={selectedClient} initialTab="overview" onClose={() => setClientCardOpen(false)} onSave={saveClientFromCard} />;
  }

  else if (clientPickerOpen) {
    overlay = <ClientPickerModal clients={localClients} selectedClientId={form.client_id} onClose={() => setClientPickerOpen(false)} onConfirm={chooseClient} onCreateClient={openNewClientEditor} />;
  }

  else if (clientEditorOpen) {
    overlay = <ClientEditor client={null} initialTab="data" onClose={() => { setClientEditorOpen(false); setClientPickerOpen(true); }} onSave={saveNewClientFromService} />;
  }

  else if (equipmentPickerOpen) {
    overlay = <EquipmentPickerModal title="Opcjonalnie powiąż ze sprzętem z magazynu" availableItems={equipmentRows.filter((item) => !isEquipmentSetComponent(item))} selectedIds={form.equipment_id ? [form.equipment_id] : []} onClose={() => setEquipmentPickerOpen(false)} onConfirm={chooseEquipment} />;
  }

  const isSaved = Boolean(order?.id || order?.localId);
  const isClosed = ['Wydane', 'Anulowane'].includes(order?.status);
  const currentRecord = () => ({ ...order, ...form, total_cost: calculatedTotal.toFixed(2) });
  const deviceSummary = [form.customer_device_name, [form.customer_device_brand, form.customer_device_model].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  const tabs = [
    { id: 'basic', label: 'Zlecenie' },
    { id: 'progress', label: 'Postępy', count: progressRows.length },
    { id: 'estimate', label: 'Kosztorys', count: form.estimate_items.length },
    { id: 'external', label: 'Serwis zewnętrzny', count: form.external_service ? 1 : 0, dot: true },
    { id: 'notes', label: 'Notatki i załączniki', count: form.attachments.length }
  ].filter((tab) => !isPhone || ['basic', 'progress', 'estimate'].includes(tab.id));
  const visibleTab = tabs.some((tab) => tab.id === activeTab) ? activeTab : 'basic';
  const desk = (node) => (isPhone ? null : node);
  const field = (key, label, props = {}) => <FormField className={props.span ? `sc-span-${props.span}` : ''} label={label} required={props.required}><AppInput type={props.type || 'text'} value={form[key] ?? ''} onChange={(event) => update(key, event.target.value)} placeholder={props.placeholder} /></FormField>;
  const area = (key, label, props = {}) => <FormField className={props.span ? `sc-span-${props.span}` : ''} label={label} required={props.required}><AppTextarea rows={props.rows || 3} value={form[key] ?? ''} onChange={(event) => update(key, event.target.value)} placeholder={props.placeholder} /></FormField>;

  return <><ResizableModalFrame
    className="service-order-modal service-card"
    storageKey="fixer-service-card"
    defaultSize={{ width: 1120, height: 820 }}
    minSize={{ width: 760, height: 560 }}
    eyebrow="Zlecenie serwisowe"
    title={isSaved ? `${form.service_number}${selectedClient?.name ? ` · ${selectedClient.name}` : ''}` : 'Nowe zlecenie serwisowe'}
    description={deviceSummary || 'Uzupełnij klienta, urządzenie i opis usterki.'}
    onClose={onClose}
    footer={<>
      {!isPhone && <div className="service-card-footer-summary">
        <span><small>Status</small><StatusPill value={form.status} /></span>
        <span><small>Kosztorys</small><strong>{formatServiceMoney(calculatedTotal)}</strong></span>
      </div>}
      {!isPhone && isSaved && onDocument && <DocumentsMenu up items={[
        { key: 'acceptance', label: 'Przyjęcie do serwisu', onClick: () => onDocument(currentRecord(), 'acceptance') },
        { key: 'release', label: 'Wydanie z serwisu', onClick: () => onDocument(currentRecord(), 'release') },
        { key: 'estimate', label: 'Kosztorys', onClick: () => onDocument(currentRecord(), 'estimate') }
      ]} />}
      {isSaved && !isClosed && onRelease && <ButtonSecondary onClick={() => onRelease(currentRecord())}><CheckCircle2 size={15} />{isPhone ? 'Wydaj' : 'Wydaj klientowi'}</ButtonSecondary>}
      {!isPhone && <ButtonSecondary onClick={onClose}>Anuluj</ButtonSecondary>}
      <ButtonPrimary onClick={submit} disabled={saving}><Save size={16} />{saving ? 'Zapisywanie…' : 'Zapisz'}</ButtonPrimary>
    </>}
  >
    {formError && <AppNotice variant="error" className="service-form-notice">{formError}</AppNotice>}
    <div className="service-card-head">
      <div className="service-card-client"><ClientChoiceCard client={selectedClient} onOpen={() => setClientCardOpen(true)} onChange={() => setClientPickerOpen(true)} className="service-client-chip" /></div>
      <div className="service-card-head-grid">
        {isPhone ? <>
        <FormField label="Status"><AppSelect value={form.status} onChange={(event) => update('status', event.target.value)}>{serviceStatuses.map((status) => <option key={status} value={status}>{status}</option>)}</AppSelect></FormField>
        {field('planned_date', 'Planowany termin', { type: 'date' })}
        </> : <>
        {field('service_number', 'Numer zlecenia')}
        <FormField label="Typ zgłoszenia"><AppSelect value={form.claim_type} onChange={(event) => update('claim_type', event.target.value)}><option>Gwarancyjna</option><option>Pogwarancyjna</option></AppSelect></FormField>
        <FormField label="Status"><AppSelect value={form.status} onChange={(event) => update('status', event.target.value)}>{serviceStatuses.map((status) => <option key={status} value={status}>{status}</option>)}</AppSelect></FormField>
        <FormField label="Priorytet"><AppSelect value={form.priority} onChange={(event) => update('priority', event.target.value)}>{servicePriorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}</AppSelect></FormField>
        {field('accepted_date', 'Data przyjęcia', { type: 'date' })}
        {field('planned_date', 'Planowany termin', { type: 'date' })}
        {field('completed_date', 'Data wydania', { type: 'date' })}
        <FormField label="Stan przy przyjęciu"><AppSelect value={form.intake_condition} onChange={(event) => update('intake_condition', event.target.value)}>{conditions.map((condition) => <option key={condition} value={condition}>{condition}</option>)}</AppSelect></FormField>
        </>}
      </div>
    </div>
    <AppTabs className="record-tabs rentals-view-tabs service-card-tabs" aria-label="Sekcje zlecenia serwisowego">
      {tabs.map((tab) => <button key={tab.id} type="button" aria-selected={visibleTab === tab.id} className={visibleTab === tab.id ? 'active' : ''} onClick={() => setActiveTab(tab.id)}>{tab.label}{tab.count > 0 && !tab.dot && <span className="tab-count">{tab.count}</span>}{tab.count > 0 && tab.dot && <span className="tab-dot" aria-label="uzupełnione" />}</button>)}
    </AppTabs>
    <div className="service-card-body">
      {visibleTab === 'basic' && <div className="service-card-form">
        {isPhone && <section className="service-card-section">
          <h3 className="service-card-section-title">Szczegóły zlecenia</h3>
          <div className="service-card-grid sc-phone-pairs">
        <FormField label="Priorytet"><AppSelect value={form.priority} onChange={(event) => update('priority', event.target.value)}>{servicePriorities.map((priority) => <option key={priority} value={priority}>{priority}</option>)}</AppSelect></FormField>
        <FormField label="Typ zgłoszenia"><AppSelect value={form.claim_type} onChange={(event) => update('claim_type', event.target.value)}><option>Gwarancyjna</option><option>Pogwarancyjna</option></AppSelect></FormField>
        {field('accepted_date', 'Data przyjęcia', { type: 'date' })}
        {field('completed_date', 'Data wydania', { type: 'date' })}
        <FormField label="Stan przy przyjęciu"><AppSelect value={form.intake_condition} onChange={(event) => update('intake_condition', event.target.value)}>{conditions.map((condition) => <option key={condition} value={condition}>{condition}</option>)}</AppSelect></FormField>
          </div>
        </section>}
        <section className="service-card-section">
          <div className="service-card-section-head">
            <h3 className="service-card-section-title">Urządzenie klienta</h3>
            <div className="service-card-link">
              <Link2 size={14} />
              <span>Magazyn: <strong>{selectedEquipment?.name || 'brak powiązania'}</strong></span>
              <AppButton variant="secondary" size="sm" onClick={() => setEquipmentPickerOpen(true)}>{form.equipment_id ? 'Zmień' : 'Powiąż'}</AppButton>
              {form.equipment_id && <AppButton variant="ghost" size="sm" onClick={clearEquipmentLink} aria-label="Odłącz od magazynu" title="Odłącz od magazynu"><Unlink size={14} /></AppButton>}
            </div>
          </div>
          <div className="service-card-grid sc-phone-pairs">
            {field('customer_device_name', 'Nazwa urządzenia', { span: 2, required: true, placeholder: 'np. Kamera Sony PXW-Z190' })}
            {field('customer_device_brand', 'Marka')}
            {field('customer_device_model', 'Model')}
            {desk(<FormField label="Kategoria"><AppSelect value={form.customer_device_category} onChange={(event) => update('customer_device_category', event.target.value)}><option value="">Wybierz</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</AppSelect></FormField>)}
            {field('customer_device_serial', 'Numer seryjny', { span: 2 })}
            {desk(field('customer_device_code', 'Kod / numer'))}
          </div>
        </section>
        <section className="service-card-section">
          <h3 className="service-card-section-title">Usterka i diagnoza</h3>
          <div className="service-card-grid">
            {area('fault_description', 'Opis usterki (zgłoszenie klienta)', { span: 2, required: true, rows: 4, placeholder: 'Co zgłasza klient?' })}
            {area('diagnosis', 'Diagnoza serwisu', { span: 2, rows: 4, placeholder: 'Co ustalił serwis?' })}
            {desk(area('intake_accessories', 'Akcesoria przyjęte z urządzeniem', { span: 2, rows: 2, placeholder: 'np. zasilacz, futerał, karta pamięci' }))}
            {desk(area('intake_visual_notes', 'Stan wizualny / uwagi', { span: 2, rows: 2, placeholder: 'np. rysy na obudowie, brak zaślepki' }))}
          </div>
        </section>
      </div>}

      {visibleTab === 'progress' && <div className="service-card-form">
        {progressNotice && <AppNotice variant="warning">{progressNotice}</AppNotice>}
        <section className="service-card-section">
          <div className="service-progress-compose">
            <AppTextarea rows={2} value={newProgressText} onChange={(event) => setNewProgressText(event.target.value)} placeholder={orderId ? 'Co zostało zrobione? Wpis zapisze się z Twoim nazwiskiem i godziną.' : 'Zapisz zlecenie, aby dodawać postępy.'} disabled={!orderId} aria-label="Nowy wpis postępu" />
            <ButtonPrimary onClick={addProgress} disabled={saving || !orderId || !newProgressText.trim()}><Plus size={15} />Dodaj wpis</ButtonPrimary>
          </div>
          {orderId && serviceProgressTemplates.length > 0 && <div className="service-progress-templates"><span>Szybki wpis:</span>{serviceProgressTemplates.map((template) => <button key={template} type="button" className="service-chip" onClick={() => addProgressTemplate(template)}>{template}</button>)}</div>}
        </section>
        <section className="service-card-section">
          <h3 className="service-card-section-title">Historia prac</h3>
          <ol className="service-timeline">
            {progressRows.map((entry) => {
              const entryId = entry.id ?? entry.localId;
              const isEditing = editingProgressId === entryId;
              return <li className="service-timeline-item" key={entryId}>
                <div className="service-timeline-meta">
                  <strong>{entry.operator_name || 'Operator'}</strong>
                  <span>{formatServiceDateTime(entry.created_at)}{entry.updated_at && entry.updated_at !== entry.created_at ? ' · edytowano' : ''}</span>
                  {!isEditing && <span className="service-timeline-actions">
                    <AppButton variant="ghost" size="sm" aria-label="Edytuj wpis" title="Edytuj wpis" onClick={() => { setEditingProgressId(entryId); setEditingProgressText(entry.entry_text); }}><Pencil size={14} /></AppButton>
                    <AppButton variant="ghost" size="sm" aria-label="Usuń wpis" title="Usuń wpis" onClick={() => removeProgress(entry)}><Trash2 size={14} /></AppButton>
                  </span>}
                </div>
                {isEditing ? <div className="service-timeline-edit">
                  <AppTextarea rows={2} value={editingProgressText} onChange={(event) => setEditingProgressText(event.target.value)} aria-label="Treść wpisu" />
                  <div><ButtonPrimary size="sm" onClick={() => saveProgressEdit(entry)}>Zapisz</ButtonPrimary><ButtonSecondary size="sm" onClick={() => { setEditingProgressId(null); setEditingProgressText(''); }}>Anuluj</ButtonSecondary></div>
                </div> : <p>{entry.entry_text}</p>}
              </li>;
            })}
          </ol>
          {!progressRows.length && <EmptyState title={orderId ? 'Brak wpisów postępu.' : 'Zapisz zlecenie, aby dodać postępy.'} />}
        </section>
      </div>}

      {visibleTab === 'estimate' && <div className="service-card-form">
        <section className="service-card-section">
          <div className="service-estimate-table" role="table" aria-label="Pozycje kosztorysu">
            <div className="service-estimate-row is-head" role="row"><span role="columnheader">Pozycja</span><span role="columnheader">Kwota</span><span /></div>
            {form.estimate_items.map((item) => <div className="service-estimate-row" role="row" key={item.id}>
              <AppInput value={item.name} onChange={(event) => updateEstimateItem(item.id, 'name', event.target.value)} aria-label="Nazwa pozycji" />
              <div className="money-input"><AppInput className="is-amount" value={item.amount} onChange={(event) => updateEstimateItem(item.id, 'amount', event.target.value)} aria-label="Kwota" /><span>zł</span></div>
              <AppButton variant="ghost" size="sm" aria-label="Usuń pozycję" title="Usuń pozycję" onClick={() => removeEstimateItem(item.id)}><X size={14} /></AppButton>
            </div>)}
            <div className="service-estimate-row is-new" role="row">
              <AppInput value={newEstimateItemName} onChange={(event) => setNewEstimateItemName(event.target.value)} placeholder="Nowa pozycja, np. wymiana matrycy" onKeyDown={(e) => e.key === 'Enter' && commitNewEstimateItem()} aria-label="Nazwa nowej pozycji" />
              <div className="money-input"><AppInput className="is-amount" value={newEstimateItemAmount} onChange={(event) => setNewEstimateItemAmount(event.target.value)} placeholder="0,00" onKeyDown={(e) => e.key === 'Enter' && commitNewEstimateItem()} aria-label="Kwota nowej pozycji" /><span>zł</span></div>
              <AppButton variant="secondary" size="sm" onClick={commitNewEstimateItem} disabled={!newEstimateItemName.trim() || !String(newEstimateItemAmount).trim()}><Plus size={14} />Dodaj</AppButton>
            </div>
          </div>
          <div className="service-estimate-summary">
            <FormField label="Status kosztorysu"><AppSelect value={form.estimate_status} onChange={(event) => update('estimate_status', event.target.value)}>{SERVICE_ESTIMATE_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</AppSelect></FormField>
            <div className="service-estimate-total"><small>Razem</small><strong>{formatServiceMoney(calculatedTotal)}</strong></div>
            {!isPhone && isSaved && onDocument && <AppButton variant="secondary" onClick={() => onDocument(currentRecord(), 'estimate')}><FileText size={15} />Drukuj kosztorys</AppButton>}
          </div>
        </section>
      </div>}

      {visibleTab === 'external' && <div className="service-card-form">
        <section className="service-card-section">
          <h3 className="service-card-section-title">Naprawa w serwisie zewnętrznym</h3>
          <div className="service-card-grid">
            <FormField className="sc-span-2" label="Serwis zewnętrzny"><AppSelect value={form.external_service} onChange={(event) => update('external_service', event.target.value)}><option value="">Brak (naprawa u nas)</option>{externalServices.map((service) => <option key={service} value={service}>{service}</option>)}</AppSelect></FormField>
            {field('external_rma_number', 'Numer zgłoszenia / RMA', { span: 2 })}
            {field('external_sent_date', 'Data wysłania', { type: 'date' })}
            {field('external_return_date', 'Data powrotu', { type: 'date' })}
            <FormField label="Koszt zewnętrzny"><div className="money-input"><AppInput className="is-amount" value={form.external_cost} onChange={(event) => update('external_cost', event.target.value)} placeholder="0,00" /><span>zł</span></div></FormField>
            {area('external_notes', 'Uwagi do serwisu zewnętrznego', { span: 4, rows: 3 })}
          </div>
        </section>
      </div>}

      {visibleTab === 'notes' && <div className="service-card-form">
        <section className="service-card-section">
          <div className="service-card-grid">
            {area('work_performed', 'Wykonane czynności (trafia na dokument wydania)', { span: 2, rows: 6 })}
            {area('internal_notes', 'Notatki wewnętrzne (tylko dla serwisu)', { span: 2, rows: 6 })}
          </div>
        </section>
        <section className="service-card-section">
          <h3 className="service-card-section-title">Zdjęcia i załączniki</h3>
          <div className="service-attachment-add">
            <AppInput value={newAttachmentName} onChange={(event) => setNewAttachmentName(event.target.value)} placeholder="Nazwa, np. Zdjęcie obudowy" aria-label="Nazwa załącznika" />
            <AppInput value={newAttachmentUrl} onChange={(event) => setNewAttachmentUrl(event.target.value)} placeholder="Link lub numer dokumentu" aria-label="Link załącznika" />
            <AppSelect value={newAttachmentType} onChange={(event) => setNewAttachmentType(event.target.value)} aria-label="Rodzaj załącznika"><option>Zdjęcie</option><option>Protokół</option><option>Inny</option></AppSelect>
            <AppButton variant="secondary" size="sm" onClick={addAttachment}><Plus size={14} />Dodaj</AppButton>
          </div>
          {form.attachments.length ? <ul className="service-attachment-list">
            {form.attachments.map((item, index) => <li key={`${item.name}-${index}`}>
              <span className="service-attachment-type">{item.type || 'Załącznik'}</span>
              <span className="service-attachment-name">{item.name || item.url}{item.url && item.name && item.url !== item.name ? <small>{item.url}</small> : null}</span>
              <AppButton variant="ghost" size="sm" aria-label="Usuń załącznik" title="Usuń załącznik" onClick={() => removeAttachment(index)}><X size={14} /></AppButton>
            </li>)}
          </ul> : <p className="service-card-muted">Brak załączników. Możesz zapisać nazwę, link albo numer dokumentu.</p>}
        </section>
      </div>}
    </div>
  </ResizableModalFrame>{overlay}</>;
}
