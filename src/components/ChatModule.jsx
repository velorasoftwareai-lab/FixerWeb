import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, Copy, FolderOpen, Hash, Link2, MoreHorizontal, Pencil, Plus, Reply, Search, Send, Trash2, UserRound, Wrench, ClipboardList, Briefcase, X } from 'lucide-react';
import { ContextMenu, copyToClipboard } from '../shared/ContextMenu.jsx';
import { AppButton, AppSearchInput, AppTextarea, EmptyState, IconButton, buildUiResizeStorageKey, readPersistedUiSize, writePersistedUiSize } from '../design-system';
import { useMediaQuery } from '../shared/useMediaQuery.js';
import { MISSING_ITEM_MESSAGE, showMessage } from '../shared/dialogs.jsx';
import { searchGlobalRecords } from '../services/globalSearchService';
import { fetchAiAssistantSettings } from '../services/aiAssistantService';
import { getMemberInitials } from '../services/teamService';
import { CHAT_LINK_TYPES, buildChatQuoteLine, chatMessagePreviewText, composeChatMessage, getChatLinkIntent, parseChatMessageContent } from '../shared/chatContent.js';
import {
  CHAT_ALL_CONVERSATION_ID,
  CHAT_GENERAL_LABEL,
  clearPublicChatHistory,
  sendChatMessage,
  deleteChatConversation,
  deleteChatMessage,
  createPublicChatThread,
  deletePublicChatThread,
  findActiveChatConversationWithPartner,
  getChatConversationKey,
  getChatConversationUuid,
  getChatConversationId,
  getActiveConversationUuid,
  getConversationThreadIds,
  getChatMessageConversationId,
  getChatUserDisplayName,
  normalizeChatMessage,
  sortChatMessages,
  updateChatConversationTitle,
  updatePublicChatThreadTitle,
  buildChatLastContextFromSelection,
  clearChatLastContext,
  isChatLastContextStale,
  readChatLastContext,
  resolveChatLastContext,
  writeChatLastContext,
  buildChatProfilesById,
  resolveChatMessageAuthor,
  resolveChatMessageAuthorColor
} from '../services/chatService';

function formatChatTime(value) {
  if (!value) return '';
  return new Date(value).toLocaleString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function getChatLocalDayStart(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function getChatLocalDayKey(value) {
  const dayStart = getChatLocalDayStart(value);
  if (!dayStart) return '';
  const year = dayStart.getFullYear();
  const month = String(dayStart.getMonth() + 1).padStart(2, '0');
  const day = String(dayStart.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shouldShowChatDateSeparator(currentMessage, previousMessage) {
  if (!currentMessage?.created_at) return false;
  if (!previousMessage?.created_at) return true;
  return getChatLocalDayKey(currentMessage.created_at) !== getChatLocalDayKey(previousMessage.created_at);
}

function formatChatDateSeparator(value, referenceDate = new Date()) {
  const dayStart = getChatLocalDayStart(value);
  if (!dayStart) return '';

  const todayStart = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(yesterdayStart.getDate() - 1);

  if (dayStart.getTime() === todayStart.getTime()) return 'Dzisiaj';
  if (dayStart.getTime() === yesterdayStart.getTime()) return 'Wczoraj';

  const sameYear = dayStart.getFullYear() === referenceDate.getFullYear();
  return dayStart.toLocaleDateString('pl-PL', {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' })
  });
}

const CHAT_SIDEBAR_MIN_WIDTH = 248;
const CHAT_SIDEBAR_DEFAULT_WIDTH = 280;
const CHAT_SIDEBAR_MAX_RATIO = 0.4;
const CHAT_SIDEBAR_WIDTH_KEY = buildUiResizeStorageKey('chat', 'sidebar');

function canManagePublicThread(thread, currentUserId, isAdmin) {
  return Boolean(thread?.id && (thread.created_by === currentUserId || isAdmin));
}

function getChatSidebarStorageKey(userId) {
  const scopedUserId = String(userId ?? '').trim();
  return scopedUserId ? `${CHAT_SIDEBAR_WIDTH_KEY}:${scopedUserId}` : CHAT_SIDEBAR_WIDTH_KEY;
}

function clampChatSidebarWidth(value, containerWidth = 0) {
  const numeric = Number(value);
  const ratioMax = Number(containerWidth) > 0 ? Math.floor(containerWidth * CHAT_SIDEBAR_MAX_RATIO) : 480;
  const max = Math.max(CHAT_SIDEBAR_MIN_WIDTH, ratioMax);
  if (!Number.isFinite(numeric)) return Math.min(CHAT_SIDEBAR_DEFAULT_WIDTH, max);
  return Math.min(max, Math.max(CHAT_SIDEBAR_MIN_WIDTH, Math.round(numeric)));
}

function getSavedChatSidebarWidth(storageKey) {
  if (typeof window === 'undefined') return CHAT_SIDEBAR_DEFAULT_WIDTH;
  const saved = readPersistedUiSize(storageKey, {
    minWidth: CHAT_SIDEBAR_MIN_WIDTH,
    maxWidth: 2000,
    defaultWidth: CHAT_SIDEBAR_DEFAULT_WIDTH
  });
  return saved?.width ?? CHAT_SIDEBAR_DEFAULT_WIDTH;
}


function formatChatClock(value) {
  if (!value) return '';
  return new Date(value).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
}

// Lista rozmów: dziś sama godzina, wcześniej data.
function formatChatListTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  if (getChatLocalDayKey(date) === getChatLocalDayKey(now)) return formatChatClock(value);
  return date.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit' });
}

// Kolejne wiadomości tej samej osoby w ciągu 5 minut mają jeden podpis.
const CHAT_GROUP_GAP_MS = 5 * 60 * 1000;
function isSameChatGroup(message, previousMessage) {
  if (!previousMessage) return false;
  if (message.sender_user_id !== previousMessage.sender_user_id) return false;
  return new Date(message.created_at).getTime() - new Date(previousMessage.created_at).getTime() < CHAT_GROUP_GAP_MS;
}

const CHAT_LINK_ICONS = { service: Wrench, rentals: ClipboardList, clients: UserRound, task: Briefcase };

// Kafelek podlinkowanego rekordu: kliknięcie otwiera jego kartę.
function ChatLinkTile({ link, onOpen }) {
  const Icon = CHAT_LINK_ICONS[link.type] ?? Link2;
  return <button type="button" className="chat-link-tile" onClick={(event) => { event.stopPropagation(); onOpen?.(link); }}>
    <span className="chat-link-tile-icon"><Icon size={16} /></span>
    <span className="chat-link-tile-text">
      <strong>{CHAT_LINK_TYPES[link.type]?.label} {link.title}</strong>
      {link.description && <span>{link.description}</span>}
    </span>
  </button>;
}

// Znaczek rozmowy: kółko z inicjałami w kolorze osoby, # dla kanału, logo dla asystenta „Fixer”.
function ChatAvatar({ kind = 'person', name = '', color = '', size = 'md' }) {
  if (kind === 'assistant') {
    return <span className={`chat-avatar chat-avatar-${size} is-assistant`} aria-hidden="true"><img src="/brand/fixer-mark.png" alt="" draggable="false" /></span>;
  }
  if (kind === 'channel') {
    return <span className={`chat-avatar chat-avatar-${size} is-channel`} aria-hidden="true"><Hash size={size === 'sm' ? 14 : 18} /></span>;
  }
  return <span className={`chat-avatar chat-avatar-${size}`} style={{ background: color || undefined }} aria-hidden="true">{getMemberInitials({ full_name: name })}</span>;
}

// Raport poranny asystenta („Fixer — RRRR-MM-DD”, potem sekcje „Tytuł (n)” i linie „• …”) jako czytelna karta.
const ASSISTANT_REPORT_HEAD = /^Fixer — (\d{4}-\d{2}-\d{2})\s*$/;
export function parseAssistantReport(text) {
  const lines = String(text ?? '').split('\n');
  const head = lines[0]?.trim().match(ASSISTANT_REPORT_HEAD);
  if (!head) return null;
  const sections = [];
  const notes = [];
  lines.slice(1).forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) return;
    const section = line.match(/^(.+?) \((\d+)\)$/);
    if (section && !line.startsWith('•')) {
      sections.push({ title: section[1], count: Number(section[2]), items: [] });
      return;
    }
    const item = line.replace(/^•\s*/, '');
    if (sections.length && (line.startsWith('•') || line.startsWith('…'))) sections[sections.length - 1].items.push(item);
    else notes.push(line);
  });
  return { day: head[1], sections, notes };
}

function formatReportDay(day) {
  const date = new Date(`${day}T12:00:00`);
  if (Number.isNaN(date.getTime())) return day;
  return date.toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'long' });
}

function ChatAssistantReport({ report }) {
  const isToday = report.day === getChatLocalDayKey(new Date());
  return <div className="chat-report">
    <div className="chat-report-head">
      <img src="/brand/fixer-mark.png" alt="" draggable="false" />
      <strong>{isToday ? 'Plan na dziś' : 'Plan dnia'}</strong>
      <span>{formatReportDay(report.day)}</span>
    </div>
    {report.sections.map((section) => <div key={section.title} className="chat-report-section">
      <div className="chat-report-title"><strong>{section.title}</strong><span>{section.count}</span></div>
      <ul>{section.items.map((item, index) => {
        const [number, ...rest] = item.split(' — ');
        return <li key={index}>{rest.length ? <><b>{number}</b> {rest.join(' — ')}</> : item}</li>;
      })}</ul>
    </div>)}
    {report.notes.map((note, index) => <p key={index} className="chat-report-note">{note}</p>)}
  </div>;
}

const CHAT_LINK_MODULES = ['service', 'rentals', 'clients'];

// Wybór rekordu do podlinkowania: szukanie w Serwisie, Wypożyczeniach i Klientach.
function ChatLinkPicker({ onPick, onClose, allowedModuleIds = null }) {
  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(false);
  const requestRef = useRef(0);
  const boxRef = useRef(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setGroups([]);
      setLoading(false);
      return undefined;
    }
    const requestId = ++requestRef.current;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      const allowed = CHAT_LINK_MODULES.filter((moduleId) => !allowedModuleIds || allowedModuleIds.has?.(moduleId));
      const result = await searchGlobalRecords(trimmed, { allowedModuleIds: new Set(allowed) });
      if (requestId !== requestRef.current) return;
      setGroups(result.filter((group) => group.results.length));
      setLoading(false);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [allowedModuleIds, query]);

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (boxRef.current && !boxRef.current.contains(event.target) && !event.target.closest?.('.chat-link-button')) onClose?.();
    };
    const handleKey = (event) => { if (event.key === 'Escape') onClose?.(); };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  const pick = (moduleId, result) => {
    const type = moduleId === 'service' ? 'service' : moduleId === 'rentals' ? 'rentals' : 'clients';
    const id = type === 'service' ? result.intent?.serviceOrderId : type === 'rentals' ? result.intent?.rentalId : result.intent?.clientId;
    if (!id) return;
    onPick?.({ type, id: String(id), title: result.title, description: result.description?.split(' · ').slice(0, 2).join(' · ') ?? '' });
  };

  return <div className="chat-link-picker" ref={boxRef}>
    <AppSearchInput autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Szukaj zlecenia, wypożyczenia lub klienta" aria-label="Szukaj rekordu" />
    <div className="chat-link-picker-results">
      {loading && <p className="chat-link-picker-empty">Szukam…</p>}
      {!loading && query.trim().length >= 2 && !groups.length && <p className="chat-link-picker-empty">Nic nie znaleziono.</p>}
      {!loading && groups.map((group) => <div key={group.module} className="chat-link-picker-group">
        <div className="chat-link-picker-label">{group.label}</div>
        {group.results.map((result) => {
          const Icon = CHAT_LINK_ICONS[group.module === 'service' ? 'service' : group.module] ?? Search;
          return <button key={result.id} type="button" className="chat-link-picker-item" onClick={() => pick(group.module, result)}>
            <Icon size={15} />
            <span><strong>{result.title}</strong>{result.description && <small>{result.description}</small>}</span>
          </button>;
        })}
      </div>)}
    </div>
  </div>;
}

// Menu czatu = wspólne menu programu (src/shared/ContextMenu.jsx).
function ChatContextMenu({ x, y, items = [], onClose, title, subtitle = '', target = null }) {
  return <ContextMenu x={x} y={y} title={title} subtitle={subtitle} target={target} items={items} onClose={onClose} />;
}

export default function ChatModule({
  isActive = true,
  currentUser,
  permissions = { view: true, create: true },
  isAdmin = false,
  users = [],
  conversations = [],
  publicThreads = [],
  visibleMessages = [],
  readState = {},
  requestedConversationId = null,
  requestedMessageId = null,
  onConsumeConversationRequest,
  onActiveConversationChange,
  onMarkConversationRead,
  onMessageCreated,
  onMessageDeleted,
  onConversationCreated,
  onConversationReplaced,
  onConversationUpdated,
  onPublicThreadCreated,
  onPublicThreadDeleted,
  onPublicThreadUpdated,
  onConversationDeleted,
  onPublicHistoryCleared,
  onNavigate,
  allowedModuleIds = null
}) {
  const currentUserId = currentUser?.profile?.id ?? currentUser?.id ?? null;
  const [selectedConversationId, setSelectedConversationId] = useState(CHAT_ALL_CONVERSATION_ID);
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  const sendRequestRef = useRef(0);
  const [openingConversation, setOpeningConversation] = useState(false);
  const [deleteConversationConfirm, setDeleteConversationConfirm] = useState(false);
  const [deletingConversation, setDeletingConversation] = useState(false);
  const [clearPublicConfirm, setClearPublicConfirm] = useState(false);
  const [clearingPublicHistory, setClearingPublicHistory] = useState(false);
  const [headerEdit, setHeaderEdit] = useState(null); // null | 'topic' | 'thread'
  const titleEditing = headerEdit !== null;
  const [titleDraft, setTitleDraft] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [pendingLinks, setPendingLinks] = useState([]);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState('list');
  const [assistantSettings, setAssistantSettings] = useState({});
  const isNarrow = useMediaQuery('(max-width: 760px)');
  const [creatingPublicThread, setCreatingPublicThread] = useState(false);
  const [publicThreadDraft, setPublicThreadDraft] = useState('');
  const [creatingPublicThreadBusy, setCreatingPublicThreadBusy] = useState(false);
  const [deleteThreadConfirm, setDeleteThreadConfirm] = useState(false);
  const [deletingThread, setDeletingThread] = useState(false);
  const [contextMenu, setContextMenu] = useState(null);
  const [renamingThreadId, setRenamingThreadId] = useState(null);
  const [renameThreadDraft, setRenameThreadDraft] = useState('');
  const [savingThreadRename, setSavingThreadRename] = useState(false);
  const chatModuleRef = useRef(null);
  const messagesRef = useRef(null);
  const draftRef = useRef(null);
  const titleInputRef = useRef(null);
  const titleSaveLockRef = useRef(false);
  const resizeStateRef = useRef(null);
  const conversationRemapRef = useRef(new Map());
  const publicThreadCreateOriginRef = useRef(null);
  const pendingPrivateTitleEditRef = useRef(null);
  const threadRenameSaveLockRef = useRef(false);
  const threadRenameInputRef = useRef(null);
  const lastContextRestoreAttemptsRef = useRef(0);
  const [contextRestoreDone, setContextRestoreDone] = useState(false);
  // Wiadomość z powiadomienia: przewiń do niej i chwilę podświetl.
  const [focusMessage, setFocusMessage] = useState(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState(null);
  const canCreate = permissions.create === true;
  const chatSidebarStorageKey = useMemo(() => getChatSidebarStorageKey(currentUserId), [currentUserId]);
  const [sidebarWidth, setSidebarWidth] = useState(() => clampChatSidebarWidth(getSavedChatSidebarWidth(getChatSidebarStorageKey(currentUserId))));

  const currentProfile = currentUser?.profile ? {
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
    user_color: '#2563EB',
    is_active: true
  } : null;

  const profilesById = useMemo(() => buildChatProfilesById({
    currentProfile,
    users,
    conversations,
    publicThreads
  }), [conversations, currentProfile, publicThreads, users]);

  const selectedConversationUuid = getChatConversationUuid(selectedConversationId);
  const selectedConversation = selectedConversationUuid ? conversations.find((conversation) => (
    conversation.id === selectedConversationUuid
    || (conversation.thread_conversation_ids ?? []).includes(selectedConversationUuid)
  )) : null;
  const threadConversationIds = useMemo(
    () => getConversationThreadIds(conversations, selectedConversationUuid),
    [conversations, selectedConversationUuid]
  );
  const activeConversationUuid = selectedConversation?.active_conversation_id
    ?? getActiveConversationUuid(conversations, selectedConversationUuid);
  const selectedPublicThread = useMemo(
    () => publicThreads.find((thread) => thread.conversation_key === selectedConversationId) ?? null,
    [publicThreads, selectedConversationId]
  );
  const selectedRecipientId = selectedConversationId.startsWith('user:') ? selectedConversationId.slice(5) : null;
  const selectedUser = selectedRecipientId ? users.find((user) => user.id === selectedRecipientId) : null;
  const conversationTitle = selectedPublicThread?.title
    || selectedConversation?.partner_name
    || (selectedUser ? getChatUserDisplayName(selectedUser) : CHAT_GENERAL_LABEL);
  const conversationSubtitle = String(selectedConversation?.title ?? '').trim();
  const publicThreadAuthorLine = selectedPublicThread?.creator_name
    ? `Utworzył: ${selectedPublicThread.creator_name}`
    : '';
  const canEditConversationTitle = Boolean(selectedConversationUuid && activeConversationUuid && !selectedPublicThread);
  const contacts = useMemo(() => users.filter((user) => user.id !== currentUserId), [currentUserId, users]);
  const assistantUserId = assistantSettings.assistant_user_id ?? null;

  // Konto asystenta („Fixer”): inny znaczek i podpis „Asystent”.
  useEffect(() => {
    let cancelled = false;
    fetchAiAssistantSettings().then(({ data }) => { if (!cancelled) setAssistantSettings(data ?? {}); });
    return () => { cancelled = true; };
  }, []);

  // Pole wiadomości rośnie z tekstem (do 140 px), dalej przewija się w środku.
  useEffect(() => {
    const field = draftRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, 140)}px`;
  }, [draft]);

  // Telefon: otwarta rozmowa zajmuje cały ekran (jak w komunikatorach), strzałka wraca do listy.
  useEffect(() => {
    const fullScreen = Boolean(isActive && isNarrow && mobilePane === 'chat');
    document.documentElement.classList.toggle('chat-conversation-open', fullScreen);
    return () => document.documentElement.classList.remove('chat-conversation-open');
  }, [isActive, isNarrow, mobilePane]);

  const messages = useMemo(() => sortChatMessages(visibleMessages.filter((message) => {
    if (selectedPublicThread) {
      return message.conversation_id === selectedPublicThread.id;
    }
    if (threadConversationIds.length) {
      return threadConversationIds.includes(message.conversation_id);
    }
    return getChatMessageConversationId(message, currentUserId) === selectedConversationId;
  })), [currentUserId, selectedConversationId, selectedPublicThread, threadConversationIds, visibleMessages]);

  const conversationMessagesRef = useRef(messages);
  conversationMessagesRef.current = messages;

  const measureChatWidth = useCallback(() => chatModuleRef.current?.getBoundingClientRect().width ?? 0, []);

  const markConversationRead = useCallback((conversationId, nextMessages = null) => {
    if (isNarrow && mobilePane === 'list') return;
    const sourceMessages = nextMessages ?? conversationMessagesRef.current;
    const lastMessage = [...sourceMessages].reverse().find((message) => {
      if (threadConversationIds.length) return threadConversationIds.includes(message.conversation_id);
      return getChatMessageConversationId(message, currentUserId) === conversationId;
    });
    if (!lastMessage) return;
    onMarkConversationRead?.(getChatMessageConversationId(lastMessage, currentUserId), lastMessage.created_at);
  }, [currentUserId, isNarrow, mobilePane, onMarkConversationRead, threadConversationIds]);

  useEffect(() => {
    setSidebarWidth(clampChatSidebarWidth(getSavedChatSidebarWidth(chatSidebarStorageKey), measureChatWidth()));
  }, [chatSidebarStorageKey, measureChatWidth]);

  useEffect(() => {
    writePersistedUiSize(chatSidebarStorageKey, { width: sidebarWidth });
  }, [chatSidebarStorageKey, sidebarWidth]);

  useEffect(() => {
    const handlePointerMove = (event) => {
      const state = resizeStateRef.current;
      if (!state) return;
      event.preventDefault();
      setSidebarWidth(clampChatSidebarWidth(state.startWidth + event.clientX - state.startX, state.containerWidth));
    };
    const handlePointerUp = () => {
      if (!resizeStateRef.current) return;
      resizeStateRef.current = null;
      document.body.classList.remove('chat-sidebar-resizing');
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      document.body.classList.remove('chat-sidebar-resizing');
    };
  }, []);

  useEffect(() => {
    const syncWidthToBounds = () => {
      setSidebarWidth((current) => clampChatSidebarWidth(current, measureChatWidth()));
    };
    syncWidthToBounds();
    window.addEventListener('resize', syncWidthToBounds);
    return () => window.removeEventListener('resize', syncWidthToBounds);
  }, [measureChatWidth]);

  const startSidebarResize = useCallback((event) => {
    event.preventDefault();
    event.stopPropagation();
    resizeStateRef.current = {
      startX: event.clientX,
      startWidth: sidebarWidth,
      containerWidth: measureChatWidth()
    };
    document.body.classList.add('chat-sidebar-resizing');
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }, [measureChatWidth, sidebarWidth]);

  useEffect(() => {
    lastContextRestoreAttemptsRef.current = 0;
    setContextRestoreDone(false);
  }, [currentUserId]);

  useEffect(() => {
    if (!requestedConversationId) return;
    publicThreadCreateOriginRef.current = null;
    setCreatingPublicThread(false);
    setPublicThreadDraft('');
    setSelectedConversationId(requestedConversationId);
    setMobilePane('chat');
    setFocusMessage(requestedMessageId ? { id: String(requestedMessageId), since: Date.now() } : null);
    onConsumeConversationRequest?.();
    setContextRestoreDone(true);
  }, [requestedConversationId, requestedMessageId, onConsumeConversationRequest]);

  useEffect(() => {
    if (contextRestoreDone || requestedConversationId) return;
    if (!currentUserId) return;

    const saved = readChatLastContext(currentUserId);
    if (!saved) {
      setContextRestoreDone(true);
      return;
    }

    const resolved = resolveChatLastContext(saved, { conversations, publicThreads });
    if (resolved) {
      setSelectedConversationId(resolved);
      setContextRestoreDone(true);
      return;
    }

    lastContextRestoreAttemptsRef.current += 1;
    if (
      isChatLastContextStale(saved, { conversations, publicThreads })
      || lastContextRestoreAttemptsRef.current >= 3
    ) {
      clearChatLastContext(currentUserId);
      setContextRestoreDone(true);
    }
  }, [contextRestoreDone, conversations, currentUserId, publicThreads, requestedConversationId]);

  useEffect(() => {
    if (!currentUserId || !contextRestoreDone) return;
    const context = buildChatLastContextFromSelection(selectedConversationId, { conversations, publicThreads });
    if (context) writeChatLastContext(currentUserId, context);
  }, [contextRestoreDone, conversations, currentUserId, publicThreads, selectedConversationId]);

  useEffect(() => {
    onActiveConversationChange?.(selectedConversationId);
  }, [selectedConversationId, onActiveConversationChange]);

  useEffect(() => {
    if (!isActive) {
      sendRequestRef.current += 1;
      setSending(false);
      setOpeningConversation(false);
      return;
    }
    const box = messagesRef.current;
    if (!box) return;
    box.scrollTop = box.scrollHeight;
    markConversationRead(selectedConversationId);
  }, [isActive, selectedConversationId, markConversationRead]);

  useEffect(() => {
    if (!isActive) return;
    const box = messagesRef.current;
    if (!box) return;
    const distanceFromBottom = box.scrollHeight - box.scrollTop - box.clientHeight;
    if (distanceFromBottom < 120) {
      requestAnimationFrame(() => {
        box.scrollTop = box.scrollHeight;
        markConversationRead(selectedConversationId);
      });
    }
  }, [isActive, messages, selectedConversationId, markConversationRead]);

  // Przewinięcie do wiadomości z powiadomienia (po wczytaniu rozmowy). Gdy jej nie ma — krótki komunikat.
  useEffect(() => {
    if (!focusMessage || !isActive) return undefined;
    const message = messages.find((item) => String(item.id) === focusMessage.id);
    if (message && !message.deleted_at) {
      const timer = window.setTimeout(() => {
        const element = messagesRef.current?.querySelector(`[data-message-id="${CSS.escape(focusMessage.id)}"]`);
        if (element) element.scrollIntoView({ block: 'center' });
        setHighlightedMessageId(focusMessage.id);
        setFocusMessage(null);
      }, 80);
      return () => window.clearTimeout(timer);
    }
    const waited = Date.now() - focusMessage.since;
    const timer = window.setTimeout(() => {
      setFocusMessage(null);
      showMessage(MISSING_ITEM_MESSAGE);
    }, message ? 0 : Math.max(0, 10000 - waited));
    return () => window.clearTimeout(timer);
  }, [focusMessage, isActive, messages]);

  useEffect(() => {
    if (!highlightedMessageId) return undefined;
    const timer = window.setTimeout(() => setHighlightedMessageId(null), 2600);
    return () => window.clearTimeout(timer);
  }, [highlightedMessageId]);

  const unreadCounts = useMemo(() => {
    const counts = {};
    visibleMessages.forEach((message) => {
      if (message.sender_user_id === currentUserId) return;
      const conversationId = getChatMessageConversationId(message, currentUserId);
      const lastRead = readState[conversationId];
      if (!lastRead || new Date(message.created_at).getTime() > new Date(lastRead).getTime()) {
        counts[conversationId] = (counts[conversationId] ?? 0) + 1;
      }
    });

    const aggregated = { ...counts };
    conversations.forEach((conversation) => {
      const threadKeys = (conversation.thread_conversation_ids ?? [conversation.id])
        .map((conversationId) => getChatConversationKey(conversationId));
      const total = threadKeys.reduce((sum, key) => sum + (counts[key] ?? 0), 0);
      if (total > 0) aggregated[conversation.conversation_key] = total;
    });
    return aggregated;
  }, [conversations, currentUserId, readState, visibleMessages]);

  const startCreatePublicThread = () => {
    if (!canCreate || creatingPublicThreadBusy) return;
    publicThreadCreateOriginRef.current = selectedConversationId;
    setCreatingPublicThread(true);
    setPublicThreadDraft('');
    setNotice('');
  };

  const cancelCreatePublicThread = useCallback(() => {
    if (creatingPublicThreadBusy) return;
    publicThreadCreateOriginRef.current = null;
    setCreatingPublicThread(false);
    setPublicThreadDraft('');
  }, [creatingPublicThreadBusy]);

  const submitPublicThread = async (event) => {
    event?.preventDefault?.();
    if (!canCreate || creatingPublicThreadBusy) return;
    const nextTitle = publicThreadDraft.trim();
    if (!nextTitle) return;
    setCreatingPublicThreadBusy(true);
    setNotice('');
    const result = await createPublicChatThread(nextTitle, { profilesById, currentUserId });
    if (result.error) {
      setNotice('Nie udało się utworzyć kanału.');
      setCreatingPublicThreadBusy(false);
      return;
    }
    onPublicThreadCreated?.(result.data);
    if (result.data?.conversation_key) {
      selectConversation(result.data.conversation_key);
      setMobilePane('chat');
    }
    setCreatingPublicThread(false);
    setPublicThreadDraft('');
    setCreatingPublicThreadBusy(false);
  };

  const handlePublicThreadDraftKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submitPublicThread(event);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!creatingPublicThreadBusy) cancelCreatePublicThread();
    }
  };

  useEffect(() => {
    if (!creatingPublicThread) {
      publicThreadCreateOriginRef.current = null;
      return;
    }
    const originConversationId = publicThreadCreateOriginRef.current;
    if (originConversationId != null && originConversationId !== selectedConversationId) {
      publicThreadCreateOriginRef.current = null;
      setCreatingPublicThread(false);
      setPublicThreadDraft('');
    }
  }, [selectedConversationId, creatingPublicThread]);

  useEffect(() => {
    const pending = pendingPrivateTitleEditRef.current;
    if (pending?.conversationKey === selectedConversationId) {
      pendingPrivateTitleEditRef.current = null;
      setTitleDraft(pending.title);
      setHeaderEdit('topic');
      setSavingTitle(false);
      return;
    }
    if (!pending) {
      setHeaderEdit(null);
      setTitleDraft('');
      setSavingTitle(false);
    }
  }, [selectedConversationId, activeConversationUuid]);

  useEffect(() => {
    if (!renamingThreadId) return;
    threadRenameInputRef.current?.focus();
    threadRenameInputRef.current?.select();
  }, [renamingThreadId]);

  useEffect(() => {
    if (!contextMenu) return undefined;
    const handleScroll = () => setContextMenu(null);
    window.addEventListener('scroll', handleScroll, true);
    return () => window.removeEventListener('scroll', handleScroll, true);
  }, [contextMenu]);

  useEffect(() => {
    if (!titleEditing) return;
    titleInputRef.current?.focus();
    titleInputRef.current?.select();
  }, [titleEditing]);

  // Wiadomości prywatne: każda osoba zawsze na liście, z ostatnią wiadomością i licznikiem.
  const lastByKey = useMemo(() => {
    const result = {};
    visibleMessages.forEach((message) => {
      const key = getChatMessageConversationId(message, currentUserId);
      const current = result[key];
      if (!current || new Date(message.created_at).getTime() > new Date(current.created_at).getTime()) result[key] = message;
    });
    return result;
  }, [currentUserId, visibleMessages]);

  const privateRows = useMemo(() => {
    const latestOf = (keys) => keys.reduce((latest, key) => {
      const candidate = lastByKey[key];
      if (!candidate) return latest;
      if (!latest || new Date(candidate.created_at).getTime() > new Date(latest.created_at).getTime()) return candidate;
      return latest;
    }, null);
    const isSelected = (conversation, userId) => {
      if (userId && selectedConversationId === getChatConversationId(userId)) return true;
      if (!conversation) return false;
      if (selectedConversationId === conversation.conversation_key) return true;
      return Boolean(selectedConversationUuid && (conversation.thread_conversation_ids ?? []).includes(selectedConversationUuid));
    };
    const usedConversationIds = new Set();
    const rows = contacts.map((user) => {
      const conversation = conversations.find((entry) => entry.partner_user_id === user.id) ?? null;
      if (conversation) usedConversationIds.add(conversation.id);
      const keys = [getChatConversationId(user.id), ...((conversation?.thread_conversation_ids ?? (conversation ? [conversation.id] : [])).map((id) => getChatConversationKey(id)))];
      return {
        rowKey: `user:${user.id}`,
        user,
        conversation,
        name: getChatUserDisplayName(user),
        color: user.user_color,
        isAssistant: Boolean(assistantUserId && user.id === assistantUserId),
        lastMessage: latestOf(keys),
        unread: (conversation ? unreadCounts[conversation.conversation_key] ?? 0 : 0) + (unreadCounts[getChatConversationId(user.id)] ?? 0),
        isActive: isSelected(conversation, user.id)
      };
    });
    conversations.forEach((conversation) => {
      if (usedConversationIds.has(conversation.id)) return;
      const keys = (conversation.thread_conversation_ids ?? [conversation.id]).map((id) => getChatConversationKey(id));
      rows.push({
        rowKey: conversation.conversation_key,
        user: null,
        conversation,
        name: conversation.partner_name || 'Rozmowa',
        color: conversation.partner_color,
        isAssistant: Boolean(assistantUserId && conversation.partner_user_id === assistantUserId),
        lastMessage: latestOf(keys),
        unread: unreadCounts[conversation.conversation_key] ?? 0,
        isActive: isSelected(conversation, null)
      });
    });
    return rows.sort((left, right) => {
      const leftTime = left.lastMessage ? new Date(left.lastMessage.created_at).getTime() : 0;
      const rightTime = right.lastMessage ? new Date(right.lastMessage.created_at).getTime() : 0;
      return rightTime - leftTime || left.name.localeCompare(right.name, 'pl');
    });
  }, [assistantUserId, contacts, conversations, lastByKey, selectedConversationId, selectedConversationUuid, unreadCounts]);

  const closeContextMenu = () => setContextMenu(null);

  const openPublicThreadContextMenu = (event, thread) => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({
      type: 'thread',
      x: event.clientX,
      y: event.clientY,
      target: event.currentTarget,
      thread
    });
  };

  const openPrivateConversationContextMenu = (event, conversation) => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({
      type: 'private',
      x: event.clientX,
      y: event.clientY,
      target: event.currentTarget,
      conversation
    });
  };

  // Usunąć wiadomość może jej autor, a administrator każdą (w bazie: soft_delete_chat_message, 060).
  const canDeleteChatMessage = (message) => Boolean(message && !message.deleted_at && (message.sender_user_id === currentUserId || isAdmin));

  // Menu prawego kliku wiadomości: Odpowiedz (cytat w polu pisania), Kopiuj tekst, Usuń (własne; administrator każdą).
  const openMessageContextMenu = (event, message) => {
    if (message.deleted_at) return;
    event.preventDefault();
    event.stopPropagation();
    cancelLongPress();
    if (longPressRef.current.opened) return;
    setContextMenu({ type: 'message', x: event.clientX, y: event.clientY, target: event.currentTarget, message });
  };

  // Telefon: dłuższe przytrzymanie wiadomości (0,5 s) otwiera to samo menu.
  // Przesunięcie palca (przewijanie) anuluje przytrzymanie; po otwarciu menu kolejne „kliknięcie” jest pomijane.
  const longPressRef = useRef({ timer: null, opened: false, x: 0, y: 0 });
  const cancelLongPress = () => {
    window.clearTimeout(longPressRef.current.timer);
    longPressRef.current.timer = null;
  };
  // menu = { type, ...dane }: przytrzymanie wiadomości albo pozycji na liście rozmów (telefon nie ma prawego kliku).
  const startLongPress = (event, menu) => {
    if (event.touches?.length !== 1) return;
    const touch = event.touches[0];
    const target = event.currentTarget;
    cancelLongPress();
    longPressRef.current.opened = false;
    longPressRef.current.x = touch.clientX;
    longPressRef.current.y = touch.clientY;
    longPressRef.current.timer = window.setTimeout(() => {
      longPressRef.current.timer = null;
      longPressRef.current.opened = true;
      navigator.vibrate?.(10);
      setContextMenu({ ...menu, x: longPressRef.current.x, y: longPressRef.current.y, target });
    }, 500);
  };
  const startMessageLongPress = (event, message) => {
    if (message.deleted_at) return;
    startLongPress(event, { type: 'message', message });
  };
  // Telefon: przytrzymanie pozycji na liście (kanał lub rozmowa prywatna) otwiera to samo menu co prawy klik.
  const listLongPressHandlers = (menu) => (isNarrow && menu ? {
    onTouchStart: (event) => startLongPress(event, menu),
    onTouchMove: moveMessageLongPress,
    onTouchEnd: endMessageLongPress,
    onTouchCancel: cancelLongPress
  } : {});
  const longPressJustOpened = () => longPressRef.current.opened;
  const moveMessageLongPress = (event) => {
    if (!longPressRef.current.timer) return;
    const touch = event.touches?.[0];
    if (!touch || Math.abs(touch.clientX - longPressRef.current.x) > 10 || Math.abs(touch.clientY - longPressRef.current.y) > 10) cancelLongPress();
  };
  const endMessageLongPress = (event) => {
    cancelLongPress();
    if (longPressRef.current.opened) {
      // Menu już otwarte: nie przepuszczaj stuknięcia, które by je od razu zamknęło.
      if (event.cancelable) event.preventDefault();
      window.setTimeout(() => { longPressRef.current.opened = false; }, 400);
    }
  };

  const replyToMessage = (message) => {
    const author = resolveChatMessageAuthor(message, profilesById);
    setReplyTo({ messageId: message.id, quoteLine: buildChatQuoteLine(author, message.message) });
    requestAnimationFrame(() => draftRef.current?.focus());
  };

  const addPendingLink = (link) => {
    setPendingLinks((current) => (current.some((item) => item.type === link.type && item.id === link.id) ? current : [...current, link]));
    setLinkPickerOpen(false);
    requestAnimationFrame(() => draftRef.current?.focus());
  };

  const openLinkedRecord = (link) => {
    const target = getChatLinkIntent(link);
    if (target) onNavigate?.(target.moduleId, target.intent);
  };

  const openFromList = (conversationKey) => {
    selectConversation(conversationKey);
    setMobilePane('chat');
  };

  const openPrivateRow = (row) => {
    setMobilePane('chat');
    if (row.conversation?.conversation_key) {
      selectConversation(row.conversation.conversation_key);
      return;
    }
    if (row.user) openConversationWithContact(row.user);
  };

  const markReadFromMenu = (entry) => {
    const keys = new Set([entry.conversation_key, ...(entry.thread_conversation_ids ?? [entry.id]).map((conversationId) => getChatConversationKey(conversationId))].filter(Boolean));
    const now = new Date().toISOString();
    keys.forEach((key) => onMarkConversationRead?.(key, now));
  };

  const startThreadRename = (thread) => {
    if (!thread?.id || !canManagePublicThread(thread, currentUserId, isAdmin)) return;
    setRenamingThreadId(thread.id);
    setRenameThreadDraft(String(thread.title ?? '').trim());
    setNotice('');
  };

  const cancelThreadRename = () => {
    if (savingThreadRename) return;
    setRenamingThreadId(null);
    setRenameThreadDraft('');
  };

  const saveThreadRename = async (threadId) => {
    if (!threadId || threadRenameSaveLockRef.current || savingThreadRename) return;
    const thread = publicThreads.find((entry) => entry.id === threadId);
    const nextTitle = renameThreadDraft.trim();
    const currentTitle = String(thread?.title ?? '').trim();
    if (!nextTitle) {
      cancelThreadRename();
      return;
    }
    if (nextTitle === currentTitle) {
      cancelThreadRename();
      return;
    }
    threadRenameSaveLockRef.current = true;
    setSavingThreadRename(true);
    setNotice('');
    const result = await updatePublicChatThreadTitle(threadId, nextTitle);
    if (result.error) {
      setNotice('Nie udało się zmienić nazwy.');
      threadRenameSaveLockRef.current = false;
      setSavingThreadRename(false);
      return;
    }
    const savedTitle = String(result.data?.title ?? nextTitle).trim();
    onPublicThreadUpdated?.(threadId, { title: savedTitle });
    setRenamingThreadId(null);
    setRenameThreadDraft('');
    threadRenameSaveLockRef.current = false;
    setSavingThreadRename(false);
  };

  const handleThreadRenameKeyDown = (event, threadId) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      saveThreadRename(threadId);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelThreadRename();
    }
  };

  const startThreadDeleteFromMenu = (thread) => {
    if (!thread?.conversation_key) return;
    selectConversation(thread.conversation_key);
    setMobilePane('chat');
    setDeleteThreadConfirm(true);
  };

  const startPrivateTitleEditFromMenu = (conversation) => {
    if (!conversation?.conversation_key) return;
    pendingPrivateTitleEditRef.current = {
      conversationKey: conversation.conversation_key,
      title: String(conversation.title ?? '').trim()
    };
    selectConversation(conversation.conversation_key);
    setMobilePane('chat');
  };

  const startPrivateDeleteFromMenu = (conversation) => {
    if (!conversation?.conversation_key) return;
    selectConversation(conversation.conversation_key);
    setMobilePane('chat');
    setDeleteConversationConfirm(true);
  };

  const startHeaderEdit = (mode) => {
    if (titleEditing || savingTitle) return;
    if (mode === 'thread') {
      if (!selectedPublicThread || !canManagePublicThread(selectedPublicThread, currentUserId, isAdmin)) return;
      setTitleDraft(String(selectedPublicThread.title ?? '').trim());
      setHeaderEdit('thread');
      return;
    }
    if (!activeConversationUuid) return;
    setTitleDraft(conversationSubtitle);
    setHeaderEdit('topic');
  };

  const cancelTitleEdit = () => {
    setHeaderEdit(null);
    setTitleDraft('');
  };

  const saveConversationTitle = async () => {
    if (headerEdit === 'thread') {
      if (!selectedPublicThread?.id || titleSaveLockRef.current) return;
      const nextName = titleDraft.trim();
      if (!nextName || nextName === String(selectedPublicThread.title ?? '').trim()) {
        cancelTitleEdit();
        return;
      }
      titleSaveLockRef.current = true;
      setSavingTitle(true);
      setNotice('');
      const renameResult = await updatePublicChatThreadTitle(selectedPublicThread.id, nextName);
      titleSaveLockRef.current = false;
      setSavingTitle(false);
      if (renameResult.error) {
        setNotice('Nie udało się zmienić nazwy.');
        return;
      }
      onPublicThreadUpdated?.(selectedPublicThread.id, { title: String(renameResult.data?.title ?? nextName).trim() });
      cancelTitleEdit();
      return;
    }
    if (!activeConversationUuid || titleSaveLockRef.current) return;
    const nextTitle = titleDraft.trim();
    if (nextTitle === conversationSubtitle) {
      cancelTitleEdit();
      return;
    }
    titleSaveLockRef.current = true;
    setSavingTitle(true);
    setNotice('');
    const result = await updateChatConversationTitle(activeConversationUuid, nextTitle);
    if (result.error) {
      setNotice('Nie udało się zapisać tematu rozmowy.');
      titleSaveLockRef.current = false;
      setSavingTitle(false);
      return;
    }
    const savedTitle = String(result.data?.title ?? nextTitle).trim();
    onConversationUpdated?.(activeConversationUuid, { title: savedTitle });
    setHeaderEdit(null);
    setTitleDraft('');
    titleSaveLockRef.current = false;
    setSavingTitle(false);
  };

  const handleTitleKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      saveConversationTitle();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelTitleEdit();
    }
  };

  const handleTitleBlur = () => {
    if (!titleEditing || savingTitle) return;
    saveConversationTitle();
  };

  const selectConversation = (conversationId) => {
    publicThreadCreateOriginRef.current = null;
    pendingPrivateTitleEditRef.current = null;
    setContextMenu(null);
    if (renamingThreadId) {
      setRenamingThreadId(null);
      setRenameThreadDraft('');
    }
    if (conversationId !== selectedConversationId) {
      setReplyTo(null);
      setPendingLinks([]);
      setLinkPickerOpen(false);
    }
    setSelectedConversationId(conversationId);
    setDeleteConversationConfirm(false);
    setClearPublicConfirm(false);
    setCreatingPublicThread(false);
    setPublicThreadDraft('');
    setNotice('');
  };

  const openConversationWithContact = async (user) => {
    if (!user?.id || openingConversation) return;
    setNotice('');
    setOpeningConversation(true);

    const localConversation = conversations.find((conversation) => conversation.partner_user_id === user.id);
    if (localConversation?.conversation_key) {
      selectConversation(localConversation.conversation_key);
      setOpeningConversation(false);
      return;
    }

    const result = await findActiveChatConversationWithPartner({
      partnerUserId: user.id,
      currentUserId
    });
    if (result.error) {
      setNotice('Nie udało się otworzyć rozmowy.');
      setOpeningConversation(false);
      return;
    }

    if (result.data?.conversation_key) {
      selectConversation(result.data.conversation_key);
    } else {
      selectConversation(getChatConversationId(user.id));
    }
    setOpeningConversation(false);
  };

  const sendMessage = async () => {
    if (!canCreate || sending) return;
    const typedText = draft.trim();
    if (!typedText && !pendingLinks.length) return;
    const text = composeChatMessage({ text: typedText, quote: replyTo?.quoteLine ?? '', links: pendingLinks });
    const requestId = ++sendRequestRef.current;
    setSending(true);
    setNotice('');
    const wasDraftConversation = selectedConversationId.startsWith('user:');
    if (import.meta.env.DEV) {
      console.debug('[Chat] send start', {
        conversationId: selectedPublicThread?.id ?? activeConversationUuid ?? selectedConversationUuid,
        recipientId: selectedRecipientId,
        senderId: currentUserId,
        context: selectedPublicThread ? 'thread' : selectedConversationUuid ? 'private' : 'general'
      });
    }
    try {
      if (import.meta.env.DEV) console.debug('[Chat] send service start');
      const result = await sendChatMessage({
        recipientUserId: selectedRecipientId,
        conversationId: selectedPublicThread?.id ?? activeConversationUuid ?? selectedConversationUuid,
        message: text,
        currentUserId
      });
      if (requestId !== sendRequestRef.current) return;
      if (result.error) {
        if (import.meta.env.DEV) console.debug('[Chat] send error', result.error);
        setNotice('Nie udało się wysłać wiadomości.');
        return;
      }
      if (import.meta.env.DEV) console.debug('[Chat] send success', { messageId: result.data?.id });
      setDraft('');
      setReplyTo(null);
      setPendingLinks([]);
      requestAnimationFrame(() => draftRef.current?.focus());
      const sentConversationUuid = result.conversationId ?? result.data?.conversation_id ?? null;
      if (wasDraftConversation && sentConversationUuid) {
        setSelectedConversationId(getChatConversationKey(sentConversationUuid));
        onConversationCreated?.();
      } else if (
        sentConversationUuid
        && selectedConversationUuid
        && sentConversationUuid !== selectedConversationUuid
      ) {
        conversationRemapRef.current.set(selectedConversationUuid, sentConversationUuid);
        onConversationReplaced?.({
          previousConversationUuid: selectedConversationUuid,
          nextConversationUuid: sentConversationUuid,
          keepConversationKey: selectedConversationId
        });
        onConversationCreated?.();
      } else if (result.conversationCreated) {
        onConversationCreated?.();
      }
      if (result.data) {
        const nextMessage = normalizeChatMessage(result.data, profilesById);
        onMessageCreated?.(nextMessage);
      }
    } catch (error) {
      if (requestId !== sendRequestRef.current) return;
      if (import.meta.env.DEV) console.debug('[Chat] send error', error);
      console.warn('[Chat] send failed', error);
      setNotice('Nie udało się wysłać wiadomości.');
    } finally {
      if (requestId === sendRequestRef.current) {
        setSending(false);
        if (import.meta.env.DEV) console.debug('[Chat] send finish');
      }
    }
  };

  const handleDraftKeyDown = (event) => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    event.preventDefault();
    sendMessage();
  };

  const removeMessage = async (message) => {
    if (!canDeleteChatMessage(message)) return;
    const result = await deleteChatMessage(message.id);
    if (result.error) setNotice('Nie udało się usunąć wiadomości.');
    if (!result.error && result.data) onMessageCreated?.(normalizeChatMessage(result.data, profilesById));
  };

  const removePublicThread = async () => {
    if (!selectedPublicThread?.id || deletingThread) return;
    setDeletingThread(true);
    setNotice('');
    const result = await deletePublicChatThread(selectedPublicThread.id, { currentUserId, isAdmin });
    if (result.error) {
      setNotice('Nie udało się usunąć kanału.');
      setDeletingThread(false);
      return;
    }
    onPublicThreadDeleted?.(selectedPublicThread.id);
    setDeleteThreadConfirm(false);
    setDeletingThread(false);
    selectConversation(CHAT_ALL_CONVERSATION_ID);
  };

  const removeConversation = async () => {
    if (!activeConversationUuid || deletingConversation) return;
    setDeletingConversation(true);
    const conversationIdsToHide = [...new Set(
      threadConversationIds.length ? threadConversationIds : [activeConversationUuid]
    )];
    let deleteError = null;
    for (const conversationId of conversationIdsToHide) {
      const result = await deleteChatConversation(conversationId, { currentUserId });
      if (result.error) deleteError = result.error;
    }
    if (deleteError) {
      setNotice('Nie udało się usunąć rozmowy.');
      setDeletingConversation(false);
      return;
    }
    onConversationDeleted?.(activeConversationUuid, { threadConversationIds: conversationIdsToHide });
    setSelectedConversationId(CHAT_ALL_CONVERSATION_ID);
    setDeleteConversationConfirm(false);
    setDeletingConversation(false);
  };

  const clearPublicHistory = async () => {
    if (!isAdmin || clearingPublicHistory) return;
    setClearingPublicHistory(true);
    const result = await clearPublicChatHistory();
    if (result.error) {
      setNotice('Nie udało się wyczyścić historii.');
      setClearingPublicHistory(false);
      return;
    }
    onPublicHistoryCleared?.();
    setClearPublicConfirm(false);
    setClearingPublicHistory(false);
  };

  const headerMenuItems = selectedPublicThread
    ? [
      { key: 'rename-thread', label: 'Zmień nazwę', icon: Pencil, visible: canManagePublicThread(selectedPublicThread, currentUserId, isAdmin), onClick: () => startHeaderEdit('thread') },
      { key: 'delete-thread', label: 'Usuń kanał…', icon: Trash2, separator: true, danger: true, visible: canManagePublicThread(selectedPublicThread, currentUserId, isAdmin), onClick: () => setDeleteThreadConfirm(true) }
    ]
    : selectedConversationUuid
      ? [
        { key: 'edit-topic', label: conversationSubtitle ? 'Zmień temat' : 'Dodaj temat', icon: Pencil, visible: canEditConversationTitle, onClick: () => startHeaderEdit('topic') },
        { key: 'delete-conversation', label: 'Usuń rozmowę…', icon: Trash2, separator: true, danger: true, onClick: () => setDeleteConversationConfirm(true) }
      ]
      : !selectedRecipientId
        ? [{ key: 'clear-history', label: 'Wyczyść historię…', icon: Trash2, danger: true, visible: isAdmin, onClick: () => setClearPublicConfirm(true) }]
        : [];
  const visibleHeaderMenuItems = headerMenuItems.filter((item) => item.visible !== false);
  const isChannelView = Boolean(selectedPublicThread) || selectedConversationId === CHAT_ALL_CONVERSATION_ID;

  // Podgląd ostatniej wiadomości na liście: „Ty: …”, w kanale „Imię: …”.
  const listPreview = (message, withAuthor) => {
    if (!message) return '';
    const text = message.deleted_at ? 'Wiadomość usunięta' : chatMessagePreviewText(message.message);
    if (message.sender_user_id === currentUserId) return `Ty: ${text}`;
    return withAuthor ? `${resolveChatMessageAuthor(message, profilesById)}: ${text}` : text;
  };

  const renderChannelRow = ({ key, title, thread = null }) => {
    const unread = unreadCounts[key] ?? 0;
    const lastMessage = lastByKey[key] ?? null;
    return <button
      key={key}
      type="button"
      className={`chat-nav-row chat-nav-person ${selectedConversationId === key ? 'active' : ''} ${unread > 0 ? 'is-unread' : ''}`.trim()}
      onClick={() => { if (!longPressJustOpened()) openFromList(key); }}
      onContextMenu={thread ? (event) => openPublicThreadContextMenu(event, thread) : undefined}
      {...listLongPressHandlers(thread ? { type: 'thread', thread } : null)}
    >
      <ChatAvatar kind="channel" />
      <span className="chat-nav-lines">
        <span className="chat-nav-top">
          <span className="chat-nav-name">{title}</span>
          {lastMessage && <time>{formatChatListTime(lastMessage.created_at)}</time>}
        </span>
        <span className="chat-nav-bottom">
          <span className="chat-nav-preview">{listPreview(lastMessage, true)}</span>
          {unread > 0 && <span className="chat-unread-badge">{unread}</span>}
        </span>
      </span>
    </button>;
  };

  const headerPartnerId = selectedConversation?.partner_user_id ?? selectedRecipientId ?? null;
  const headerIsAssistant = Boolean(assistantUserId && headerPartnerId === assistantUserId);
  const headerAvatar = isChannelView
    ? <ChatAvatar kind="channel" size="sm" />
    : <ChatAvatar kind={headerIsAssistant ? 'assistant' : 'person'} size="sm" name={conversationTitle} color={profilesById.get(headerPartnerId)?.user_color} />;

  return <div className={`chat-module ${isNarrow ? `is-narrow chat-pane-${mobilePane}` : ''}`.trim()} ref={chatModuleRef} style={{ '--chat-sidebar-width': `${sidebarWidth}px` }}>
    <aside className="chat-sidebar">
      <div className="chat-nav-section">
        <div className="chat-nav-heading">
          <span>Kanały</span>
          {canCreate && <IconButton className="chat-nav-add" label="Nowy kanał" onClick={startCreatePublicThread}><Plus size={16} /></IconButton>}
        </div>
        {creatingPublicThread && (
          <form className="chat-public-thread-create" onSubmit={submitPublicThread}>
            <input
              className="app-input chat-public-thread-input"
              type="text"
              value={publicThreadDraft}
              onChange={(event) => setPublicThreadDraft(event.target.value)}
              onKeyDown={handlePublicThreadDraftKeyDown}
              placeholder="Nazwa kanału"
              maxLength={120}
              disabled={creatingPublicThreadBusy}
              autoFocus
            />
            <AppButton type="submit" variant="primary" size="sm" disabled={creatingPublicThreadBusy || !publicThreadDraft.trim()}>Utwórz</AppButton>
            <AppButton type="button" variant="secondary" size="sm" onClick={cancelCreatePublicThread} disabled={creatingPublicThreadBusy}>Anuluj</AppButton>
          </form>
        )}
        {renderChannelRow({ key: CHAT_ALL_CONVERSATION_ID, title: CHAT_GENERAL_LABEL })}
        {publicThreads.map((thread) => {
          if (renamingThreadId === thread.id) {
            return <input
              key={thread.id}
              ref={threadRenameInputRef}
              className="app-input chat-public-thread-input"
              type="text"
              value={renameThreadDraft}
              onChange={(event) => setRenameThreadDraft(event.target.value)}
              onKeyDown={(event) => handleThreadRenameKeyDown(event, thread.id)}
              onBlur={() => saveThreadRename(thread.id)}
              maxLength={120}
              disabled={savingThreadRename}
            />;
          }
          return renderChannelRow({ key: thread.conversation_key, title: thread.title, thread });
        })}
      </div>
      <div className="chat-nav-section">
        <div className="chat-nav-heading"><span>Wiadomości prywatne</span></div>
        {privateRows.map((row) => {
          return <button
            key={row.rowKey}
            type="button"
            className={`chat-nav-row chat-nav-person ${row.isActive ? 'active' : ''} ${row.unread > 0 ? 'is-unread' : ''}`.trim()}
            onClick={() => { if (!longPressJustOpened()) openPrivateRow(row); }}
            onContextMenu={row.conversation ? (event) => openPrivateConversationContextMenu(event, row.conversation) : undefined}
            {...listLongPressHandlers(row.conversation ? { type: 'private', conversation: row.conversation } : null)}
          >
            <ChatAvatar kind={row.isAssistant ? 'assistant' : 'person'} name={row.name} color={row.color} />
            <span className="chat-nav-lines">
              <span className="chat-nav-top">
                <span className="chat-nav-name">{row.name}</span>
                {row.isAssistant && <span className="chat-nav-tag">Asystent</span>}
                {row.lastMessage && <time>{formatChatListTime(row.lastMessage.created_at)}</time>}
              </span>
              <span className="chat-nav-bottom">
                <span className="chat-nav-preview">{listPreview(row.lastMessage, false)}</span>
                {row.unread > 0 && <span className="chat-unread-badge">{row.unread}</span>}
              </span>
            </span>
          </button>;
        })}
        {!privateRows.length && <p className="chat-sidebar-empty">Brak innych użytkowników.</p>}
      </div>
    </aside>
    <div className="chat-sidebar-resizer" role="separator" aria-orientation="vertical" aria-label="Zmień szerokość panelu czatu" onPointerDown={startSidebarResize} />
    <section className="chat-panel">
      <div className="chat-header">
        <IconButton className="chat-back-button" label="Wróć do listy" onClick={() => setMobilePane('list')}><ArrowLeft size={18} /></IconButton>
        {headerEdit !== 'thread' && headerAvatar}
        <div className="chat-header-title-block">
          {headerEdit === 'thread'
            ? <input
              ref={titleInputRef}
              className="app-input chat-header-title-input"
              type="text"
              value={titleDraft}
              onChange={(event) => setTitleDraft(event.target.value)}
              onKeyDown={handleTitleKeyDown}
              onBlur={handleTitleBlur}
              maxLength={120}
              disabled={savingTitle}
              aria-label="Nazwa kanału"
            />
            : <h2><span>{conversationTitle}</span></h2>}
          {headerIsAssistant && headerEdit === null && <p className="chat-header-subtitle-line">Asystent · raport o {assistantSettings.report_time || '08:30'}</p>}
          {selectedPublicThread && publicThreadAuthorLine && headerEdit !== 'thread' && <p className="chat-header-subtitle-line">{publicThreadAuthorLine}</p>}
          {headerEdit === 'topic'
            ? <input
              ref={titleInputRef}
              className="app-input chat-header-title-input"
              type="text"
              value={titleDraft}
              onChange={(event) => setTitleDraft(event.target.value)}
              onKeyDown={handleTitleKeyDown}
              onBlur={handleTitleBlur}
              maxLength={120}
              disabled={savingTitle}
              placeholder="Temat rozmowy"
              aria-label="Temat rozmowy"
            />
            : conversationSubtitle && canEditConversationTitle && <p className="chat-header-subtitle-line" onDoubleClick={() => startHeaderEdit('topic')}>{conversationSubtitle}</p>}
        </div>
        {visibleHeaderMenuItems.length > 0 && <IconButton className="chat-header-more" label="Więcej" onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setContextMenu({ type: 'header', x: rect.right - 220, y: rect.bottom + 6, target: event.currentTarget });
        }}><MoreHorizontal size={16} /></IconButton>}
      </div>
      {deleteThreadConfirm && <div className="chat-confirm-delete">
        <div><strong>Czy na pewno chcesz usunąć kanał?</strong><span>Kanał i jego wiadomości zostaną trwale usunięte dla wszystkich.</span></div>
        <AppButton variant="secondary" size="sm" onClick={() => setDeleteThreadConfirm(false)} disabled={deletingThread}>Anuluj</AppButton>
        <AppButton variant="danger" size="sm" onClick={removePublicThread} disabled={deletingThread}>Usuń</AppButton>
      </div>}
      {deleteConversationConfirm && <div className="chat-confirm-delete">
        <div><strong>Czy na pewno chcesz usunąć rozmowę?</strong><span>Rozmowa zostanie ukryta tylko dla Ciebie.</span></div>
        <AppButton variant="secondary" size="sm" onClick={() => setDeleteConversationConfirm(false)} disabled={deletingConversation}>Anuluj</AppButton>
        <AppButton variant="danger" size="sm" onClick={removeConversation} disabled={deletingConversation}>Usuń</AppButton>
      </div>}
      {clearPublicConfirm && <div className="chat-confirm-delete">
        <div><strong>Czy na pewno chcesz wyczyścić historię?</strong><span>Wiadomości z kanału {CHAT_GENERAL_LABEL} zostaną usunięte.</span></div>
        <AppButton variant="secondary" size="sm" onClick={() => setClearPublicConfirm(false)} disabled={clearingPublicHistory}>Anuluj</AppButton>
        <AppButton variant="danger" size="sm" onClick={clearPublicHistory} disabled={clearingPublicHistory}>Wyczyść</AppButton>
      </div>}
      {notice && <div className="notice chat-notice">{notice}</div>}
      <div className="chat-messages" ref={messagesRef} onScroll={() => {
        const box = messagesRef.current;
        if (box && box.scrollHeight - box.scrollTop - box.clientHeight < 80) markConversationRead(selectedConversationId);
      }}>
        {messages.map((message, index) => {
          const previousMessage = index > 0 ? messages[index - 1] : null;
          const showDateSeparator = shouldShowChatDateSeparator(message, previousMessage);
          const dateSeparatorLabel = showDateSeparator ? formatChatDateSeparator(message.created_at) : '';
          const nextMessage = messages[index + 1] ?? null;
          const isOwn = message.sender_user_id === currentUserId;
          const startsGroup = showDateSeparator || !isSameChatGroup(message, previousMessage);
          const endsGroup = !nextMessage || shouldShowChatDateSeparator(nextMessage, message) || !isSameChatGroup(nextMessage, message);
          const content = message.deleted_at ? { quote: '', text: message.message, links: [] } : parseChatMessageContent(message.message);
          const isAssistantMessage = Boolean(assistantUserId && message.sender_user_id === assistantUserId);
          const report = isAssistantMessage && !message.deleted_at && !content.quote && !content.links.length ? parseAssistantReport(content.text) : null;
          const authorName = resolveChatMessageAuthor(message, profilesById);
          return <React.Fragment key={message.id}>
            {showDateSeparator && dateSeparatorLabel && (
              <div className="chat-date-separator" role="separator" aria-label={dateSeparatorLabel}>
                <span>{dateSeparatorLabel}</span>
              </div>
            )}
            {startsGroup && !isOwn && isChannelView && <div className="chat-msg-author">{authorName}</div>}
            <div data-message-id={message.id} className={`chat-msg-row ${isOwn ? 'is-own' : ''} ${startsGroup ? 'is-first' : ''} ${endsGroup ? 'is-last' : ''} ${highlightedMessageId === String(message.id) ? 'is-highlighted' : ''}`.replace(/\s+/g, ' ').trim()}>
              {!isOwn && <span className="chat-msg-avatar">{endsGroup && <ChatAvatar kind={isAssistantMessage ? 'assistant' : 'person'} size="xs" name={authorName} color={resolveChatMessageAuthorColor(message, profilesById)} />}</span>}
              <article
                className={`chat-msg ${isOwn ? 'is-own' : ''}${message.deleted_at ? ' is-deleted' : ''}${report ? ' is-report' : ''}${content.links.length ? ' has-link' : ''}`}
                onContextMenu={(event) => openMessageContextMenu(event, message)}
                onClick={isNarrow ? (event) => openMessageContextMenu(event, message) : undefined}
                onTouchStart={isNarrow ? (event) => startMessageLongPress(event, message) : undefined}
                onTouchMove={isNarrow ? moveMessageLongPress : undefined}
                onTouchEnd={isNarrow ? endMessageLongPress : undefined}
                onTouchCancel={isNarrow ? cancelLongPress : undefined}
              >
                {report ? <ChatAssistantReport report={report} /> : <>
                  {content.quote && <div className="chat-msg-quote">{content.quote}</div>}
                  {content.text && <p>{content.text}</p>}
                  {content.links.map((link) => <ChatLinkTile key={`${link.type}:${link.id}`} link={link} onOpen={openLinkedRecord} />)}
                </>}
                <time className="chat-msg-time" dateTime={message.created_at}>{formatChatClock(message.created_at)}</time>
                {!message.deleted_at && !isNarrow && <span className="chat-msg-actions">
                  {canCreate && <IconButton label="Odpowiedz" onClick={(event) => { event.stopPropagation(); replyToMessage(message); }}><Reply size={14} /></IconButton>}
                  {canDeleteChatMessage(message) && <IconButton label="Usuń wiadomość" onClick={(event) => { event.stopPropagation(); removeMessage(message); }}><Trash2 size={14} /></IconButton>}
                </span>}
              </article>
            </div>
          </React.Fragment>;
        })}
        {!messages.length && <EmptyState title="Brak wiadomości" description="Napisz pierwszą wiadomość poniżej." />}
      </div>
      <div className="chat-composer">
        {(replyTo || pendingLinks.length > 0) && <div className="chat-composer-attachments">
          {replyTo && <div className="chat-composer-chip chat-composer-reply">
            <Reply size={14} />
            <span>{replyTo.quoteLine.slice(2)}</span>
            <IconButton label="Usuń cytat" onClick={() => setReplyTo(null)}><X size={14} /></IconButton>
          </div>}
          {pendingLinks.map((link) => <div key={`${link.type}:${link.id}`} className="chat-composer-chip">
            <Link2 size={14} />
            <span>{CHAT_LINK_TYPES[link.type]?.label} {link.title}</span>
            <IconButton label="Usuń link" onClick={() => setPendingLinks((current) => current.filter((item) => !(item.type === link.type && item.id === link.id)))}><X size={14} /></IconButton>
          </div>)}
        </div>}
        {linkPickerOpen && <ChatLinkPicker onPick={addPendingLink} onClose={() => setLinkPickerOpen(false)} allowedModuleIds={allowedModuleIds} />}
        <div className="chat-composer-row">
          <div className="chat-composer-field">
          {canCreate && <IconButton className="chat-link-button" label="Podlinkuj zlecenie, wypożyczenie lub klienta" onClick={() => setLinkPickerOpen((current) => !current)} disabled={sending}><Link2 size={18} /></IconButton>}
          <AppTextarea
            ref={draftRef}
            className="chat-composer-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleDraftKeyDown}
            placeholder={canCreate ? 'Napisz wiadomość...' : 'Masz dostęp tylko do odczytu.'}
            disabled={!canCreate || sending}
            rows={1}
          />
          </div>
          <AppButton variant="primary" className="chat-send-button" onClick={sendMessage} disabled={!canCreate || sending || (!draft.trim() && !pendingLinks.length)} aria-label="Wyślij" title="Wyślij"><Send size={18} /></AppButton>
        </div>
      </div>
    </section>
    {contextMenu?.type === 'header' && <ChatContextMenu
      title={conversationTitle}
      x={contextMenu.x}
      y={contextMenu.y}
      target={contextMenu.target}
      onClose={closeContextMenu}
      items={visibleHeaderMenuItems}
    />}
    {contextMenu?.type === 'thread' && contextMenu.thread && <ChatContextMenu
      title={`# ${contextMenu.thread.title ?? 'Kanał'}`}
      subtitle="Kanał"
      x={contextMenu.x}
      y={contextMenu.y}
      target={contextMenu.target}
      onClose={closeContextMenu}
      items={[
        { key: 'open', label: 'Otwórz', icon: FolderOpen, onClick: () => openFromList(contextMenu.thread.conversation_key) },
        { key: 'read', label: 'Oznacz jako przeczytane', icon: Check, visible: (unreadCounts[contextMenu.thread.conversation_key] ?? 0) > 0, onClick: () => markReadFromMenu(contextMenu.thread) },
        { key: 'rename-thread', label: 'Zmień nazwę', icon: Pencil, separator: true, visible: canManagePublicThread(contextMenu.thread, currentUserId, isAdmin), onClick: () => startThreadRename(contextMenu.thread) },
        { key: 'delete-thread', label: 'Usuń kanał…', icon: Trash2, separator: true, danger: true, visible: canManagePublicThread(contextMenu.thread, currentUserId, isAdmin), onClick: () => startThreadDeleteFromMenu(contextMenu.thread) }
      ]}
    />}
    {contextMenu?.type === 'private' && contextMenu.conversation && <ChatContextMenu
      title={contextMenu.conversation.partner_name || 'Rozmowa'}
      subtitle={String(contextMenu.conversation.title ?? '').trim() || 'Rozmowa prywatna'}
      x={contextMenu.x}
      y={contextMenu.y}
      target={contextMenu.target}
      onClose={closeContextMenu}
      items={[
        { key: 'open', label: 'Otwórz', icon: FolderOpen, onClick: () => openFromList(contextMenu.conversation.conversation_key) },
        { key: 'read', label: 'Oznacz jako przeczytane', icon: Check, visible: (unreadCounts[contextMenu.conversation.conversation_key] ?? 0) > 0, onClick: () => markReadFromMenu(contextMenu.conversation) },
        { key: 'edit-topic', label: String(contextMenu.conversation.title ?? '').trim() ? 'Zmień temat' : 'Dodaj temat', icon: Pencil, separator: true, onClick: () => startPrivateTitleEditFromMenu(contextMenu.conversation) },
        { key: 'delete-conversation', label: 'Usuń rozmowę…', icon: Trash2, separator: true, danger: true, onClick: () => startPrivateDeleteFromMenu(contextMenu.conversation) }
      ]}
    />}
    {contextMenu?.type === 'message' && contextMenu.message && <ChatContextMenu
      title={`Wiadomość od ${resolveChatMessageAuthor(contextMenu.message, profilesById)}`}
      subtitle={formatChatTime(contextMenu.message.created_at)}
      x={contextMenu.x}
      y={contextMenu.y}
      target={contextMenu.target}
      onClose={closeContextMenu}
      items={[
        { key: 'reply', label: 'Odpowiedz', icon: Reply, visible: canCreate, onClick: () => replyToMessage(contextMenu.message) },
        { key: 'copy', label: 'Kopiuj tekst', icon: Copy, onClick: () => copyToClipboard(parseChatMessageContent(contextMenu.message.message).text || contextMenu.message.message) },
        { key: 'delete', label: 'Usuń wiadomość', icon: Trash2, separator: true, danger: true, visible: canDeleteChatMessage(contextMenu.message), onClick: () => removeMessage(contextMenu.message) }
      ]}
    />}
  </div>;
}
