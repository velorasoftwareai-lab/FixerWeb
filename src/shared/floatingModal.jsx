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

// ZASADA (cały program): okno nigdy nie ucina treści ani przycisków.
// Wysokość okna = większa z (rozmiar ustawiony przez użytkownika, wysokość treści), ale najwyżej do ekranu.
// Gdy treść rośnie (np. rozwinięte komentarze), okno samo się powiększa; gdy maleje, wraca do rozmiaru użytkownika.
// Dopiero przy pełnej wysokości ekranu treść przewija się w środku, a stopka z przyciskami zostaje widoczna.
// Pomijane: tabele/listy (.table-scroll), pola tekstowe i obszary o rozmiarze ustawionym ręcznie (style.height) —
// one przewijają się same i nie powinny rozpychać okna. [data-window-no-grow] wyłącza obszar z liczenia.
const WINDOW_GROW_SKIP_SELECTOR = '.table-scroll, textarea, select, [data-window-no-grow]';

function collectWindowScrollAreas(windowElement) {
  const areas = [];
  const walker = document.createTreeWalker(windowElement, NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      if (node.matches(WINDOW_GROW_SKIP_SELECTOR)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let node = walker.nextNode();
  while (node) {
    const style = window.getComputedStyle(node);
    // Obszar o wysokości ustawionej ręcznie (np. podział sekcji) zostaje taki, jaki jest.
    const fixedByUser = Boolean(node.style.height) && style.height === node.style.height;
    if (!fixedByUser && (style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflowY === 'hidden')) areas.push(node);
    node = walker.nextNode();
  }
  return areas;
}

function getAreaOverflow(area) {
  if (!area.isConnected || !area.clientHeight) return 0;
  const overflow = area.scrollHeight - area.clientHeight;
  return overflow > 1 ? Math.ceil(overflow) : 0;
}

// Zwraca wysokość, przy której treść okna mieści się bez ucinania (albo wysokość ekranu).
export function fitWindowHeightToContent(windowElement, userHeight) {
  if (!windowElement || typeof window === 'undefined') return userHeight;
  const maxHeight = Math.max(160, window.innerHeight - 32);
  const baseHeight = Math.min(userHeight, maxHeight);
  windowElement.style.height = `${baseHeight}px`;
  // CSS okna może mieć własne min-height — liczymy od wysokości faktycznie widocznej.
  const renderedHeight = Math.round(windowElement.getBoundingClientRect().height) || baseHeight;
  let active = collectWindowScrollAreas(windowElement)
    .map((area) => ({ area, overflow: getAreaOverflow(area) }))
    .filter((entry) => entry.overflow > 0);
  let height = Math.max(baseHeight, renderedHeight);
  for (let step = 0; step < 6 && active.length && height < maxHeight; step += 1) {
    const nextHeight = Math.min(maxHeight, height + Math.max(...active.map((entry) => entry.overflow)));
    windowElement.style.height = `${nextHeight}px`;
    // Obszar, któremu większe okno nie pomaga (ma stałą wysokość), przestaje się liczyć.
    const measured = active.map((entry) => ({ ...entry, nextOverflow: getAreaOverflow(entry.area) }));
    const improved = measured.filter((entry) => entry.nextOverflow < entry.overflow);
    if (!improved.length) {
      windowElement.style.height = `${height === renderedHeight ? baseHeight : height}px`;
      break;
    }
    height = nextHeight;
    active = improved.filter((entry) => entry.nextOverflow > 0).map((entry) => ({ area: entry.area, overflow: entry.nextOverflow }));
  }
  return height;
}

// Pilnuje, żeby okno rosło razem z treścią (rozwinięcie sekcji, nowe wiersze, powiększone pole tekstowe).
function useWindowFitsContent(windowRef, userHeight, setFittedHeight) {
  const userHeightRef = useRef(userHeight);
  userHeightRef.current = userHeight;
  const frameRef = useRef(0);

  const fit = useCallback(() => {
    const element = windowRef.current;
    if (!element) return;
    const handle = element.querySelector(':scope > .modal-resize-handle');
    // Telefon: okna są na cały ekran (CSS), uchwyt rozmiaru ukryty — nic nie liczymy.
    if (handle && window.getComputedStyle(handle).display === 'none') {
      setFittedHeight(null);
      return;
    }
    const height = fitWindowHeightToContent(element, userHeightRef.current);
    setFittedHeight(height > userHeightRef.current ? height : null);
  }, [windowRef, setFittedHeight]);

  const scheduleFit = useCallback(() => {
    if (frameRef.current) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = 0;
      fit();
    });
  }, [fit]);

  useLayoutEffect(() => {
    fit();
  }, [fit, userHeight]);

  useEffect(() => {
    const element = windowRef.current;
    if (!element) return undefined;
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleFit) : null;
    const observeChildren = () => {
      if (!resizeObserver) return;
      resizeObserver.disconnect();
      element.querySelectorAll('*').forEach((child) => {
        if (child.parentElement && child.parentElement !== element && child.parentElement.closest('.table-scroll')) return;
        if (child.tagName === 'TEXTAREA' || child.children.length || child.parentElement === element) resizeObserver.observe(child);
      });
    };
    observeChildren();
    const mutationObserver = new MutationObserver((records) => {
      if (records.every((record) => record.target === element)) return;
      observeChildren();
      scheduleFit();
    });
    mutationObserver.observe(element, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'open', 'hidden'] });
    window.addEventListener('resize', scheduleFit);
    return () => {
      resizeObserver?.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', scheduleFit);
      if (frameRef.current) window.cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    };
  }, [windowRef, scheduleFit]);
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
  const [fittedHeight, setFittedHeight] = useState(null);
  const windowRef = useRef(null);
  const modalSizeRef = useRef(modalSize);
  const modalPositionRef = useRef(modalPosition);
  const resizeStateRef = useRef(null);
  const dragStateRef = useRef(null);
  useWindowFitsContent(windowRef, modalSize.height, setFittedHeight);
  const effectiveSize = fittedHeight ? { width: modalSize.width, height: fittedHeight } : modalSize;
  const effectiveSizeRef = useRef(effectiveSize);
  effectiveSizeRef.current = effectiveSize;
  const visibleModalPosition = clampFloatingModalPosition(modalPosition, effectiveSize);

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
      }, effectiveSizeRef.current));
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
      // Start od wysokości widocznej (okno mogło urosnąć do treści), żeby uchwyt nie miał „martwej strefy”.
      startHeight: effectiveSizeRef.current.height
    };
  };

  const startDrag = (event) => {
    if (event.target.closest('button, input, select, textarea, a')) return;
    event.preventDefault();
    const visible = clampFloatingModalPosition(modalPositionRef.current, effectiveSizeRef.current);
    dragStateRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      startLeft: visible.left,
      startTop: visible.top
    };
  };

  return { modalSize: effectiveSize, visibleModalPosition, startDrag, startResize, windowRef };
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
  const { modalSize, visibleModalPosition, startDrag, startResize, windowRef } = useFloatingModalGeometry(storageKey, defaultSize, minSize);
  const { hidden, parentTitle } = useWindowStack(typeof title === 'string' ? title : eyebrow);
  return <div className={`modal-backdrop draggable-modal-backdrop${hidden ? ' is-window-stacked' : ''}`}>
    <div
      ref={windowRef}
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
  const { modalSize, visibleModalPosition, startDrag, startResize, windowRef } = useFloatingModalGeometry(storageKey, defaultSize, minSize);
  const { hidden } = useWindowStack(title);
  return <div className={`modal-backdrop draggable-modal-backdrop floating-panel-backdrop${hidden ? ' is-window-stacked' : ''}`}>
    <div
      ref={windowRef}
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
