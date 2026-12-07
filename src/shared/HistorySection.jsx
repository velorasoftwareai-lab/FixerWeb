import React, { useState } from 'react';

export function HistorySection({ title, count = 0, collapsed, onToggle, actions = null, children, className = '', resizeStorageKey = '' }) {
  const resolvedResizeStorageKey = `fixer-history-panel-height:${resizeStorageKey || String(title).toLocaleLowerCase('pl').replace(/[^a-z0-9ąćęłńóśźż]+/gi, '-')}`;
  const [savedHeight, setSavedHeight] = useState(() => {
    const stored = Number(localStorage.getItem(resolvedResizeStorageKey));
    return Number.isFinite(stored) && stored >= 120 ? stored : null;
  });

  const startResize = (event) => {
    if (collapsed || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const section = event.currentTarget.closest('.history-section');
    const parent = section?.parentElement;
    if (!section || !parent) return;
    const startY = event.clientY;
    const startHeight = section.getBoundingClientRect().height;
    const parentHeight = parent.getBoundingClientRect().height;
    const minHeight = 140;
    const maxHeight = Math.max(minHeight, parentHeight - 150);
    let finalHeight = startHeight;
    const onPointerMove = (moveEvent) => {
      finalHeight = Math.round(Math.min(maxHeight, Math.max(minHeight, startHeight + startY - moveEvent.clientY)));
      setSavedHeight(finalHeight);
    };
    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.body.classList.remove('resizing-history-panel');
      localStorage.setItem(resolvedResizeStorageKey, String(Math.round(finalHeight)));
    };
    document.body.classList.add('resizing-history-panel');
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  const expandedSizeStyle = !collapsed && savedHeight
    ? { flexBasis: `${savedHeight}px`, height: `${savedHeight}px` }
    : undefined;

  return <section className={`history-section history-section-resizable ${collapsed ? 'is-collapsed' : 'is-expanded'} ${className}`.trim()} style={expandedSizeStyle}>
    {!collapsed && <button type="button" className="history-resize-handle" onPointerDown={startResize} aria-label={`Zmień wysokość: ${title}`} title="Przeciągnij, aby zmienić wysokość"><span /></button>}
    <button type="button" className="history-toggle-button" onClick={onToggle} aria-expanded={!collapsed}>
      <span>{title} {collapsed ? '▸' : '▾'}</span>
      <span className="history-count">({count})</span>
    </button>
    {!collapsed && <>
      {actions && <div className="history-section-toolbar">{actions}</div>}
      <div className="history-section-content">{children}</div>
    </>}
  </section>;
}
