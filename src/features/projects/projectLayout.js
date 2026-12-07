import { useCallback, useEffect, useRef, useState } from 'react';
import { buildUiResizeStorageKey, readPersistedUiSize, writePersistedUiSize } from '../../design-system';

export const PROJECT_DETAILS_WIDTH_KEY = 'fixer-project-details-panel-width';
export const PROJECT_DETAILS_COLLAPSED_KEY = 'fixer.projects.detailsPanelCollapsed';
export const PROJECT_DETAILS_SELECTED_KEY = 'fixer.projects.selectedProjectId';
export const PROJECTS_COLUMNS_SPLIT_KEY = 'fixer.projects.columnsSplit';
export const PROJECTS_LEFT_COLLAPSED_KEY = 'fixer.projects.leftColumnCollapsed';
export const PROJECT_LIST_SYNC_FIELDS = ['project_number', 'name', 'client_id', 'status', 'priority', 'start_date', 'due_date', 'accent_color', 'archived', 'completed_at'];
export const PROJECT_TASK_PANEL_SYNC_FIELDS = ['title', 'status', 'priority', 'due_date', 'reminder_at', 'section_id', 'archived', 'completed_at'];
export const PROJECTS_LEFT_COLUMN_MIN_WIDTH = 520;
export const PROJECTS_CENTER_COLUMN_MIN_WIDTH = 360;
export const PROJECTS_LEFT_COLLAPSED_WIDTH = 52;
export const PROJECT_DETAILS_MIN_WIDTH = 340;
export const PROJECT_DETAILS_DEFAULT_WIDTH = 420;
export const PROJECT_DETAILS_MAX_WIDTH = 680;
export const PROJECT_DETAILS_LAYOUT_BUFFER = 16;
export const PROJECTS_OVERLAY_MAX_WIDTH = 520;
export const PROJECTS_THREE_COLUMN_MIN_WIDTH = 1240;
export const PROJECTS_COLUMNS_SPLIT_MIN = 0.25;
export const PROJECTS_COLUMNS_SPLIT_MAX = 0.75;
export const PROJECTS_APP_SIDEBAR_FALLBACK_WIDTH = 252;
export const PROJECTS_PAGE_GUTTER_FALLBACK_WIDTH = 56;
export const PROJECT_TASK_INSPECTOR_SPLIT_KEY = buildUiResizeStorageKey('project-task-inspector', 'dataSection');
export const PROJECT_TASK_INSPECTOR_DESCRIPTION_KEY = buildUiResizeStorageKey('project-task-inspector', 'description');
export const PROJECT_TASK_INSPECTOR_COMMENT_KEY = buildUiResizeStorageKey('project-task-inspector', 'comment');
export const PROJECT_TASK_INSPECTOR_COLLAPSED_KEY = 'fixer.projects.taskInspectorDetailsCollapsed';
export const PROJECT_TASK_INSPECTOR_COMMENTS_COLLAPSED_KEY = 'fixer.projects.taskInspectorCommentsCollapsed';
export const SIMPLE_TASK_INSPECTOR_COMMENTS_COLLAPSED_KEY = 'fixer.projects.simpleTaskInspectorCommentsCollapsed';
export const SIMPLE_TASK_INSPECTOR_COMMENT_KEY = buildUiResizeStorageKey('simple-task-inspector', 'comment');
export const PROJECT_TASK_INSPECTOR_DATA_DEFAULT_HEIGHT = 460;
export const PROJECT_TASK_INSPECTOR_DATA_MIN_HEIGHT = 220;
export const PROJECT_TASK_INSPECTOR_COMMENTS_MIN_HEIGHT = 250;
export const PROJECT_TASK_INSPECTOR_RESIZER_SPACE = 22;

export function getProjectTaskInspectorSplitStorageKey(userId) {
  const scopedUserId = String(userId ?? '').trim();
  return scopedUserId ? `${PROJECT_TASK_INSPECTOR_SPLIT_KEY}:${scopedUserId}` : PROJECT_TASK_INSPECTOR_SPLIT_KEY;
}

export function getProjectTaskInspectorTaskStorageKey(baseKey, userId, taskId) {
  const scopedUserId = String(userId ?? '').trim();
  const scopedTaskId = String(taskId ?? '').trim();
  const userKey = scopedUserId ? `${baseKey}:${scopedUserId}` : baseKey;
  return scopedTaskId ? `${userKey}:task:${scopedTaskId}` : userKey;
}

export function getProjectTaskInspectorFieldStorageKey(baseKey, userId) {
  const scopedUserId = String(userId ?? '').trim();
  return scopedUserId ? `${baseKey}:${scopedUserId}` : baseKey;
}

export function getSavedProjectTaskInspectorDetailsCollapsed(storageKey) {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(storageKey) === 'true';
}

export function clampProjectTaskInspectorDataHeight(value, maxHeight) {
  const max = Math.max(PROJECT_TASK_INSPECTOR_DATA_MIN_HEIGHT, Number(maxHeight) || PROJECT_TASK_INSPECTOR_DATA_DEFAULT_HEIGHT);
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return Math.min(PROJECT_TASK_INSPECTOR_DATA_DEFAULT_HEIGHT, max);
  return Math.min(max, Math.max(PROJECT_TASK_INSPECTOR_DATA_MIN_HEIGHT, Math.round(numeric)));
}

export function getSavedProjectTaskInspectorDataHeight(storageKey) {
  if (typeof window === 'undefined') return PROJECT_TASK_INSPECTOR_DATA_DEFAULT_HEIGHT;
  const saved = readPersistedUiSize(storageKey, {
    minHeight: PROJECT_TASK_INSPECTOR_DATA_MIN_HEIGHT,
    maxHeight: 2000
  });
  if (saved?.height) return Math.max(PROJECT_TASK_INSPECTOR_DATA_MIN_HEIGHT, Math.round(saved.height));
  return PROJECT_TASK_INSPECTOR_DATA_DEFAULT_HEIGHT;
}

export function useProjectTaskInspectorSplit(layoutRef, storageKey) {
  const [height, setHeight] = useState(() => getSavedProjectTaskInspectorDataHeight(storageKey));
  const heightRef = useRef(height);
  const resizeStateRef = useRef(null);
  const storageKeyRef = useRef(storageKey);

  const measureMaxHeight = useCallback(() => {
    const layout = layoutRef.current;
    if (!layout) return PROJECT_TASK_INSPECTOR_DATA_DEFAULT_HEIGHT;
    return Math.max(
      PROJECT_TASK_INSPECTOR_DATA_MIN_HEIGHT,
      Math.floor(layout.clientHeight - PROJECT_TASK_INSPECTOR_COMMENTS_MIN_HEIGHT - PROJECT_TASK_INSPECTOR_RESIZER_SPACE)
    );
  }, [layoutRef]);

  const syncHeightToBounds = useCallback(() => {
    const nextMax = measureMaxHeight();
    setHeight((current) => clampProjectTaskInspectorDataHeight(current, nextMax));
  }, [measureMaxHeight]);

  useEffect(() => {
    heightRef.current = height;
  }, [height]);

  useEffect(() => {
    setHeight(clampProjectTaskInspectorDataHeight(getSavedProjectTaskInspectorDataHeight(storageKey), measureMaxHeight()));
  }, [storageKey, measureMaxHeight]);

  useEffect(() => {
    if (storageKeyRef.current !== storageKey) {
      storageKeyRef.current = storageKey;
      return;
    }
    writePersistedUiSize(storageKey, { height });
  }, [height, storageKey]);

  useEffect(() => {
    syncHeightToBounds();
    const layout = layoutRef.current;
    if (!layout || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', syncHeightToBounds);
      return () => window.removeEventListener('resize', syncHeightToBounds);
    }
    const observer = new ResizeObserver(syncHeightToBounds);
    observer.observe(layout);
    window.addEventListener('resize', syncHeightToBounds);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', syncHeightToBounds);
    };
  }, [layoutRef, syncHeightToBounds]);

  useEffect(() => {
    const handlePointerMove = (event) => {
      const state = resizeStateRef.current;
      if (!state) return;
      event.preventDefault();
      setHeight(clampProjectTaskInspectorDataHeight(state.startHeight + event.clientY - state.startY, state.maxHeight));
    };
    const handlePointerUp = () => {
      if (!resizeStateRef.current) return;
      resizeStateRef.current = null;
      document.body.classList.remove('resizing-project-task-inspector');
    };
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      document.body.classList.remove('resizing-project-task-inspector');
    };
  }, []);

  const startResize = useCallback((event) => {
    event.preventDefault();
    event.stopPropagation();
    resizeStateRef.current = {
      startY: event.clientY,
      startHeight: heightRef.current,
      maxHeight: measureMaxHeight()
    };
    document.body.classList.add('resizing-project-task-inspector');
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }, [measureMaxHeight]);

  return { dataSectionHeight: height, startDataSectionResize: startResize };
}

export function getSavedProjectDetailsWidth() {
  const saved = Number(localStorage.getItem(PROJECT_DETAILS_WIDTH_KEY));
  if (Number.isFinite(saved) && saved > 0) return clampProjectDetailsWidth(saved);
  return Math.round(clampProjectDetailsWidth(Math.min(620, Math.max(PROJECT_DETAILS_DEFAULT_WIDTH, window.innerWidth * 0.38))));
}

export function getProjectDetailsMaxWidth(workspaceWidth, leftCollapsed = false, options = {}) {
  const reserveCenterPanel = options.reserveCenterPanel !== false;
  const fallbackWorkspaceWidth = window.innerWidth - PROJECTS_APP_SIDEBAR_FALLBACK_WIDTH - PROJECTS_PAGE_GUTTER_FALLBACK_WIDTH;
  const resolvedWorkspaceWidth = Number.isFinite(workspaceWidth) && workspaceWidth > 0 ? workspaceWidth : fallbackWorkspaceWidth;
  if (resolvedWorkspaceWidth < PROJECTS_THREE_COLUMN_MIN_WIDTH) {
    return Math.max(240, Math.min(PROJECTS_OVERLAY_MAX_WIDTH, resolvedWorkspaceWidth - 16));
  }
  const leftReserve = leftCollapsed ? PROJECTS_LEFT_COLLAPSED_WIDTH : PROJECTS_LEFT_COLUMN_MIN_WIDTH;
  const centerReserve = reserveCenterPanel ? PROJECTS_CENTER_COLUMN_MIN_WIDTH : 0;
  const maxWidth = resolvedWorkspaceWidth - leftReserve - centerReserve - PROJECT_DETAILS_LAYOUT_BUFFER;
  return Math.min(PROJECT_DETAILS_MAX_WIDTH, Math.max(PROJECT_DETAILS_MIN_WIDTH, maxWidth));
}

export function clampProjectDetailsWidth(width, workspaceWidth, leftCollapsed = false, options = {}) {
  const resolvedWidth = Number.isFinite(width) && width > 0 ? width : PROJECT_DETAILS_DEFAULT_WIDTH;
  const maxWidth = getProjectDetailsMaxWidth(workspaceWidth, leftCollapsed, options);
  const minWidth = Math.min(PROJECT_DETAILS_MIN_WIDTH, maxWidth);
  return Math.min(Math.max(minWidth, resolvedWidth), maxWidth);
}

export function getProjectColumnsSplitBounds(workspaceWidth, rightWidth = 0) {
  const resolvedWidth = Number.isFinite(workspaceWidth) && workspaceWidth > 0 ? workspaceWidth : PROJECTS_LEFT_COLUMN_MIN_WIDTH + PROJECTS_CENTER_COLUMN_MIN_WIDTH;
  const inspectorReserve = resolvedWidth >= PROJECTS_THREE_COLUMN_MIN_WIDTH ? Math.max(0, Number(rightWidth) || 0) : 0;
  const availableWidth = Math.max(1, resolvedWidth - inspectorReserve - PROJECT_DETAILS_LAYOUT_BUFFER);
  const idealSplit = PROJECTS_CENTER_COLUMN_MIN_WIDTH / (PROJECTS_LEFT_COLUMN_MIN_WIDTH + PROJECTS_CENTER_COLUMN_MIN_WIDTH);
  const minimum = Math.max(PROJECTS_COLUMNS_SPLIT_MIN, PROJECTS_CENTER_COLUMN_MIN_WIDTH / availableWidth);
  const maximum = Math.min(PROJECTS_COLUMNS_SPLIT_MAX, 1 - (PROJECTS_LEFT_COLUMN_MIN_WIDTH / availableWidth));
  if (minimum > maximum) return { min: idealSplit, max: idealSplit };
  return { min: minimum, max: maximum };
}

export function clampProjectColumnsSplit(value, workspaceWidth, rightWidth = 0) {
  const numeric = Number(value);
  const resolved = Number.isFinite(numeric) ? numeric : 0.54;
  const bounds = getProjectColumnsSplitBounds(workspaceWidth, rightWidth);
  return Math.min(bounds.max, Math.max(bounds.min, resolved));
}

export function getSavedProjectColumnsSplit() {
  if (typeof window === 'undefined') return 0.54;
  const saved = Number(localStorage.getItem(PROJECTS_COLUMNS_SPLIT_KEY));
  return Number.isFinite(saved)
    ? Math.min(PROJECTS_COLUMNS_SPLIT_MAX, Math.max(PROJECTS_COLUMNS_SPLIT_MIN, saved))
    : 0.54;
}

export function getSavedProjectDetailsCollapsed() {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(PROJECT_DETAILS_COLLAPSED_KEY) === 'true';
}

export function getSavedProjectsLeftCollapsed() {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(PROJECTS_LEFT_COLLAPSED_KEY) === 'true';
}
