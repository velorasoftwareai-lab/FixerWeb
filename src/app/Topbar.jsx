import React from 'react';
import { Menu, Search, Sun, Moon, SunMoon } from 'lucide-react';
import { NotificationsBell } from './AppChrome.jsx';
import { NewItemMenu } from './NewItemMenu.jsx';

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

export function Topbar({ onOpenMobileNav, module, onOpenSearch, onNavigate, allowedModuleIds = null }) {
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  return (
    <header className="topbar">
      <div className="topbar-title">
        <button type="button" className="icon-button mobile-nav-toggle" onClick={onOpenMobileNav} aria-label="Otwórz menu" title="Menu"><Menu size={18} /></button>
        <h1>{module.label}</h1>
      </div>
      <div className="topbar-actions">
        <button type="button" className="topbar-search-button" onClick={onOpenSearch} aria-label="Szukaj wszędzie" title="Szukaj wszędzie">
          <Search size={17} aria-hidden="true" />
          <span className="topbar-search-text">Szukaj wszędzie…</span>
          <kbd className="topbar-search-kbd">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        <span className="topbar-new phone-hide"><NewItemMenu onNavigate={onNavigate} allowedModuleIds={allowedModuleIds} /></span>
        <NotificationsBell onNavigate={onNavigate} />
      </div>
    </header>
  );
}
