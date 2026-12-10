import React from 'react';
import { AppSelect, AppTextarea } from '../design-system';
import { getMemberDisplayName } from '../services/teamService.js';

// Osoba odpowiedzialna: samo imię, bez kółka z literą (decyzja Mike'a 10.12.2026).
// Nikt nie przypisany: emptyLabel (np. „—”), tylko gdy showName.
export function UserAvatar({ member, showName = false, emptyLabel = 'Nieprzypisane' }) {
  if (!member) {
    return showName ? <span className="user-avatar-chip is-empty"><span className="user-avatar-name">{emptyLabel}</span></span> : null;
  }
  const name = getMemberDisplayName(member);
  return <span className="user-avatar-chip" title={name}>
    <span className="user-avatar-name">{name}</span>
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
