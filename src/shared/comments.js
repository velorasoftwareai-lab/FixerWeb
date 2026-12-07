import { isSupabaseConfigured } from '../lib/supabaseClient';
import { normalizeAccentColor, prepareTaskComments } from '../services/projectsService';
import { normalizeUserColor } from './users.js';

export function canManageProjectComment(comment, commentAuthor, canManageAllComments = false) {
  if (canManageAllComments) return true;
  if (!isSupabaseConfigured && comment?.localId) return true;
  const commentAuthorId = String(comment?.author_user_id ?? '').trim();
  const currentUserId = String(commentAuthor?.user_id ?? commentAuthor?.author_user_id ?? '').trim();
  return Boolean(commentAuthorId && currentUserId && commentAuthorId === currentUserId);
}

export function getCommentAuthorAccentColor(comment) {
  const normalized = normalizeUserColor(comment?.author_user_color);
  if (comment?.author_user_id && !comment?.author_user_color) return '#94A3B8';
  return normalized;
}

export async function resolveRealtimeTaskComment(payload) {
  const rows = await prepareTaskComments([payload]);
  return rows[0] ?? payload;
}

export function normalizeRealtimeTaskCommentFallback(payload) {
  if (!payload) return payload;
  return {
    ...payload,
    author_user_color: payload.author_user_id
      ? normalizeAccentColor(payload.author_user_color)
      : normalizeUserColor(payload.author_user_color)
  };
}

export function upsertTaskCommentRows(currentComments, incomingComment) {
  const incomingId = String(incomingComment?.id ?? incomingComment?.localId ?? '').trim();
  const next = incomingId
    ? currentComments.some((comment) => String(comment.id ?? comment.localId) === incomingId)
      ? currentComments.map((comment) => String(comment.id ?? comment.localId) === incomingId ? { ...comment, ...incomingComment } : comment)
      : [incomingComment, ...currentComments]
    : [incomingComment, ...currentComments];
  return [...next].sort((a, b) => new Date(b?.created_at ?? b?.updated_at ?? 0).getTime() - new Date(a?.created_at ?? a?.updated_at ?? 0).getTime());
}

export function removeTaskCommentRow(currentComments, removedComment) {
  const removedId = String(removedComment?.id ?? removedComment?.localId ?? '').trim();
  if (!removedId) return currentComments;
  return currentComments.filter((comment) => String(comment.id ?? comment.localId) !== removedId);
}
