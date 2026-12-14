import React, { useEffect, useRef, useState } from 'react';
import { useSaveLock } from '../../shared/useSaveLock.js';
import { CheckCircle2, Barcode } from 'lucide-react';
import { AppInput, AppSelect, AppTextarea, ButtonPrimary, ButtonSecondary, EmptyState, AppNotice } from '../../design-system';
import { DEFAULT_CONFIG_DICTIONARIES, getActiveConfigDictionaryNames } from '../../documents/numbering.js';
import { equipmentMatchesScannerCode } from './rentalAvailability.js';
import { getRentalItemBrand, getRentalItemModel } from './rentalHelpers.jsx';
import { getRentalBaseItems } from './rentalMoney.js';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';
import { StatusPill } from '../../shared/statusColors.jsx';

export function RentalReturnModal({ rental, returnConditions = getActiveConfigDictionaryNames('returnConditions'), onClose, onConfirm, notice = '' }) {
  const { saving, runLocked } = useSaveLock();
  const returnConditionOptions = returnConditions.length ? returnConditions : DEFAULT_CONFIG_DICTIONARIES.returnConditions;
  const warningConditions = new Set(['Uszkodzony', 'Wymaga kontroli', 'Serwis']);
  const baseItems = getRentalBaseItems(rental);
  const initiallyReturnedIds = baseItems.filter((item) => item.status !== 'issued').map((item) => item.id).filter(Boolean);
  const [returnedItemIds, setReturnedItemIds] = useState(() => new Set(initiallyReturnedIds));
  const [returnDetails, setReturnDetails] = useState(() => Object.fromEntries(baseItems.map((item) => [item.id, { condition: 'Sprawny', notes: '' }])));
  const [returnScanValue, setReturnScanValue] = useState('');
  const [returnScanNotice, setReturnScanNotice] = useState(null);
  const [scanHighlightedItemId, setScanHighlightedItemId] = useState('');
  const [printProtocol, setPrintProtocol] = useState(true);
  const returnScannerRef = useRef(null);
  const returnRowRefs = useRef({});
  const returnedCount = returnedItemIds.size;
  const totalCount = baseItems.length;
  const hasIssuedSelection = baseItems.some((item) => item.status === 'issued' && returnedItemIds.has(item.id));
  const allReturned = totalCount > 0 && returnedCount === totalCount;

  const toggleReturnItem = (item) => {
    if (!item.id || item.status !== 'issued') return;
    setReturnedItemIds((current) => {
      const next = new Set(current);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  };
  const markAllReturned = () => {
    setReturnedItemIds((current) => new Set([...current, ...baseItems.filter((item) => item.id && item.status === 'issued').map((item) => item.id)]));
  };
  const updateReturnDetail = (itemId, key, value) => {
    setReturnDetails((current) => ({
      ...current,
      [itemId]: {
        condition: current[itemId]?.condition ?? 'Sprawny',
        notes: current[itemId]?.notes ?? '',
        [key]: value
      }
    }));
  };
  const focusReturnScanner = () => window.setTimeout(() => returnScannerRef.current?.focus(), 0);
  const showReturnScanNotice = (message, tone = 'info') => {
    setReturnScanNotice({ message, tone });
    window.setTimeout(() => setReturnScanNotice((current) => current?.message === message ? null : current), 2600);
  };
  const handleReturnScan = (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const code = returnScanValue.trim();
    if (!code) {
      focusReturnScanner();
      return;
    }
    const matches = baseItems.filter((item) => equipmentMatchesScannerCode({
      barcode: item.barcode_snapshot,
      serial: item.serial_snapshot,
      inventory_number: item.inventory_number_snapshot
    }, code));
    const item = matches[0];
    setReturnScanValue('');
    if (!item) {
      showReturnScanNotice('Sprzęt nie znajduje się w aktywnych wypożyczeniach.', 'error');
      focusReturnScanner();
      return;
    }
    if (item.status !== 'issued' || initiallyReturnedIds.includes(item.id)) {
      setScanHighlightedItemId(item.id);
      returnRowRefs.current[item.id]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      showReturnScanNotice('Zwrot tego sprzętu został już zarejestrowany.', 'warning');
      focusReturnScanner();
      return;
    }
    if (returnedItemIds.has(item.id)) {
      setScanHighlightedItemId(item.id);
      returnRowRefs.current[item.id]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      showReturnScanNotice('Zwrot tego sprzętu został już zarejestrowany.', 'warning');
      focusReturnScanner();
      return;
    }
    setReturnedItemIds((current) => new Set([...current, item.id]));
    setScanHighlightedItemId(item.id);
    returnRowRefs.current[item.id]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    showReturnScanNotice('Zarejestrowano zwrot sprzętu.', 'success');
    focusReturnScanner();
  };

  const confirmReturn = (...args) => runLocked(() => confirmReturnNow(...args));
  const confirmReturnNow = () => {
    const newlyReturnedIds = baseItems
      .filter((item) => item.status === 'issued' && returnedItemIds.has(item.id))
      .map((item) => item.id);
    const details = Object.fromEntries(newlyReturnedIds.map((id) => [id, returnDetails[id] ?? { condition: 'Sprawny', notes: '' }]));
    return onConfirm(rental, newlyReturnedIds, returnedCount, totalCount, { details, printProtocol });
  };

  useEffect(() => {
    focusReturnScanner();
  }, []);

  return <ResizableModalFrame className="rental-return-modal rental-return-card" storageKey="fixer-rental-return-modal-v2" defaultSize={{ width: 1000, height: 680 }} minSize={{ width: 680, height: 460 }} eyebrow="Zwrot" title="Rejestracja zwrotu" onClose={onClose} footer={<><ButtonSecondary className="rental-return-all" onClick={markAllReturned} disabled={allReturned}><CheckCircle2 size={16} />Zaznacz wszystkie</ButtonSecondary><ButtonSecondary onClick={onClose}>Anuluj</ButtonSecondary><ButtonPrimary onClick={confirmReturn} disabled={saving || (!hasIssuedSelection && !allReturned)}><CheckCircle2 size={16} />Zatwierdź zwrot</ButtonPrimary></>}>
    {notice && <AppNotice variant="error" className="service-form-notice">{notice}</AppNotice>}
    <div className="rental-return-summary">
      <strong>{rental.rental_number}</strong>
      <span>{rental.clients?.name ?? '—'}</span>
      <em>Zwrócono {returnedCount} z {totalCount}</em>
      <label className="settings-check compact-check rental-return-print phone-hide"><input type="checkbox" checked={printProtocol} onChange={(event) => setPrintProtocol(event.target.checked)} />Pokaż protokół zwrotu</label>
    </div>
    <div className="rental-scanner-strip rental-return-scanner-strip">
      <label className="rental-scanner-field">
        <Barcode size={16} />
        <span>Skanuj zwracany sprzęt</span>
        <AppInput ref={returnScannerRef} value={returnScanValue} onChange={(event) => setReturnScanValue(event.target.value)} onKeyDown={handleReturnScan} placeholder="Kod / SN / nr inw. + Enter" autoComplete="off" />
      </label>
      {returnScanNotice && <div className={`rental-scanner-notice ${returnScanNotice.tone}`}>{returnScanNotice.message}</div>}
    </div>
    <div className="rental-return-list" role="list">
      {baseItems.map((item) => {
        const returned = returnedItemIds.has(item.id);
        const locked = item.status !== 'issued';
        const detail = returnDetails[item.id] ?? { condition: 'Sprawny', notes: '' };
        const warning = warningConditions.has(detail.condition);
        return <div key={item.id ?? item.equipment_id} ref={(node) => { if (item.id) returnRowRefs.current[item.id] = node; }} role="listitem" className={`rental-return-row ${returned ? 'returned' : ''} ${locked ? 'locked' : ''} ${warning ? 'warning' : ''} ${scanHighlightedItemId === item.id ? 'scan-highlight' : ''}`.trim()} onClick={() => toggleReturnItem(item)}>
          <div className="rental-return-check">{returned ? <CheckCircle2 size={18} /> : null}</div>
          <div className="rental-return-name">
            <strong>{item.name_snapshot || 'Sprzęt'}</strong>
            <small>{[getRentalItemBrand(item), getRentalItemModel(item)].filter(Boolean).join(' ') || '—'} · SN: {item.serial_snapshot || '—'} · Kod: {item.barcode_snapshot || item.inventory_number_snapshot || '—'}</small>
          </div>
          <label className="rental-return-condition" onClick={(event) => event.stopPropagation()}>
            <span>Stan zwrotu</span>
            <AppSelect value={detail.condition} onChange={(event) => updateReturnDetail(item.id, 'condition', event.target.value)} disabled={locked}>
              {returnConditionOptions.map((option) => <option key={option} value={option}>{option}</option>)}
            </AppSelect>
          </label>
          <label className="rental-return-notes" onClick={(event) => event.stopPropagation()}>
            <span>Uwagi</span>
            <AppTextarea value={detail.notes} onChange={(event) => updateReturnDetail(item.id, 'notes', event.target.value)} placeholder="np. zwrot kompletny" disabled={locked} />
          </label>
          <div className="rental-return-status"><StatusPill value={returned ? warning ? 'Zwrócono · uwaga' : 'Zwrócono' : 'Nie zwrócono'} /></div>
        </div>;
      })}
      {!baseItems.length && <EmptyState title="Brak sprzętu w wypożyczeniu." />}
    </div>
  </ResizableModalFrame>;
}
