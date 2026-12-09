import React from 'react';
import { AppSelect, AppTextarea } from '../design-system';
import { getMemberDisplayName, getMemberInitials } from '../services/teamService.js';

function readableTextColor(background) {
  const raw = String(background ?? '').trim();
  const hex = /^#([0-9a-f]{6})$/i.test(raw) ? raw.slice(1) : '2563eb';
  const channel = (i) => {
    const value = parseInt(hex.slice(i, i + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return luminance > 0.48 ? 'rgb(15, 23, 42)' : 'rgb(255, 255, 255)';
}

// Kółko z inicjałami w kolorze użytkownika. Puste kółko = nikt nie przypisany.
export function UserAvatar({ member, size = 'sm', showName = false, emptyLabel = 'Nieprzypisane' }) {
  if (!member) {
    return <span className={`user-avatar-chip is-empty user-avatar-${size}`} title={emptyLabel}>
      <span className="user-avatar" aria-hidden="true" />
      {showName && <span className="user-avatar-name">{emptyLabel}</span>}
    </span>;
  }
  const name = getMemberDisplayName(member);
  return <span className={`user-avatar-chip user-avatar-${size}`} title={name}>
    <span className="user-avatar" style={{ background: member.user_color, color: readableTextColor(member.user_color) }} aria-hidden="true">{getMemberInitials(member)}</span>
    {showName && <span className="user-avatar-name">{name}</span>}
  </span>;
}

export function AssigneeSelect({ members = [], value, onChange, disabled = false, emptyLabel = 'Nieprzypisane' }) {
  return <AppSelect value={value || ''} onChange={(event) => onChange(event.target.value || null)} disabled={disabled}>
    <option value="">{emptyLabel}</option>
    {members.map((member) => <option key={member.id} value={member.id}>{getMemberDisplayName(member)}</option>)}
  </AppSelect>;
}

export function findMember(members, id) {
  if (!id) return null;
  return members.find((member) => String(member.id) === String(id)) ?? null;
}

// Zespół dla całego modułu (bez przekazywania przez wiele komponentów).
export const TeamContext = React.createContext({ members: [], supported: false, currentUserId: null });
export function useTeam() {
  return React.useContext(TeamContext);
}

// Pole komentarza z podpowiedzią osób po wpisaniu „@”.
const MENTION_QUERY = /(^|\s)@([\p{L}\p{N}_.-]{0,30})$/u;

export function MentionTextarea({ value, onChange, onKeyDown, members: membersProp, ...props }) {
  const team = useTeam();
  const members = membersProp ?? team.members ?? [];
  const textareaRef = React.useRef(null);
  const [query, setQuery] = React.useState(null);
  const [activeIndex, setActiveIndex] = React.useState(0);

  const matches = React.useMemo(() => {
    if (query === null) return [];
    const needle = query.toLowerCase();
    return members
      .filter((member) => String(member.id) !== String(team.currentUserId ?? ''))
      .filter((member) => {
        const name = getMemberDisplayName(member).toLowerCase();
        return !needle || name.split(/\s+/).some((part) => part.startsWith(needle)) || name.startsWith(needle) || String(member.username ?? '').toLowerCase().startsWith(needle);
      })
      .slice(0, 6);
  }, [members, query, team.currentUserId]);

  const updateQuery = (node) => {
    if (!node) return;
    const before = node.value.slice(0, node.selectionStart ?? node.value.length);
    const match = before.match(MENTION_QUERY);
    setQuery(match ? match[2] : null);
    setActiveIndex(0);
  };

  const insertMention = (member) => {
    const node = textareaRef.current;
    if (!node) return;
    const caret = node.selectionStart ?? node.value.length;
    const before = node.value.slice(0, caret).replace(/@[\p{L}\p{N}_.-]{0,30}$/u, `@${getMemberDisplayName(member)} `);
    const nextValue = before + node.value.slice(caret);
    onChange?.({ target: { value: nextValue } });
    setQuery(null);
    requestAnimationFrame(() => {
      node.focus();
      node.setSelectionRange(before.length, before.length);
    });
  };

  const handleKeyDown = (event) => {
    if (matches.length) {
      if (event.key === 'ArrowDown') { event.preventDefault(); setActiveIndex((index) => (index + 1) % matches.length); return; }
      if (event.key === 'ArrowUp') { event.preventDefault(); setActiveIndex((index) => (index - 1 + matches.length) % matches.length); return; }
      if ((event.key === 'Enter' && !event.metaKey && !event.ctrlKey) || event.key === 'Tab') { event.preventDefault(); insertMention(matches[activeIndex] ?? matches[0]); return; }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setQuery(null); return; }
    }
    onKeyDown?.(event);
  };

  return <div className="mention-field">
    <AppTextarea
      {...props}
      ref={textareaRef}
      value={value}
      onChange={(event) => { onChange?.(event); updateQuery(event.target); }}
      onKeyDown={handleKeyDown}
      onClick={(event) => updateQuery(event.currentTarget)}
      onBlur={() => setTimeout(() => setQuery(null), 150)}
    />
    {matches.length > 0 && <div className="mention-menu" role="listbox" aria-label="Oznacz osobę">
      {matches.map((member, index) => <button
        key={member.id}
        type="button"
        role="option"
        aria-selected={index === activeIndex}
        className={`mention-option ${index === activeIndex ? 'is-active' : ''}`}
        onMouseDown={(event) => { event.preventDefault(); insertMention(member); }}
      >
        <UserAvatar member={member} />
        <span>{getMemberDisplayName(member)}</span>
      </button>)}
    </div>}
  </div>;
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Treść komentarza z wyróżnionymi wzmiankami „@Imię Nazwisko”.
export function MentionText({ text }) {
  const { members = [] } = useTeam();
  const body = String(text ?? '');
  const names = members.map(getMemberDisplayName).filter((name) => name.length >= 2).sort((a, b) => b.length - a.length);
  if (!names.length || !body.includes('@')) return body;
  const pattern = new RegExp(`(@(?:${names.map(escapeRegExp).join('|')}))(?![\\p{L}\\p{N}_])`, 'giu');
  return body.split(pattern).map((part, index) => (index % 2 === 1 ? <strong key={index} className="mention-chip">{part}</strong> : part));
}
