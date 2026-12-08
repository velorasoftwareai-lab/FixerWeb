import React from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { AppInput, AppTabs, AppSearchInput } from '../../design-system';

export function SettingsSearch({ value, onChange, results = [], onOpenResult }) {
  return <div className="settings-v2-search-wrap">
    <label className="settings-search-field">
      <Search size={14} />
      <AppSearchInput value={value} onChange={(event) => onChange(event.target.value)} placeholder="Szukaj w ustawieniach…" />
    </label>
    {results.length > 0 && <div className="settings-search-results">
      {results.map((target) => <button key={`${target.section}-${target.label}`} type="button" onClick={() => onOpenResult(target)}>{target.label}</button>)}
    </div>}
  </div>;
}

export function SettingsNavigation({ sections, activeSection, onSelect, search = null }) {
  let lastGroup = null;
  return <nav className="panel settings-sidebar-panel settings-v2-navigation" aria-label="Sekcje ustawień">
    {search}
    <ul className="settings-sidebar-nav-list">
      {sections.map((section) => {
        const Icon = section.icon;
        const showGroup = section.group && section.group !== lastGroup;
        lastGroup = section.group;
        return <React.Fragment key={section.id}>
          {showGroup && <li className="settings-nav-group-label" aria-hidden="true">{section.group}</li>}
          <li className={section.phoneHide ? 'phone-hide' : undefined}>
            <button type="button" className={`settings-sidebar-item ${activeSection === section.id ? 'active' : ''}`} onClick={() => onSelect(section.id)}>
              <Icon size={16} />
              <span className="settings-sidebar-item-text"><span>{section.label}</span>{section.description && <small className="phone-only">{section.description}</small>}</span>
              <ChevronRight size={16} className="phone-only settings-sidebar-item-chevron" aria-hidden="true" />
            </button>
          </li>
        </React.Fragment>;
      })}
      {!sections.length && <li className="settings-sidebar-empty">Brak wyników.</li>}
    </ul>
  </nav>;
}

export function SettingsSectionShell({ title, description, actions = null, subSections = [], activeSub, onSubChange, onBack = null, children }) {
  return <section className="panel settings-content settings-main-panel settings-section-shell">
    {onBack && <button type="button" className="window-back-button settings-phone-back phone-only" onClick={onBack}><ChevronLeft size={16} aria-hidden="true" /><span>Ustawienia</span></button>}
    {title && <header className="settings-section-head">
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="settings-section-head-actions">{actions}</div>}
    </header>}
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
