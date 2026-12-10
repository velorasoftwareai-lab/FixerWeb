import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare } from 'lucide-react';
import { formatServiceDateTime } from '../service/ServiceOrderEditor.jsx';
import { MentionText } from '../../shared/team.jsx';
import { useIsPhone } from '../../shared/useMediaQuery.js';

const OPEN_DELAY_MS = 350;
const CLOSE_DELAY_MS = 180;
const PREVIEW_LIMIT = 5;

// Zielona ikonka z liczbą komentarzy przy zadaniu projektu.
// Komputer: najechanie myszką → po chwili okienko z komentarzami (tylko do czytania), klik → okno zadania.
// Telefon: dotknięcie → to samo okienko; „Pokaż wszystkie” otwiera okno zadania.
// comments: komentarze zadania, najnowsze na początku.
export function TaskCommentsBadge({ count = 0, comments = [], onOpenAll }) {
  const isPhone = useIsPhone();
  const buttonRef = useRef(null);
  const popoverRef = useRef(null);
  const openTimer = useRef(null);
  const closeTimer = useRef(null);
  const lastPointerType = useRef('mouse');
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);

  const clearTimers = () => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
  };
  const close = () => { clearTimers(); setOpen(false); setPosition(null); };
  const scheduleClose = () => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(close, CLOSE_DELAY_MS);
  };
  const keepOpen = () => window.clearTimeout(closeTimer.current);

  useEffect(() => () => clearTimers(), []);

  useLayoutEffect(() => {
    if (!open) return;
    const button = buttonRef.current;
    const popover = popoverRef.current;
    if (!button || !popover) return;
    const margin = 8;
    const anchor = button.getBoundingClientRect();
    const rect = popover.getBoundingClientRect();
    const below = anchor.bottom + 6;
    const fitsBelow = below + rect.height <= window.innerHeight - margin;
    const top = fitsBelow ? below : Math.max(margin, anchor.top - 6 - rect.height);
    const left = Math.min(Math.max(margin, anchor.right - rect.width), Math.max(margin, window.innerWidth - rect.width - margin));
    setPosition({ left, top });
  }, [open, comments]);

  useEffect(() => {
    if (!open) return undefined;
    const inside = (node) => popoverRef.current?.contains(node) || buttonRef.current?.contains(node);
    const handlePointerDown = (event) => { if (!inside(event.target)) close(); };
    const handleKeyDown = (event) => { if (event.key === 'Escape') { event.stopPropagation(); close(); } };
    const handleScroll = (event) => { if (!inside(event.target)) close(); };
    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  if (count <= 0) return null;

  const isTouch = () => isPhone || lastPointerType.current === 'touch' || lastPointerType.current === 'pen';
  const openAll = () => { close(); onOpenAll?.(); };

  const handlePointerEnter = (event) => {
    lastPointerType.current = event.pointerType || 'mouse';
    if (isTouch()) return;
    keepOpen();
    if (open) return;
    window.clearTimeout(openTimer.current);
    openTimer.current = window.setTimeout(() => setOpen(true), OPEN_DELAY_MS);
  };
  const handlePointerLeave = (event) => {
    if ((event.pointerType || 'mouse') !== 'mouse') return;
    scheduleClose();
  };
  const handleClick = (event) => {
    event.stopPropagation();
    if (isTouch()) {
      if (open) close();
      else { clearTimers(); setOpen(true); }
      return;
    }
    openAll();
  };

  const shown = comments.slice(0, PREVIEW_LIMIT);
  const hasMore = count > shown.length;
  const portalTarget = typeof document !== 'undefined' ? (document.querySelector('.app-shell') ?? document.body) : null;

  const popover = open && <div
    ref={popoverRef}
    className="task-comments-popover"
    role="dialog"
    aria-label={`Komentarze (${count})`}
    style={{ left: `${position?.left ?? 0}px`, top: `${position?.top ?? 0}px`, visibility: position ? 'visible' : 'hidden' }}
    onPointerEnter={(event) => { if ((event.pointerType || 'mouse') === 'mouse') keepOpen(); }}
    onPointerLeave={handlePointerLeave}
    onMouseDown={(event) => event.stopPropagation()}
    onClick={(event) => event.stopPropagation()}
    onDoubleClick={(event) => event.stopPropagation()}
    onContextMenu={(event) => event.stopPropagation()}
  >
    <div className="task-comments-popover-head">Komentarze ({count})</div>
    <div className="task-comments-popover-list">
      {shown.map((comment, index) => <div className="task-comments-popover-item" key={String(comment.id ?? comment.localId ?? index)}>
        <div className="task-comments-popover-meta"><strong>{comment.author || 'Operator'}</strong><span>{formatServiceDateTime(comment.created_at ?? comment.updated_at)}</span></div>
        <div className="task-comments-popover-body"><MentionText text={comment.body} /></div>
      </div>)}
    </div>
    {hasMore && <button type="button" className="task-comments-popover-more" onClick={openAll}>Pokaż wszystkie ({count})</button>}
  </div>;

  return <>
    <button
      ref={buttonRef}
      type="button"
      className="project-detail-task-comments has-comments"
      onPointerDown={(event) => { lastPointerType.current = event.pointerType || 'mouse'; }}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onClick={handleClick}
      onDoubleClick={(event) => event.stopPropagation()}
      aria-label={`Komentarze: ${count}`}
      aria-expanded={open}
    >
      <MessageSquare size={14} />{count}
    </button>
    {popover && portalTarget ? createPortal(popover, portalTarget) : popover}
  </>;
}
