import React from 'react';
import { Menu } from 'lucide-react';

// Dolny pasek na telefonie: najczęściej używane moduły + „Więcej” (pełne menu).
export function PhoneTabBar({ modules, activeModule, onNavigate, onOpenMore, moreOpen = false, badges = {} }) {
  const tabs = modules.filter((module) => module.phoneTab).sort((a, b) => a.phoneTab - b.phoneTab);
  const inTabs = tabs.some((module) => module.id === activeModule);
  const moreCount = modules.filter((module) => !module.phoneTab).reduce((total, module) => total + Number(badges[module.id]?.count ?? 0), 0);
  return <nav className="phone-tab-bar" aria-label="Główne moduły">
    {tabs.map((module) => {
      const Icon = module.icon;
      const count = Number(badges[module.id]?.count ?? 0);
      const active = module.id === activeModule && !moreOpen;
      return <button key={module.id} type="button" className={active ? 'is-active' : ''} aria-current={active ? 'page' : undefined} onClick={() => onNavigate(module.id)}>
        <span className="phone-tab-icon"><Icon size={22} aria-hidden="true" />{count > 0 && <span className={`phone-tab-count ${badges[module.id]?.tone === 'danger' ? 'is-danger' : ''}`}>{count > 99 ? '99+' : count}</span>}</span>
        <span className="phone-tab-label">{module.short ?? module.label}</span>
      </button>;
    })}
    <button type="button" className={(!inTabs || moreOpen) ? 'is-active' : ''} onClick={onOpenMore} aria-expanded={moreOpen}>
      <span className="phone-tab-icon"><Menu size={22} aria-hidden="true" />{moreCount > 0 && <span className="phone-tab-count">{moreCount > 99 ? '99+' : moreCount}</span>}</span>
      <span className="phone-tab-label">Więcej</span>
    </button>
  </nav>;
}
