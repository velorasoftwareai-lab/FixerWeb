import React, { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, ArrowDownNarrowWide, ArrowUpNarrowWide, ChevronRight, EyeOff, Package, Copy, FilePlus2, FolderOpen, GripVertical, History, Printer, RotateCcw, Save, Trash2, Columns3 } from 'lucide-react';
import { AppButton, AppTable } from '../design-system';
import { fetchTablePreference, getLocalTablePreference, saveTablePreference } from '../services/tablePreferencesService';
import { getColumnAlignment, normalizeColumnAlignment } from './exportTable.js';
import { getSafeMenuPosition } from './floatingModal.jsx';
import { StatusPill } from './statusColors.jsx';
import { useIsPhone } from './useMediaQuery.js';
import { showMessage } from './dialogs.jsx';
import { ContextMenu, buildCopyMenuItem, copyToClipboard } from './ContextMenu.jsx';

export const TABLE_COLUMN_MIN_WIDTH = 72;
export const TABLE_COLUMN_MAX_WIDTH = 720;

export function getResponsiveTableColumnMaxWidth() {
  if (typeof window === 'undefined') return TABLE_COLUMN_MAX_WIDTH;
  return Math.min(TABLE_COLUMN_MAX_WIDTH, Math.max(240, Math.floor(window.innerWidth * 0.65)));
}

export function normalizeTableColumnWidths(widths, availableKeys = []) {
  if (!widths || typeof widths !== 'object') return {};
  const allowed = new Set(availableKeys);
  const maxWidth = getResponsiveTableColumnMaxWidth();
  return Object.entries(widths).reduce((result, [key, value]) => {
    const numeric = Number(value);
    if (!allowed.has(key) || !Number.isFinite(numeric) || numeric <= 0) return result;
    result[key] = Math.min(maxWidth, Math.max(TABLE_COLUMN_MIN_WIDTH, Math.round(numeric)));
    return result;
  }, {});
}

// Nowa kolumna trafia obok swojej poprzedniczki z definicji (a nie na koniec zapisanej kolejności).
function insertMissingKeys(ordered, missing, definitionOrder) {
  const result = [...ordered];
  missing.forEach((key) => {
    const index = definitionOrder.indexOf(key);
    let anchor = -1;
    for (let i = index - 1; i >= 0; i -= 1) {
      anchor = result.indexOf(definitionOrder[i]);
      if (anchor !== -1) break;
    }
    result.splice(anchor + 1, 0, key);
  });
  return result;
}

// „1 pozycja”, „3 pozycje”, „5 pozycji” — licznik pod każdą listą.
export function formatRowCount(count) {
  const n = Math.abs(count) % 100;
  const last = n % 10;
  const word = count === 1 ? 'pozycja' : (last >= 2 && last <= 4 && (n < 12 || n > 14)) ? 'pozycje' : 'pozycji';
  return `${count} ${word}`;
}

export function DataTable({ columns, rows, storageKey, loading = false, onOpen, onRowClick = null, onEdit, onDuplicate, onHistory, onDelete, onBulkDelete, onReorderRows = null, isRowReorderable = null, rowReorderDisabled = false, enableSorting = true, customRowActions = [], isRowLocked = null, isRowExpandable = null, renderExpandedRow = null, canDelete = () => true, openLabel = 'Otwórz', editLabel = 'Edytuj', deleteLabel = 'Usuń', enableSelectionActions = Boolean(onBulkDelete), enableShiftRangeSelection = enableSelectionActions, getRowClassName = null, getRowStyle = null, nested = false, showLpColumn = true, mobileCards = true, getRowMenuTitle = null, getRowCopyFields = null }) {
  const isPhone = useIsPhone();
  const columnsSignature = columns.map((column) => column.key).join('|');
  const defaultPreference = useMemo(() => ({
    visibleColumns: columns.map((column) => column.key),
    columnOrder: columns.map((column) => column.key),
    columnWidths: {},
    columnAlignments: {},
    sortKey: null,
    sortDir: 'asc',
    lpShown: false
  }), [columnsSignature, showLpColumn]);
  const rawInitialPreference = getLocalTablePreference(storageKey, defaultPreference);
  const initialPreference = {
    ...rawInitialPreference,
    columnWidths: normalizeTableColumnWidths(rawInitialPreference.columnWidths, columns.map((column) => column.key))
  };
  const [sortKey, setSortKey] = useState(initialPreference.sortKey);
  const [sortDir, setSortDir] = useState(initialPreference.sortDir ?? 'asc');
  const [draggedColumn, setDraggedColumn] = useState(null);
  const [draggedRowKey, setDraggedRowKey] = useState(null);
  const [rowDropTargetKey, setRowDropTargetKey] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const [rowContextMenu, setRowContextMenu] = useState(null);
  const [visibleColumns, setVisibleColumns] = useState(initialPreference.visibleColumns);
  const [columnOrder, setColumnOrder] = useState(initialPreference.columnOrder);
  const [columnWidths, setColumnWidths] = useState(initialPreference.columnWidths);
  const [columnAlignments, setColumnAlignments] = useState(initialPreference.columnAlignments ?? {});
  const [selectedRowKeys, setSelectedRowKeys] = useState(() => new Set());
  const [selectionAnchorKey, setSelectionAnchorKey] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [expandedRowKeys, setExpandedRowKeys] = useState(() => new Set());
  const [lpVisible, setLpVisible] = useState(showLpColumn && initialPreference.lpShown === true);
  const columnSubmenuCloseTimerRef = useRef(null);
  // Refs always reflect the latest state so event-handler closures (drag, resize)
  // never read stale values when calling persistTablePreference.
  const columnOrderRef = useRef(initialPreference.columnOrder);
  columnOrderRef.current = columnOrder;
  const visibleColumnsRef = useRef(initialPreference.visibleColumns);
  visibleColumnsRef.current = visibleColumns;
  const columnWidthsRef = useRef(initialPreference.columnWidths);
  columnWidthsRef.current = columnWidths;
  const columnAlignmentsRef = useRef(initialPreference.columnAlignments ?? {});
  columnAlignmentsRef.current = columnAlignments;
  const sortKeyRef = useRef(initialPreference.sortKey);
  sortKeyRef.current = sortKey;
  const sortDirRef = useRef(initialPreference.sortDir ?? 'asc');
  sortDirRef.current = sortDir;
  const lpVisibleRef = useRef(initialPreference.lpShown === true);
  lpVisibleRef.current = lpVisible;

  const persistTablePreference = (nextPreference) => {
    saveTablePreference(storageKey, {
      visibleColumns: nextPreference.visibleColumns ?? visibleColumnsRef.current,
      columnOrder: nextPreference.columnOrder ?? columnOrderRef.current,
      columnWidths: nextPreference.columnWidths ?? columnWidthsRef.current,
      columnAlignments: nextPreference.columnAlignments ?? columnAlignmentsRef.current,
      sortKey: Object.prototype.hasOwnProperty.call(nextPreference, 'sortKey') ? nextPreference.sortKey : sortKeyRef.current,
      sortDir: nextPreference.sortDir ?? sortDirRef.current,
      lpShown: Object.prototype.hasOwnProperty.call(nextPreference, 'lpShown') ? nextPreference.lpShown : lpVisibleRef.current
    });
  };

  useEffect(() => {
    let active = true;
    fetchTablePreference(storageKey, defaultPreference).then(({ data }) => {
      if (!active || !data) return;
      const availableKeys = columns.map((column) => column.key);
      const savedColumnOrder = data.columnOrder ?? [];
      const orderedExisting = savedColumnOrder.filter((key) => availableKeys.includes(key));
      const missingOrder = availableKeys.filter((key) => !orderedExisting.includes(key));
      const visibleExisting = (data.visibleColumns ?? []).filter((key) => availableKeys.includes(key));
      // Only auto-show columns that are genuinely new (not in saved columnOrder).
      // Columns absent from visibleColumns but present in columnOrder were hidden by the user.
      const missingVisible = columns.filter((column) =>
        column.defaultVisible !== false &&
        !visibleExisting.includes(column.key) &&
        !savedColumnOrder.includes(column.key)
      ).map((column) => column.key);
      setVisibleColumns(visibleExisting.length ? [...visibleExisting, ...missingVisible] : availableKeys);
      setColumnOrder(insertMissingKeys(orderedExisting, missingOrder, availableKeys));
      const normalizedWidths = normalizeTableColumnWidths(data.columnWidths, availableKeys);
      setColumnWidths(normalizedWidths);
      if (JSON.stringify(normalizedWidths) !== JSON.stringify(data.columnWidths ?? {})) {
        saveTablePreference(storageKey, { ...data, columnWidths: normalizedWidths });
      }
      setColumnAlignments(data.columnAlignments ?? {});
      setSortKey(data.sortKey ?? null);
      setSortDir(data.sortDir ?? 'asc');
      setLpVisible(showLpColumn && data.lpShown === true);
    });
    return () => { active = false; };
  }, [storageKey, defaultPreference]);

  useEffect(() => {
    const availableKeys = columns.map((column) => column.key);
    // Snapshot before setState so we can identify genuinely new columns below.
    const previousKnownKeys = columnOrderRef.current;
    setColumnOrder((current) => {
      const orderedExisting = current.filter((key) => availableKeys.includes(key));
      const missing = availableKeys.filter((key) => !orderedExisting.includes(key));
      return insertMissingKeys(orderedExisting, missing, availableKeys);
    });
    setVisibleColumns((current) => {
      const next = current.filter((key) => availableKeys.includes(key));
      // Only auto-show columns that are genuinely new to the column definition.
      // Columns absent from visibleColumns but in previousKnownKeys were hidden by the user.
      const genuinelyNew = columns.filter((column) =>
        column.defaultVisible !== false &&
        !next.includes(column.key) &&
        !previousKnownKeys.includes(column.key)
      ).map((column) => column.key);
      return next.length ? [...next, ...genuinelyNew] : availableKeys;
    });
  }, [columnsSignature]);

  useEffect(() => {
    if (!contextMenu && !rowContextMenu) return undefined;
    const closeMenu = () => { setContextMenu(null); setRowContextMenu(null); };
    const closeMenuOnEscape = (event) => {
      if (event.key === 'Escape') closeMenu();
    };
    window.addEventListener('click', closeMenu);
    window.addEventListener('keydown', closeMenuOnEscape);
    window.addEventListener('resize', closeMenu);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('keydown', closeMenuOnEscape);
      window.removeEventListener('resize', closeMenu);
    };
  }, [contextMenu, rowContextMenu]);

  useEffect(() => {
    let persistTimer = null;
    const syncColumnWidths = () => {
      const next = normalizeTableColumnWidths(columnWidthsRef.current, columns.map((column) => column.key));
      if (JSON.stringify(next) === JSON.stringify(columnWidthsRef.current)) return;
      columnWidthsRef.current = next;
      setColumnWidths(next);
      if (persistTimer) window.clearTimeout(persistTimer);
      persistTimer = window.setTimeout(() => persistTablePreference({ columnWidths: next }), 150);
    };
    window.addEventListener('resize', syncColumnWidths);
    window.visualViewport?.addEventListener('resize', syncColumnWidths);
    return () => {
      window.removeEventListener('resize', syncColumnWidths);
      window.visualViewport?.removeEventListener('resize', syncColumnWidths);
      if (persistTimer) window.clearTimeout(persistTimer);
    };
  }, [columnsSignature]);

  useEffect(() => () => {
    if (columnSubmenuCloseTimerRef.current) window.clearTimeout(columnSubmenuCloseTimerRef.current);
  }, []);

  useEffect(() => {
    if (contextMenu) return undefined;
    clearColumnSubmenuClose();
    return undefined;
  }, [contextMenu]);

  const sortedRows = useMemo(() => {
    if (!enableSorting || !sortKey) return rows;
    const normalize = (value) => {
      if (value === null || value === undefined) return '';
      if (typeof value === 'number') return value;
      const text = String(value).trim();
      const numberText = text.replace(/\s/g, '').replace(',', '.');
      if (numberText && !Number.isNaN(Number(numberText))) return Number(numberText);
      const polishDate = text.match(/^(\d{2})[./-](\d{2})[./-](\d{4})/);
      if (polishDate) return Date.parse(`${polishDate[3]}-${polishDate[2]}-${polishDate[1]}T00:00:00`);
      const timestamp = Date.parse(text);
      if (!Number.isNaN(timestamp) && /\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4}/.test(text)) return timestamp;
      return text.toLocaleLowerCase('pl');
    };
    return [...rows].sort((a, b) => {
      const left = normalize(a[sortKey]);
      const right = normalize(b[sortKey]);
      if (left === right) return 0;
      if (left === '') return 1;
      if (right === '') return -1;
      const result = typeof left === 'number' && typeof right === 'number'
        ? left - right
        : String(left).localeCompare(String(right), 'pl', { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? result : -result;
    });
  }, [rows, sortKey, sortDir, enableSorting]);

  const getRowKey = (row, index) => String(row.id ?? row.localId ?? row.number ?? row.name ?? index);
  const selectedRows = sortedRows.filter((row, index) => selectedRowKeys.has(getRowKey(row, index)));
  const hasSelectionActions = enableSelectionActions;
  const hasExpandableRows = Boolean(isRowExpandable && renderExpandedRow);
  const hasRowReordering = typeof onReorderRows === 'function';
  const reorderableRowsCount = typeof isRowReorderable === 'function'
    ? sortedRows.filter((row) => isRowReorderable(row)).length
    : sortedRows.length;
  const canReorderRows = hasRowReordering && !rowReorderDisabled && (!enableSorting || !sortKey) && reorderableRowsCount > 1;

  useEffect(() => {
    const available = new Set(sortedRows.map((row, index) => getRowKey(row, index)));
    setSelectedRowKeys((current) => {
      if (!current.size) return current;
      const next = new Set([...current].filter((key) => available.has(key)));
      return next.size === current.size ? current : next;
    });
    setSelectionAnchorKey((current) => current && available.has(current) ? current : null);
  }, [sortedRows]);

  useEffect(() => {
    if (!hasExpandableRows) return undefined;
    setExpandedRowKeys((current) => {
      if (!current.size) return current;
      const available = new Set(sortedRows.map((row, index) => getRowKey(row, index)));
      const next = new Set([...current].filter((key) => available.has(key)));
      return next.size === current.size ? current : next;
    });
    return undefined;
  }, [sortedRows, hasExpandableRows]);

  const orderedColumns = useMemo(() => {
    const columnMap = new Map(columns.map((column) => [column.key, column]));
    return columnOrder.map((key) => columnMap.get(key)).filter(Boolean);
  }, [columns, columnOrder]);

  const activeColumns = orderedColumns.filter((column) => visibleColumns.includes(column.key));
  const hasActions = Boolean(onOpen || onRowClick || onEdit || onDuplicate || onHistory || onDelete || customRowActions.length);
  const selectedContextColumn = contextMenu?.columnKey ? columns.find((column) => column.key === contextMenu.columnKey) : null;

  const applySort = (key, direction = 'asc') => {
    setSortKey(key);
    setSortDir(direction);
    persistTablePreference({ sortKey: key, sortDir: direction });
  };

  const clearSort = () => {
    setSortKey(null);
    setSortDir('asc');
    persistTablePreference({ sortKey: null, sortDir: 'asc' });
  };

  const handleSort = (key) => {
    if (!enableSorting) return;
    if (sortKey !== key) {
      applySort(key, 'asc');
      return;
    }
    if (sortDir === 'asc') {
      applySort(key, 'desc');
      return;
    }
    clearSort();
  };

  const toggleRowSelection = (row, index) => {
    const key = getRowKey(row, index);
    setSelectionAnchorKey(key);
    setSelectedRowKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectRowRange = (row, index) => {
    window.getSelection?.()?.removeAllRanges();
    const targetKey = getRowKey(row, index);
    if (!selectionAnchorKey) {
      setSelectionAnchorKey(targetKey);
      setSelectedRowKeys(new Set([targetKey]));
      return;
    }
    const anchorIndex = sortedRows.findIndex((item, itemIndex) => getRowKey(item, itemIndex) === selectionAnchorKey);
    if (anchorIndex < 0) {
      setSelectionAnchorKey(targetKey);
      setSelectedRowKeys(new Set([targetKey]));
      return;
    }
    const start = Math.min(anchorIndex, index);
    const end = Math.max(anchorIndex, index);
    setSelectedRowKeys(new Set(sortedRows.slice(start, end + 1).map((item, offset) => getRowKey(item, start + offset))));
  };

  const clearSelection = () => {
    setSelectedRowKeys(new Set());
    setSelectionAnchorKey(null);
  };

  const moveRow = (sourceKey, targetKey) => {
    if (!canReorderRows || !sourceKey || !targetKey || sourceKey === targetKey) return;
    const next = [...sortedRows];
    const sourceIndex = next.findIndex((row, index) => getRowKey(row, index) === sourceKey);
    const targetIndex = next.findIndex((row, index) => getRowKey(row, index) === targetKey);
    if (sourceIndex < 0 || targetIndex < 0) return;
    const [moved] = next.splice(sourceIndex, 1);
    next.splice(targetIndex, 0, moved);
    onReorderRows(next);
  };

  const toggleExpandedRow = (row, index) => {
    if (!hasExpandableRows || !isRowExpandable?.(row)) return;
    const key = getRowKey(row, index);
    setExpandedRowKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const runBulkDelete = async () => {
    if (!selectedRows.length || !onBulkDelete) return;
    setBulkBusy(true);
    try {
      await onBulkDelete(selectedRows);
      clearSelection();
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleColumn = (key) => {
    const isVisible = visibleColumns.includes(key);
    if (isVisible && visibleColumns.length === 1) return;
    const next = isVisible ? visibleColumns.filter((columnKey) => columnKey !== key) : [...visibleColumns, key];
    setVisibleColumns(next);
    persistTablePreference({ visibleColumns: next });
  };

  const setColumnAlignment = (key, alignment) => {
    const normalized = normalizeColumnAlignment(alignment);
    if (!key || !normalized) return;
    const next = { ...columnAlignmentsRef.current, [key]: normalized };
    setColumnAlignments(next);
    setContextMenu(null);
    persistTablePreference({ columnAlignments: next });
  };

  const clearColumnSubmenuClose = () => {
    if (columnSubmenuCloseTimerRef.current) {
      window.clearTimeout(columnSubmenuCloseTimerRef.current);
      columnSubmenuCloseTimerRef.current = null;
    }
  };

  const scheduleColumnSubmenuClose = () => {
    clearColumnSubmenuClose();
    columnSubmenuCloseTimerRef.current = window.setTimeout(() => {
      columnSubmenuCloseTimerRef.current = null;
      openColumnSubmenu(null);
    }, 250);
  };

  const openColumnSubmenu = (submenu, event = null) => {
    clearColumnSubmenuClose();
    setContextMenu((current) => {
      if (!current) return current;
      if (!submenu) return { ...current, submenu: null, submenuPosition: null };
      const viewport = window.visualViewport;
      const viewportWidth = viewport?.width ?? window.innerWidth;
      const viewportHeight = viewport?.height ?? window.innerHeight;
      const offsetLeft = viewport?.offsetLeft ?? 0;
      const offsetTop = viewport?.offsetTop ?? 0;
      const padding = 18;
      const submenuWidth = 190;
      const submenuHeight = submenu === 'columns'
        ? Math.min(300, Math.max(96, (orderedColumns.length + 1) * 30 + 10))
        : 112;
      const rect = event?.currentTarget?.getBoundingClientRect?.();
      const overlap = 4;
      const baseX = rect ? rect.right - overlap : current.x + 192 - overlap;
      const fallbackLeftX = rect ? rect.left - submenuWidth + overlap : current.x - submenuWidth + overlap;
      const opensLeft = baseX + submenuWidth + padding > offsetLeft + viewportWidth;
      const x = opensLeft ? Math.max(offsetLeft + padding, fallbackLeftX) : Math.min(baseX, offsetLeft + viewportWidth - submenuWidth - padding);
      const preferredY = rect ? rect.top : current.y;
      const y = Math.min(Math.max(offsetTop + padding, preferredY), Math.max(offsetTop + padding, offsetTop + viewportHeight - submenuHeight - padding));
      return { ...current, submenu, submenuPosition: { x, y }, submenuSide: opensLeft ? 'left' : 'right' };
    });
  };

  const moveColumn = (sourceKey, targetKey) => {
    if (!sourceKey || sourceKey === targetKey) return;
    const next = [...columnOrderRef.current];
    const sourceIndex = next.indexOf(sourceKey);
    const targetIndex = next.indexOf(targetKey);
    if (sourceIndex === -1 || targetIndex === -1) return;
    next.splice(sourceIndex, 1);
    next.splice(targetIndex, 0, sourceKey);
    setColumnOrder(next);
    persistTablePreference({ columnOrder: next });
  };

  const startResize = (event, key) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const th = event.currentTarget.closest('th');
    const startWidth = th?.offsetWidth ?? columnWidthsRef.current[key] ?? 140;
    let lastWidth = startWidth;

    const onMouseMove = (moveEvent) => {
      lastWidth = Math.min(getResponsiveTableColumnMaxWidth(), Math.max(TABLE_COLUMN_MIN_WIDTH, startWidth + moveEvent.clientX - startX));
      setColumnWidths((current) => ({ ...current, [key]: lastWidth }));
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.classList.remove('resizing-table-column');
      persistTablePreference({ columnWidths: { ...columnWidthsRef.current, [key]: lastWidth } });
    };

    document.body.classList.add('resizing-table-column');
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  const resetColumns = () => {
    const keys = columns.map((column) => column.key);
    setVisibleColumns(keys);
    setColumnOrder(keys);
    setColumnWidths({});
    setColumnAlignments({});
    setSortKey(null);
    setSortDir('asc');
    setLpVisible(false);
    persistTablePreference({ visibleColumns: keys, columnOrder: keys, columnWidths: {}, columnAlignments: {}, sortKey: null, sortDir: 'asc', lpShown: false });
    setContextMenu(null);
  };

  const toggleLpColumn = () => {
    const next = !lpVisible;
    setLpVisible(next);
    persistTablePreference({ lpShown: next });
  };

  const openColumnMenu = (event, columnKey = null) => {
    event.preventDefault();
    setRowContextMenu(null);
    const position = getSafeMenuPosition(event, 192, 150);
    const viewport = window.visualViewport;
    const viewportWidth = viewport?.width ?? window.innerWidth;
    const offsetLeft = viewport?.offsetLeft ?? 0;
    const submenuSide = position.x + 192 + 190 + 18 > offsetLeft + viewportWidth ? 'left' : 'right';
    setContextMenu({ ...position, columnKey, submenu: null, submenuSide });
  };

  const openRowMenu = (event, row) => {
    event.preventDefault();
    setContextMenu(null);
    setRowContextMenu({ x: event.clientX, y: event.clientY, row, target: event.currentTarget ?? null });
  };

  const copyText = copyToClipboard;

  const getRowCopyName = (row) => String(
    row?.name ?? row?.title_display ?? row?.title ?? row?.client_name ?? row?.client ?? ''
  ).trim();

  const getRowCopyNumber = (row) => String(
    row?.number ?? row?.rental_number ?? row?.service_number ?? row?.project_number ?? ''
  ).trim();

  const runRowAction = (action) => {
    const row = rowContextMenu?.row;
    setRowContextMenu(null);
    if (!row) return;
    const locked = typeof isRowLocked === 'function' ? isRowLocked(row) : false;
    if (locked && ['open', 'edit', 'duplicate', 'delete'].includes(action)) {
      showMessage('Ta pozycja jest składnikiem zestawu. Operacje są zablokowane do czasu usunięcia jej z zestawu.');
      return;
    }
    if (action === 'open') (onOpen ?? onEdit)?.(row);
    if (action === 'edit') onEdit?.(row);
    if (action === 'duplicate') onDuplicate?.(row);
    if (action === 'history') onHistory?.(row);
    if (action === 'copyName') copyText(getRowCopyName(row));
    if (action === 'copyNumber') copyText(getRowCopyNumber(row));
    if (action === 'delete') onDelete?.(row);
    if (String(action).startsWith('custom:')) {
      const customKey = String(action).replace('custom:', '');
      const customAction = customRowActions.find((item) => item.key === customKey);
      customAction?.onClick?.(row);
    }
  };

  // Menu prawego kliku wiersza wg standardu (ContextMenu.jsx): Otwórz → szybkie akcje → Historia → Drukuj ▸ → Kopiuj ▸ → Duplikuj → Usuń.
  // customRowActions: { key, label, icon, onClick(row), visible(row), group: 'print' (trafia do „Drukuj ▸”), separator, items(row) → podmenu, className }
  const buildRowMenuProps = (row) => {
    const heading = typeof getRowMenuTitle === 'function' ? getRowMenuTitle(row) : null;
    const fallbackTitle = getRowCopyNumber(row) || getRowCopyName(row);
    const fallbackSubtitle = getRowCopyNumber(row) && getRowCopyName(row) && getRowCopyName(row) !== getRowCopyNumber(row) ? getRowCopyName(row) : '';
    const title = heading?.title ?? fallbackTitle;
    const subtitle = heading?.subtitle ?? fallbackSubtitle;
    const actionVisible = (action) => !action.visible || action.visible(row);
    const toItem = (action) => ({
      key: `custom:${action.key}`,
      label: typeof action.label === 'function' ? action.label(row) : action.label,
      icon: (action.iconFor ? action.iconFor(row) : action.icon) ?? Package,
      className: action.className,
      separator: action.separator,
      shortcut: action.shortcut,
      danger: /danger/.test(action.className ?? ''),
      items: typeof action.items === 'function' ? action.items(row) : undefined,
      onClick: () => runRowAction(`custom:${action.key}`)
    });
    const mainActions = customRowActions.filter((action) => action.group !== 'print' && actionVisible(action)).map(toItem);
    const printActions = customRowActions.filter((action) => action.group === 'print' && actionVisible(action)).map((action) => ({ ...toItem(action), separator: false }));
    const sameOpenAndEdit = Boolean(onEdit) && (!onOpen || onOpen === onEdit);
    const copyFields = typeof getRowCopyFields === 'function'
      ? getRowCopyFields(row)
      : [{ key: 'number', label: 'Numer', value: getRowCopyNumber(row) }, { key: 'name', label: 'Nazwę', value: getRowCopyName(row) }];
    const copyItem = buildCopyMenuItem(copyFields, { icon: Copy });
    if (copyItem && copyItem.items.length === 1) { copyItem.label = `Kopiuj ${copyItem.items[0].label.toLowerCase()}`; copyItem.onClick = copyItem.items[0].onClick; delete copyItem.items; }
    return {
      title,
      subtitle,
      items: [
        { key: 'open', label: openLabel, icon: FolderOpen, shortcut: hasActions ? 'Enter' : undefined, visible: Boolean(onOpen || onEdit), onClick: () => runRowAction('open') },
        { key: 'edit', label: editLabel, icon: Save, visible: Boolean(onEdit) && !sameOpenAndEdit && onEdit !== onOpen, onClick: () => runRowAction('edit') },
        ...mainActions.map((item, index) => ({ ...item, separator: index === 0 ? true : item.separator })),
        { key: 'history', label: 'Historia', icon: History, separator: true, visible: Boolean(onHistory), onClick: () => runRowAction('history') },
        printActions.length ? { key: 'print', label: 'Drukuj', icon: Printer, separator: !onHistory, items: printActions } : null,
        copyItem ? { ...copyItem, separator: !onHistory && !printActions.length } : null,
        { key: 'duplicate', label: 'Duplikuj', icon: FilePlus2, visible: Boolean(onDuplicate), onClick: () => runRowAction('duplicate') },
        { key: 'delete', label: deleteLabel, icon: Trash2, danger: true, separator: true, visible: Boolean(onDelete && canDelete(row)), onClick: () => runRowAction('delete') }
      ].filter(Boolean)
    };
  };

  // Telefon: zamiast tabeli lista kart (tytuł, 1–2 linie opisu, status, data/numer).
  // Kolumny mogą mieć mobile: 'title' | 'sub' | 'badge' | 'meta'; bez oznaczeń: 1. kolumna = tytuł, 2. = opis, status = znacznik.
  if (isPhone && !nested && mobileCards) {
    const byRole = (role) => columns.filter((column) => column.mobile === role);
    const marked = columns.some((column) => column.mobile);
    const titleColumn = byRole('title')[0] ?? columns[0];
    const subColumns = marked ? byRole('sub') : columns.slice(1, 2);
    const badgeColumn = byRole('badge')[0] ?? (marked ? null : columns.find((column) => column.key === 'status'));
    const metaColumns = byRole('meta');
    const plain = (column, row) => {
      if (!column) return null;
      if (typeof column.mobileValue === 'function') return column.mobileValue(row);
      const value = row[column.key];
      if (typeof value === 'string' || typeof value === 'number') return value;
      return column.renderCell ? column.renderCell(row) : null;
    };
    const openRow = (row, event) => {
      if (onRowClick) { onRowClick(row, event); return; }
      (onOpen ?? onEdit)?.(row);
    };
    return <div className="data-cards" role="list">
      {loading && <div className="loading-line">Ładowanie danych...</div>}
      {!loading && sortedRows.length === 0 && <div className="data-cards-empty">Brak pozycji.</div>}
      {sortedRows.map((row, index) => {
        const subs = subColumns.map((column) => plain(column, row)).filter((value) => value !== null && value !== undefined && value !== '' && value !== '—');
        const metas = metaColumns.map((column) => plain(column, row)).filter((value) => value !== null && value !== undefined && value !== '' && value !== '—');
        const badgeValue = badgeColumn ? row[badgeColumn.key] : null;
        const customRowClass = typeof getRowClassName === 'function' ? getRowClassName(row) : '';
        const overdue = Number(row._overdueDays) > 0 || row._rowTone === 'overdue';
        return <button type="button" role="listitem" key={getRowKey(row, index)} className={`data-card ${overdue ? 'is-overdue' : ''} ${customRowClass}`.trim()} onClick={(event) => openRow(row, event)}>
          <span className="data-card-top">
            <strong className="data-card-title">{plain(titleColumn, row) || '—'}</strong>
            {badgeValue ? <StatusPill value={badgeValue} /> : null}
          </span>
          {subs.map((value, subIndex) => <span className="data-card-sub" key={subIndex}>{value}</span>)}
          {metas.length > 0 && <span className="data-card-meta">{metas.map((value, metaIndex) => <span key={metaIndex}>{value}</span>)}</span>}
        </button>;
      })}
      {!loading && sortedRows.length > 0 && <div className="data-table-count">{formatRowCount(sortedRows.length)}</div>}
    </div>;
  }

  return (
    <div className={`table-shell${nested ? ' table-shell-nested' : ''}`} onClick={nested ? (event) => event.stopPropagation() : undefined} onContextMenu={nested ? (event) => event.stopPropagation() : undefined}>
      {loading && <div className="loading-line">Ładowanie danych...</div>}
      {selectedRows.length > 0 && <div className="bulk-actions-bar">
        <strong>{selectedRows.length} zaznaczono</strong>
        <AppButton variant="secondary" size="sm" className="compact-table-button" onClick={clearSelection} disabled={bulkBusy}>Odznacz</AppButton>
        {onBulkDelete && <AppButton variant="danger" size="sm" className="compact-table-button danger-bulk-button" onClick={runBulkDelete} disabled={bulkBusy}><Trash2 size={14} />Usuń zaznaczone</AppButton>}
      </div>}
      <div className="table-scroll">
        <AppTable>
          <colgroup>{hasRowReordering && <col className="row-drag-col" />}{lpVisible && <col className="lp-col" />}{hasExpandableRows && <col className="expand-col" />}{activeColumns.map((column) => <col key={column.key} style={{ width: columnWidths[column.key] ? `${columnWidths[column.key]}px` : column.width ? `${column.width}px` : undefined }} />)}</colgroup>
          <thead><tr>{hasRowReordering && <th className="row-drag-cell row-drag-header" aria-label="Zmiana kolejności" />}{lpVisible && <th className="lp-cell lp-header" aria-label="Liczba porządkowa">Lp.</th>}{hasExpandableRows && <th className="expand-cell expand-header" aria-label="Rozwiń wiersz" />}{activeColumns.map((column) => {
            const alignment = getColumnAlignment(column, columnAlignments);
            return <th key={column.key} draggable aria-sort={enableSorting && sortKey === column.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'} onContextMenu={(event) => openColumnMenu(event, column.key)} onDragStart={(event) => { setDraggedColumn(column.key); event.dataTransfer.effectAllowed = 'move'; }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); moveColumn(draggedColumn, column.key); setDraggedColumn(null); }} onDragEnd={() => setDraggedColumn(null)} onClick={() => handleSort(column.key)} className={`${draggedColumn === column.key ? 'dragging-column' : ''} ${enableSorting && sortKey === column.key ? 'sorted' : ''} ${enableSorting ? '' : 'sorting-disabled'} table-align-${alignment}`.trim()}><span>{column.label}</span>{enableSorting && sortKey === column.key && <em>{sortDir === 'asc' ? '↑' : '↓'}</em>}<button type="button" className="column-resizer" aria-label={`Zmień szerokość kolumny ${column.label}`} onMouseDown={(event) => startResize(event, column.key)} /></th>;
          })}</tr></thead>
          <tbody>{sortedRows.map((row, index) => {
            const rowKey = getRowKey(row, index);
            const selected = selectedRowKeys.has(rowKey);
            const rowSupportsReordering = typeof isRowReorderable !== 'function' || isRowReorderable(row);
            const rowCanReorder = canReorderRows && rowSupportsReordering;
            const rowReorderTitle = !rowSupportsReordering
              ? 'Zmiana kolejności nie jest dostępna dla tej pozycji w bieżącym widoku'
              : rowReorderDisabled
                ? 'Wyczyść filtry, aby zmienić kolejność'
                : enableSorting && sortKey
                  ? 'Wyczyść sortowanie kolumn, aby zmienić kolejność'
                  : 'Przeciągnij, aby zmienić kolejność';
            const expandable = hasExpandableRows && isRowExpandable?.(row);
            const expanded = expandable && expandedRowKeys.has(rowKey);
            const rowToneClass = row._rowTone ? `row-tone-${row._rowTone}` : '';
            const customRowClass = typeof getRowClassName === 'function' ? getRowClassName(row) : '';
            const customRowStyle = typeof getRowStyle === 'function' ? getRowStyle(row) : undefined;
            const selectionAnchor = hasSelectionActions && selectionAnchorKey === rowKey && !selected;
            const rowClass = `${hasActions ? 'editable-row' : ''} ${selected ? 'selected-row' : ''} ${selectionAnchor ? 'selection-anchor-row' : ''} ${expandable ? 'expandable-row' : ''} ${expanded ? 'expanded-row' : ''} ${draggedRowKey === rowKey ? 'dragging-row' : ''} ${rowDropTargetKey === rowKey ? 'row-drop-target' : ''} ${rowToneClass} ${customRowClass}`.trim();
            const rowTitle = expandable
              ? `${hasSelectionActions ? 'Shift+klik zaznacza zakres. ' : ''}Kliknij, żeby rozwinąć zawartość zestawu. Dwuklik otwiera kartotekę.`
              : hasActions
                ? onRowClick ? 'Pojedynczy klik pokazuje szczegóły. Dwuklik lub Enter otwiera kartotekę. Prawy klik pokazuje operacje.' : `${hasSelectionActions ? 'Kliknij pierwszy wiersz, następnie użyj Shift+klik, aby zaznaczyć zakres. ' : ''}Dwuklik lub Enter otwiera kartotekę. Prawy klik pokazuje operacje.`
                : 'Prawy klik pokazuje operacje tabeli.';
            return <Fragment key={rowKey}>
              <tr tabIndex={hasActions ? 0 : undefined} className={rowClass} style={customRowStyle} onMouseDown={(event) => { if (enableShiftRangeSelection && event.shiftKey) event.preventDefault(); }} onDragOver={(event) => { if (!rowCanReorder || !draggedRowKey) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setRowDropTargetKey(rowKey); }} onDrop={(event) => { if (!rowCanReorder) return; event.preventDefault(); moveRow(draggedRowKey, rowKey); setDraggedRowKey(null); setRowDropTargetKey(null); }} onClick={(event) => { if (event.target.closest('button, input, select, textarea, a, .row-drag-handle')) return; if (hasSelectionActions && event.shiftKey) { event.preventDefault(); selectRowRange(row, index); return; } if (hasSelectionActions && (event.metaKey || event.ctrlKey)) { event.preventDefault(); toggleRowSelection(row, index); return; } if (hasSelectionActions) { setSelectionAnchorKey(rowKey); if (selectedRowKeys.size) setSelectedRowKeys(new Set()); } if (onRowClick) { onRowClick(row, event); return; } if (expandable) toggleExpandedRow(row, index); }} onKeyDown={(event) => { if (event.key === 'Enter' && hasActions) { if (onOpen || onEdit) (onOpen ?? onEdit)?.(row); else onRowClick?.(row, event); } }} onDoubleClick={() => (typeof isRowLocked === 'function' && isRowLocked(row)) ? showMessage('Ta pozycja jest składnikiem zestawu. Operacje są zablokowane do czasu usunięcia jej z zestawu.') : (onOpen ?? onEdit)?.(row)} onContextMenu={(event) => openRowMenu(event, row)} title={rowTitle}>{hasRowReordering && <td className="row-drag-cell"><span role="button" tabIndex={rowCanReorder ? 0 : -1} className={`row-drag-handle ${rowCanReorder ? '' : 'is-disabled'}`.trim()} draggable={rowCanReorder} onClick={(event) => event.stopPropagation()} onDragStart={(event) => { if (!rowCanReorder) return; event.stopPropagation(); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', rowKey); setDraggedRowKey(rowKey); setRowDropTargetKey(null); }} onDragEnd={() => { setDraggedRowKey(null); setRowDropTargetKey(null); }} aria-disabled={!rowCanReorder} aria-label={`Przeciągnij, aby zmienić kolejność: ${row.title_display ?? row.name ?? rowKey}`} title={rowReorderTitle}><GripVertical size={15} /></span></td>}{lpVisible && <td className="lp-cell table-align-center">{index + 1}</td>}{hasExpandableRows && <td className="expand-cell">{expandable && <button type="button" className="row-expand-button" onClick={(event) => { event.stopPropagation(); toggleExpandedRow(row, index); }} aria-expanded={expanded} aria-label={expanded ? 'Zwiń szczegóły' : 'Rozwiń szczegóły'} title={expanded ? 'Zwiń szczegóły' : 'Rozwiń szczegóły'}>{expanded ? '▾' : '▸'}</button>}</td>}{activeColumns.map((column) => <td key={column.key} className={`table-align-${getColumnAlignment(column, columnAlignments)}`} title={!column.renderCell && (typeof row[column.key] === 'string' || typeof row[column.key] === 'number') ? String(row[column.key]) : undefined}>{column.renderCell ? column.renderCell(row) : column.key === 'status' || column.key === 'client_kind' ? <StatusPill value={row[column.key]} /> : row[column.key]}</td>)}</tr>
              {expanded && <tr className="expanded-content-row"><td colSpan={activeColumns.length + (hasRowReordering ? 1 : 0) + (lpVisible ? 1 : 0) + (hasExpandableRows ? 1 : 0)}>{renderExpandedRow(row)}</td></tr>}
            </Fragment>;
          })}</tbody>
        </AppTable>
      </div>
      {!nested && !loading && sortedRows.length > 0 && <div className="data-table-count">{formatRowCount(sortedRows.length)}</div>}

      {rowContextMenu && <ContextMenu {...buildRowMenuProps(rowContextMenu.row)} x={rowContextMenu.x} y={rowContextMenu.y} target={rowContextMenu.target} onClose={() => setRowContextMenu(null)} />}
      {contextMenu && <div className="column-context-menu column-menu-desktop" style={{ left: contextMenu.x, top: contextMenu.y }} onClick={(event) => event.stopPropagation()} onMouseEnter={clearColumnSubmenuClose} onMouseLeave={scheduleColumnSubmenuClose}>
        <div className={`column-menu-submenu-row ${contextMenu.submenu === 'alignment' ? `is-open submenu-bridge-${contextMenu.submenuSide ?? 'right'}` : ''}`.trim()} onMouseEnter={(event) => openColumnSubmenu('alignment', event)} onMouseLeave={scheduleColumnSubmenuClose}>
          <button type="button" className={contextMenu.submenu === 'alignment' ? 'active' : ''} onClick={(event) => openColumnSubmenu(contextMenu.submenu === 'alignment' ? null : 'alignment', event)}><AlignLeft size={14} /><span>Wyrównanie</span><ChevronRight size={14} /></button>
          {contextMenu.submenu === 'alignment' && selectedContextColumn && <div className={`column-submenu column-submenu-${contextMenu.submenuSide ?? 'right'}`} style={{ left: contextMenu.submenuPosition?.x, top: contextMenu.submenuPosition?.y }} onMouseEnter={clearColumnSubmenuClose} onMouseLeave={scheduleColumnSubmenuClose}>
            {[
              { value: 'left', label: 'Do lewej', icon: AlignLeft },
              { value: 'center', label: 'Do środka', icon: AlignCenter },
              { value: 'right', label: 'Do prawej', icon: AlignRight }
            ].map((item) => {
              const Icon = item.icon;
              const active = getColumnAlignment(selectedContextColumn, columnAlignments) === item.value;
              return <button key={item.value} type="button" className={active ? 'active' : ''} onClick={() => setColumnAlignment(selectedContextColumn.key, item.value)}><span className="submenu-check">{active ? '✓' : ''}</span><Icon size={14} />{item.label}</button>;
            })}
          </div>}
        </div>
        <div className={`column-menu-submenu-row ${contextMenu.submenu === 'columns' ? `is-open submenu-bridge-${contextMenu.submenuSide ?? 'right'}` : ''}`.trim()} onMouseEnter={(event) => openColumnSubmenu('columns', event)} onMouseLeave={scheduleColumnSubmenuClose}>
          <button type="button" className={contextMenu.submenu === 'columns' ? 'active' : ''} onClick={(event) => openColumnSubmenu(contextMenu.submenu === 'columns' ? null : 'columns', event)}><Columns3 size={14} /><span>Kolumny</span><ChevronRight size={14} /></button>
          {contextMenu.submenu === 'columns' && <div className={`column-submenu column-submenu-columns column-submenu-${contextMenu.submenuSide ?? 'right'}`} style={{ left: contextMenu.submenuPosition?.x, top: contextMenu.submenuPosition?.y }} onMouseEnter={clearColumnSubmenuClose} onMouseLeave={scheduleColumnSubmenuClose}>
            <label key="__lp__"><input type="checkbox" checked={lpVisible} onChange={toggleLpColumn} />Lp.</label>
            {orderedColumns.map((column) => {
              const checked = visibleColumns.includes(column.key);
              const disabled = checked && visibleColumns.length === 1;
              return <label key={column.key} className={disabled ? 'disabled' : ''}><input type="checkbox" checked={checked} disabled={disabled} onChange={() => toggleColumn(column.key)} />{column.label}</label>;
            })}
          </div>}
        </div>
        {enableSorting && selectedContextColumn && <>
          <div className="context-menu-separator" />
          <button type="button" className={sortKey === selectedContextColumn.key && sortDir === 'asc' ? 'active' : ''} onClick={() => { applySort(selectedContextColumn.key, 'asc'); setContextMenu(null); }}><ArrowUpNarrowWide size={14} /><span>Sortuj rosnąco</span></button>
          <button type="button" className={sortKey === selectedContextColumn.key && sortDir === 'desc' ? 'active' : ''} onClick={() => { applySort(selectedContextColumn.key, 'desc'); setContextMenu(null); }}><ArrowDownNarrowWide size={14} /><span>Sortuj malejąco</span></button>
        </>}
        {selectedContextColumn && visibleColumns.length > 1 && visibleColumns.includes(selectedContextColumn.key) && <button type="button" onClick={() => { toggleColumn(selectedContextColumn.key); setContextMenu(null); }}><EyeOff size={14} /><span>Ukryj tę kolumnę</span></button>}
        <div className="context-menu-separator" />
        <button type="button" onClick={resetColumns}><RotateCcw size={14} /><span>Resetuj tabelę</span></button>
      </div>}
    </div>
  );
}
