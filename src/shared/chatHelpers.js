import { getChatMessageConversationId } from '../services/chatService';
import { chatMessagePreviewText } from './chatContent.js';

export function previewChatMessageText(value, limit = 96) {
  const text = chatMessagePreviewText(value).replace(/\s+/g, ' ').trim();
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1)}…`;
}

export function playChatNotificationSound() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(720, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(540, context.currentTime + 0.08);
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.045, context.currentTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.13);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.14);
    window.setTimeout(() => context.close().catch(() => {}), 240);
  } catch {}
}

export function calculateChatUnreadCounts(messages = [], readState = {}, currentUserId = null) {
  const counts = {};
  messages.forEach((message) => {
    if (!message?.id || message.sender_user_id === currentUserId) return;
    const conversationId = getChatMessageConversationId(message, currentUserId);
    const lastRead = readState[conversationId];
    if (!lastRead || new Date(message.created_at).getTime() > new Date(lastRead).getTime()) {
      counts[conversationId] = (counts[conversationId] ?? 0) + 1;
    }
  });
  return counts;
}
