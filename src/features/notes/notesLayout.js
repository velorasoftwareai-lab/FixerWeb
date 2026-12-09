import { PROJECTS_APP_SIDEBAR_FALLBACK_WIDTH, PROJECTS_PAGE_GUTTER_FALLBACK_WIDTH } from '../projects/projectLayout.js';

export const NOTES_DETAILS_WIDTH_KEY = 'fixer-notes-details-panel-width';
export const NOTES_DETAILS_COLLAPSED_KEY = 'fixer.notes.detailsPanelCollapsed';
export const NOTES_DETAILS_SELECTED_KEY = 'fixer.notes.selectedNoteId';
export const NOTES_DETAILS_MIN_WIDTH = 300;
export const NOTES_DETAILS_DEFAULT_WIDTH = 420;
export const NOTES_DETAILS_MAX_WIDTH = 960;
export const NOTES_LIST_MIN_WIDTH = 520;
export const NOTES_LAYOUT_GAP = 8;
export const NOTES_OVERLAY_MAX_WORKSPACE_WIDTH = 980;
export const NOTES_AUTOSAVE_DELAY_MS = 1000;

export function getNotesDetailsMaxWidth(workspaceWidth) {
  const fallbackWidth = typeof window === 'undefined' ? 1280 : window.innerWidth - PROJECTS_APP_SIDEBAR_FALLBACK_WIDTH - PROJECTS_PAGE_GUTTER_FALLBACK_WIDTH;
  const resolvedWidth = Number.isFinite(workspaceWidth) && workspaceWidth > 0 ? workspaceWidth : fallbackWidth;
  const usesOverlay = resolvedWidth < NOTES_OVERLAY_MAX_WORKSPACE_WIDTH;
  return usesOverlay
    ? Math.max(240, Math.min(NOTES_DETAILS_MAX_WIDTH, resolvedWidth - 16))
    : Math.min(NOTES_DETAILS_MAX_WIDTH, resolvedWidth - NOTES_LIST_MIN_WIDTH - NOTES_LAYOUT_GAP);
}

export function clampNotesDetailsWidth(width, workspaceWidth) {
  const maxWidth = getNotesDetailsMaxWidth(workspaceWidth);
  const minWidth = Math.min(NOTES_DETAILS_MIN_WIDTH, maxWidth);
  const resolvedWidth = Number.isFinite(Number(width)) ? Number(width) : NOTES_DETAILS_DEFAULT_WIDTH;
  return Math.round(Math.min(maxWidth, Math.max(minWidth, resolvedWidth)));
}

export function getSavedNotesDetailsWidth(workspaceWidth) {
  const saved = Number(localStorage.getItem(NOTES_DETAILS_WIDTH_KEY));
  return clampNotesDetailsWidth(Number.isFinite(saved) && saved > 0 ? saved : NOTES_DETAILS_DEFAULT_WIDTH, workspaceWidth);
}

export function getSavedNotesDetailsCollapsed() {
  return localStorage.getItem(NOTES_DETAILS_COLLAPSED_KEY) === 'true';
}
