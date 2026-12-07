import React, { useEffect, useRef, useState } from 'react';
import { Menu, Search, Settings, Sun, Moon, SunMoon } from 'lucide-react';
import { NotificationsBell } from './AppChrome.jsx';
import { searchGlobalRecords } from '../services/globalSearchService';
import { StatusPill } from '../shared/statusColors.jsx';

export const COLOR_THEME_SEQUENCE = ['light', 'soft-dark', 'dark'];
export const COLOR_THEME_LABELS = {
  light: 'Jasny',
  'soft-dark': 'Pośredni',
  dark: 'Ciemny'
};

export function normalizeColorThemeMode(mode) {
  return COLOR_THEME_SEQUENCE.includes(mode) ? mode : 'light';
}

export function getNextColorThemeMode(mode) {
  const current = normalizeColorThemeMode(mode);
  const index = COLOR_THEME_SEQUENCE.indexOf(current);
  return COLOR_THEME_SEQUENCE[(index + 1) % COLOR_THEME_SEQUENCE.length];
}

export function getNextColorThemeLabel(mode) {
  return COLOR_THEME_LABELS[getNextColorThemeMode(mode)];
}

export function getColorThemeLabel(mode) {
  return COLOR_THEME_LABELS[normalizeColorThemeMode(mode)];
}

export function getColorThemeIcon(mode) {
  const normalized = normalizeColorThemeMode(mode);
  if (normalized === 'light') return Sun;
  if (normalized === 'soft-dark') return SunMoon;
  return Moon;
}

export function Topbar({ onOpenMobileNav, module, globalSearch, setGlobalSearch, onOpenGlobalResult, dashboardEditMode = false, onToggleDashboardEdit, colorTheme, onChangeColorTheme, onNavigate, allowedModuleIds = null }) {
  const [searchGroups, setSearchGroups] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const searchRef = useRef(null);
  const trimmedSearch = globalSearch.trim();
  const flatResults = searchGroups.flatMap((group) => group.results.map((result) => ({ ...result, groupLabel: group.label })));

  useEffect(() => {
    if (trimmedSearch.length < 2) {
      setSearchGroups([]);
      setSearchLoading(false);
      setActiveIndex(0);
      return undefined;
    }

    let active = true;
    setSearchLoading(true);
    const timer = window.setTimeout(() => {
      searchGlobalRecords(trimmedSearch, { allowedModuleIds }).then((groups) => {
        if (!active) return;
        setSearchGroups(groups.filter((group) => group.results.length));
        setActiveIndex(0);
      }).catch((error) => {
        if (!active) return;
        console.warn('Global search failed', error);
        setSearchGroups([]);
      }).finally(() => {
        if (active) setSearchLoading(false);
      });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [trimmedSearch, allowedModuleIds]);

  useEffect(() => {
    const handleOutside = (event) => {
      if (searchRef.current?.contains(event.target)) return;
      setSearchOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const openResult = (result = flatResults[activeIndex]) => {
    if (!result) return;
    onOpenGlobalResult?.(result);
    setSearchOpen(false);
    setSearchGroups([]);
    setActiveIndex(0);
  };

  const handleSearchKeyDown = (event) => {
    if (event.key === 'Escape') {
      setSearchOpen(false);
      setActiveIndex(0);
      return;
    }
    if (trimmedSearch.length < 2) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSearchOpen(true);
      if (!flatResults.length) return;
      setActiveIndex((current) => Math.min(flatResults.length - 1, current + 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSearchOpen(true);
      if (!flatResults.length) return;
      setActiveIndex((current) => Math.max(0, current - 1));
      return;
    }
    if (event.key === 'Enter') {
      if (flatResults.length) {
        event.preventDefault();
        openResult();
      }
    }
  };

  let renderedIndex = 0;
  const ThemeIcon = getColorThemeIcon(colorTheme);
  const nextColorTheme = getNextColorThemeMode(colorTheme);

  return (
    <header className="topbar">
      <div className="topbar-title">
        <button type="button" className="icon-button mobile-nav-toggle" onClick={onOpenMobileNav} aria-label="Otwórz menu" title="Menu"><Menu size={18} /></button>
        <h1>{module.label}</h1>
      </div>
      <div className="topbar-actions">
        <div className="global-search-wrapper" ref={searchRef}>
          <div className={`global-search ${searchOpen && trimmedSearch.length >= 2 ? 'active' : ''}`}>
            <Search size={18} />
            <input
              type="search"
              name="fixer-global-search"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              data-1p-ignore="true"
              data-lpignore="true"
              data-form-type="other"
              className="app-search-input"
              value={globalSearch}
              onChange={(event) => { setGlobalSearch(event.target.value); setSearchOpen(true); }}
              onFocus={() => setSearchOpen(true)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Szukaj globalnie: klient, sprzęt, serwis, wypożyczenie..."
              aria-label="Szukaj globalnie"
              aria-expanded={searchOpen && trimmedSearch.length >= 2}
            />
          </div>
          {searchOpen && trimmedSearch.length >= 2 && <div className="global-search-dropdown">
            {searchLoading && <div className="global-search-state">Szukam...</div>}
            {!searchLoading && !flatResults.length && <div className="global-search-state">Brak wyników</div>}
            {!searchLoading && searchGroups.map((group) => <div className="global-search-group" key={group.module}>
              <div className="global-search-group-title">{group.label}</div>
              {group.results.map((result) => {
                const currentIndex = renderedIndex++;
                const active = currentIndex === activeIndex;
                return <button key={result.id} type="button" className={`global-search-result ${active ? 'active' : ''}`} onMouseEnter={() => setActiveIndex(currentIndex)} onMouseDown={(event) => { event.preventDefault(); openResult(result); }}>
                  <span className="global-search-type">{result.recordType}</span>
                  <span className="global-search-title">{result.title}</span>
                  {result.status && <StatusPill value={result.status} />}
                  <small>{result.description || '—'}</small>
                </button>;
              })}
            </div>)}
          </div>}
        </div>
        {module.id === 'dashboard' && <button
          className={`icon-button topbar-compact-toggle ${dashboardEditMode ? 'active' : ''}`}
          onClick={onToggleDashboardEdit}
          title={dashboardEditMode ? 'Zakończ dostosowywanie Dashboardu' : 'Dostosuj Dashboard'}
          aria-label={dashboardEditMode ? 'Zakończ dostosowywanie Dashboardu' : 'Dostosuj Dashboard'}
          aria-pressed={dashboardEditMode}
        ><Settings size={17} /></button>}
        <button
          className="icon-button topbar-compact-toggle"
          onClick={() => onChangeColorTheme(nextColorTheme)}
          title={`${getColorThemeLabel(colorTheme)} — przełącz na: ${getNextColorThemeLabel(colorTheme)}`}
          aria-label={`Aktualny motyw: ${getColorThemeLabel(colorTheme)}. Przełącz na: ${getNextColorThemeLabel(colorTheme)}`}
        ><ThemeIcon size={17} /></button>
        <NotificationsBell onNavigate={onNavigate} />
      </div>
    </header>
  );
}
