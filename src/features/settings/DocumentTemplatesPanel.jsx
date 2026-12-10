import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Palette, Printer, RotateCcw, Save } from 'lucide-react';
import { AppButton, AppInput, AppNotice, AppTextarea, FormField } from '../../design-system';
import { buildPrintDocumentHtml, getSamplePrintRecord } from '../../documents/printDocument.js';
import { DEFAULT_DOCUMENT_ACCENT, EQUIPMENT_COLUMN_OPTIONS, PRINT_DOCUMENT_KINDS, getHideableGroups, getPrintDocumentKind, getPrintDocumentSettings, normalizePrintDocumentConfig, normalizePrintDocumentSettings, persistPrintDocumentSettings } from '../../documents/printDocumentSettings.js';
import { printHtmlInIframe } from '../../shared/exportTable.js';
import { askConfirm } from '../../shared/dialogs.jsx';

// Kolory dokumentów: spokojne, dobrze wyglądające w druku czarno-białym.
const ACCENT_PRESETS = [
  ['#1e3a8a', 'Granatowy'],
  ['#1f2937', 'Grafitowy'],
  ['#0f5132', 'Butelkowa zieleń'],
  ['#7f1d1d', 'Bordowy'],
  ['#5b21b6', 'Fioletowy']
];

const PAGE_WIDTH = 794;
const PAGE_HEIGHT = 1123;

function DocumentPagePreview({ html }) {
  const boxRef = useRef(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const node = boxRef.current;
    if (!node) return undefined;
    const fit = () => setScale(Math.max(0.25, Math.min(1, (node.clientWidth - 2) / PAGE_WIDTH)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return <div ref={boxRef} className="doc-tpl-preview-box">
    <div className="doc-tpl-preview-paper" style={{ width: PAGE_WIDTH * scale, height: PAGE_HEIGHT * scale }}>
      <iframe title="Podgląd dokumentu" srcDoc={html} style={{ width: PAGE_WIDTH, height: PAGE_HEIGHT, transform: `scale(${scale})` }} />
    </div>
  </div>;
}

export function DocumentTemplatesPanel({ onDirtyChange, onOpenCompany }) {
  const [saved, setSaved] = useState(getPrintDocumentSettings);
  const [draft, setDraft] = useState(saved);
  const [activeId, setActiveId] = useState('look');
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const previewKindId = activeId === 'look' ? 'rentalAgreement' : activeId;
  const previewHtml = useMemo(
    () => buildPrintDocumentHtml(previewKindId, getSamplePrintRecord(previewKindId), { settings: draft }),
    [previewKindId, draft]
  );
  const kind = activeId === 'look' ? null : getPrintDocumentKind(activeId);
  const config = kind ? draft.docs[kind.id] : null;

  const updateLook = (key, value) => setDraft((current) => normalizePrintDocumentSettings({ ...current, look: { ...current.look, [key]: value } }));
  const updateDoc = (key, value) => setDraft((current) => ({
    ...current,
    docs: { ...current.docs, [kind.id]: { ...current.docs[kind.id], [key]: value } }
  }));
  const toggleIn = (group, key) => updateDoc(group, { ...config[group], [key]: !config[group][key] });
  // Zaznaczone = widoczne na wydruku (tak samo jak w „Co pokazać na dokumencie”).
  const toggleHidden = (key) => {
    const next = { ...(config.hidden ?? {}) };
    if (next[key]) delete next[key];
    else next[key] = true;
    updateDoc('hidden', next);
  };

  const save = async () => {
    setSaving(true);
    const normalized = normalizePrintDocumentSettings(draft);
    const result = await persistPrintDocumentSettings(normalized);
    setSaving(false);
    if (result?.error) {
      setNotice({ variant: 'error', text: 'Nie udało się zapisać. Sprawdź połączenie i spróbuj ponownie.' });
      return;
    }
    setDraft(normalized);
    setSaved(normalized);
    setNotice({ variant: 'success', text: 'Zapisano. Nowy wygląd obowiązuje od razu we wszystkich wydrukach.' });
  };

  const resetCurrent = async () => {
    const label = kind ? `„${kind.label}”` : 'wyglądu';
    const ok = await askConfirm({ title: 'Przywrócić ustawienia domyślne?', message: `Ustawienia ${label} wrócą do wersji domyślnej. Zmiana zacznie obowiązywać po zapisaniu.`, confirmLabel: 'Przywróć', variant: 'secondary' });
    if (!ok) return;
    if (kind) setDraft((current) => ({ ...current, docs: { ...current.docs, [kind.id]: normalizePrintDocumentConfig(kind.id, {}) } }));
    else setDraft((current) => normalizePrintDocumentSettings({ ...current, look: {} }));
  };

  const selectItem = (id) => {
    setNotice(null);
    setActiveId(id);
  };

  const groups = [...new Set(PRINT_DOCUMENT_KINDS.map((item) => item.group))];
  const accent = draft.look.accent;
  const customAccent = !ACCENT_PRESETS.some(([hex]) => hex === accent);

  return <section className="settings-config-card documents-config-card doc-tpl">
    <div className="settings-config-card-header">
      <div>
        <p className="eyebrow">Dokumenty</p>
        <h3>Wzory dokumentów</h3>
        <p className="muted">Wszystkie dokumenty mają ten sam układ. Tutaj ustawiasz kolor oraz treść każdego dokumentu. Podgląd obok wygląda dokładnie jak wydruk.</p>
      </div>
      <div className="settings-action-row">
        <AppButton variant="secondary" size="sm" onClick={resetCurrent}><RotateCcw size={14} />Domyślne</AppButton>
        <AppButton variant="primary" size="sm" onClick={save} disabled={!dirty || saving}><Save size={14} />{saving ? 'Zapisywanie…' : 'Zapisz'}</AppButton>
      </div>
    </div>
    {notice && <AppNotice variant={notice.variant} className="settings-inline-notice">{notice.text}</AppNotice>}
    <div className="doc-tpl-layout">
      <nav className="doc-tpl-nav" aria-label="Dokumenty">
        <button type="button" className={`doc-tpl-nav-item ${activeId === 'look' ? 'active' : ''}`} onClick={() => selectItem('look')}>
          <Palette size={15} /><span><strong>Wygląd</strong><small>Kolor, stopka, logo</small></span>
        </button>
        {groups.map((group) => <div key={group} className="doc-tpl-nav-group">
          <p className="doc-tpl-nav-label">{group}</p>
          {PRINT_DOCUMENT_KINDS.filter((item) => item.group === group).map((item) => <button key={item.id} type="button" className={`doc-tpl-nav-item ${activeId === item.id ? 'active' : ''}`} onClick={() => selectItem(item.id)}>
            <span><strong>{item.label}</strong><small>{item.where}</small></span>
          </button>)}
        </div>)}
      </nav>

      <div className="doc-tpl-form">
        {!kind && <>
          <section className="settings-flat-section">
            <h4 className="settings-flat-title">Kolor dokumentów</h4>
            <div className="doc-tpl-swatches" role="radiogroup" aria-label="Kolor dokumentów">
              {ACCENT_PRESETS.map(([hex, label]) => <button key={hex} type="button" role="radio" aria-checked={accent === hex} className={`doc-tpl-swatch ${accent === hex ? 'active' : ''}`} onClick={() => updateLook('accent', hex)} title={label}>
                <i style={{ background: hex }} /><span>{label}{hex === DEFAULT_DOCUMENT_ACCENT ? ' (jak program)' : ''}</span>
              </button>)}
              <label className={`doc-tpl-swatch ${customAccent ? 'active' : ''}`} title="Własny kolor">
                <input type="color" value={accent} onChange={(event) => updateLook('accent', event.target.value)} aria-label="Własny kolor" />
                <span>Własny</span>
              </label>
            </div>
          </section>
          <section className="settings-flat-section">
            <h4 className="settings-flat-title">Stopka</h4>
            <label className="settings-check compact-check"><input type="checkbox" checked={draft.look.showBankAccount} onChange={(event) => updateLook('showBankAccount', event.target.checked)} />Numer konta bankowego w stopce</label>
          </section>
          <section className="settings-flat-section">
            <h4 className="settings-flat-title">Logo i dane firmy</h4>
            <p className="muted">Logo, nazwę, adres, NIP, konto i tekst stopki program bierze z danych firmy. Bez logo w nagłówku pojawia się nazwa firmy.</p>
            {onOpenCompany && <div><AppButton variant="secondary" size="sm" onClick={onOpenCompany}><Building2 size={14} />Otwórz dane firmy</AppButton></div>}
          </section>
        </>}

        {kind && <>
          <section className="settings-flat-section">
            <h4 className="settings-flat-title">Nagłówek i strony</h4>
            <div className="settings-grid4">
              <FormField className="sg-span-4" label="Tytuł dokumentu"><AppInput value={config.title} onChange={(event) => updateDoc('title', event.target.value)} /></FormField>
              <FormField className="sg-span-2" label="Opis lewej strony"><AppInput value={config.leftParty} onChange={(event) => updateDoc('leftParty', event.target.value)} /></FormField>
              <FormField className="sg-span-2" label="Opis prawej strony"><AppInput value={config.rightParty} onChange={(event) => updateDoc('rightParty', event.target.value)} /></FormField>
              <FormField className="sg-span-2" label="Podpis po lewej"><AppInput value={config.signatureLeft} onChange={(event) => updateDoc('signatureLeft', event.target.value)} /></FormField>
              <FormField className="sg-span-2" label="Podpis po prawej"><AppInput value={config.signatureRight} onChange={(event) => updateDoc('signatureRight', event.target.value)} /></FormField>
            </div>
          </section>
          <section className="settings-flat-section">
            <h4 className="settings-flat-title">Treść</h4>
            <div className="settings-grid4">
              <FormField className="sg-span-4" label="Dodatkowy tekst pod nagłówkiem (opcjonalnie)"><AppTextarea rows={2} value={config.extraText} onChange={(event) => updateDoc('extraText', event.target.value)} placeholder="np. Dziękujemy za skorzystanie z naszych usług." /></FormField>
              <FormField className="sg-span-4" label="Punkty warunków (każdy w nowej linii)"><AppTextarea rows={7} value={config.terms.join('\n')} onChange={(event) => updateDoc('terms', event.target.value.split('\n'))} /></FormField>
            </div>
          </section>
          <section className="settings-flat-section">
            <h4 className="settings-flat-title">Co pokazać na dokumencie</h4>
            <div className="doc-tpl-checks">
              {kind.sections.map(([key, label]) => <label key={key} className="settings-check compact-check"><input type="checkbox" checked={config.sections[key] !== false} onChange={() => toggleIn('sections', key)} />{label}</label>)}
            </div>
          </section>
          {kind.hasColumns && <section className="settings-flat-section">
            <h4 className="settings-flat-title">Kolumny tabeli sprzętu</h4>
            <div className="doc-tpl-checks">
              {EQUIPMENT_COLUMN_OPTIONS.map((column) => <label key={column.key} className="settings-check compact-check"><input type="checkbox" checked={Boolean(config.columns[column.key])} onChange={() => toggleIn('columns', column.key)} />{column.label}</label>)}
            </div>
          </section>}
          {getHideableGroups(kind.id).map((group) => <section key={group.title} className="settings-flat-section">
            <h4 className="settings-flat-title">{group.title}</h4>
            <div className="doc-tpl-checks">
              {group.items.map(([key, label]) => <label key={key} className="settings-check compact-check"><input type="checkbox" checked={!config.hidden?.[key]} onChange={() => toggleHidden(key)} />{label}</label>)}
            </div>
          </section>)}
        </>}
      </div>

      <aside className="doc-tpl-preview">
        <div className="doc-tpl-preview-head">
          <span>Podgląd na przykładowych danych</span>
          <AppButton variant="secondary" size="sm" onClick={() => printHtmlInIframe(previewHtml)}><Printer size={14} />Wydruk próbny</AppButton>
        </div>
        <DocumentPagePreview html={previewHtml} />
      </aside>
    </div>
  </section>;
}
