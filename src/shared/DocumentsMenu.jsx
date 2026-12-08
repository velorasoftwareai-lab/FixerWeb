import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, FileText } from 'lucide-react';
import { AppButton } from '../design-system';

// Przycisk „Dokumenty ▾” — jedno miejsce, z którego drukuje się dokumenty rekordu
// (wypożyczenie: umowa, protokół wydania, protokół zwrotu; serwis: przyjęcie, wydanie, kosztorys).
// `up` otwiera listę do góry (stopka okna).
export function DocumentsMenu({ items = [], up = false, label = 'Dokumenty', className = '', disabled = false }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const onKey = (event) => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true); };
  }, [open]);
  const visible = items.filter((item) => item && item.visible !== false);
  return <div className={`export-menu documents-menu ${up ? 'is-up' : ''} ${className}`.trim()} ref={rootRef}>
    <AppButton variant="secondary" onClick={() => setOpen((value) => !value)} disabled={disabled || !visible.length} aria-haspopup="menu" aria-expanded={open}>
      <FileText size={16} />{label}<ChevronDown size={14} />
    </AppButton>
    {open && <div className="export-menu-list" role="menu">
      {visible.map((item) => <button key={item.key} type="button" role="menuitem" disabled={item.disabled} title={item.hint || undefined} onClick={() => { setOpen(false); item.onClick?.(); }}><FileText size={15} />{item.label}</button>)}
    </div>}
  </div>;
}
