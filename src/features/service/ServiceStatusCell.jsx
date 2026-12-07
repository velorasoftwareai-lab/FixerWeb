import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { normalizeWorkStatus } from '../../services/projectsService';
import { StatusPill } from '../../shared/statusColors.jsx';

export function ServiceStatusCell({ value, statuses, onStatusChange }) {
  const [open, setOpen] = useState(false);
  const [dropPos, setDropPos] = useState({ top: 0, left: 0 });
  const [dropTheme, setDropTheme] = useState('');
  const triggerRef = useRef(null);
  const dropRef = useRef(null);

  const openDropdown = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const estimatedHeight = statuses.length * 36 + 16;
    const fitsBelow = rect.bottom + estimatedHeight + 8 <= window.innerHeight;
    setDropPos({
      top: fitsBelow ? rect.bottom + 4 : rect.top - estimatedHeight - 4,
      left: rect.left
    });
    setDropTheme(document.querySelector('.app-shell')?.classList.contains('theme-light') ? 'theme-light' : '');
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (triggerRef.current?.contains(e.target) || dropRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const handleKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    const handleScroll = () => setOpen(false);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    document.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('scroll', handleScroll, true);
    };
  }, [open]);

  return (
    <div className="service-status-cell" onClick={(e) => e.stopPropagation()}>
      <button ref={triggerRef} type="button" className="service-status-trigger" onClick={openDropdown} title="Kliknij, aby zmienić status">
        <StatusPill value={value} />
        <ChevronDown size={11} className="service-status-chevron" />
      </button>
      {open && createPortal(
        <div ref={dropRef} className={`service-status-dropdown${dropTheme ? ` ${dropTheme}` : ''}`} style={{ top: dropPos.top, left: dropPos.left }} onClick={(e) => e.stopPropagation()}>
          {statuses.map((s) => (
            <button key={s} type="button" className={`service-status-option${s === value || normalizeWorkStatus(s) === normalizeWorkStatus(value) ? ' active' : ''}`} onClick={() => { onStatusChange(s); setOpen(false); }}>
              <StatusPill value={s} />
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}
