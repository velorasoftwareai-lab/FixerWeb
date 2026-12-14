import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EmptyState } from '../design-system';
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';
import ChatModule from '../components/ChatModule.jsx';
import { setProjectPermissionChecker } from '../services/projectsService';
import { APP_SETTING_KEYS, hydrateAppSettings, isAppSettingsHydrated, persistAppSetting, subscribeAppSettings } from '../services/appSettingsService';
import { loadUserAccess } from '../services/userAccessService';
import { CHAT_ALL_CONVERSATION_ID, CHAT_GENERAL_LABEL, applyConversationTitleUpdate, buildChatProfilesById, fetchChatConversations, fetchPublicChatThreads, fetchChatReadState, fetchChatUsers, fetchVisibleChatMessages, findLatestUnreadChatConversationId, getChatConversationKey, getChatMessageConversationId, isChatConversationSamePartnerThread, mergeFetchedChatConversations, normalizeChatMessage, resolveChatMessageAuthor, saveChatReadState, sortChatMessages } from '../services/chatService';
import { InactiveAccountScreen, ModuleKeepAlive } from './AppChrome.jsx';
import { LoginScreen } from './LoginScreen.jsx';
import { Sidebar } from './Sidebar.jsx';
import { Topbar, normalizeColorThemeMode } from './Topbar.jsx';
import { useNavCounts } from './navCounts.js';
import { SearchPalette } from './SearchPalette.jsx';
import { PhoneTabBar } from './PhoneTabBar.jsx';
import { MODULE_VIEW_PERMISSIONS, getFirstAllowedModule, getModuleByPath, modules, normalizeModuleNavigation } from './navigation.js';
import { parseRouteHash, pushRoute, replaceRoute } from '../shared/useRecordRoute.js';
import { clearPendingNotificationTarget, takePendingNotificationTarget } from '../shared/notificationOpen.js';
import { applyAccentToDocument, createUiThemeCssVariables, getInitialUiAppearance, normalizeUiAppearance, saveStoredUiAppearance } from './uiTheme.js';
import { fetchAccountAppearance, saveAccountAppearance } from '../services/appearancePreferenceService.js';
import { CalendarModule } from '../features/calendar/CalendarModule.jsx';
import { ClientsModule } from '../features/clients/ClientsModule.jsx';
import { Dashboard } from '../features/dashboard/Dashboard.jsx';
import { EquipmentModule } from '../features/equipment/EquipmentModule.jsx';
import { NotatkiModule } from '../features/notes/NotesModule.jsx';
import { ProjectsModule } from '../features/projects/ProjectsModule.jsx';
import { RentalsModule } from '../features/rentals/RentalsModule.jsx';
import { ServiceModule } from '../features/service/ServiceModule.jsx';
import { SettingsModule } from '../features/settings/SettingsModule.jsx';
import { calculateChatUnreadCounts, playChatNotificationSound, previewChatMessageText } from '../shared/chatHelpers.js';
import { ConfirmDialog, GlobalDialogHost } from '../shared/dialogs.jsx';
import { createEmptyUserAccess } from '../shared/records.js';
import { getStatusColors, saveStatusColors } from '../shared/statusColors.jsx';
import { readUiPreference } from '../shared/storage.js';
import { setDocumentOperatorName } from '../documents/printDocument.js';
import { DEFAULT_USER_COLOR, demoUser } from '../shared/users.js';
import { BrandMark } from './BrandMark.jsx';

// Adres strony → moduł i zamiar otwarcia rekordu (np. #/wypozyczenia/<id>).
function routeToNavigation(route) {
  const module = getModuleByPath(route.path);
  if (!module) return null;
  const key = route.key;
  if (!key) return { moduleId: module.id, intent: null };
  const isNew = key === 'nowe';
  switch (module.id) {
    case 'rentals': return { moduleId: 'rentals', intent: isNew ? { type: 'rentals', action: 'create' } : { type: 'rentals', filter: 'all', rentalId: key } };
    case 'service': return { moduleId: 'service', intent: isNew ? { type: 'service', action: 'create' } : { type: 'service', serviceOrderId: key } };
    case 'clients': return { moduleId: 'clients', intent: isNew ? { type: 'clients', action: 'create' } : { type: 'clients', clientId: key } };
    case 'equipment': return { moduleId: 'equipment', intent: isNew ? { type: 'equipment', action: 'create' } : { type: 'equipment', equipmentId: key } };
    case 'projects': {
      const [base, taskKey] = key.split('~');
      if (base.startsWith('projekt-') && taskKey) return { moduleId: 'projects', intent: { type: 'projects', projectId: base.slice(8), taskId: taskKey } };
      if (base.startsWith('projekt-')) return { moduleId: 'projects', intent: { type: 'projects', projectId: base.slice(8) } };
      if (base.startsWith('zadanie-')) return { moduleId: 'projects', intent: { type: 'projects', taskId: base.slice(8) } };
      return { moduleId: 'projects', intent: null };
    }
    // Powiadomienie z czatu: #/czat/<rozmowa>~<wiadomość> (rozmowa: conversation:<id>, user:<id> albo all).
    case 'chat': {
      const [conversationId, messageId] = key.split('~');
      return conversationId ? { moduleId: 'chat', intent: { type: 'chat', conversationId, messageId: messageId || null } } : { moduleId: 'chat', intent: null };
    }
    case 'calendar':
      return key.startsWith('wydarzenie-') ? { moduleId: 'calendar', intent: { type: 'calendar', eventId: key.slice(11) } } : { moduleId: 'calendar', intent: null };
    default: return { moduleId: module.id, intent: null };
  }
}

const initialRoute = typeof window !== 'undefined' ? routeToNavigation(parseRouteHash()) : null;
const initialHash = typeof window !== 'undefined' ? window.location.hash : '';

export function App() {
  const [activeModule, setActiveModule] = useState(() => initialRoute?.moduleId ?? 'dashboard');
  const [visitedModuleIds, setVisitedModuleIds] = useState(() => new Set([initialRoute?.moduleId ?? 'dashboard']));
  const keepAliveUserIdRef = useRef(null);
  const [session, setSession] = useState(null);
  const [userAccess, setUserAccess] = useState(createEmptyUserAccess);
  const [demoAuth, setDemoAuth] = useState(() => localStorage.getItem('fixer-demo-auth') === 'true');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('fixer-sidebar') === 'collapsed');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [appearance, setAppearance] = useState(() => getInitialUiAppearance());
  const colorTheme = appearance.colorTheme;
  const appearanceRef = useRef(appearance);
  appearanceRef.current = appearance;
  const [tableVerticalLines, setTableVerticalLines] = useState(() => Boolean(readUiPreference('tableVerticalLines', false)));
  const [moduleIntent, setModuleIntent] = useState(() => initialRoute?.intent ?? null);
  const [statusColors, setStatusColors] = useState(getStatusColors);
  const [appSettingsReady, setAppSettingsReady] = useState(() => !isSupabaseConfigured);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [chatUsers, setChatUsers] = useState([]);
  const [chatConversations, setChatConversations] = useState([]);
  const [chatPublicThreads, setChatPublicThreads] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatReadState, setChatReadState] = useState({});
  const [chatActiveConversationId, setChatActiveConversationId] = useState(CHAT_ALL_CONVERSATION_ID);
  const [chatToasts, setChatToasts] = useState([]);
  const chatConversationsLoadRequestRef = useRef(0);
  const uiThemeCssVariables = useMemo(() => createUiThemeCssVariables(appearance.colorTheme, appearance.accent), [appearance]);
  const accessReady = !isSupabaseConfigured || !session?.user || Boolean(userAccess.profile);
  const hasPermission = useCallback((permissionKey) => {
    if (!isSupabaseConfigured) return true;
    return userAccess.hasPermission(permissionKey);
  }, [userAccess.hasPermission]);
  const visibleModules = useMemo(() => modules.filter((module) => hasPermission(MODULE_VIEW_PERMISSIONS[module.id])), [hasPermission]);
  const allowedModuleIds = useMemo(() => new Set(visibleModules.map((module) => module.id)), [visibleModules]);
  const currentModule = modules.find((module) => module.id === activeModule) ?? visibleModules[0] ?? modules[0];
  const projectPermissions = useMemo(() => ({
    view: hasPermission('projects.view'),
    create: hasPermission('projects.create'),
    edit: hasPermission('projects.edit'),
    delete: hasPermission('projects.delete')
  }), [hasPermission]);
  const chatPermissions = useMemo(() => ({
    view: hasPermission('chat.view'),
    create: hasPermission('chat.create')
  }), [hasPermission]);
  const isAdmin = userAccess.profile?.role === 'admin' && userAccess.profile?.is_active !== false;

  // Wygląd: tryb (Jasny/Pośredni/Ciemny) + kolor akcentu; zapis w przeglądarce i na koncie.
  const changeAppearance = useCallback((patch) => {
    setAppearance((current) => {
      const next = saveStoredUiAppearance({ ...current, ...patch });
      saveAccountAppearance(next);
      return next;
    });
  }, []);

  const handleColorThemeCollection = useCallback((mode) => {
    changeAppearance({ colorTheme: normalizeColorThemeMode(mode) });
  }, [changeAppearance]);

  const handleAccentChange = useCallback((accent) => {
    changeAppearance({ accent });
  }, [changeAppearance]);

  useEffect(() => {
    applyAccentToDocument(appearance.accent);
  }, [appearance.accent]);

  useEffect(() => {
    if (!session?.user?.id) return undefined;
    let cancelled = false;
    fetchAccountAppearance().then(({ data }) => {
      if (cancelled) return;
      if (data) setAppearance(saveStoredUiAppearance(data));
      else saveAccountAppearance(normalizeUiAppearance(appearanceRef.current));
    });
    return () => { cancelled = true; };
  }, [session?.user?.id]);

  useEffect(() => {
    setProjectPermissionChecker((permissionKey) => hasPermission(permissionKey));
  }, [hasPermission]);

  const handleStatusColorChange = (statusName, hex) => {
    const key = statusName.toLowerCase().trim();
    const next = { ...statusColors };
    if (hex) { next[key] = hex; } else { delete next[key]; }
    saveStatusColors(next);
    setStatusColors(next);
    // Kolory statusów są wspólne dla wszystkich urządzeń (zapis w bazie).
    persistAppSetting(APP_SETTING_KEYS.statusColors, next).catch((error) => console.error('Status colors save failed', error));
  };

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => listener.subscription.unsubscribe();
  }, []);

  const isAuthenticated = isSupabaseConfigured ? Boolean(session) : demoAuth;
  const currentUser = isSupabaseConfigured && session?.user
    ? {
      id: session.user.id,
      name: userAccess.profile?.full_name?.trim() || session.user.email || 'Użytkownik',
      role: userAccess.profile?.role === 'admin' ? 'Administrator' : 'Użytkownik',
      email: session.user.email ?? '',
      profile: userAccess.profile,
      permissions: userAccess.permissions,
      hasPermission: userAccess.hasPermission
    }
    : demoUser;
  const currentUserId = currentUser?.profile?.id ?? currentUser?.id ?? null;
  // Imię i nazwisko zalogowanej osoby trafia na dokumenty (Przyjął / Wydał).
  setDocumentOperatorName(currentUser?.name);
  const currentChatProfile = currentUser?.profile ? {
    id: currentUser.profile.id,
    email: currentUser.profile.email,
    username: currentUser.profile.username,
    full_name: currentUser.profile.full_name,
    user_color: currentUser.profile.user_color,
    is_active: currentUser.profile.is_active
  } : currentUserId ? {
    id: currentUserId,
    email: currentUser.email,
    full_name: currentUser.name,
    user_color: DEFAULT_USER_COLOR,
    is_active: true
  } : null;
  const chatProfilesById = useMemo(() => buildChatProfilesById({
    currentProfile: currentChatProfile,
    users: chatUsers
  }), [chatUsers, currentChatProfile]);
  const chatProfilesByIdRef = useRef(chatProfilesById);
  chatProfilesByIdRef.current = chatProfilesById;
  const chatUsersSignature = useMemo(
    () => chatUsers.map((user) => `${user.id}\u0001${user.full_name ?? ''}\u0001${user.username ?? ''}`).join('\u0002'),
    [chatUsers]
  );
  const chatConversationsByKey = useMemo(() => new Map(chatConversations.map((conversation) => [conversation.conversation_key, conversation])), [chatConversations]);
  const chatPublicThreadsByKey = useMemo(() => new Map(chatPublicThreads.map((thread) => [thread.conversation_key, thread])), [chatPublicThreads]);
  const chatUnreadCounts = useMemo(
    () => calculateChatUnreadCounts(chatMessages, chatReadState, currentUserId),
    [chatMessages, chatReadState, currentUserId]
  );
  const chatUnreadTotal = useMemo(
    () => Object.values(chatUnreadCounts).reduce((total, count) => total + count, 0),
    [chatUnreadCounts]
  );

  useEffect(() => {
    if (!isSupabaseConfigured || !session?.user) {
      setUserAccess(createEmptyUserAccess());
      return undefined;
    }

    let cancelled = false;
    loadUserAccess(session.user)
      .then((nextAccess) => {
        if (!cancelled) setUserAccess(nextAccess);
      })
      .catch((error) => {
        console.warn('User access foundation load failed', error);
        if (!cancelled) setUserAccess(createEmptyUserAccess(session.user));
      });

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAppSettingsReady(true);
      return undefined;
    }
    if (!isAuthenticated) {
      setAppSettingsReady(false);
      return undefined;
    }
    let cancelled = false;
    setAppSettingsReady(false);
    hydrateAppSettings()
      .then(() => {
        if (!cancelled) setStatusColors(getStatusColors());
        if (!cancelled) setAppSettingsReady(true);
      })
      .catch((error) => {
        console.error('App settings hydration failed', error);
        if (!cancelled) setAppSettingsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;
    return subscribeAppSettings(() => {
      if (isAppSettingsHydrated()) setAppSettingsReady(true);
    });
  }, []);

  const navigateToModule = (moduleId, intent = null) => {
    const next = normalizeModuleNavigation(moduleId, intent);
    if (!hasPermission(MODULE_VIEW_PERMISSIONS[next.moduleId])) {
      setModuleIntent(null);
      const fallbackModule = getFirstAllowedModule(hasPermission);
      if (fallbackModule && fallbackModule !== activeModule) setActiveModule(fallbackModule);
      return;
    }
    setModuleIntent(next.intent);
    // Nowy wpis w historii przeglądarki przy zmianie modułu (Wstecz wraca do poprzedniego).
    const nextPath = modules.find((module) => module.id === next.moduleId)?.path;
    if (nextPath && next.moduleId !== activeModuleRef.current) pushRoute(nextPath);
    setActiveModule(next.moduleId);
  };

  const navigateToModuleRef = useRef(navigateToModule);
  navigateToModuleRef.current = navigateToModule;

  // Wstecz / Dalej w przeglądarce: przełącz moduł według adresu.
  useEffect(() => {
    const onPopState = () => {
      const target = routeToNavigation(parseRouteHash());
      if (!target) return;
      if (target.moduleId === activeModuleRef.current) return;
      if (!hasPermission(MODULE_VIEW_PERMISSIONS[target.moduleId])) return;
      setModuleIntent(target.intent);
      setActiveModule(target.moduleId);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [hasPermission]);

  // Dotknięcie powiadomienia na telefonie, gdy program jest już otwarty (public/sw.js): przejdź do ekranu.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;
    const onMessage = (event) => {
      if (event.data?.type !== 'fixer-open') return;
      clearPendingNotificationTarget();
      openRouteHashRef.current(event.data.hash || '');
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  // Przejście do pozycji z powiadomienia (adres #/…). Czat i kalendarz nie trzymają rekordu w adresie,
  // więc po otwarciu adres wraca do samego modułu (F5 nie otworzy tego samego jeszcze raz).
  const lastOpenedHashRef = useRef({ hash: initialHash, at: Date.now(), initial: true });
  const openRouteHash = (hash) => {
    // To samo dotknięcie może przyjść dwa razy (wiadomość z sw.js i zapis w pamięci) — otwórz raz.
    const last = lastOpenedHashRef.current;
    if (hash && last.hash === hash && Date.now() - last.at < (last.initial ? 120000 : 5000)) {
      lastOpenedHashRef.current = { hash, at: Date.now() };
      return;
    }
    lastOpenedHashRef.current = { hash, at: Date.now() };
    const route = parseRouteHash(hash);
    const target = routeToNavigation(route);
    if (!target) return;
    navigateToModuleRef.current(target.moduleId, target.intent);
    if (route.key && (route.path === 'czat' || route.path === 'kalendarz')) replaceRoute(route.path);
  };
  const openRouteHashRef = useRef(openRouteHash);
  openRouteHashRef.current = openRouteHash;

  // Start programu z adresem pozycji (Android, komputer): po wejściu do modułu zostaw sam moduł w adresie.
  useEffect(() => {
    const route = parseRouteHash();
    if (route.key && (route.path === 'czat' || route.path === 'kalendarz')) replaceRoute(route.path);
  }, []);

  // Dotknięcie powiadomienia zapisane przez public/sw.js (iPhone otwiera wtedy stronę główną):
  // po zalogowaniu i przy każdym powrocie na ekran przejdź do zapisanej pozycji.
  useEffect(() => {
    if (!isAuthenticated || !accessReady) return undefined;
    let cancelled = false;
    const check = async () => {
      const hash = await takePendingNotificationTarget();
      if (cancelled || !hash) return;
      openRouteHashRef.current(hash);
    };
    check();
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isAuthenticated, accessReady]);

  // Adres zawsze pokazuje bieżący moduł (np. po starcie bez adresu albo po zmianie uprawnień).
  useEffect(() => {
    const path = modules.find((module) => module.id === activeModule)?.path;
    if (path && parseRouteHash().path !== path) replaceRoute(path);
  }, [activeModule]);

  const upsertChatMessage = useCallback((message) => {
    if (!message?.id) return;
    const nextMessage = normalizeChatMessage(message, chatProfilesByIdRef.current);
    setChatMessages((current) => sortChatMessages([...current.filter((item) => item.id !== nextMessage.id), nextMessage]));
  }, []);

  const removeChatMessage = useCallback((messageId) => {
    if (!messageId) return;
    setChatMessages((current) => current.filter((message) => message.id !== messageId));
  }, []);

  const loadChatConversations = useCallback(() => {
    if (!currentUserId || chatPermissions.view !== true) return;
    const requestId = chatConversationsLoadRequestRef.current + 1;
    chatConversationsLoadRequestRef.current = requestId;
    fetchChatConversations({ currentUserId, profilesById: chatProfilesByIdRef.current }).then((result) => {
      if (requestId !== chatConversationsLoadRequestRef.current) return;
      if (result.local && !(result.data?.length)) return;
      setChatConversations((current) => mergeFetchedChatConversations(current, result.data ?? []));
      if (result.error) console.warn('Chat conversations load failed', result.error);
    });
  }, [chatPermissions.view, currentUserId]);

  const loadPublicChatThreads = useCallback(() => {
    if (chatPermissions.view !== true) return;
    fetchPublicChatThreads({ profilesById: chatProfilesByIdRef.current }).then((result) => {
      if (result.local && !(result.data?.length)) return;
      setChatPublicThreads(result.data ?? []);
      if (result.error) console.warn('Chat public threads load failed', result.error);
    });
  }, [chatPermissions.view]);

  const handlePublicThreadCreated = useCallback((thread) => {
    if (thread?.conversation_key) {
      setChatPublicThreads((current) => {
        if (current.some((entry) => entry.id === thread.id)) return current;
        return [thread, ...current];
      });
    }
    loadPublicChatThreads();
  }, [loadPublicChatThreads]);

  const handlePublicThreadUpdated = useCallback((threadId, { title = '' } = {}) => {
    const nextTitle = String(title ?? '').trim();
    if (!threadId || !nextTitle) return;
    setChatPublicThreads((current) => current.map((thread) => (
      thread.id === threadId ? { ...thread, title: nextTitle } : thread
    )));
  }, []);

  const handlePublicThreadDeleted = useCallback((threadId) => {
    if (!threadId) return;
    const threadKey = getChatConversationKey(threadId);
    setChatPublicThreads((current) => current.filter((thread) => thread.id !== threadId));
    setChatMessages((current) => current.filter((message) => message.conversation_id !== threadId));
    setChatReadState((current) => {
      const next = { ...current };
      delete next[threadKey];
      return next;
    });
    if (chatActiveConversationId === threadKey) {
      setChatActiveConversationId(CHAT_ALL_CONVERSATION_ID);
    }
  }, [chatActiveConversationId]);

  const handleChatConversationReplaced = useCallback(() => {
    loadChatConversations();
  }, [loadChatConversations]);

  const handleChatConversationUpdated = useCallback((conversationId, { title = '' } = {}) => {
    const nextTitle = String(title ?? '').trim();
    setChatConversations((current) => applyConversationTitleUpdate(current, conversationId, nextTitle));
  }, []);

  const pendingChatReadStateRef = useRef({});
  const chatReadStateFlushTimerRef = useRef(null);

  const flushChatReadState = useCallback(() => {
    chatReadStateFlushTimerRef.current = null;
    if (!currentUserId) return;
    const pending = { ...pendingChatReadStateRef.current };
    pendingChatReadStateRef.current = {};
    Object.entries(pending).forEach(([conversationKey, lastReadAt]) => {
      saveChatReadState(currentUserId, conversationKey, lastReadAt).catch((error) => {
        console.warn('Chat read state save failed', error);
      });
    });
  }, [currentUserId]);

  const markChatConversationRead = useCallback((conversationId, lastReadAt) => {
    if (!currentUserId || !conversationId || !lastReadAt) return;
    setChatReadState((current) => {
      const currentValue = current[conversationId];
      if (currentValue && new Date(currentValue).getTime() >= new Date(lastReadAt).getTime()) return current;
      return { ...current, [conversationId]: lastReadAt };
    });
    pendingChatReadStateRef.current[conversationId] = lastReadAt;
    if (chatReadStateFlushTimerRef.current) clearTimeout(chatReadStateFlushTimerRef.current);
    chatReadStateFlushTimerRef.current = setTimeout(flushChatReadState, 500);
  }, [currentUserId, flushChatReadState]);

  const activeModuleRef = useRef(activeModule);
  activeModuleRef.current = activeModule;
  const chatActiveConversationIdRef = useRef(chatActiveConversationId);
  chatActiveConversationIdRef.current = chatActiveConversationId;
  const chatConversationsRef = useRef(chatConversations);
  chatConversationsRef.current = chatConversations;
  const markChatConversationReadRef = useRef(markChatConversationRead);
  markChatConversationReadRef.current = markChatConversationRead;

  const markChatConversationReadFromMessages = useCallback((conversationId) => {
    if (!conversationId) return;
    const lastMessage = [...chatMessages].reverse().find((message) => getChatMessageConversationId(message, currentUserId) === conversationId);
    if (lastMessage?.created_at) markChatConversationRead(conversationId, lastMessage.created_at);
  }, [chatMessages, currentUserId, markChatConversationRead]);

  const markAllChatConversationsReadFromMessages = useCallback(() => {
    const latestByConversation = new Map();
    chatMessages.forEach((message) => {
      if (!message?.id || message.sender_user_id === currentUserId) return;
      const conversationId = getChatMessageConversationId(message, currentUserId);
      const current = latestByConversation.get(conversationId);
      if (!current || new Date(message.created_at).getTime() > new Date(current.created_at).getTime()) {
        latestByConversation.set(conversationId, message);
      }
    });
    latestByConversation.forEach((message, conversationId) => {
      markChatConversationRead(conversationId, message.created_at);
    });
  }, [chatMessages, currentUserId, markChatConversationRead]);

  const closeChatToast = useCallback((toastId) => {
    setChatToasts((current) => current.filter((toast) => toast.id !== toastId));
  }, []);

  const openChatConversation = useCallback((conversationId) => {
    const targetConversationId = conversationId || CHAT_ALL_CONVERSATION_ID;
    markChatConversationReadFromMessages(targetConversationId);
    setChatToasts((current) => current.filter((toast) => toast.conversationId !== targetConversationId));
    navigateToModule('chat', { type: 'chat', conversationId: targetConversationId });
  }, [markChatConversationReadFromMessages, navigateToModule]);

  const pushChatToast = useCallback((message, conversationId) => {
    const senderName = resolveChatMessageAuthor(message, chatProfilesById);
    const isGeneral = conversationId === CHAT_ALL_CONVERSATION_ID;
    const publicThread = chatPublicThreadsByKey.get(conversationId);
    const conversation = chatConversationsByKey.get(conversationId);
    const toast = {
      id: `chat:${message.id}:${Date.now()}`,
      conversationId,
      title: isGeneral
        ? `Nowa wiadomość — ${CHAT_GENERAL_LABEL}`
        : publicThread
          ? `Nowa wiadomość — ${publicThread.title}`
          : `Nowa wiadomość od ${conversation?.partner_name || senderName}`,
      detail: isGeneral || publicThread
        ? `${senderName}: ${previewChatMessageText(message.message)}`
        : previewChatMessageText(message.message)
    };
    setChatToasts((current) => [...current.filter((item) => item.id !== toast.id), toast].slice(-3));
    window.setTimeout(() => closeChatToast(toast.id), 6000);
  }, [chatConversationsByKey, chatPublicThreadsByKey, chatProfilesById, closeChatToast]);

  const pushChatToastRef = useRef(pushChatToast);
  pushChatToastRef.current = pushChatToast;
  const loadChatConversationsRef = useRef(loadChatConversations);
  loadChatConversationsRef.current = loadChatConversations;
  const loadPublicChatThreadsRef = useRef(loadPublicChatThreads);
  loadPublicChatThreadsRef.current = loadPublicChatThreads;
  const handlePublicThreadDeletedRef = useRef(handlePublicThreadDeleted);
  handlePublicThreadDeletedRef.current = handlePublicThreadDeleted;

  useEffect(() => {
    if (!isAuthenticated || !currentUserId || chatPermissions.view !== true) {
      setChatUsers([]);
      setChatConversations([]);
      setChatPublicThreads([]);
      setChatMessages([]);
      setChatReadState({});
      return undefined;
    }
    let cancelled = false;
    fetchChatUsers(currentUserId).then((result) => {
      if (!cancelled) setChatUsers(result.data ?? []);
      if (result.error) console.warn('Chat users load failed', result.error);
    });
    fetchChatReadState(currentUserId).then((result) => {
      if (!cancelled) setChatReadState(result.data ?? {});
      if (result.error) console.warn('Chat read state load failed', result.error);
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, currentUserId, chatPermissions.view]);

  useEffect(() => {
    if (!isSupabaseConfigured || !isAuthenticated || !currentUserId || chatPermissions.view !== true) return undefined;
    let active = true;
    const refreshChatUsers = () => {
      fetchChatUsers(currentUserId).then((result) => {
        if (!active) return;
        setChatUsers(result.data ?? []);
        if (result.error) console.warn('Chat users load failed', result.error);
      });
    };
    const channel = supabase
      .channel(`chat-profiles:${currentUserId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, refreshChatUsers)
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [isAuthenticated, currentUserId, chatPermissions.view]);

  useEffect(() => {
    if (!isAuthenticated || !currentUserId || chatPermissions.view !== true) return undefined;
    let cancelled = false;
    fetchChatConversations({ currentUserId, profilesById: chatProfilesByIdRef.current }).then((result) => {
      if (!cancelled) setChatConversations(result.data ?? []);
      if (result.error) console.warn('Chat conversations load failed', result.error);
    });
    fetchPublicChatThreads({ profilesById: chatProfilesByIdRef.current }).then((result) => {
      if (!cancelled) setChatPublicThreads(result.data ?? []);
      if (result.error) console.warn('Chat public threads load failed', result.error);
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, currentUserId, chatPermissions.view]);

  useEffect(() => {
    if (!isAuthenticated || !currentUserId || chatPermissions.view !== true) return undefined;
    let cancelled = false;
    fetchVisibleChatMessages({ profilesById: new Map() }).then((result) => {
      if (!cancelled) setChatMessages(result.data ?? []);
      if (result.error) console.warn('Chat messages load failed', result.error);
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, currentUserId, chatPermissions.view]);

  useEffect(() => {
    if (!chatUsersSignature) return;
    setChatMessages((current) => {
      if (!current.length) return current;
      const next = sortChatMessages(current.map((message) => normalizeChatMessage(message, chatProfilesByIdRef.current)));
      if (next.length === current.length && next.every((message, index) => (
        message.author_name === current[index]?.author_name
        && message.author_color === current[index]?.author_color
      ))) {
        return current;
      }
      return next;
    });
  }, [chatUsersSignature]);

  useEffect(() => {
    if (!isSupabaseConfigured || !isAuthenticated || !currentUserId || chatPermissions.view !== true) return undefined;
    let active = true;
    const channel = supabase
      .channel(`chat-global:${currentUserId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_messages' }, (payload) => {
        if (!active) return;
        if (payload.eventType === 'DELETE') {
          removeChatMessage(payload.old?.id);
          return;
        }

        const message = normalizeChatMessage(payload.new, chatProfilesByIdRef.current);
        const conversationId = getChatMessageConversationId(message, currentUserId);
        upsertChatMessage(message);

        if (message.sender_user_id === currentUserId) return;

        const isActiveConversation = activeModuleRef.current === 'chat' && (
          chatActiveConversationIdRef.current === conversationId
          || isChatConversationSamePartnerThread(conversationId, chatActiveConversationIdRef.current, chatConversationsRef.current)
        );
        if (isActiveConversation) {
          markChatConversationReadRef.current(conversationId, message.created_at);
          return;
        }

        pushChatToastRef.current(message, conversationId);
        playChatNotificationSound();
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [chatPermissions.view, currentUserId, isAuthenticated, removeChatMessage, upsertChatMessage]);

  useEffect(() => {
    if (!isSupabaseConfigured || !isAuthenticated || !currentUserId || chatPermissions.view !== true) return undefined;
    let active = true;
    const channel = supabase
      .channel(`chat-conversations:${currentUserId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_conversations' }, (payload) => {
        if (!active) return;
        if (payload.eventType === 'UPDATE' && payload.new?.id) {
          if (payload.new.conversation_type === 'public_thread') {
            setChatPublicThreads((current) => current.map((thread) => (
              thread.id === payload.new.id
                ? { ...thread, title: String(payload.new.title ?? '').trim() }
                : thread
            )));
          } else {
            setChatConversations((current) => applyConversationTitleUpdate(
              current,
              payload.new.id,
              payload.new.title ?? ''
            ));
          }
          return;
        }
        if (payload.eventType === 'INSERT' && payload.new?.conversation_type === 'public_thread') {
          loadPublicChatThreadsRef.current();
          return;
        }
        if (payload.eventType === 'DELETE' && payload.old?.id) {
          handlePublicThreadDeletedRef.current(payload.old.id);
          loadChatConversationsRef.current();
          return;
        }
        loadChatConversationsRef.current();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_conversation_members' }, () => {
        if (active) loadChatConversationsRef.current();
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [chatPermissions.view, currentUserId, isAuthenticated]);

  useEffect(() => {
    if (!accessReady || !isAuthenticated) return;
    if (hasPermission(MODULE_VIEW_PERMISSIONS[activeModule])) return;
    const fallbackModule = getFirstAllowedModule(hasPermission);
    setModuleIntent(null);
    if (fallbackModule) setActiveModule(fallbackModule);
  }, [accessReady, isAuthenticated, activeModule, hasPermission]);

  useEffect(() => {
    if (!accessReady || !isAuthenticated) return;
    if (!allowedModuleIds.has(activeModule)) return;
    setVisitedModuleIds((current) => {
      if (current.has(activeModule)) return current;
      const next = new Set(current);
      next.add(activeModule);
      return next;
    });
  }, [accessReady, isAuthenticated, activeModule, allowedModuleIds]);

  useEffect(() => {
    setVisitedModuleIds((current) => {
      const nextIds = [...current].filter((moduleId) => allowedModuleIds.has(moduleId));
      if (nextIds.length === current.size) return current;
      return new Set(nextIds);
    });
  }, [allowedModuleIds]);

  useEffect(() => {
    if (!accessReady || !isAuthenticated || !currentUserId) return;
    if (keepAliveUserIdRef.current !== null && keepAliveUserIdRef.current !== currentUserId) {
      setVisitedModuleIds(() => {
        const next = new Set();
        if (allowedModuleIds.has(activeModule)) next.add(activeModule);
        return next;
      });
    }
    keepAliveUserIdRef.current = currentUserId;
  }, [accessReady, isAuthenticated, currentUserId, activeModule, allowedModuleIds]);

  const handleLogout = async () => {
    if (chatReadStateFlushTimerRef.current) {
      clearTimeout(chatReadStateFlushTimerRef.current);
      chatReadStateFlushTimerRef.current = null;
    }
    flushChatReadState();
    if (isSupabaseConfigured) await supabase.auth.signOut();
    localStorage.removeItem('fixer-demo-auth');
    setDemoAuth(false);
    setSession(null);
    setUserAccess(createEmptyUserAccess());
    keepAliveUserIdRef.current = null;
    setVisitedModuleIds(new Set());
    setLogoutConfirmOpen(false);
  };

  const requestLogout = () => {
    setLogoutConfirmOpen(true);
  };

  const navCounts = useNavCounts({ enabled: isAuthenticated && accessReady, allowedModuleIds, refreshKey: activeModule });
  const moduleBadges = {
    rentals: { count: navCounts.rentals, tone: 'danger', title: 'po terminie' },
    service: { count: navCounts.service, tone: 'danger', title: 'po terminie' },
    projects: { count: navCounts.projects, tone: 'danger', title: 'zadania po terminie' },
    chat: { count: chatUnreadTotal, pulse: true, title: 'nieprzeczytane' }
  };

  const openGlobalSearchResult = (result) => {
    if (!result?.module) return;
    navigateToModule(result.module, result.intent ?? null);
  };

  // Ctrl+K / ⌘K albo „/” (poza polem tekstowym) otwiera wyszukiwarkę.
  useEffect(() => {
    const onKeyDown = (event) => {
      const typing = event.target instanceof HTMLElement && (event.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName));
      if ((event.ctrlKey || event.metaKey) && !event.altKey && String(event.key).toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !document.querySelector('[role="dialog"]')) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!isAuthenticated) {
    return <LoginScreen onDemoLogin={() => { localStorage.setItem('fixer-demo-auth', 'true'); setDemoAuth(true); }} />;
  }

  if (!accessReady) {
    return <div className="login-page">
      <div className="login-card">
        <BrandMark />
        <p className="eyebrow">Fixer WEB</p>
        <h1>Sprawdzam dostęp</h1>
        <p className="muted">Ładuję profil i uprawnienia użytkownika.</p>
      </div>
    </div>;
  }

  if (isSupabaseConfigured && userAccess.profile?.is_active === false && !userAccess.fallback) {
    return <>
      <InactiveAccountScreen onLogout={requestLogout} />
      <GlobalDialogHost />
      {logoutConfirmOpen && <ConfirmDialog title="Wylogowanie" message="Czy na pewno chcesz się wylogować?" confirmLabel="Wyloguj" cancelLabel="Anuluj" variant="danger" onConfirm={handleLogout} onCancel={() => setLogoutConfirmOpen(false)} />}
    </>;
  }

  return (
    <div className={`app-shell compact ${sidebarCollapsed ? 'sidebar-collapsed' : ''}${mobileNavOpen ? ' mobile-nav-open' : ''} theme-${colorTheme}${tableVerticalLines ? ' table-vertical-lines-enabled' : ''}`} style={uiThemeCssVariables}>
      <Sidebar
        activeModule={activeModule}
        setActiveModule={(moduleId) => {
          if (moduleId === 'chat') {
            setChatToasts([]);
            const latestUnreadConversationId = findLatestUnreadChatConversationId(
              chatMessages,
              chatReadState,
              currentUserId
            );
            if (latestUnreadConversationId) {
              navigateToModule('chat', {
                type: 'chat',
                conversationId: latestUnreadConversationId,
                openLatestUnread: true
              });
              return;
            }
          }
          navigateToModule(moduleId);
        }}
        onNavigateDone={() => setMobileNavOpen(false)}
        modules={visibleModules}
        collapsed={sidebarCollapsed}
        onToggle={() => {
          const next = !sidebarCollapsed;
          setSidebarCollapsed(next);
          localStorage.setItem('fixer-sidebar', next ? 'collapsed' : 'expanded');
        }}
        onLogout={requestLogout}
        user={currentUser}
        moduleBadges={moduleBadges}
        colorTheme={colorTheme}
        onChangeColorTheme={handleColorThemeCollection}
      />
      {mobileNavOpen && <button type="button" className="mobile-nav-backdrop" aria-label="Zamknij menu" onClick={() => setMobileNavOpen(false)} />}
      <main className="main-area">
        <Topbar
          onOpenMobileNav={() => setMobileNavOpen(true)}
          module={currentModule}
          onOpenSearch={() => setSearchOpen(true)}
          onNavigate={navigateToModule}
          allowedModuleIds={allowedModuleIds}
        />
        <section className="page-content">
          {!visibleModules.length && <EmptyState title="Brak przypisanych modułów." />}
          <ModuleKeepAlive moduleId="dashboard" activeModule={activeModule} mounted={allowedModuleIds.has('dashboard') && visitedModuleIds.has('dashboard')}>
            <Dashboard isActive={activeModule === 'dashboard'} onNavigate={navigateToModule} />
          </ModuleKeepAlive>
          <ModuleKeepAlive moduleId="clients" activeModule={activeModule} mounted={allowedModuleIds.has('clients') && visitedModuleIds.has('clients')}>
            <ClientsModule isActive={activeModule === 'clients'} dashboardIntent={moduleIntent} onConsumeDashboardIntent={() => setModuleIntent(null)} onNavigate={navigateToModule} />
          </ModuleKeepAlive>
          <ModuleKeepAlive moduleId="equipment" activeModule={activeModule} mounted={allowedModuleIds.has('equipment') && visitedModuleIds.has('equipment')}>
            <EquipmentModule isActive={activeModule === 'equipment'} dashboardIntent={moduleIntent} onConsumeDashboardIntent={() => setModuleIntent(null)} onNavigate={navigateToModule} />
          </ModuleKeepAlive>
          <ModuleKeepAlive moduleId="rentals" activeModule={activeModule} mounted={allowedModuleIds.has('rentals') && visitedModuleIds.has('rentals')}>
            <RentalsModule isActive={activeModule === 'rentals'} dashboardIntent={moduleIntent} onConsumeDashboardIntent={() => setModuleIntent(null)} onNavigate={navigateToModule} />
          </ModuleKeepAlive>
          <ModuleKeepAlive moduleId="service" activeModule={activeModule} mounted={allowedModuleIds.has('service') && visitedModuleIds.has('service')}>
            <ServiceModule isActive={activeModule === 'service'} dashboardIntent={moduleIntent} onConsumeDashboardIntent={() => setModuleIntent(null)} currentUserName={currentUser?.name} onNavigate={navigateToModule} />
          </ModuleKeepAlive>
          <ModuleKeepAlive moduleId="calendar" activeModule={activeModule} mounted={allowedModuleIds.has('calendar') && visitedModuleIds.has('calendar')}>
            <CalendarModule isActive={activeModule === 'calendar'} dashboardIntent={moduleIntent} onConsumeDashboardIntent={() => setModuleIntent(null)} onNavigate={navigateToModule} />
          </ModuleKeepAlive>
          <ModuleKeepAlive moduleId="projects" activeModule={activeModule} mounted={allowedModuleIds.has('projects') && visitedModuleIds.has('projects')}>
            <ProjectsModule isActive={activeModule === 'projects'} dashboardIntent={moduleIntent} onConsumeDashboardIntent={() => setModuleIntent(null)} colorTheme={colorTheme} permissions={projectPermissions} currentUser={currentUser} />
          </ModuleKeepAlive>
          <ModuleKeepAlive moduleId="notes" activeModule={activeModule} mounted={allowedModuleIds.has('notes') && visitedModuleIds.has('notes')}>
            <NotatkiModule isActive={activeModule === 'notes'} />
          </ModuleKeepAlive>
          <ModuleKeepAlive moduleId="chat" activeModule={activeModule} mounted={allowedModuleIds.has('chat') && visitedModuleIds.has('chat')}>
            <ChatModule
              isActive={activeModule === 'chat'}
              onNavigate={navigateToModule}
              allowedModuleIds={allowedModuleIds}
              currentUser={currentUser}
              permissions={chatPermissions}
              isAdmin={isAdmin}
              users={chatUsers}
              conversations={chatConversations}
              publicThreads={chatPublicThreads}
              visibleMessages={chatMessages}
              readState={chatReadState}
              requestedConversationId={moduleIntent?.type === 'chat' ? moduleIntent.conversationId : null}
              requestedMessageId={moduleIntent?.type === 'chat' ? moduleIntent.messageId ?? null : null}
              onConsumeConversationRequest={() => setModuleIntent(null)}
              onActiveConversationChange={setChatActiveConversationId}
              onMarkConversationRead={markChatConversationRead}
              onMessageCreated={upsertChatMessage}
              onMessageDeleted={removeChatMessage}
              onConversationCreated={loadChatConversations}
              onConversationReplaced={handleChatConversationReplaced}
              onConversationUpdated={handleChatConversationUpdated}
              onPublicThreadCreated={handlePublicThreadCreated}
              onPublicThreadUpdated={handlePublicThreadUpdated}
              onPublicThreadDeleted={handlePublicThreadDeleted}
              onConversationDeleted={(conversationId, { threadConversationIds = [] } = {}) => {
                const hiddenIds = new Set(
                  threadConversationIds.length ? threadConversationIds : [conversationId].filter(Boolean)
                );
                const hiddenKeys = new Set(
                  [...hiddenIds].map((id) => getChatConversationKey(id))
                );
                setChatConversations((current) => current.filter((conversation) => (
                  !hiddenIds.has(conversation.id)
                  && !(conversation.thread_conversation_ids ?? []).some((id) => hiddenIds.has(id))
                )));
                setChatMessages((current) => current.filter((message) => !hiddenIds.has(message.conversation_id)));
                setChatReadState((current) => {
                  const next = { ...current };
                  hiddenKeys.forEach((key) => { delete next[key]; });
                  return next;
                });
                loadChatConversations();
                if (hiddenKeys.has(chatActiveConversationId)) setChatActiveConversationId(CHAT_ALL_CONVERSATION_ID);
              }}
              onPublicHistoryCleared={() => {
                setChatMessages((current) => current.filter((message) => message.conversation_id || message.recipient_user_id));
                setChatReadState((current) => {
                  const next = { ...current };
                  delete next[CHAT_ALL_CONVERSATION_ID];
                  return next;
                });
              }}
            />
          </ModuleKeepAlive>
          <ModuleKeepAlive moduleId="settings" activeModule={activeModule} mounted={allowedModuleIds.has('settings') && visitedModuleIds.has('settings')}>
            <SettingsModule isActive={activeModule === 'settings'} dashboardIntent={moduleIntent} onConsumeDashboardIntent={() => setModuleIntent(null)} colorTheme={colorTheme} onChangeColorTheme={handleColorThemeCollection} accent={appearance.accent} onChangeAccent={handleAccentChange} statusColors={statusColors} onStatusColorChange={handleStatusColorChange} onPreferenceChange={(key, value) => { if (key === 'tableVerticalLines') setTableVerticalLines(Boolean(value)); }} appSettingsReady={appSettingsReady} currentUser={currentUser} />
          </ModuleKeepAlive>
        </section>
      </main>
      {chatToasts.length > 0 && <div className="chat-toast-stack">
        {chatToasts.map((toast) => <button key={toast.id} type="button" className="chat-toast" onClick={() => { closeChatToast(toast.id); openChatConversation(toast.conversationId); }}>
          <strong>{toast.title}</strong>
          {toast.detail.includes(': ') ? <span><b>{toast.detail.slice(0, toast.detail.indexOf(': ') + 1)}</b> {toast.detail.slice(toast.detail.indexOf(': ') + 2)}</span> : <span>{toast.detail}</span>}
        </button>)}
      </div>}
      <PhoneTabBar modules={visibleModules} activeModule={activeModule} badges={moduleBadges} moreOpen={mobileNavOpen} onNavigate={(moduleId) => { setMobileNavOpen(false); navigateToModule(moduleId); }} onOpenMore={() => setMobileNavOpen((open) => !open)} />
      {searchOpen && <SearchPalette onClose={() => setSearchOpen(false)} onOpenResult={openGlobalSearchResult} onNavigate={navigateToModule} modules={visibleModules} allowedModuleIds={allowedModuleIds} />}
      <GlobalDialogHost />
      {logoutConfirmOpen && <ConfirmDialog title="Wylogowanie" message="Czy na pewno chcesz się wylogować?" confirmLabel="Wyloguj" cancelLabel="Anuluj" variant="danger" onConfirm={handleLogout} onCancel={() => setLogoutConfirmOpen(false)} />}
    </div>
  );
}
