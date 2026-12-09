import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search } from 'lucide-react';
import { AppSearchInput, ModalFrame } from '../design-system';
import { searchGlobalRecords } from '../services/globalSearchService';
import { StatusPill } from '../shared/statusColors.jsx';
import { CREATE_ACTIONS } from './navigation.js';

// Jedna wyszukiwarka dla całego programu (Ctrl+K lub „/”).
// Pusta: szybkie akcje i lista modułów. Po wpisaniu 2 znaków: klienci, sprzęt, wypożyczenia, serwis, zadania.
export function SearchPalette({ onClose, onOpenResult, onNavigate, modules = [], allowedModuleIds = null }) {
  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef(null);
  const trimmed = query.trim();
  const searching = trimmed.length >= 2;

  useEffect(() => {
    if (!searching) {
      setGroups([]);
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      searchGlobalRecords(trimmed, { allowedModuleIds }).then((result) => {
        if (active) setGroups(result.filter((group) => group.results.length));
      }).catch((error) => {
        console.warn('Global search failed', error);
        if (active) setGroups([]);
      }).finally(() => {
        if (active) setLoading(false);
      });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [trimmed, searching, allowedModuleIds]);

  const sections = useMemo(() => {
    if (searching) {
      return groups.map((group) => ({
        key: group.module,
        label: group.label,
        items: group.results.map((result) => ({ key: `${group.module}:${result.id}`, kind: 'result', result }))
      }));
    }
    const allowed = (moduleId) => !allowedModuleIds || allowedModuleIds.has(moduleId);
    return [
      { key: 'actions', label: 'Szybkie akcje', items: CREATE_ACTIONS.filter((action) => allowed(action.moduleId)).map((action) => ({ key: `action:${action.id}`, kind: 'action', action })) },
      { key: 'modules', label: 'Przejdź do', items: modules.map((module) => ({ key: `module:${module.id}`, kind: 'module', module })) }
    ].filter((section) => section.items.length);
  }, [searching, groups, modules, allowedModuleIds]);

  const flat = sections.flatMap((section) => section.items);
  useEffect(() => { setActiveIndex(0); }, [trimmed, groups.length]);
  useEffect(() => {
    listRef.current?.querySelector('.search-palette-item.is-active')?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  const choose = (item) => {
    if (!item) return;
    onClose();
    if (item.kind === 'result') onOpenResult(item.result);
    else if (item.kind === 'action') onNavigate(item.action.moduleId, item.action.intent);
    else onNavigate(item.module.id);
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((current) => Math.min(flat.length - 1, current + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) => Math.max(0, current - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(flat[activeIndex]);
    }
  };

  let index = -1;
  return <ModalFrame className="search-palette" title="Szukaj wszędzie" onClose={onClose}>
    <div className="search-palette-field">
      <Search size={18} aria-hidden="true" />
      <AppSearchInput value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={onKeyDown} placeholder="Klient, numer wypożyczenia, sprzęt, nr seryjny, zlecenie…" aria-label="Szukaj wszędzie" />
    </div>
    <div className="search-palette-list" ref={listRef} role="listbox" aria-label="Wyniki">
      {searching && loading && <div className="search-palette-state">Szukam…</div>}
      {searching && !loading && !flat.length && <div className="search-palette-state">Nic nie znaleziono dla „{trimmed}”.</div>}
      {sections.map((section) => <div className="search-palette-section" key={section.key}>
        <div className="search-palette-section-label">{section.label}</div>
        {section.items.map((item) => {
          index += 1;
          const itemIndex = index;
          const active = itemIndex === activeIndex;
          const common = { type: 'button', role: 'option', 'aria-selected': active, className: `search-palette-item ${active ? 'is-active' : ''}`, onMouseEnter: () => setActiveIndex(itemIndex), onClick: () => choose(item) };
          if (item.kind === 'result') {
            return <button key={item.key} {...common}>
              <span className="search-palette-item-main"><strong>{item.result.title}</strong><small>{[item.result.recordType, item.result.description].filter(Boolean).join(' · ')}</small></span>
              {item.result.status && <StatusPill value={item.result.status} />}
              {active && <CornerDownLeft size={14} className="search-palette-enter" aria-hidden="true" />}
            </button>;
          }
          const Icon = item.kind === 'action' ? item.action.icon : item.module.icon;
          return <button key={item.key} {...common}>
            <span className="search-palette-icon">{Icon && <Icon size={16} aria-hidden="true" />}</span>
            <span className="search-palette-item-main"><strong>{item.kind === 'action' ? item.action.label : item.module.label}</strong>{item.kind === 'action' && <small>{item.action.hint}</small>}</span>
            {active && <CornerDownLeft size={14} className="search-palette-enter" aria-hidden="true" />}
          </button>;
        })}
      </div>)}
    </div>
    <div className="search-palette-hint phone-hide">↑ ↓ wybór · Enter otwiera · Esc zamyka</div>
  </ModalFrame>;
}
