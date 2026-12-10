import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Printer, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { AppButton, ButtonPrimary, ButtonSecondary, EmptyState } from '../../design-system';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { isAppSettingsHydrated } from '../../services/appSettingsService';
import { buildPrintDocumentHtml } from '../../documents/printDocument.js';
import { EQUIPMENT_COLUMN_OPTIONS, getHideableGroups, getPrintDocumentKind, getPrintDocumentSettings, normalizePrintDocumentConfig } from '../../documents/printDocumentSettings.js';
import { canCreateRentalAgreement } from './rentalAgreement.js';
import { printHtmlInIframe } from '../../shared/exportTable.js';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';

export function DocumentPreviewModal({ html, title = 'Podgląd dokumentu', onClose, onPrint = null, onDownload = null, onGeneratePdf = null, elementsPanel = null }) {
  const [zoomMode, setZoomMode] = useState('fit');
  const [elementsOpen, setElementsOpen] = useState(false);
  const [fitScale, setFitScale] = useState(1);
  const [contentHeight, setContentHeight] = useState(1123);
  const viewportRef = useRef(null);
  const iframeRef = useRef(null);
  const BASE_A4_WIDTH = 794;
  const BASE_A4_HEIGHT = 1123;

  useEffect(() => {
    const computeFit = () => {
      const node = viewportRef.current;
      if (!node) return;
      const w = Math.max(320, node.clientWidth - 24);
      const scale = Math.min(w / BASE_A4_WIDTH, 1);
      setFitScale(Math.max(0.3, scale));
    };
    computeFit();
    const observer = new ResizeObserver(computeFit);
    if (viewportRef.current) observer.observe(viewportRef.current);
    window.addEventListener('resize', computeFit);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', computeFit);
    };
  }, []);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return undefined;
    const measure = () => {
      try {
        const doc = iframe.contentDocument;
        const nextHeight = Math.max(BASE_A4_HEIGHT, doc?.documentElement?.scrollHeight ?? doc?.body?.scrollHeight ?? BASE_A4_HEIGHT);
        setContentHeight(nextHeight);
      } catch {
        setContentHeight(BASE_A4_HEIGHT);
      }
    };
    iframe.addEventListener('load', measure);
    return () => iframe.removeEventListener('load', measure);
  }, [html]);

  const activeScale = zoomMode === 'fit'
    ? fitScale
    : zoomMode === '50'
      ? 0.5
      : zoomMode === '75'
        ? 0.75
        : 1;

  // Jeden przycisk: okno drukowania przeglądarki pozwala wydrukować albo zapisać PDF.
  const runPrint = () => (onPrint ?? (() => printHtmlInIframe(html)))();

  return <ResizableModalFrame
    className="document-preview-modal"
    storageKey="fixer-document-preview-modal-v2"
    defaultSize={{ width: 1280, height: 900 }}
    minSize={{ width: 940, height: 680 }}
    eyebrow="Podgląd"
    title={title}
    onClose={onClose}
    footer={<>
      <ButtonSecondary className="phone-hide" onClick={onClose}>Zamknij</ButtonSecondary>
      <ButtonPrimary onClick={runPrint}><Printer size={16} />Drukuj / zapisz PDF</ButtonPrimary>
    </>}
  >
    <div className="document-preview-toolbar">
      <span>Zoom</span>
      {[
        ['50', '50%'],
        ['75', '75%'],
        ['100', '100%'],
        ['fit', 'Dopasuj']
      ].map(([id, label]) => <button key={id} type="button" className={zoomMode === id ? 'active' : ''} onClick={() => setZoomMode(id)}>{label}</button>)}
      {elementsPanel && <button type="button" className={`document-preview-elements-toggle ${elementsOpen ? 'active' : ''}`} aria-expanded={elementsOpen} onClick={() => setElementsOpen((open) => !open)}><SlidersHorizontal size={14} />Pokaż / ukryj elementy</button>}
    </div>
    {elementsPanel && elementsOpen && <div className="document-preview-elements" data-window-no-grow>{elementsPanel}</div>}
    <div ref={viewportRef} className="document-preview-canvas">
      <div className="document-preview-paper document-preview-paper--multipage" style={{ width: `${BASE_A4_WIDTH * activeScale}px`, height: `${contentHeight * activeScale}px` }}>
        <iframe ref={iframeRef} title={title} srcDoc={html} style={{ width: `${BASE_A4_WIDTH}px`, height: `${contentHeight}px`, transform: `scale(${activeScale})`, transformOrigin: 'top left' }} />
      </div>
    </div>
  </ResizableModalFrame>;
}

// Podgląd i wydruk każdego dokumentu (wspólny wzór z src/documents/printDocument.js).
export function PrintDocumentModal({ kindId, record, client = null, onClose }) {
  const documentSettingsReady = !isSupabaseConfigured || isAppSettingsHydrated();
  const kind = getPrintDocumentKind(kindId);
  const settings = useMemo(() => (documentSettingsReady ? getPrintDocumentSettings() : null), [documentSettingsReady]);
  const defaultConfig = useMemo(() => normalizePrintDocumentConfig(kind.id, settings?.docs?.[kind.id]), [kind.id, settings]);
  const [config, setConfig] = useState(defaultConfig);
  useEffect(() => { setConfig(defaultConfig); }, [defaultConfig]);
  const html = useMemo(
    () => (settings && record ? buildPrintDocumentHtml(kind.id, record, { client, settings: { ...settings, docs: { ...settings.docs, [kind.id]: config } } }) : ''),
    [kind.id, record, client, settings, config]
  );
  const blocked = !documentSettingsReady
    ? ['Ładowanie danych dokumentu', 'Poczekaj chwilę, aż ustawienia dokumentów wczytają się z bazy, i otwórz dokument ponownie.']
    : (kind.group === 'Wypożyczenia' && !canCreateRentalAgreement(record))
      ? ['Nie można przygotować dokumentu', 'Dokument wymaga wybranego klienta i przynajmniej jednej pozycji sprzętu.']
      : null;
  if (blocked) {
    return <ResizableModalFrame
      className="rental-agreement-modal"
      storageKey="fixer-rental-agreement-modal"
      defaultSize={{ width: 640, height: 420 }}
      minSize={{ width: 480, height: 320 }}
      eyebrow="Dokument"
      title={kind.label}
      onClose={onClose}
      footer={<ButtonSecondary className="phone-hide" onClick={onClose}>Zamknij</ButtonSecondary>}
    >
      <EmptyState title={blocked[0]} description={blocked[1]} />
    </ResizableModalFrame>;
  }
  return <DocumentPreviewModal html={html} title={kind.label} onClose={onClose} elementsPanel={<PrintElementChecks kind={kind} config={config} defaultConfig={defaultConfig} onChange={setConfig} />} />;
}

// Wybór elementów tylko dla tego jednego wydruku. Startuje z ustawień (Ustawienia › Wzory dokumentów)
// i niczego nie zapisuje. Zaznaczone = widoczne na wydruku.
function PrintElementChecks({ kind, config, defaultConfig, onChange }) {
  const changed = JSON.stringify(config) !== JSON.stringify(defaultConfig);
  const toggleIn = (group, key) => onChange({ ...config, [group]: { ...config[group], [key]: !config[group][key] } });
  const toggleHidden = (key) => {
    const next = { ...(config.hidden ?? {}) };
    if (next[key]) delete next[key];
    else next[key] = true;
    onChange({ ...config, hidden: next });
  };
  const check = (key, label, checked, onToggle) => <label key={key} className="settings-check compact-check"><input type="checkbox" checked={checked} onChange={onToggle} />{label}</label>;
  const groups = [
    { title: 'Co pokazać na dokumencie', items: kind.sections.map(([key, label]) => check(`s-${key}`, label, config.sections[key] !== false, () => toggleIn('sections', key))) },
    ...(kind.hasColumns ? [{ title: 'Kolumny tabeli sprzętu', items: EQUIPMENT_COLUMN_OPTIONS.map((column) => check(`c-${column.key}`, column.label, Boolean(config.columns[column.key]), () => toggleIn('columns', column.key))) }] : []),
    ...getHideableGroups(kind.id).map((group) => ({ title: group.title, items: group.items.map(([key, label]) => check(`h-${key}`, label, !config.hidden?.[key], () => toggleHidden(key))) }))
  ];
  return <>
    <div className="document-preview-elements-head">
      <span>Zmiany dotyczą tylko tego wydruku. Stałe ustawienia: Ustawienia › Dokumenty.</span>
      <AppButton variant="secondary" size="sm" disabled={!changed} onClick={() => onChange(defaultConfig)}><RotateCcw size={14} />Jak w ustawieniach</AppButton>
    </div>
    <div className="document-preview-elements-groups">
      {groups.map((group) => <section key={group.title}>
        <h4>{group.title}</h4>
        <div className="doc-tpl-checks">{group.items}</div>
      </section>)}
    </div>
  </>;
}

export function RentalAgreementModal({ rental, onClose }) {
  return <PrintDocumentModal kindId="rentalAgreement" record={rental} onClose={onClose} />;
}
