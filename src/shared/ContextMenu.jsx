import React, { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Jedno wspólne menu kontekstowe (prawy klik) dla całego programu: tabele, czat, projekty, pozycje wypożyczenia.
// items: [{ key, label, icon (komponent lucide), onClick, danger, separator (linia przed), visible, disabled }]
// Zamyka się po kliknięciu obok, Esc, przewinięciu i zmianie rozmiaru okna. Nigdy nie wychodzi poza ekran.
export function ContextMenu({ x, y, title, items = [], onClose, className = '', ariaLabel, children = null }) {
  const menuRef = useRef(null);
  const [position, setPosition] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const margin = 12;
    const rect = menu.getBoundingClientRect();
    setPosition({
      left: Math.min(Math.max(margin, x), Math.max(margin, window.innerWidth - rect.width - margin)),
      top: Math.min(Math.max(margin, y), Math.max(margin, window.innerHeight - rect.height - margin))
    });
  }, [x, y, items.length]);

  useEffect(() => {
    const close = () => onClose?.();
    const handlePointerDown = (event) => { if (!menuRef.current?.contains(event.target)) close(); };
    const handleKeyDown = (event) => { if (event.key === 'Escape') { event.stopPropagation(); close(); } };
    const handleScroll = (event) => { if (!menuRef.current?.contains(event.target)) close(); };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [onClose]);

  const visibleItems = items.filter((item) => item && item.visible !== false);
  if (!visibleItems.length && !children) return null;

  const menu = <div
    ref={menuRef}
    className={`row-context-menu app-context-menu ${className}`.trim()}
    style={{ left: `${position.left}px`, top: `${position.top}px` }}
    onClick={(event) => event.stopPropagation()}
    onMouseDown={(event) => event.stopPropagation()}
    onContextMenu={(event) => event.preventDefault()}
    role="menu"
    aria-label={ariaLabel || title || 'Menu'}
  >
    {title && <div className="context-menu-title">{title}</div>}
    {children}
    {visibleItems.map((item, index) => {
      const Icon = item.icon;
      return <Fragment key={item.key ?? index}>
        {item.separator && index > 0 && <div className="context-menu-separator" />}
        <button type="button" role="menuitem" disabled={item.disabled} className={`${item.danger ? 'danger-action' : ''} ${item.className ?? ''}`.trim()} onClick={() => { onClose?.(); item.onClick?.(); }}>
          {Icon ? (React.isValidElement(Icon) ? Icon : <Icon size={14} aria-hidden="true" />) : null}<span>{item.label}</span>
        </button>
      </Fragment>;
    })}
  </div>;
  const target = typeof document !== 'undefined' ? (document.querySelector('.app-shell') ?? document.body) : null;
  return target ? createPortal(menu, target) : menu;
}
