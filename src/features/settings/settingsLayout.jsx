import React from 'react';
import { Search } from 'lucide-react';
import { AppInput, AppTabs, AppSearchInput } from '../../design-system';

export function SettingsSearch({ value, onChange, results = [], onOpenResult }) {
  return <div className="settings-v2-search-wrap">
    <label className="settings-search-field">
      <Search size={14} />
      <AppSearchInput value={value} onChange={(event) => onChange(event.target.value)} placeholder="Szukaj ustawień: status, logo, backup..." />
    </label>
    {results.length > 0 && <div className="settings-search-results">
      {results.map((target) => <button key={`${target.section}-${target.label}`} type="button" onClick={() => onOpenResult(target)}>{target.label}</button>)}
    </div>}
  </div>;
}

export function SettingsNavigation({ sections, activeSection, onSelect }) {
  return <nav className="panel settings-sidebar-panel settings-v2-navigation" aria-label="Sekcje ustawień">
    <ul className="settings-sidebar-nav-list">
      {sections.map((section) => {
        const Icon = section.icon;
        return <li key={section.id}>
          <button type="button" className={`settings-sidebar-item ${activeSection === section.id ? 'active' : ''}`} onClick={() => onSelect(section.id)}>
            <Icon size={16} />
            <span>{section.label}</span>
          </button>
        </li>;
      })}
      {!sections.length && <li className="settings-sidebar-empty">Brak wyników.</li>}
    </ul>
  </nav>;
}

export function SettingsSectionShell({ subSections = [], activeSub, onSubChange, children }) {
  return <section className="panel settings-content settings-main-panel settings-section-shell">
    {subSections.length > 0 && <AppTabs className="settings-sub-tabs-bar" aria-label="Podsekcje ustawień">
      {subSections.map((sub) => <button key={sub.id} type="button"
        aria-selected={activeSub === sub.id}
        className={`settings-sub-tab ${activeSub === sub.id ? 'active' : ''}`}
        onClick={() => onSubChange(sub.id)}>
        {sub.label}
      </button>)}
    </AppTabs>}
    {children}
  </section>;
}

export function CompanySettingsPanel({ children }) { return children; }
export function DocumentsSettingsPanel({ children }) { return children; }
export function DictionariesSettingsPanel({ children }) { return children; }
export function InterfaceSettingsPanel({ children }) { return children; }
export function IntegrationsSettingsPanel({ children }) { return children; }
export function SystemSettingsPanel({ children }) { return children; }
