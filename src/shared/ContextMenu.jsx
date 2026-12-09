import React, { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronRight } from 'lucide-react';

// Jedno wspólne menu kontekstowe (prawy klik) dla całego programu: tabele, czat, projekty, kalendarz, pulpit.
// Standard (STANDARD_WYGLADU.md, 6k):
//   nagłówek = nazwa rekordu (title) + jedna linia opisu (subtitle), nigdy ogólne „Operacje”;
//   kolejność: Otwórz → szybkie akcje → Drukuj ▸ → Kopiuj ▸ → Duplikuj → Usuń (czerwone, na dole);
//   element, na którym otwarto menu (target), jest podświetlony, dopóki menu jest otwarte.
// items: [{ key, label, icon (komponent lucide), onClick, danger, separator (linia przed), visible, disabled, shortcut, items (podmenu) }]
// Zamyka się po kliknięciu obok, Esc, przewinięciu i zmianie rozmiaru okna. Nigdy nie wychodzi poza ekran.
export function ContextMenu({ x, y, title, subtitle = '', items = [], onClose, className = '', ariaLabel, target = null, children = null }) {
  const menuRef = useRef(null);
  const subRef = useRef(null);
  const closeTimer = useRef(null);
  const [position, setPosition] = useState({ left: x, top: y });
  const [submenu, setSubmenu] = useState(null);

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

  useLayoutEffect(() => {
    const sub = subRef.current;
    if (!sub || !submenu || submenu.placed) return;
    const margin = 8;
    const rect = sub.getBoundingClientRect();
    const anchor = submenu.anchor;
    const fitsRight = anchor.right + 2 + rect.width <= window.innerWidth - margin;
    const left = fitsRight ? anchor.right + 2 : Math.max(margin, anchor.left - rect.width - 2);
    const top = Math.min(Math.max(margin, anchor.top - 5), Math.max(margin, window.innerHeight - rect.height - margin));
    setSubmenu((current) => current && current.key === submenu.key ? { ...current, left, top, placed: true } : current);
  }, [submenu]);

  useEffect(() => {
    if (!target?.classList) return undefined;
    target.classList.add('context-menu-target');
    return () => target.classList.remove('context-menu-target');
  }, [target]);

  useEffect(() => {
    const close = () => onClose?.();
    const inside = (node) => menuRef.current?.contains(node) || subRef.current?.contains(node);
    const handlePointerDown = (event) => { if (!inside(event.target)) close(); };
    const handleKeyDown = (event) => { if (event.key === 'Escape') { event.stopPropagation(); close(); } };
    const handleScroll = (event) => { if (!inside(event.target)) close(); };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', close);
      window.clearTimeout(closeTimer.current);
    };
  }, [onClose]);

  const isVisible = (item) => item && item.visible !== false && (!Array.isArray(item.items) || item.items.some((sub) => sub && sub.visible !== false));
  const visibleItems = items.filter(isVisible);
  if (!visibleItems.length && !children) return null;

  const openSub = (item, element) => {
    window.clearTimeout(closeTimer.current);
    if (submenu?.key === item.key) return;
    const rect = element.getBoundingClientRect();
    setSubmenu({ key: item.key, items: item.items.filter((sub) => sub && sub.visible !== false), anchor: { left: rect.left, right: rect.right, top: rect.top }, left: rect.right + 2, top: rect.top - 5, placed: false });
  };
  const scheduleSubClose = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setSubmenu(null), 220);
  };
  const keepSub = () => window.clearTimeout(closeTimer.current);

  const renderButton = (item, { inSub = false } = {}) => {
    const Icon = item.icon;
    const hasSub = !inSub && Array.isArray(item.items);
    return <button
      type="button"
      role="menuitem"
      aria-haspopup={hasSub ? 'menu' : undefined}
      aria-expanded={hasSub ? submenu?.key === item.key : undefined}
      disabled={item.disabled}
      className={`${item.danger ? 'danger-action' : ''} ${hasSub && submenu?.key === item.key ? 'is-open' : ''} ${item.active ? 'is-active' : ''} ${item.className ?? ''}`.replace(/\s+/g, ' ').trim()}
      onMouseEnter={hasSub ? (event) => openSub(item, event.currentTarget) : (!inSub ? scheduleSubClose : undefined)}
      onMouseLeave={hasSub ? scheduleSubClose : undefined}
      onClick={(event) => {
        if (hasSub) { openSub(item, event.currentTarget); return; }
        onClose?.();
        item.onClick?.();
      }}
    >
      {Icon ? (React.isValidElement(Icon) ? Icon : <Icon size={14} aria-hidden="true" />) : item.active ? <Check size={14} className="context-menu-check" aria-hidden="true" /> : <span className="context-menu-icon-gap" aria-hidden="true" />}
      <span className="context-menu-label">{item.label}</span>
      {item.shortcut && <kbd className="context-menu-shortcut">{item.shortcut}</kbd>}
      {hasSub && <ChevronRight size={14} className="context-menu-chevron" aria-hidden="true" />}
    </button>;
  };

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
    {title && <div className="context-menu-title"><strong>{title}</strong>{subtitle && <span>{subtitle}</span>}</div>}
    {children}
    {visibleItems.map((item, index) => <Fragment key={item.key ?? index}>
      {item.separator && index > 0 && <div className="context-menu-separator" />}
      {renderButton(item)}
    </Fragment>)}
  </div>;

  const sub = submenu && <div
    ref={subRef}
    className="row-context-menu app-context-menu app-context-submenu"
    style={{ left: `${submenu.left}px`, top: `${submenu.top}px`, visibility: submenu.placed ? 'visible' : 'hidden' }}
    onMouseEnter={keepSub}
    onMouseLeave={scheduleSubClose}
    onMouseDown={(event) => event.stopPropagation()}
    onClick={(event) => event.stopPropagation()}
    onContextMenu={(event) => event.preventDefault()}
    role="menu"
  >
    {submenu.items.map((item, index) => <Fragment key={item.key ?? index}>
      {item.separator && index > 0 && <div className="context-menu-separator" />}
      {renderButton(item, { inSub: true })}
    </Fragment>)}
  </div>;

  const portalTarget = typeof document !== 'undefined' ? (document.querySelector('.app-shell') ?? document.body) : null;
  const content = <>{menu}{sub}</>;
  return portalTarget ? createPortal(content, portalTarget) : content;
}

// Kopiowanie do schowka z zapasowym sposobem dla starszych przeglądarek.
export async function copyToClipboard(text) {
  const value = String(text ?? '').trim();
  if (!value) return false;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const input = document.createElement('textarea');
    input.value = value;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    document.body.removeChild(input);
    return true;
  }
}

// Podmenu „Kopiuj ▸” z listy pól [{ key, label, value }]; puste pola są pomijane.
export function buildCopyMenuItem(fields = [], { separator = true, icon = null } = {}) {
  const usable = fields.filter((field) => String(field?.value ?? '').trim());
  if (!usable.length) return null;
  return {
    key: 'copy',
    label: 'Kopiuj',
    icon,
    separator,
    items: usable.map((field) => ({ key: `copy:${field.key}`, label: field.label, onClick: () => copyToClipboard(field.value) }))
  };
}

// Przesunięcie terminu: dziś + N dni albo podana data + N dni (YYYY-MM-DD, czas lokalny).
export function shiftIsoDate(isoDate, days) {
  const base = isoDate ? new Date(`${String(isoDate).slice(0, 10)}T12:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return '';
  base.setDate(base.getDate() + days);
  const pad = (value) => String(value).padStart(2, '0');
  return `${base.getFullYear()}-${pad(base.getMonth() + 1)}-${pad(base.getDate())}`;
}

// Podstawa przedłużenia terminu: planowana data, a gdy już minęła — dzisiaj (żeby „+1 dzień” zawsze dawało termin w przyszłości).
export function extendBaseDate(plannedIsoDate) {
  const today = shiftIsoDate(null, 0);
  const planned = String(plannedIsoDate ?? '').slice(0, 10);
  return planned && planned >= today ? planned : today;
}

// Podświetlenie elementu, na którym otwarto menu: przekazuj event.currentTarget jako target.
export function contextMenuPosition(event) {
  event.preventDefault();
  event.stopPropagation?.();
  return { x: event.clientX, y: event.clientY, target: event.currentTarget ?? null };
}
