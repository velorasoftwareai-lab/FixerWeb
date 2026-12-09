import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { ModalCloseButton, buildUiResizeStorageKey, readPersistedUiSize, writePersistedUiSize } from '../design-system';

export function getSafeMenuPosition(event, width = 240, height = 320) {
  const padding = 18;
  const bottomSafeArea = 48;
  const viewport = window.visualViewport;
  const viewportWidth = viewport?.width ?? window.innerWidth;
  const viewportHeight = viewport?.height ?? window.innerHeight;
  const offsetLeft = viewport?.offsetLeft ?? 0;
  const offsetTop = viewport?.offsetTop ?? 0;
  const minX = offsetLeft + padding;
  const minY = offsetTop + padding;
  const maxX = Math.max(minX, offsetLeft + viewportWidth - width - padding);
  const maxY = Math.max(minY, offsetTop + viewportHeight - height - bottomSafeArea);
  const x = Math.min(Math.max(minX, event.clientX), maxX);
  const openUp = event.clientY + height + bottomSafeArea > offsetTop + viewportHeight;
  const preferredY = openUp ? event.clientY - height - 8 : event.clientY;
  const y = Math.min(Math.max(minY, preferredY), maxY);
  return { x, y };
}

export function clampFloatingModalSize(size, minSize) {
  if (typeof window === 'undefined') return size;
  const maxWidth = Math.max(160, window.innerWidth - 32);
  const maxHeight = Math.max(160, window.innerHeight - 32);
  const minWidth = Math.min(minSize.width, maxWidth);
  const minHeight = Math.min(minSize.height, maxHeight);
  return {
    width: Math.min(Math.max(size.width, minWidth), maxWidth),
    height: Math.min(Math.max(size.height, minHeight), maxHeight)
  };
}

export function getCenteredFloatingModalPosition(size, screenMargin = 16) {
  if (typeof window === 'undefined') return { left: screenMargin, top: screenMargin };
  return {
    left: Math.max(screenMargin, Math.round((window.innerWidth - size.width) / 2)),
    top: Math.max(screenMargin, Math.round((window.innerHeight - size.height) / 2))
  };
}

export function clampFloatingModalPosition(position, size, screenMargin = 16) {
  if (typeof window === 'undefined') return position;
  const maxLeft = Math.max(screenMargin, window.innerWidth - size.width - screenMargin);
  const maxTop = Math.max(screenMargin, window.innerHeight - size.height - screenMargin);
  return {
    left: Math.min(Math.max(position.left, screenMargin), maxLeft),
    top: Math.min(Math.max(position.top, screenMargin), maxTop)
  };
}

export function getSavedFloatingModalSize(storageKey, defaultSize, minSize) {
  if (typeof window === 'undefined') return defaultSize;
  try {
    const parsed = JSON.parse(localStorage.getItem(`${storageKey}:size`) || 'null');
    if (parsed && Number.isFinite(parsed.width) && Number.isFinite(parsed.height)) {
      return clampFloatingModalSize(parsed, minSize);
    }
  } catch {}
  return clampFloatingModalSize(defaultSize, minSize);
}

export function getSavedFloatingModalPosition(storageKey, size) {
  if (typeof window === 'undefined') return getCenteredFloatingModalPosition(size);
  try {
    const parsed = JSON.parse(localStorage.getItem(`${storageKey}:position`) || 'null');
    if (parsed && Number.isFinite(parsed.left) && Number.isFinite(parsed.top)) {
      return clampFloatingModalPosition(parsed, size);
    }
  } catch {}
  return clampFloatingModalPosition(getCenteredFloatingModalPosition(size), size);
}

export function useFloatingModalGeometry(storageKey, defaultSize, minSize) {
  const [modalSize, setModalSize] = useState(() => getSavedFloatingModalSize(storageKey, defaultSize, minSize));
  const [modalPosition, setModalPosition] = useState(() => {
    const size = getSavedFloatingModalSize(storageKey, defaultSize, minSize);
    return getSavedFloatingModalPosition(storageKey, size);
  });
  const modalSizeRef = useRef(modalSize);
  const modalPositionRef = useRef(modalPosition);
  const resizeStateRef = useRef(null);
  const dragStateRef = useRef(null);
  const visibleModalPosition = clampFloatingModalPosition(modalPosition, modalSize);

  useEffect(() => {
    modalSizeRef.current = modalSize;
    localStorage.setItem(`${storageKey}:size`, JSON.stringify(modalSize));
    setModalPosition((current) => clampFloatingModalPosition(current, modalSize));
  }, [modalSize, storageKey]);

  useEffect(() => {
    modalPositionRef.current = modalPosition;
    localStorage.setItem(`${storageKey}:position`, JSON.stringify(modalPosition));
  }, [modalPosition, storageKey]);

  useEffect(() => {
    const handleWindowResize = () => {
      const nextSize = clampFloatingModalSize(modalSizeRef.current, minSize);
      setModalSize(nextSize);
      setModalPosition((position) => clampFloatingModalPosition(position, nextSize));
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, [minSize]);

  useEffect(() => {
    const handlePointerMove = (event) => {
      const resizeState = resizeStateRef.current;
      if (resizeState) {
        event.preventDefault();
        setModalSize(clampFloatingModalSize({
          width: resizeState.startWidth + event.clientX - resizeState.startX,
          height: resizeState.startHeight + event.clientY - resizeState.startY
        }, minSize));
        return;
      }
      const dragState = dragStateRef.current;
      if (!dragState) return;
      event.preventDefault();
      setModalPosition(clampFloatingModalPosition({
        left: dragState.startLeft + event.clientX - dragState.startX,
        top: dragState.startTop + event.clientY - dragState.startY
      }, modalSizeRef.current));
    };
    const handlePointerUp = () => {
      resizeStateRef.current = null;
      dragStateRef.current = null;
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [minSize]);

  const startResize = (event) => {
    event.preventDefault();
    event.stopPropagation();
    resizeStateRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      startWidth: modalSizeRef.current.width,
      startHeight: modalSizeRef.current.height
    };
  };

  const startDrag = (event) => {
    if (event.target.closest('button, input, select, textarea, a')) return;
    event.preventDefault();
    dragStateRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      startLeft: modalPositionRef.current.left,
      startTop: modalPositionRef.current.top
    };
  };

  return { modalSize, visibleModalPosition, startDrag, startResize };
}

export const RENTAL_ITEMS_SECTION_HEIGHT_KEY = buildUiResizeStorageKey('rental-editor', 'itemsSection');
export const RENTAL_ITEMS_SECTION_DEFAULT_HEIGHT = 500;
export const RENTAL_ITEMS_SECTION_MIN_HEIGHT = 180;

export function clampRentalItemsSectionHeight(value, maxHeight) {
  const numeric = Number(value);
  const max = Math.max(RENTAL_ITEMS_SECTION_MIN_HEIGHT, Number(maxHeight) || RENTAL_ITEMS_SECTION_DEFAULT_HEIGHT);
  if (!Number.isFinite(numeric)) return Math.min(RENTAL_ITEMS_SECTION_DEFAULT_HEIGHT, max);
  return Math.min(max, Math.max(RENTAL_ITEMS_SECTION_MIN_HEIGHT, Math.round(numeric)));
}

export function getSavedRentalItemsSectionHeight() {
  if (typeof window === 'undefined') return RENTAL_ITEMS_SECTION_DEFAULT_HEIGHT;
  const saved = readPersistedUiSize(RENTAL_ITEMS_SECTION_HEIGHT_KEY, {
    minHeight: RENTAL_ITEMS_SECTION_MIN_HEIGHT,
    maxHeight: RENTAL_ITEMS_SECTION_DEFAULT_HEIGHT
  });
  if (saved?.height) return Math.max(RENTAL_ITEMS_SECTION_MIN_HEIGHT, Math.round(saved.height));
  return RENTAL_ITEMS_SECTION_DEFAULT_HEIGHT;
}

export function useRentalItemsSectionHeight(layoutRef) {
  const [height, setHeight] = useState(getSavedRentalItemsSectionHeight);
  const heightRef = useRef(height);
  const resizeStateRef = useRef(null);

  const measureMaxHeight = useCallback(() => {
    const layout = layoutRef.current;
    if (!layout) return RENTAL_ITEMS_SECTION_DEFAULT_HEIGHT;
    let reserved = 0;
    Array.from(layout.children).forEach((child) => {
      if (child.classList.contains('rental-items-section-host')) return;
      reserved += child.getBoundingClientRect().height;
    });
    const gapTotal = Math.max(0, layout.children.length - 1) * 6;
    return Math.max(RENTAL_ITEMS_SECTION_MIN_HEIGHT, Math.floor(layout.clientHeight - reserved - gapTotal));
  }, [layoutRef]);

  const syncHeightToBounds = useCallback(() => {
    const nextMax = measureMaxHeight();
    setHeight((current) => clampRentalItemsSectionHeight(current, nextMax));
  }, [measureMaxHeight]);

  useEffect(() => {
    heightRef.current = height;
    writePersistedUiSize(RENTAL_ITEMS_SECTION_HEIGHT_KEY, { height });
  }, [height]);

  useEffect(() => {
    syncHeightToBounds();
    const layout = layoutRef.current;
    if (!layout || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', syncHeightToBounds);
      return () => window.removeEventListener('resize', syncHeightToBounds);
    }
    const observer = new ResizeObserver(syncHeightToBounds);
    observer.observe(layout);
    window.addEventListener('resize', syncHeightToBounds);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', syncHeightToBounds);
    };
  }, [layoutRef, syncHeightToBounds]);

  useEffect(() => {
    const handlePointerMove = (event) => {
      const state = resizeStateRef.current;
      if (!state) return;
      event.preventDefault();
      const delta = event.clientY - state.startY;
      setHeight(clampRentalItemsSectionHeight(state.startHeight + delta, state.maxHeight));
    };
    const handlePointerUp = () => {
      if (!resizeStateRef.current) return;
      resizeStateRef.current = null;
      document.body.classList.remove('rental-items-section-resizing');
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      document.body.classList.remove('rental-items-section-resizing');
    };
  }, []);

  const startResize = useCallback((event) => {
    event.preventDefault();
    event.stopPropagation();
    const maxHeight = measureMaxHeight();
    resizeStateRef.current = {
      startY: event.clientY,
      startHeight: heightRef.current,
      maxHeight
    };
    document.body.classList.add('rental-items-section-resizing');
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [measureMaxHeight]);

  return { itemsSectionHeight: height, startItemsSectionResize: startResize };
}

// Stos okien: duże okna (karta rekordu, wybór z listy, zwrot itd.) nie nakładają się na siebie.
// Otwarcie okna z innego okna chowa okno-rodzica, a nowe okno ma w nagłówku przycisk „‹ <rodzic>”,
// który je zamyka i wraca do poprzedniego. Małe okna (ModalFrame: pytania, potwierdzenia) dalej
// pokazują się nad oknem, z którego je otwarto.
const windowStack = [];
function refreshWindowStack() {
  windowStack.forEach((entry, index) => entry.setHidden(index < windowStack.length - 1));
}
export function getWindowStackTitles() {
  return windowStack.map((entry) => entry.title);
}
export function useWindowStack(title) {
  const entryRef = useRef(null);
  const [hidden, setHidden] = useState(false);
  const [, setLinked] = useState(false);
  if (!entryRef.current) entryRef.current = { title, setHidden, parent: null };
  entryRef.current.title = title;
  useLayoutEffect(() => {
    const entry = entryRef.current;
    entry.parent = windowStack[windowStack.length - 1] ?? null;
    windowStack.push(entry);
    refreshWindowStack();
    if (entry.parent) setLinked(true);
    return () => {
      const index = windowStack.indexOf(entry);
      if (index >= 0) windowStack.splice(index, 1);
      refreshWindowStack();
    };
  }, []);
  const parentTitle = entryRef.current.parent && windowStack.includes(entryRef.current.parent) ? entryRef.current.parent.title : null;
  return { hidden, parentTitle };
}

export function WindowBackButton({ parentTitle, onClick }) {
  if (!parentTitle || !onClick) return null;
  const label = typeof parentTitle === 'string' ? parentTitle : 'poprzedniego okna';
  return <button type="button" className="window-back-button" onClick={onClick} title={`Wróć do: ${label}`} aria-label={`Wróć do: ${label}`}>
    <ChevronLeft size={16} aria-hidden="true" /><span>{label}</span>
  </button>;
}

export function ResizableModalFrame({ className = '', storageKey, defaultSize, minSize, eyebrow, title, description, onClose, footer, children }) {
  const { modalSize, visibleModalPosition, startDrag, startResize } = useFloatingModalGeometry(storageKey, defaultSize, minSize);
  const { hidden, parentTitle } = useWindowStack(typeof title === 'string' ? title : eyebrow);
  return <div className={`modal-backdrop draggable-modal-backdrop${hidden ? ' is-window-stacked' : ''}`}>
    <div
      className={`modal-card ds-modal-frame resizable-picker-modal ${className}`.trim()}
      role="dialog"
      aria-modal="true"
      style={{ width: `${modalSize.width}px`, height: `${modalSize.height}px`, left: `${visibleModalPosition.left}px`, top: `${visibleModalPosition.top}px` }}
      onKeyDown={(event) => { if (event.key === 'Escape' && onClose && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); onClose(); } }}
    >
      <div className="modal-header ds-modal-header draggable-modal-header" onPointerDown={startDrag}>
        <div>
          <WindowBackButton parentTitle={parentTitle} onClick={onClose} />
          {eyebrow && <p className="ds-eyebrow eyebrow">{eyebrow}</p>}
          {title && <h2>{title}</h2>}
          {description && <p className="ds-muted muted">{description}</p>}
        </div>
        {onClose && <ModalCloseButton onClick={onClose} />}
      </div>
      <div className="ds-modal-content">{children}</div>
      {footer && <div className="modal-actions ds-modal-footer">{footer}</div>}
      <div className="modal-resize-handle" onPointerDown={startResize} title="Zmień rozmiar okna" aria-label="Zmień rozmiar okna" />
    </div>
  </div>;
}

// Okno dla paneli, które mają własny nagłówek (np. zadanie w Zadaniach i projektach).
// Zachowuje się jak ResizableModalFrame: przesuwanie za nagłówek (.project-details-header lub .draggable-modal-header),
// zmiana rozmiaru w rogu, Esc zamyka, pozycja i rozmiar zapamiętane.
const PANEL_WINDOW_DEFAULT_SIZE = { width: 860, height: 820 };
const PANEL_WINDOW_MIN_SIZE = { width: 560, height: 480 };
export function FloatingPanelWindow({ storageKey, className = '', defaultSize = PANEL_WINDOW_DEFAULT_SIZE, minSize = PANEL_WINDOW_MIN_SIZE, title = 'Zadanie', onClose, children }) {
  const { modalSize, visibleModalPosition, startDrag, startResize } = useFloatingModalGeometry(storageKey, defaultSize, minSize);
  const { hidden } = useWindowStack(title);
  return <div className={`modal-backdrop draggable-modal-backdrop floating-panel-backdrop${hidden ? ' is-window-stacked' : ''}`}>
    <div
      className={`floating-panel-window ${className}`.trim()}
      role="dialog"
      aria-modal="true"
      style={{ width: `${modalSize.width}px`, height: `${modalSize.height}px`, left: `${visibleModalPosition.left}px`, top: `${visibleModalPosition.top}px` }}
      onPointerDown={(event) => { if (event.target.closest('.project-details-header, .draggable-modal-header')) startDrag(event); }}
      onKeyDown={(event) => { if (event.key === 'Escape' && onClose && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); onClose(); } }}
    >
      {children}
      <div className="modal-resize-handle" onPointerDown={startResize} title="Zmień rozmiar okna" aria-label="Zmień rozmiar okna" />
    </div>
  </div>;
}
