import { getMemberInitials } from '../services/teamService.js';
import React, { useEffect, useRef, useState } from 'react';
import { ChevronsUpDown, LogOut, PanelLeft, Settings } from 'lucide-react';
import { modules } from './navigation.js';
import { getReadableTextColor, normalizeUserColor } from '../shared/users.js';
import { COLOR_THEME_LABELS, COLOR_THEME_SEQUENCE, getColorThemeIcon } from './Topbar.jsx';
import { BrandMark } from './BrandMark.jsx';

function UserMenu({ user, collapsed, colorTheme, onChangeColorTheme, onOpenSettings, onLogout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const userColor = normalizeUserColor(user?.profile?.user_color);
  const userTextColor = getReadableTextColor(userColor);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => { if (!ref.current?.contains(event.target)) setOpen(false); };
    const onKeyDown = (event) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return <div className="user-menu" ref={ref}>
    <button type="button" className={`user-card user-card-button ${open ? 'is-open' : ''}`} onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-haspopup="menu" title="Konto, motyw, wylogowanie">
      <div className="avatar" style={{ '--user-avatar-color': userColor, '--user-avatar-text-color': userTextColor }}>{getMemberInitials({ full_name: user.name })}</div>
      {!collapsed && <div className="user-card-text"><strong>{user.name}</strong><span>{user.role}</span></div>}
      {!collapsed && <ChevronsUpDown size={15} className="user-card-chevron" />}
    </button>
    {open && <div className="user-menu-popover" role="menu">
      <div className="user-menu-label">Motyw</div>
      <div className="user-menu-themes" role="group" aria-label="Motyw">
        {COLOR_THEME_SEQUENCE.map((mode) => {
          const Icon = getColorThemeIcon(mode);
          return <button key={mode} type="button" className={colorTheme === mode ? 'is-active' : ''} aria-pressed={colorTheme === mode} onClick={() => onChangeColorTheme?.(mode)}><Icon size={15} />{COLOR_THEME_LABELS[mode]}</button>;
        })}
      </div>
      {onOpenSettings && <button type="button" className="user-menu-item" role="menuitem" onClick={() => { setOpen(false); onOpenSettings(); }}><Settings size={16} />Ustawienia</button>}
      <button type="button" className="user-menu-item is-danger" role="menuitem" onClick={() => { setOpen(false); onLogout(); }}><LogOut size={16} />Wyloguj</button>
    </div>}
  </div>;
}

export function Sidebar({ activeModule, setActiveModule, onNavigateDone, modules: sidebarModules = modules, collapsed, onToggle, onLogout, user, moduleBadges = {}, colorTheme, onChangeColorTheme }) {
  let lastGroup;
  const canOpenSettings = sidebarModules.some((module) => module.id === 'settings');
  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <BrandMark />
        {!collapsed && <h2>Fixer</h2>}
      </div>
      <nav className="nav-list" aria-label="Moduły">
        {sidebarModules.map((module) => {
          const Icon = module.icon;
          const badge = moduleBadges[module.id] ?? {};
          const count = Number(badge.count ?? 0);
          const header = module.group && module.group !== lastGroup && module.group !== 'System' ? module.group : null;
          lastGroup = module.group;
          return <React.Fragment key={module.id}>
            {header && (collapsed ? <div className="nav-group-divider" aria-hidden="true" /> : <div className="nav-group-label">{header}</div>)}
            {module.group === 'System' && <div className="nav-group-divider" aria-hidden="true" />}
            <button className={`nav-item ${activeModule === module.id ? 'active' : ''} ${badge.pulse && count > 0 ? 'has-unread' : ''}`} onClick={() => { setActiveModule(module.id); onNavigateDone?.(); }} title={count > 0 && badge.title ? `${module.label}: ${badge.title} ${count}` : module.label} aria-current={activeModule === module.id ? 'page' : undefined}>
              <Icon size={18} />{!collapsed && <span>{module.label}</span>}
              {count > 0 && <span className={`nav-item-count ${badge.tone === 'danger' ? 'is-danger' : ''}`}>{count > 99 ? '99+' : count}</span>}
            </button>
          </React.Fragment>;
        })}
      </nav>
      <div className="sidebar-footer">
        <button className="ghost-button sidebar-collapse-button" onClick={onToggle}><PanelLeft size={18} />{!collapsed && <span>Zwiń panel</span>}</button>
        <UserMenu user={user} collapsed={collapsed} colorTheme={colorTheme} onChangeColorTheme={onChangeColorTheme} onOpenSettings={canOpenSettings ? () => { setActiveModule('settings'); onNavigateDone?.(); } : null} onLogout={onLogout} />
      </div>
    </aside>
  );
}
