import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { AppButton } from '../design-system';
import { CREATE_ACTIONS } from './navigation.js';

// „+ Nowy ▾” w górnym pasku (komputer): tworzenie z każdego miejsca programu.
export function NewItemMenu({ onNavigate, allowedModuleIds = null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const actions = CREATE_ACTIONS.filter((action) => !allowedModuleIds || allowedModuleIds.has(action.moduleId));

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => { if (!ref.current?.contains(event.target)) setOpen(false); };
    const onKeyDown = (event) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!actions.length) return null;
  return <div className="export-menu new-item-menu" ref={ref}>
    <AppButton variant="primary" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-haspopup="menu"><Plus size={16} />Nowy<ChevronDown size={14} /></AppButton>
    {open && <div className="export-menu-list new-item-menu-list" role="menu">
      {actions.map((action) => {
        const Icon = action.icon;
        return <button key={action.id} type="button" role="menuitem" onClick={() => { setOpen(false); onNavigate(action.moduleId, action.intent); }}><Icon size={15} />{action.label}</button>;
      })}
    </div>}
  </div>;
}
