import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, Printer } from 'lucide-react';
import { ButtonPrimary, ButtonSecondary, EmptyState } from '../../design-system';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { isAppSettingsHydrated } from '../../services/appSettingsService';
import { buildRentalAgreementDocumentHtml, prepareServiceDocumentPrintHtml } from '../../documents/documentRender.js';
import { canCreateRentalAgreement } from './rentalAgreement.js';
import { normalizeFileNamePart, printHtmlInIframe } from '../../shared/exportTable.js';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';

export function DocumentPreviewModal({ html, title = 'Podgląd dokumentu', onClose, onPrint = null, onDownload = null, onGeneratePdf = null }) {
  const [zoomMode, setZoomMode] = useState('fit');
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

  const runPrint = () => (onPrint ?? (() => printHtmlInIframe(html)))();
  const runDownload = () => (onDownload ?? (() => printHtmlInIframe(html)))();
  const runGeneratePdf = () => (onGeneratePdf ?? (() => printHtmlInIframe(html)))();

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
      <ButtonSecondary onClick={runGeneratePdf}><FileText size={16} />Generuj PDF</ButtonSecondary>
      <ButtonSecondary onClick={runPrint}><Printer size={16} />Drukuj</ButtonSecondary>
      <ButtonPrimary onClick={runDownload}><Download size={16} />Pobierz PDF</ButtonPrimary>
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
    </div>
    <div ref={viewportRef} className="document-preview-canvas">
      <div className="document-preview-paper document-preview-paper--multipage" style={{ width: `${BASE_A4_WIDTH * activeScale}px`, height: `${contentHeight * activeScale}px` }}>
        <iframe ref={iframeRef} title={title} srcDoc={html} style={{ width: `${BASE_A4_WIDTH}px`, height: `${contentHeight}px`, transform: `scale(${activeScale})`, transformOrigin: 'top left' }} />
      </div>
    </div>
  </ResizableModalFrame>;
}

export function RentalAgreementModal({ rental, onClose }) {
  const documentSettingsReady = !isSupabaseConfigured || isAppSettingsHydrated();
  const previewHtml = useMemo(
    () => (documentSettingsReady ? buildRentalAgreementDocumentHtml(rental, { preview: true }) : ''),
    [rental, documentSettingsReady]
  );
  const printHtml = useMemo(
    () => prepareServiceDocumentPrintHtml(previewHtml, `Umowa_wypozyczenia_${normalizeFileNamePart(rental?.rental_number || 'DOC')}.pdf`),
    [previewHtml, rental]
  );
  if (!documentSettingsReady) {
    return <ResizableModalFrame
      className="rental-agreement-modal"
      storageKey="fixer-rental-agreement-modal"
      defaultSize={{ width: 640, height: 420 }}
      minSize={{ width: 480, height: 320 }}
      eyebrow="Dokument"
      title="Umowa wypożyczenia sprzętu"
      onClose={onClose}
      footer={<ButtonSecondary className="phone-hide" onClick={onClose}>Zamknij</ButtonSecondary>}
    >
      <EmptyState title="Ładowanie danych dokumentu" description="Poczekaj na synchronizację ustawień dokumentów z bazą, a następnie otwórz umowę ponownie." />
    </ResizableModalFrame>;
  }
  const disabled = !canCreateRentalAgreement(rental);
  const printDocument = () => printHtmlInIframe(printHtml);

  if (disabled) {
    return <ResizableModalFrame
      className="rental-agreement-modal"
      storageKey="fixer-rental-agreement-modal"
      defaultSize={{ width: 640, height: 420 }}
      minSize={{ width: 480, height: 320 }}
      eyebrow="Dokument"
      title="Umowa wypożyczenia sprzętu"
      onClose={onClose}
      footer={<ButtonSecondary className="phone-hide" onClick={onClose}>Zamknij</ButtonSecondary>}
    >
      <EmptyState title="Nie można przygotować umowy" description="Umowa wymaga wybranego klienta i przynajmniej jednej pozycji sprzętu." />
    </ResizableModalFrame>;
  }

  return <DocumentPreviewModal
    html={previewHtml}
    title="Umowa wypożyczenia sprzętu"
    onClose={onClose}
    onPrint={printDocument}
    onDownload={printDocument}
    onGeneratePdf={printDocument}
  />;
}
