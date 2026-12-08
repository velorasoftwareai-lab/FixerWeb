import React, { useEffect, useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTable, ButtonPrimary, ButtonSecondary, ModalFrame, FormField, EmptyState, AppNotice, AppSearchInput } from '../../design-system';
import { getEquipmentKey, isEquipmentSet, renderEquipmentNameWithBadge } from '../equipment/equipmentHelpers.jsx';
import { normalizeRentalItemPriceDraft } from './rentalMoney.js';
import { DataTable } from '../../shared/DataTable.jsx';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';
import { StatusPill, renderEquipmentStatusCell } from '../../shared/statusColors.jsx';
import { useStoredState } from '../../shared/storage.js';

export function RentalManualItemModal({ onClose, onConfirm }) {
  const [form, setForm] = useState({ name: '', quantity: '1', identifier: '', condition: '', price_day: '' });
  const [error, setError] = useState('');
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = () => {
    const name = form.name.trim();
    if (!name) {
      setError('Wpisz nazwę pozycji.');
      return;
    }
    const parsedQuantity = Number.parseInt(form.quantity, 10);
    const quantity = Number.isFinite(parsedQuantity) && parsedQuantity > 0 ? parsedQuantity : 1;
    const price = form.price_day ? normalizeRentalItemPriceDraft(form.price_day) : '';
    if (form.price_day && !price) {
      setError('Wpisz poprawną cenę netto za dzień.');
      return;
    }
    onConfirm({
      name_snapshot: quantity > 1 ? `${name} (${quantity} szt.)` : name,
      serial_snapshot: form.identifier.trim(),
      condition_out: form.condition.trim(),
      price_day: price
    });
  };

  return <ModalFrame
    className="rental-manual-item-modal"
    eyebrow="Wypożyczenia"
    title="Dodaj pozycję ręcznie"
    onClose={onClose}
    footer={<><ButtonSecondary className="phone-hide" onClick={onClose}>Anuluj</ButtonSecondary><ButtonPrimary onClick={submit}><Plus size={16} />Dodaj pozycję</ButtonPrimary></>}
  >
    {error && <AppNotice variant="error" className="service-form-notice">{error}</AppNotice>}
    <AppNotice variant="info">Pozycja zostanie zapisana tylko w tym wypożyczeniu i nie utworzy kartoteki sprzętu w magazynie.</AppNotice>
    <div className="rental-manual-item-grid">
      <FormField label="Nazwa / opis"><AppInput value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="np. Kabel XLR 10 m" autoFocus /></FormField>
      <FormField label="Liczba sztuk"><AppInput type="number" min="1" step="1" value={form.quantity} onChange={(event) => update('quantity', event.target.value)} /></FormField>
      <FormField label="Oznaczenie (opcjonalnie)"><AppInput value={form.identifier} onChange={(event) => update('identifier', event.target.value)} placeholder="np. czarny, skrzynia nr 2" /></FormField>
      <FormField label="Stan przy wydaniu (opcjonalnie)"><AppInput value={form.condition} onChange={(event) => update('condition', event.target.value)} placeholder="np. sprawny" /></FormField>
      <FormField label="Cena netto / dzień (opcjonalnie)"><AppInput value={form.price_day} onChange={(event) => update('price_day', event.target.value)} placeholder="np. 10,00" /></FormField>
    </div>
  </ModalFrame>;
}

export function RentalEquipmentPreviewModal({ equipment, onClose }) {
  const rows = [
    ['Typ', isEquipmentSet(equipment) ? 'Zestaw' : 'Sprzęt'],
    ['Kategoria', equipment.category || '—'],
    ['Marka / model', [equipment.brand, equipment.model].filter(Boolean).join(' ') || '—'],
    ['Numer seryjny', equipment.serial || '—'],
    ['Kod / nr inw.', equipment.barcode || equipment.inventory_number || '—'],
    ['Lokalizacja', equipment.location || '—'],
    ['Kaucja', equipment.deposit || '—'],
    ['Cena / dzień', equipment.price_day || '—']
  ];

  return <ModalFrame className="rental-equipment-preview-modal" eyebrow="Sprzęt" title={equipment.name || 'Podgląd sprzętu'} onClose={onClose} footer={<ButtonSecondary onClick={onClose}>Zamknij</ButtonSecondary>}>
    <div className="rental-equipment-preview-status"><StatusPill value={equipment.status || '—'} /></div>
    <AppTable className="rental-equipment-preview-table">
      <tbody>{rows.map(([label, value]) => <tr key={label}><th>{label}</th><td>{value}</td></tr>)}</tbody>
    </AppTable>
  </ModalFrame>;
}

// Kafelek klienta w oknach dokumentów. Zasada programu (docs/STANDARD_WYGLADU.md):
// kliknięcie w kafelek otwiera kartotekę klienta, zmiana klienta tylko przyciskiem „Zmień”.
export function ClientChoiceCard({ client, onOpen, onChange, onClick, onClear = null, className = '' }) {
  const contact = [client?.phone, client?.email].filter(Boolean);
  const change = onChange ?? onClick;
  if (!client) {
    return <button type="button" className={`client-choice-card ${className}`.trim()} onClick={change}>
      <span>Klient</span>
      <strong>Wybierz klienta</strong>
      <small>Kliknij, aby wybrać z listy</small>
      <em>Wybierz</em>
    </button>;
  }
  return <div className={`client-choice-card selected has-actions ${onClear ? 'has-clear' : ''} ${className}`.trim()}>
    <button type="button" className="client-choice-open" onClick={onOpen ?? change} title={onOpen ? 'Otwórz kartotekę klienta' : 'Zmień klienta'}>
      <span>Klient</span>
      <strong>{client.name || 'Klient bez nazwy'}</strong>
      <small>{contact.length ? contact.join(' · ') : 'brak telefonu i e-maila'}</small>
    </button>
    {change && <button type="button" className="client-choice-change" onClick={change}>Zmień</button>}
    {onClear && <button type="button" className="client-choice-change client-choice-clear" onClick={onClear} aria-label="Usuń powiązanie z klientem" title="Usuń powiązanie z klientem"><X size={14} /></button>}
  </div>;
}

export function ClientPickerModal({ clients, selectedClientId, onClose, onConfirm, onCreateClient = null }) {
  const [filters, setFilters] = useStoredState('fixer-client-picker-filters', { query: '' });

  const filteredClients = useMemo(() => {
    const text = String(filters.query ?? '').trim().toLocaleLowerCase('pl');
    return clients
      .filter((client) => {
        const searchable = [client.name, client.type, client.client_kind, client.phone, client.email, client.city, client.nip].filter(Boolean).join(' ').toLocaleLowerCase('pl');
        return !text || searchable.includes(text);
      });
  }, [clients, filters]);

  const clientPickerColumns = [
    { key: 'name', label: 'Nazwa', align: 'left', renderCell: (client) => <div className="service-device-cell client-picker-name"><strong>{client.name}{client.id === selectedClientId && <span className="client-picker-current">obecny</span>}</strong><small>{[client.type, client.city].filter(Boolean).join(' · ') || '—'}</small></div> },
    { key: 'client_kind', label: 'Rodzaj', align: 'left', width: 150 },
    { key: 'phone', label: 'Telefon', align: 'left', width: 140 },
    { key: 'email', label: 'E-mail', align: 'left' },
    { key: 'nip', label: 'NIP', align: 'left', width: 116 }
  ];

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return <ResizableModalFrame className="shared-picker-modal client-picker-modal" storageKey="fixer-client-picker-modal" defaultSize={{ width: 980, height: 640 }} minSize={{ width: 720, height: 480 }} eyebrow="Klienci" title="Wybierz klienta" onClose={onClose} footer={<ButtonSecondary className="phone-hide" onClick={onClose}>Anuluj</ButtonSecondary>}>
      <div className="shared-picker-toolbar">
        <FormField label="Szukaj"><AppSearchInput value={filters.query ?? ''} onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))} placeholder="Nazwa, telefon, miasto, NIP…" autoFocus /></FormField>
        {onCreateClient && <AppButton variant="primary" size="sm" className="compact-button picker-create-button" onClick={onCreateClient}><Plus size={15} />Nowy klient</AppButton>}
      </div>
      <div className="shared-picker-table-shell">
        {filteredClients.length ? <DataTable storageKey="client-picker-table-v3" columns={clientPickerColumns} rows={filteredClients} onOpen={onConfirm} onRowClick={(client) => onConfirm(client)} openLabel="Wybierz klienta" enableSelectionActions={false} getRowClassName={(client) => client.id === selectedClientId ? 'client-picker-current-row' : ''} /> : <EmptyState title="Brak klientów spełniających kryteria wyszukiwania." />}
      </div>
    </ResizableModalFrame>;
}

export function EquipmentPickerModal({ title = 'Wybierz sprzęt', availableItems, selectedIds = [], initialQuery = '', onClose, onConfirm, onBeforeSelectItem, onSelectBlocked }) {
  const [filters, setFilters] = useStoredState('fixer-equipment-picker-filters', { query: '', category: 'all', status: 'all', location: 'all', sort: 'name' });
  const [selectedKeys, setSelectedKeys] = useState(() => new Set(selectedIds.map(String)));
  const [selectionAnchorKey, setSelectionAnchorKey] = useState(null);

  useEffect(() => {
    if (!initialQuery) return;
    setFilters((current) => ({ ...current, query: initialQuery }));
  }, [initialQuery]);

  const categories = useMemo(() => [...new Set(availableItems.map((item) => item.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pl')), [availableItems]);
  const statuses = useMemo(() => [...new Set(availableItems.map((item) => item.status).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pl')), [availableItems]);
  const locations = useMemo(() => [...new Set(availableItems.map((item) => item.location).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pl')), [availableItems]);

  const filteredItems = useMemo(() => {
    const text = String(filters.query ?? '').trim().toLocaleLowerCase('pl');
    return availableItems
      .filter((item) => {
        const matchesCategory = (filters.category ?? 'all') === 'all' || item.category === filters.category;
        const matchesStatus = (filters.status ?? 'all') === 'all' || item.status === filters.status;
        const matchesLocation = (filters.location ?? 'all') === 'all' || item.location === filters.location;
        const searchable = [item.name, item.category, item.brand, item.model, item.serial, item.inventory_number, item.barcode, item.location, item.status].filter(Boolean).join(' ').toLocaleLowerCase('pl');
        return matchesCategory && matchesStatus && matchesLocation && (!text || searchable.includes(text));
      })
      .sort((left, right) => String(left[filters.sort ?? 'name'] ?? '').localeCompare(String(right[filters.sort ?? 'name'] ?? ''), 'pl', { numeric: true, sensitivity: 'base' }));
  }, [availableItems, filters]);

  const selectedItems = availableItems.filter((item) => selectedKeys.has(String(getEquipmentKey(item))));
  const visibleAllSelected = filteredItems.length > 0 && filteredItems.every((item) => selectedKeys.has(String(getEquipmentKey(item))));
  const pickerRows = filteredItems.map((item) => ({
    ...item,
    picker_selected: selectedKeys.has(String(getEquipmentKey(item))) ? 'Tak' : '',
    item_type_display: isEquipmentSet(item) ? 'Zestaw' : (item.category || '—'),
    code_display: item.barcode || item.inventory_number || '—'
  }));
  const pickerColumns = [
    { key: 'name', label: 'Nazwa', renderCell: (row) => renderEquipmentNameWithBadge(row) },
    { key: 'item_type_display', label: 'Kategoria' },
    { key: 'brand', label: 'Marka' },
    { key: 'model', label: 'Model' },
    { key: 'serial', label: 'Numer seryjny' },
    { key: 'code_display', label: 'Kod' },
    { key: 'status', label: 'Status', renderCell: renderEquipmentStatusCell },
    { key: 'location', label: 'Lokalizacja' }
  ];

  const toggleItem = (item) => {
    const key = String(getEquipmentKey(item));
    setSelectedKeys((current) => {
      if (current.has(key)) {
        const next = new Set(current);
        next.delete(key);
        return next;
      }
      if (onBeforeSelectItem && !onBeforeSelectItem(item)) {
        queueMicrotask(() => onSelectBlocked?.(item));
        return current;
      }
      const next = new Set(current);
      next.add(key);
      return next;
    });
  };

  const selectPickerRow = (item, event) => {
    if (event?.detail > 1) return;
    if (event?.shiftKey) window.getSelection?.()?.removeAllRanges();
    const targetKey = String(getEquipmentKey(item));
    if (!event?.shiftKey || !selectionAnchorKey) {
      setSelectionAnchorKey(targetKey);
      toggleItem(item);
      return;
    }
    const anchorIndex = pickerRows.findIndex((row) => String(getEquipmentKey(row)) === selectionAnchorKey);
    const targetIndex = pickerRows.findIndex((row) => String(getEquipmentKey(row)) === targetKey);
    if (anchorIndex < 0 || targetIndex < 0) {
      setSelectionAnchorKey(targetKey);
      toggleItem(item);
      return;
    }
    const start = Math.min(anchorIndex, targetIndex);
    const end = Math.max(anchorIndex, targetIndex);
    const range = pickerRows.slice(start, end + 1);
    const blockedItem = range.find((row) => {
      const key = String(getEquipmentKey(row));
      return !selectedKeys.has(key) && onBeforeSelectItem && !onBeforeSelectItem(row);
    });
    if (blockedItem) onSelectBlocked?.(blockedItem);
    setSelectedKeys((current) => {
      const next = new Set(current);
      range.forEach((row) => {
        const key = String(getEquipmentKey(row));
        if (next.has(key) || !onBeforeSelectItem || onBeforeSelectItem(row)) next.add(key);
      });
      return next;
    });
  };

  const toggleVisible = () => {
    if (visibleAllSelected) {
      setSelectedKeys((current) => {
        const next = new Set(current);
        filteredItems.forEach((item) => next.delete(String(getEquipmentKey(item))));
        return next;
      });
      return;
    }
    const blockedItem = filteredItems.find((item) => {
      const itemKey = String(getEquipmentKey(item));
      return !selectedKeys.has(itemKey) && onBeforeSelectItem && !onBeforeSelectItem(item);
    });
    if (blockedItem) {
      onSelectBlocked?.(blockedItem);
    }
    setSelectedKeys((current) => {
      const next = new Set(current);
      filteredItems.forEach((item) => {
        const itemKey = String(getEquipmentKey(item));
        if (next.has(itemKey)) return;
        if (onBeforeSelectItem && !onBeforeSelectItem(item)) return;
        next.add(itemKey);
      });
      return next;
    });
  };

  const clearFilters = () => {
    setFilters({ query: '', category: 'all', status: 'all', location: 'all', sort: 'name' });
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return <ResizableModalFrame className="shared-picker-modal equipment-picker-modal" storageKey="fixer-equipment-picker-modal" defaultSize={{ width: 1080, height: 720 }} minSize={{ width: 760, height: 520 }} eyebrow="Sprzęt" title={title} onClose={onClose} footer={<><ButtonSecondary className="phone-hide" onClick={onClose}>Anuluj</ButtonSecondary><ButtonPrimary onClick={() => onConfirm(selectedItems)} disabled={!selectedItems.length}><Plus size={16} />Dodaj wybrane</ButtonPrimary></>}>
      <div className="equipment-picker-toolbar">
        <FormField label="Szukaj"><AppSearchInput value={filters.query ?? ''} onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))} placeholder="Nazwa, marka, model, SN, kod" autoFocus /></FormField>
        <FormField label="Kategoria"><AppSelect value={filters.category ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, category: event.target.value }))}><option value="all">Wszystkie</option>{categories.map((item) => <option key={item} value={item}>{item}</option>)}</AppSelect></FormField>
        <FormField label="Status"><AppSelect value={filters.status ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}><option value="all">Wszystkie</option>{statuses.map((item) => <option key={item} value={item}>{item}</option>)}</AppSelect></FormField>
        <FormField label="Lokalizacja"><AppSelect value={filters.location ?? 'all'} onChange={(event) => setFilters((current) => ({ ...current, location: event.target.value }))}><option value="all">Wszystkie</option>{locations.map((item) => <option key={item} value={item}>{item}</option>)}</AppSelect></FormField>
        <FormField label="Sortuj"><AppSelect value={filters.sort ?? 'name'} onChange={(event) => setFilters((current) => ({ ...current, sort: event.target.value }))}><option value="name">Nazwa</option><option value="category">Kategoria</option><option value="status">Status</option><option value="location">Lokalizacja</option></AppSelect></FormField>
        <AppButton variant="secondary" className="filter-clear-button" onClick={clearFilters}>Wyczyść</AppButton>
      </div>
      <div className="set-picker-summary"><strong>{selectedItems.length} zaznaczono</strong><span>{filteredItems.length} z {availableItems.length} dostępnych pozycji</span></div>
      <div className="shared-picker-table-shell" tabIndex={0} onKeyDown={(event) => { if (event.key === 'Enter' && selectedItems.length) onConfirm(selectedItems); }}>
        <div className="picker-visible-toggle"><AppButton variant="ghost" size="sm" className="compact-table-button" onClick={toggleVisible}>{visibleAllSelected ? 'Odznacz widoczne' : 'Zaznacz widoczne'}</AppButton><span>Kliknij pozycję lub użyj Shift+klik, aby zaznaczyć zakres.</span></div>
        {pickerRows.length ? <DataTable storageKey="equipment-picker-table" columns={pickerColumns} rows={pickerRows} onRowClick={selectPickerRow} enableSelectionActions={false} enableShiftRangeSelection getRowClassName={(item) => selectedKeys.has(String(getEquipmentKey(item))) ? 'selected-row' : ''} /> : <EmptyState title="Brak pozycji spełniających aktualne filtry." />}
      </div>
    </ResizableModalFrame>;
}

export function RentalEquipmentBlockedDialog({ message, onClose }) {
  return <ModalFrame
    className="confirm-dialog"
    title="Sprzęt niedostępny"
    onClose={onClose}
    footer={<ButtonPrimary size="sm" onClick={onClose}>Rozumiem</ButtonPrimary>}
  >
    {message && <p className="confirm-dialog-message">{message}</p>}
  </ModalFrame>;
}
