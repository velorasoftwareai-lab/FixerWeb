import React from 'react';
import { AppSelect } from '../design-system';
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
