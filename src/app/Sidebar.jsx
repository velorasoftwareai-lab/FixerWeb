import React from 'react';
import { LogOut, PanelLeft } from 'lucide-react';
import { modules } from './navigation.js';
import { getReadableTextColor, normalizeUserColor } from '../shared/users.js';

export function Sidebar({ activeModule, setActiveModule, onNavigateDone, modules: sidebarModules = modules, collapsed, onToggle, onLogout, user, moduleBadges = {} }) {
  const userColor = normalizeUserColor(user?.profile?.user_color);
  const userTextColor = getReadableTextColor(userColor);
  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="brand-mark">F</div>
        {!collapsed && <div><h2>Fixer WEB</h2><p>Service · Rental · CRM</p></div>}
      </div>
      <nav className="nav-list">
        {sidebarModules.map((module) => {
          const Icon = module.icon;
          const badge = Number(moduleBadges[module.id] ?? 0);
          return <button key={module.id} className={`nav-item ${activeModule === module.id ? 'active' : ''} ${badge > 0 ? 'has-unread' : ''}`} onClick={() => { setActiveModule(module.id); onNavigateDone?.(); }} title={module.label}><Icon size={18} />{!collapsed && <span>{module.label}</span>}{badge > 0 && <span className="nav-item-count">{badge > 99 ? '99+' : badge}</span>}</button>;
        })}
      </nav>
      <div className="sidebar-footer">
        <button className="ghost-button" onClick={onToggle}><PanelLeft size={18} />{!collapsed && <span>Zwiń panel</span>}</button>
        <div className="user-card"><div className="avatar" style={{ '--user-avatar-color': userColor, '--user-avatar-text-color': userTextColor }}>{user.name[0]?.toUpperCase() ?? 'U'}</div>{!collapsed && <div><strong>{user.name}</strong><span>{user.role}</span></div>}</div>
        <button className="ghost-button danger" onClick={onLogout}><LogOut size={18} />{!collapsed && <span>Wyloguj</span>}</button>
      </div>
    </aside>
  );
}
