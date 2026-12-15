import React, { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Eraser, LogOut, Trash2, X } from 'lucide-react';
import { AppButton } from '../design-system';
import { buildOperatorNotifications, persistNotificationState, readNotificationDeletedMap, readNotificationReadMap, syncNotificationState } from './notifications.js';
import { NOTIFICATIONS_BACKUP_FAILURE_KEY, NOTIFICATIONS_DELETED_STORAGE_KEY, NOTIFICATIONS_READ_STORAGE_KEY } from './storageKeys.js';
import { COMPANY_PROFILE_STORAGE_KEY } from '../features/settings/companyProfile.js';
import { ConfirmDialog } from '../shared/dialogs.jsx';
import { BrandMark } from './BrandMark.jsx';

export function InactiveAccountScreen({ onLogout }) {
  return <div className="login-page">
    <div className="login-card">
      <BrandMark />
      <p className="eyebrow">Fixer WEB</p>
      <h1>Konto nieaktywne</h1>
      <p className="muted">Dostęp do programu został wyłączony przez administratora.</p>
      <AppButton variant="primary" className="full-width" onClick={onLogout}><LogOut size={18} />Wyloguj</AppButton>
    </div>
  </div>;
}

export function NotificationsBell({ onNavigate }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [readMap, setReadMap] = useState(readNotificationReadMap);
  const [deletedMap, setDeletedMap] = useState(readNotificationDeletedMap);
  const [loadError, setLoadError] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(null);
  const panelRef = useRef(null);

  const loadNotifications = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const rows = await buildOperatorNotifications();
      // Stan „przeczytane / wyczyszczone” z konta użytkownika (ten sam na każdym urządzeniu).
      const state = await syncNotificationState({ currentIds: rows.allIds, complete: rows.complete });
      setReadMap(state.read);
      setDeletedMap(state.deleted);
      setNotifications(rows);
    } catch (error) {
      console.warn('Notifications failed', error);
      setLoadError('Nie udało się odświeżyć powiadomień.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
    const onFocus = () => loadNotifications();
    const onStorage = (event) => {
      if ([NOTIFICATIONS_READ_STORAGE_KEY, NOTIFICATIONS_DELETED_STORAGE_KEY, NOTIFICATIONS_BACKUP_FAILURE_KEY, COMPANY_PROFILE_STORAGE_KEY].includes(event.key)) loadNotifications();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!panelRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeNotifications = notifications.filter((item) => !deletedMap[item.id]);
  const unreadCount = activeNotifications.filter((item) => !readMap[item.id]).length;
  const visibleNotifications = activeNotifications.slice(0, 18);
  const readVisibleCount = activeNotifications.filter((item) => readMap[item.id]).length;
  const markRead = (id) => {
    const state = persistNotificationState({ read: { ...readNotificationReadMap(), [id]: new Date().toISOString() }, deleted: readNotificationDeletedMap() });
    setReadMap(state.read);
  };
  const markAllRead = () => {
    const timestamp = new Date().toISOString();
    const next = { ...readNotificationReadMap() };
    activeNotifications.forEach((item) => { next[item.id] = timestamp; });
    const state = persistNotificationState({ read: next, deleted: readNotificationDeletedMap() });
    setReadMap(state.read);
  };
  const deleteReadNotifications = () => {
    const readIds = activeNotifications.filter((item) => readMap[item.id]).map((item) => item.id);
    if (!readIds.length) return;
    setConfirmDialog({
      title: 'Usuń przeczytane',
      message: `Usunąć przeczytane powiadomienia: ${readIds.length}? Nieprzeczytane pozostaną na liście.`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: () => {
        setConfirmDialog(null);
        const timestamp = new Date().toISOString();
        const nextDeleted = { ...readNotificationDeletedMap() };
        readIds.forEach((id) => { nextDeleted[id] = timestamp; });
        const nextRead = { ...readNotificationReadMap() };
        readIds.forEach((id) => { delete nextRead[id]; });
        const state = persistNotificationState({ read: nextRead, deleted: nextDeleted });
        setDeletedMap(state.deleted);
        setReadMap(state.read);
      }
    });
  };
  const clearAllNotifications = () => {
    if (!activeNotifications.length) return;
    setConfirmDialog({
      title: 'Wyczyść powiadomienia',
      message: `Usunąć wszystkie powiadomienia (${activeNotifications.length})? Nowe pojawią się, gdy coś się zmieni.`,
      confirmLabel: 'Wyczyść',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: () => {
        setConfirmDialog(null);
        const timestamp = new Date().toISOString();
        const nextDeleted = { ...readNotificationDeletedMap() };
        activeNotifications.forEach((item) => { nextDeleted[item.id] = timestamp; });
        const nextRead = { ...readNotificationReadMap() };
        activeNotifications.forEach((item) => { delete nextRead[item.id]; });
        const state = persistNotificationState({ read: nextRead, deleted: nextDeleted });
        setDeletedMap(state.deleted);
        setReadMap(state.read);
      }
    });
  };
  const openNotification = (notification) => {
    markRead(notification.id);
    setOpen(false);
    if (notification.targetModule) onNavigate(notification.targetModule, notification.intent ?? null);
  };

  return <div className="notifications-shell" ref={panelRef}>
    <button className={`icon-button notifications-trigger ${open ? 'active' : ''}`} type="button" onClick={() => { setOpen((value) => !value); loadNotifications(); }} aria-label={`Powiadomienia${unreadCount ? `: ${unreadCount} nieprzeczytane` : ''}`} aria-expanded={open}>
      <Bell size={18} />
      {unreadCount > 0 && <span className="notifications-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
    </button>
    {open && <div className="notifications-dropdown">
      <div className="notifications-header">
        <div>
          <strong>Powiadomienia</strong>
          <span>{unreadCount ? `${unreadCount} nieprzeczytane` : 'Brak nowych powiadomień'}</span>
        </div>
        <div className="notifications-actions">
          <button type="button" onClick={markAllRead} disabled={!unreadCount} title="Oznacz wszystkie jako przeczytane" aria-label="Oznacz wszystkie jako przeczytane"><CheckCheck size={15} /></button>
          <button type="button" onClick={deleteReadNotifications} disabled={!readVisibleCount} title="Usuń przeczytane" aria-label="Usuń przeczytane"><Trash2 size={15} /></button>
          <button type="button" className="danger-action" onClick={clearAllNotifications} disabled={!activeNotifications.length} title="Wyczyść wszystkie" aria-label="Wyczyść wszystkie"><Eraser size={15} /></button>
          <button type="button" className="notifications-close-phone" onClick={() => setOpen(false)} title="Zamknij" aria-label="Zamknij powiadomienia"><X size={18} /></button>
        </div>
      </div>
      {loading && <div className="notifications-state">Odświeżam...</div>}
      {loadError && <div className="notifications-state error">{loadError}</div>}
      {!loading && !loadError && !visibleNotifications.length && <div className="notifications-empty">Brak nowych powiadomień</div>}
      {!loading && !loadError && Boolean(visibleNotifications.length) && <div className="notifications-list">
        {visibleNotifications.map((notification) => {
          const unread = !readMap[notification.id];
          return <button key={notification.id} type="button" className={`notification-item ${unread ? 'unread' : 'read'} tone-${notification.tone}`} onClick={() => openNotification(notification)}>
            <span className="notification-marker">!</span>
            <span className="notification-copy">
              <strong>{notification.title}</strong>
              <em>{notification.primary}</em>
              <small>{[notification.secondary, notification.detail].filter(Boolean).join(' · ')}</small>
            </span>
          </button>;
        })}
      </div>}
    </div>}
    {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
  </div>;
}

export class AppErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('AppErrorBoundary caught:', error, info?.componentStack); }
  render() {
    if (this.state.error) {
      return <div style={{ padding: '40px', fontFamily: 'monospace', color: '#f87171', background: '#0f172a', minHeight: '100vh' }}>
        <h2 style={{ color: '#fb923c' }}>Błąd renderowania</h2>
        <p>{String(this.state.error?.message ?? this.state.error)}</p>
        <pre style={{ fontSize: '12px', whiteSpace: 'pre-wrap', color: '#94a3b8', marginTop: '16px' }}>{this.state.error?.stack}</pre>
        <button onClick={() => this.setState({ error: null })} style={{ marginTop: '20px', padding: '8px 18px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer' }}>Spróbuj ponownie</button>
      </div>;
    }
    return this.props.children;
  }
}

export function ModuleKeepAlive({ moduleId, activeModule, mounted, children }) {
  if (!mounted) return null;
  const isActive = activeModule === moduleId;
  return (
    <div
      hidden={!isActive}
      aria-hidden={!isActive}
      className="module-keep-alive"
      style={isActive ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } : undefined}
    >
      {children}
    </div>
  );
}
