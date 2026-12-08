import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileText } from 'lucide-react';
import { AppButton } from '../design-system';

// Jeden przycisk „Eksport” z menu CSV / PDF — ten sam we wszystkich modułach.
// Na telefonie ukryty (phone-hide).
export function ExportMenu({ onCsv, onPdf, disabled = false, className = '' }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const run = (fn) => { setOpen(false); fn?.(); };
  return <div className={`export-menu phone-hide ${className}`.trim()} ref={rootRef}>
    <AppButton variant="secondary" className="module-action-button" onClick={() => setOpen((value) => !value)} disabled={disabled} aria-haspopup="menu" aria-expanded={open}>
      <Download size={16} />Eksport<ChevronDown size={14} />
    </AppButton>
    {open && <div className="export-menu-list" role="menu">
      <button type="button" role="menuitem" onClick={() => run(onCsv)}><Download size={15} />Arkusz CSV</button>
      <button type="button" role="menuitem" onClick={() => run(onPdf)}><FileText size={15} />Wydruk PDF</button>
    </div>}
  </div>;
}
