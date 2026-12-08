import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Eraser, MoreHorizontal, PanelLeft, SlidersHorizontal, Copy, Download, FilePlus2, FileText, FolderOpen, History, Minus, Plus, Printer, RotateCcw, Save, Trash2, X, Columns3, Grid3X3 } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTextarea, ButtonPrimary, ButtonSecondary, ModalFrame, EmptyState, writePersistedUiSize } from '../../design-system';
import { DEFAULT_DESIGNER_MARGINS, DESIGNER_MM_TO_PX, DOCUMENT_DESIGNER_LAYOUT_VERSION, DOCUMENT_DESIGNER_LIBRARY, DOCUMENT_DESIGNER_MIN_SIZE, DOCUMENT_DESIGNER_PAGE, DOCUMENT_DESIGNER_PROPERTIES_WIDTH_KEY, clampDesignerElementToWorkArea, clampDocumentDesignerPropertiesWidth, createDefaultDocumentDesignerTemplate, createDocumentDesignerElement, getDefaultDocumentDesignerState, getDesignerElementMinSize, getDesignerLibraryItem, getDesignerWorkArea, getDocumentDesignerLayoutColumns, getDocumentDesignerState, getSavedDocumentDesignerPropertiesWidth, normalizeDocumentDesignerElement, normalizeDocumentDesignerState, normalizeDocumentDesignerTemplate, persistDocumentDesignerState, resolveDesignerElementHeight } from '../../documents/designerLayout.js';
import { applyDesignerTokens, buildDocumentDesignerHtml, enrichDocumentRenderContext } from '../../documents/documentRender.js';
import { DOCUMENT_TEMPLATE_TYPES, buildServiceIntakeTableRows, buildServiceReportEquipmentTableRows, formatServiceWorkDescriptionValue, isEquipmentDocumentTable, mergeEquipmentDesignerColumns, resolveDesignerEquipmentTableColumns, resolveDocumentTableRows } from '../../documents/documentTemplates.js';
import { formatAgreementDate, formatDocumentTableCell } from '../rentals/rentalAgreement.js';
import { getLocalIsoDate } from '../rentals/rentalHelpers.jsx';
import { downloadTextFile, printHtmlInIframe } from '../../shared/exportTable.js';
import { askConfirm } from '../../shared/dialogs.jsx';

export function isDesignerInlineTextEditable(element) {
  return element?.kind === 'text';
}

export function DocumentDesignerInlineTextEditor({
  value,
  onChange,
  onCommit,
  onCancel
}) {
  const inputRef = useRef(null);

  useEffect(() => {
    const node = inputRef.current;
    if (!node) return;
    node.focus();
    const length = node.value.length;
    node.setSelectionRange(length, length);
  }, []);

  return <textarea
    ref={inputRef}
    className="document-designer-inline-text-editor"
    value={value}
    rows={1}
    onChange={(event) => onChange(event.target.value)}
    onMouseDown={(event) => event.stopPropagation()}
    onDoubleClick={(event) => event.stopPropagation()}
    onKeyDown={(event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
        return;
      }
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        event.stopPropagation();
        onCommit();
      }
    }}
    onBlur={() => onCommit()}
    spellCheck={false}
    aria-label="Edycja treści elementu"
  />;
}

export function DocumentDesignerDeferredNumberInput({
  elementId,
  value,
  onFocus,
  onCommit,
  onBlurCommit,
  min = 0,
  max = 9999,
  fallback = 0
}) {
  const [draft, setDraft] = useState(String(value ?? ''));
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(String(value ?? ''));
    }
  }, [elementId, value]);

  const commitDraft = () => {
    focusedRef.current = false;
    const trimmed = String(draft ?? '').trim();
    if (!trimmed || trimmed === '-') {
      setDraft(String(value ?? fallback));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value ?? fallback));
      return;
    }
    const clamped = Math.min(max, Math.max(min, Math.round(parsed)));
    if (clamped !== value) onCommit(clamped);
    setDraft(String(clamped));
  };

  return <AppInput
    type="number"
    value={draft}
    onFocus={() => {
      focusedRef.current = true;
      setDraft(String(value ?? ''));
      onFocus?.();
    }}
    onChange={(event) => setDraft(event.target.value)}
    onBlur={() => {
      commitDraft();
      onBlurCommit?.();
    }}
    onKeyDown={(event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        event.currentTarget.blur();
      }
      if (event.key === 'Escape') {
        focusedRef.current = false;
        setDraft(String(value ?? fallback));
        event.currentTarget.blur();
      }
    }}
  />;
}

export function DocumentDesignerPanel({ companyProfile, previewContext, onNotice = () => {}, onGeneratePdf = () => {}, fullscreen = false, onClose }) {
  const initialSavedState = useMemo(getDocumentDesignerState, []);
  const [savedDesignerState, setSavedDesignerState] = useState(initialSavedState);
  const [designerState, setDesignerState] = useState(initialSavedState);
  const [historyTick, setHistoryTick] = useState(0);
  const [activeTypeId, setActiveTypeId] = useState(DOCUMENT_TEMPLATE_TYPES[0].id);
  const [activeTemplateId, setActiveTemplateId] = useState('');
  const [selectedElementId, setSelectedElementId] = useState('');
  const [zoomMode, setZoomMode] = useState('fit');
  const [fitScale, setFitScale] = useState(1);
  const [dragState, setDragState] = useState(null);
  const [columnDragKey, setColumnDragKey] = useState('');
  const [showGrid, setShowGrid] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [dragGuides, setDragGuides] = useState({ vertical: [], horizontal: [] });
  const [libraryCollapsed, setLibraryCollapsed] = useState(false);
  const [propertiesCollapsed, setPropertiesCollapsed] = useState(false);
  const [propertiesPanelWidth, setPropertiesPanelWidth] = useState(() => getSavedDocumentDesignerPropertiesWidth(false));
  const [pendingTypeId, setPendingTypeId] = useState('');
  const [tableColumnResize, setTableColumnResize] = useState(null);
  const [elementActionsMenuOpen, setElementActionsMenuOpen] = useState(false);
  const [toolbarMenuOpen, setToolbarMenuOpen] = useState(false);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [saveFlash, setSaveFlash] = useState(false);
  const [inlineTextEditId, setInlineTextEditId] = useState('');
  const [inlineTextDraft, setInlineTextDraft] = useState('');
  const inlineTextSkipBlurCommitRef = useRef(false);
  const toolbarMenuRef = useRef(null);
  const templateMenuRef = useRef(null);
  const importInputRef = useRef(null);
  const logoInputRef = useRef(null);
  const elementActionsMenuRef = useRef(null);
  const viewportRef = useRef(null);
  const layoutRef = useRef(null);
  const pageRef = useRef(null);
  const designerStateRef = useRef(initialSavedState);
  const historyStoreRef = useRef({});
  const propertyEditSnapshotRef = useRef(null);
  const dragSnapshotRef = useRef(null);
  const columnResizeSnapshotRef = useRef(null);
  const propertyCommitTimerRef = useRef(null);
  const HISTORY_LIMIT = 50;
  const GRID_STEP = 12;
  const SNAP_THRESHOLD = 6;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const activeTypeTemplates = useMemo(
    () => designerState.templates.filter((template) => template.documentTypeId === activeTypeId),
    [designerState.templates, activeTypeId]
  );
  const activeTemplate = useMemo(
    () => activeTypeTemplates.find((template) => template.id === activeTemplateId) ?? activeTypeTemplates[0] ?? null,
    [activeTypeTemplates, activeTemplateId]
  );
  const selectedElement = useMemo(
    () => activeTemplate?.elements.find((element) => element.id === selectedElementId) ?? null,
    [activeTemplate, selectedElementId]
  );
  const activeScale = zoomMode === 'fit' ? fitScale : Number(zoomMode) || 1;
  const isFitZoom = zoomMode === 'fit';
  const normalizeAndClampElement = (element, patch = {}, margins = activeTemplate?.margins) => clampDesignerElementToWorkArea(
    normalizeDocumentDesignerElement({ ...element, ...patch }),
    margins ?? DEFAULT_DESIGNER_MARGINS
  );
  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(designerState) !== JSON.stringify(savedDesignerState),
    [designerState, savedDesignerState]
  );
  const hasUnsavedCurrentTemplateChanges = useMemo(() => {
    if (!activeTemplate) return false;
    const savedTemplate = savedDesignerState.templates.find((template) => template.id === activeTemplate.id);
    if (!savedTemplate) return true;
    return JSON.stringify(activeTemplate) !== JSON.stringify(savedTemplate);
  }, [activeTemplate, savedDesignerState]);
  const designerPreviewContext = useMemo(() => {
    const base = enrichDocumentRenderContext(activeTypeId, {
      ...previewContext,
      documentTypeId: activeTypeId
    });
    if (activeTypeId === 'serviceIntake') {
      base.equipmentRows = buildServiceIntakeTableRows(base);
    }
    if (activeTypeId === 'serviceReport') {
      base.deviceName = base.deviceName || 'Aparat';
      base.deviceBrand = base.deviceBrand || 'Sony';
      base.deviceModel = base.deviceModel || 'FX3';
      base.deviceSerialNumber = base.deviceSerialNumber || '';
      base.acceptedDate = base.acceptedDate || formatAgreementDate('2026-07-01');
      base.completedDate = base.completedDate || formatAgreementDate('2026-07-01');
      base.serviceStatus = base.serviceStatus || 'Wydane';
      const workText = formatServiceWorkDescriptionValue(base.serviceWorkPerformed || base.repairDescription || 'Wymiana płyty głównej.\nNie działa.');
      base.serviceWorkPerformed = workText;
      base.serviceReportWorkBlock = `Opis czynności serwisowych\n${workText}`;
      base.equipmentRows = buildServiceReportEquipmentTableRows(base);
    }
    return base;
  }, [previewContext, activeTypeId]);

  useEffect(() => {
    designerStateRef.current = designerState;
  }, [designerState]);

  useEffect(() => () => {
    if (propertyCommitTimerRef.current) window.clearTimeout(propertyCommitTimerRef.current);
  }, []);

  const getHistoryKey = (typeId = activeTypeId, templateId = activeTemplateId) => `${typeId}::${templateId || 'none'}`;

  const bumpHistoryUi = () => setHistoryTick((tick) => tick + 1);

  const getHistoryStacks = (key = getHistoryKey()) => {
    if (!historyStoreRef.current[key]) {
      historyStoreRef.current[key] = { past: [], future: [] };
    }
    return historyStoreRef.current[key];
  };

  const pushHistorySnapshot = (snapshot, key = getHistoryKey()) => {
    if (!snapshot) return;
    const stacks = getHistoryStacks(key);
    stacks.past = [...stacks.past.slice(-(HISTORY_LIMIT - 1)), snapshot];
    stacks.future = [];
    bumpHistoryUi();
  };

  const clearAllHistory = () => {
    historyStoreRef.current = {};
    propertyEditSnapshotRef.current = null;
    dragSnapshotRef.current = null;
    columnResizeSnapshotRef.current = null;
    if (propertyCommitTimerRef.current) {
      window.clearTimeout(propertyCommitTimerRef.current);
      propertyCommitTimerRef.current = null;
    }
    bumpHistoryUi();
  };

  const beginPropertyEditSession = () => {
    if (!propertyEditSnapshotRef.current) {
      propertyEditSnapshotRef.current = designerStateRef.current;
    }
  };

  const commitPropertyEditSession = () => {
    if (propertyCommitTimerRef.current) {
      window.clearTimeout(propertyCommitTimerRef.current);
      propertyCommitTimerRef.current = null;
    }
    const snapshot = propertyEditSnapshotRef.current;
    propertyEditSnapshotRef.current = null;
    if (!snapshot) return;
    if (JSON.stringify(snapshot) !== JSON.stringify(designerStateRef.current)) {
      pushHistorySnapshot(snapshot);
    }
  };

  const schedulePropertyEditCommit = () => {
    if (propertyCommitTimerRef.current) window.clearTimeout(propertyCommitTimerRef.current);
    propertyCommitTimerRef.current = window.setTimeout(() => commitPropertyEditSession(), 450);
  };

  const canUndo = useMemo(() => getHistoryStacks().past.length > 0, [activeTypeId, activeTemplateId, historyTick]);
  const canRedo = useMemo(() => getHistoryStacks().future.length > 0, [activeTypeId, activeTemplateId, historyTick]);
  const getDesignerAvailableWidth = () => {
    const viewportCap = document.documentElement.clientWidth || window.innerWidth;
    const workspaceWidth = layoutRef.current?.parentElement?.clientWidth;
    if (Number.isFinite(workspaceWidth) && workspaceWidth > 0) {
      return Math.min(workspaceWidth, viewportCap);
    }
    return viewportCap;
  };

  useEffect(() => {
    if (activeTemplateId && activeTypeTemplates.some((template) => template.id === activeTemplateId)) return;
    setActiveTemplateId(activeTypeTemplates[0]?.id ?? '');
  }, [activeTypeTemplates, activeTemplateId]);

  useEffect(() => {
    if (selectedElementId && activeTemplate?.elements.some((element) => element.id === selectedElementId)) return;
    setSelectedElementId('');
  }, [activeTemplate, selectedElementId]);

  useEffect(() => {
    setElementActionsMenuOpen(false);
  }, [selectedElementId]);

  useEffect(() => {
    if (!toolbarMenuOpen && !templateMenuOpen) return undefined;
    const onPointerDown = (event) => {
      if (toolbarMenuRef.current?.contains(event.target)) return;
      if (templateMenuRef.current?.contains(event.target)) return;
      setToolbarMenuOpen(false);
      setTemplateMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [toolbarMenuOpen, templateMenuOpen]);

  useEffect(() => {
    if (hasUnsavedChanges) setSaveFlash(false);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if (!saveFlash) return undefined;
    const timer = window.setTimeout(() => setSaveFlash(false), 3000);
    return () => window.clearTimeout(timer);
  }, [saveFlash]);

  useEffect(() => {
    setInlineTextEditId('');
    setInlineTextDraft('');
  }, [activeTemplateId, activeTypeId]);

  useEffect(() => {
    if (!elementActionsMenuOpen) return undefined;
    const onPointerDown = (event) => {
      if (elementActionsMenuRef.current?.contains(event.target)) return;
      setElementActionsMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [elementActionsMenuOpen]);

  useEffect(() => {
    const computeFit = () => {
      const node = viewportRef.current;
      if (!node) return;
      const padding = 48;
      const availableWidth = Math.max(240, node.clientWidth - padding);
      const availableHeight = Math.max(240, node.clientHeight - padding);
      const scale = Math.min(
        availableWidth / DOCUMENT_DESIGNER_PAGE.width,
        availableHeight / DOCUMENT_DESIGNER_PAGE.height
      );
      setFitScale(Math.max(0.15, scale));
    };
    computeFit();
    const observer = new ResizeObserver(computeFit);
    if (viewportRef.current) observer.observe(viewportRef.current);
    window.addEventListener('resize', computeFit);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', computeFit);
    };
  }, [libraryCollapsed, propertiesCollapsed, fullscreen, propertiesPanelWidth]);

  useEffect(() => {
    const onWindowResize = () => {
      const availableWidth = getDesignerAvailableWidth();
      setPropertiesPanelWidth((current) => {
        const next = clampDocumentDesignerPropertiesWidth(current, { libraryCollapsed, viewportWidth: availableWidth });
        if (next !== current) {
          localStorage.setItem(DOCUMENT_DESIGNER_PROPERTIES_WIDTH_KEY, String(next));
        }
        return next;
      });
    };
    window.addEventListener('resize', onWindowResize);
    return () => window.removeEventListener('resize', onWindowResize);
  }, [libraryCollapsed]);

  useEffect(() => {
    const availableWidth = getDesignerAvailableWidth();
    setPropertiesPanelWidth((current) => clampDocumentDesignerPropertiesWidth(current, { libraryCollapsed, viewportWidth: availableWidth }));
  }, [libraryCollapsed]);

  useEffect(() => {
    const node = layoutRef.current;
    if (!node) return undefined;
    const syncWidth = () => {
      const availableWidth = getDesignerAvailableWidth();
      setPropertiesPanelWidth((current) => {
        const next = clampDocumentDesignerPropertiesWidth(current, { libraryCollapsed, viewportWidth: availableWidth });
        if (next !== current) {
          localStorage.setItem(DOCUMENT_DESIGNER_PROPERTIES_WIDTH_KEY, String(next));
        }
        return next;
      });
    };
    syncWidth();
    const observer = new ResizeObserver(syncWidth);
    observer.observe(node);
    return () => observer.disconnect();
  }, [libraryCollapsed]);

  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return undefined;
    const onWheel = (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const delta = event.deltaY > 0 ? -0.05 : 0.05;
      setZoomMode(String(Math.max(0.15, Math.min(2, activeScale + delta)).toFixed(2)));
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [activeScale]);

  useEffect(() => {
    const node = viewportRef.current;
    if (!node || isFitZoom) return;
    node.scrollTop = 0;
    node.scrollLeft = 0;
  }, [zoomMode, activeScale, isFitZoom]);

  useEffect(() => {
    const beforeUnload = (event) => {
      if (!hasUnsavedChanges) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [hasUnsavedChanges]);

  const applyDesignerState = (updater, { trackHistory = true } = {}) => {
    const current = designerStateRef.current;
    const nextRaw = typeof updater === 'function' ? updater(current) : updater;
    const next = normalizeDocumentDesignerState(nextRaw);
    if (trackHistory && JSON.stringify(next) !== JSON.stringify(current)) {
      pushHistorySnapshot(current);
    }
    designerStateRef.current = next;
    setDesignerState(next);
    return next;
  };

  const undo = () => {
    commitPropertyEditSession();
    const key = getHistoryKey();
    const stacks = getHistoryStacks(key);
    if (!stacks.past.length) return;
    const previous = stacks.past[stacks.past.length - 1];
    stacks.past = stacks.past.slice(0, -1);
    stacks.future = [designerStateRef.current, ...stacks.future.slice(0, HISTORY_LIMIT - 1)];
    designerStateRef.current = previous;
    setDesignerState(previous);
    bumpHistoryUi();
  };

  const redo = () => {
    commitPropertyEditSession();
    const key = getHistoryKey();
    const stacks = getHistoryStacks(key);
    if (!stacks.future.length) return;
    const [next, ...rest] = stacks.future;
    stacks.future = rest;
    stacks.past = [...stacks.past.slice(-(HISTORY_LIMIT - 1)), designerStateRef.current];
    designerStateRef.current = next;
    setDesignerState(next);
    bumpHistoryUi();
  };

  const updateActiveTemplate = (updater, options = {}) => {
    if (!activeTemplate) return;
    applyDesignerState((current) => ({
      ...current,
      templates: current.templates.map((template) => {
        if (template.id !== activeTemplate.id) return template;
        const nextTemplate = typeof updater === 'function' ? updater(template) : updater;
        return normalizeDocumentDesignerTemplate(nextTemplate, activeTypeId);
      })
    }), options);
  };

  const saveDraft = async () => {
    commitPropertyEditSession();
    try {
      const saved = await persistDocumentDesignerState(designerStateRef.current);
      setSavedDesignerState(saved);
      designerStateRef.current = saved;
      setDesignerState(saved);
      setSaveFlash(true);
      onNotice('Zapisano szablon dokumentu.');
    } catch (error) {
      console.error('Document designer save failed', error);
      onNotice('Nie udało się zapisać szablonu dokumentu. Spróbuj ponownie.');
    }
  };

  const discardDraft = () => {
    commitPropertyEditSession();
    designerStateRef.current = savedDesignerState;
    setDesignerState(savedDesignerState);
    clearAllHistory();
    onNotice('Odrzucono niezapisane zmiany.');
  };

  const createTemplate = () => {
    const nextTemplate = createDefaultDocumentDesignerTemplate(activeTypeId, `Nowy szablon ${new Date().toLocaleTimeString('pl-PL')}`);
    applyDesignerState((current) => ({ ...current, templates: [...current.templates, nextTemplate] }));
    setActiveTemplateId(nextTemplate.id);
  };

  const duplicateTemplate = () => {
    if (!activeTemplate) return;
    const clone = normalizeDocumentDesignerTemplate({
      ...activeTemplate,
      id: `${activeTemplate.id}-copy-${Date.now()}`,
      name: `${activeTemplate.name} (kopia)`
    }, activeTypeId);
    applyDesignerState((current) => ({ ...current, templates: [...current.templates, clone] }));
    setActiveTemplateId(clone.id);
  };

  const deleteTemplate = async () => {
    if (!activeTemplate) return;
    if (!(await askConfirm({ title: `Usunąć szablon „${activeTemplate.name}”?`, confirmLabel: 'Usuń' }))) return;
    applyDesignerState((current) => {
      const remaining = current.templates.filter((template) => template.id !== activeTemplate.id);
      return { ...current, templates: remaining.length ? remaining : getDefaultDocumentDesignerState().templates };
    });
    setActiveTemplateId('');
  };

  const resetTemplateLayout = () => {
    if (!activeTemplate) return;
    const reset = createDefaultDocumentDesignerTemplate(activeTypeId, activeTemplate.name);
    updateActiveTemplate((template) => ({
      ...template,
      elements: reset.elements,
      margins: reset.margins,
      layoutVersion: DOCUMENT_DESIGNER_LAYOUT_VERSION
    }));
    setSelectedElementId('');
  };

  const exportTemplates = () => {
    downloadTextFile(`fixer-document-designer-${getLocalIsoDate()}.json`, JSON.stringify(designerState, null, 2), 'application/json;charset=utf-8');
    onNotice('Wyeksportowano szablony projektanta.');
  };

  const importTemplates = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const payload = JSON.parse(String(reader.result ?? '{}'));
        const normalized = normalizeDocumentDesignerState(payload);
        applyDesignerState(normalized);
        setActiveTemplateId('');
        onNotice('Zaimportowano szablony projektanta.');
      } catch (error) {
        console.error('Document designer import failed', error);
        onNotice('Nie udało się zaimportować szablonów projektanta.');
      }
    };
    reader.readAsText(file);
  };

  const addElementAt = (libraryId, x = null, y = null) => {
    if (!activeTemplate) return;
    commitPropertyEditSession();
    let nextElement = createDocumentDesignerElement(libraryId, activeTemplate.elements.length);
    if (Number.isFinite(x)) nextElement.x = x;
    if (Number.isFinite(y)) nextElement.y = y;
    nextElement = normalizeAndClampElement(nextElement);
    updateActiveTemplate((template) => ({ ...template, elements: [...template.elements, nextElement] }));
    setSelectedElementId(nextElement.id);
  };

  const updateSelectedElement = (patch, { history = 'immediate' } = {}) => {
    if (!selectedElement || !activeTemplate) return;
    if (history === 'silent') {
      updateActiveTemplate((template) => ({
        ...template,
        elements: template.elements.map((element) => element.id === selectedElement.id ? normalizeAndClampElement(element, patch) : element)
      }), { trackHistory: false });
      return;
    }
    if (history === 'deferred') {
      beginPropertyEditSession();
      updateActiveTemplate((template) => ({
        ...template,
        elements: template.elements.map((element) => element.id === selectedElement.id ? normalizeAndClampElement(element, patch) : element)
      }), { trackHistory: false });
      schedulePropertyEditCommit();
      return;
    }
    updateActiveTemplate((template) => ({
      ...template,
      elements: template.elements.map((element) => element.id === selectedElement.id ? normalizeAndClampElement(element, patch) : element)
    }), { trackHistory: history === 'immediate' });
  };

  const updateTemplateMargins = (patch, { history = 'deferred' } = {}) => {
    if (!activeTemplate) return;
    const applyMargins = (template) => {
      const nextMargins = { ...template.margins, ...patch };
      return {
        ...template,
        margins: nextMargins,
        elements: template.elements.map((element) => clampDesignerElementToWorkArea(element, nextMargins))
      };
    };
    if (history === 'deferred') {
      beginPropertyEditSession();
      updateActiveTemplate(applyMargins, { trackHistory: false });
      schedulePropertyEditCommit();
      return;
    }
    updateActiveTemplate(applyMargins, { trackHistory: history === 'immediate' });
  };

  const updateSelectedElementGeometry = (patch) => {
    if (!selectedElement || !activeTemplate) return;
    beginPropertyEditSession();
    updateActiveTemplate((template) => ({
      ...template,
      elements: template.elements.map((element) => element.id === selectedElement.id ? normalizeAndClampElement(element, patch) : element)
    }), { trackHistory: false });
    schedulePropertyEditCommit();
  };

  const duplicateElement = () => {
    if (!selectedElement || !activeTemplate) return;
    const clone = normalizeAndClampElement(selectedElement, {
      id: `${selectedElement.id}-copy-${Date.now()}`,
      x: selectedElement.x + 14,
      y: selectedElement.y + 14
    });
    updateActiveTemplate((template) => ({ ...template, elements: [...template.elements, clone] }));
    setSelectedElementId(clone.id);
  };

  const deleteElement = async () => {
    if (!selectedElement || !activeTemplate) return;
    const elementLabel = getDesignerLibraryItem(selectedElement.libraryId).label;
    if (!(await askConfirm({ title: `Usunąć element „${elementLabel}”?`, confirmLabel: 'Usuń' }))) return;
    commitPropertyEditSession();
    updateActiveTemplate((template) => ({ ...template, elements: template.elements.filter((element) => element.id !== selectedElement.id) }));
    setSelectedElementId('');
  };

  useEffect(() => {
    const isEditableTarget = (target) => {
      if (!(target instanceof Element)) return false;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
      return Boolean(target.closest('[contenteditable="true"]'));
    };
    const onKeyDown = (event) => {
      const modKey = event.metaKey || event.ctrlKey;
      if (modKey && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        if (isEditableTarget(event.target)) return;
        event.preventDefault();
        undo();
        return;
      }
      if ((modKey && event.shiftKey && event.key.toLowerCase() === 'z') || (event.ctrlKey && event.key.toLowerCase() === 'y')) {
        if (isEditableTarget(event.target)) return;
        event.preventDefault();
        redo();
        return;
      }
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      if (isEditableTarget(event.target)) return;
      if (!selectedElementId) return;
      event.preventDefault();
      deleteElement();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedElementId, deleteElement]);

  const applyTypeSwitch = (nextTypeId) => {
    commitPropertyEditSession();
    setActiveTypeId(nextTypeId);
    setActiveTemplateId('');
    setSelectedElementId('');
    setPendingTypeId('');
  };

  const discardCurrentTemplateChanges = () => {
    if (!activeTemplate) return;
    const savedTemplate = savedDesignerState.templates.find((template) => template.id === activeTemplate.id);
    if (!savedTemplate) return;
    applyDesignerState((current) => ({
      ...current,
      templates: current.templates.map((template) => template.id === activeTemplate.id ? savedTemplate : template)
    }), { trackHistory: false });
  };

  const requestTypeSwitch = (nextTypeId) => {
    if (nextTypeId === activeTypeId) return;
    if (hasUnsavedCurrentTemplateChanges) {
      setPendingTypeId(nextTypeId);
      return;
    }
    applyTypeSwitch(nextTypeId);
  };

  const alignSelectedElement = (direction) => {
    if (!selectedElement || !activeTemplate) return;
    const area = getDesignerWorkArea(activeTemplate.margins);
    if (direction === 'left') updateSelectedElement({ x: area.left });
    if (direction === 'center') updateSelectedElement({ x: area.left + (area.width - selectedElement.width) / 2 });
    if (direction === 'right') updateSelectedElement({ x: area.right - selectedElement.width });
  };

  const getSnapForAxis = (targetLines, candidateLines) => {
    let best = null;
    candidateLines.forEach((line) => {
      targetLines.forEach((targetLine) => {
        const delta = targetLine.value - line.value;
        if (Math.abs(delta) > SNAP_THRESHOLD) return;
        if (!best || Math.abs(delta) < Math.abs(best.delta)) {
          best = { delta, target: targetLine.value };
        }
      });
    });
    return best;
  };

  const applySmartSnap = (element, x, y) => {
    if (!activeTemplate || !showGuides) return { x, y, guides: { vertical: [], horizontal: [] } };
    const otherElements = activeTemplate.elements.filter((item) => item.id !== element.id && item.visible !== false);
    const verticalTargets = otherElements.flatMap((item) => [item.x, item.x + item.width / 2, item.x + item.width]).map((value) => ({ value }));
    const horizontalTargets = otherElements.flatMap((item) => [item.y, item.y + item.height / 2, item.y + item.height]).map((value) => ({ value }));

    const verticalCandidateLines = [
      { key: 'left', value: x, offset: 0 },
      { key: 'center', value: x + element.width / 2, offset: element.width / 2 },
      { key: 'right', value: x + element.width, offset: element.width }
    ];
    const horizontalCandidateLines = [
      { key: 'top', value: y, offset: 0 },
      { key: 'center', value: y + element.height / 2, offset: element.height / 2 },
      { key: 'bottom', value: y + element.height, offset: element.height }
    ];

    const bestX = getSnapForAxis(verticalTargets, verticalCandidateLines);
    const bestY = getSnapForAxis(horizontalTargets, horizontalCandidateLines);
    const resolvedX = bestX ? x + bestX.delta : x;
    const resolvedY = bestY ? y + bestY.delta : y;
    return {
      x: resolvedX,
      y: resolvedY,
      guides: {
        vertical: bestX ? [bestX.target] : [],
        horizontal: bestY ? [bestY.target] : []
      }
    };
  };

  const cancelInlineTextEdit = () => {
    inlineTextSkipBlurCommitRef.current = true;
    const snapshot = propertyEditSnapshotRef.current;
    if (propertyCommitTimerRef.current) {
      window.clearTimeout(propertyCommitTimerRef.current);
      propertyCommitTimerRef.current = null;
    }
    propertyEditSnapshotRef.current = null;
    if (snapshot) {
      designerStateRef.current = snapshot;
      setDesignerState(snapshot);
    }
    setInlineTextEditId('');
    setInlineTextDraft('');
  };

  const commitInlineTextEdit = () => {
    if (inlineTextSkipBlurCommitRef.current) {
      inlineTextSkipBlurCommitRef.current = false;
      return;
    }
    if (!inlineTextEditId) return;
    commitPropertyEditSession();
    setInlineTextEditId('');
    setInlineTextDraft('');
  };

  const beginInlineTextEdit = (element) => {
    if (!isDesignerInlineTextEditable(element)) return;
    if (inlineTextEditId && inlineTextEditId !== element.id) {
      commitInlineTextEdit();
    }
    commitPropertyEditSession();
    beginPropertyEditSession();
    setSelectedElementId(element.id);
    setInlineTextEditId(element.id);
    setInlineTextDraft(String(element.text ?? ''));
  };

  const handleInlineTextDraftChange = (value) => {
    setInlineTextDraft(value);
    if (!inlineTextEditId || !activeTemplate) return;
    beginPropertyEditSession();
    updateActiveTemplate((template) => ({
      ...template,
      elements: template.elements.map((element) => element.id === inlineTextEditId
        ? normalizeAndClampElement(element, { text: value })
        : element)
    }), { trackHistory: false });
    schedulePropertyEditCommit();
  };

  const startPropertiesPanelResize = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = propertiesPanelWidth;
    let nextWidth = startWidth;
    const onMouseMove = (moveEvent) => {
      nextWidth = clampDocumentDesignerPropertiesWidth(startWidth - (moveEvent.clientX - startX), {
        libraryCollapsed,
        viewportWidth: getDesignerAvailableWidth()
      });
      setPropertiesPanelWidth(nextWidth);
    };
    const onMouseUp = () => {
      writePersistedUiSize(DOCUMENT_DESIGNER_PROPERTIES_WIDTH_KEY, { width: nextWidth });
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      document.body.classList.remove('resizing-document-designer-properties');
    };
    document.body.classList.add('resizing-document-designer-properties');
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  const designerLayoutColumns = getDocumentDesignerLayoutColumns({
    libraryCollapsed,
    propertiesCollapsed,
    propertiesWidth: propertiesPanelWidth
  });

  const startDrag = (event, element, mode = 'move') => {
    if (inlineTextEditId === element.id && mode === 'move') return;
    if (inlineTextEditId) commitInlineTextEdit();
    event.preventDefault();
    event.stopPropagation();
    commitPropertyEditSession();
    dragSnapshotRef.current = designerStateRef.current;
    setSelectedElementId(element.id);
    setDragState({
      id: element.id,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      originX: element.x,
      originY: element.y,
      originWidth: element.width,
      originHeight: element.height
    });
  };

  useEffect(() => {
    if (!dragState || !activeTemplate) return undefined;
    const onMove = (event) => {
      const dx = (event.clientX - dragState.startX) / activeScale;
      const dy = (event.clientY - dragState.startY) / activeScale;
      const area = getDesignerWorkArea(activeTemplate.margins);
      if (dragState.mode.startsWith('resize')) {
        const mode = dragState.mode.replace('resize-', '');
        const isWest = mode.includes('w');
        const isEast = mode.includes('e');
        const isNorth = mode.includes('n');
        const isSouth = mode.includes('s');
        const resizeTarget = activeTemplate.elements.find((element) => element.id === dragState.id);
        const resizeMinSize = getDesignerElementMinSize(resizeTarget ?? {});
        const anchorLeft = dragState.originX;
        const anchorTop = dragState.originY;
        const anchorRight = dragState.originX + dragState.originWidth;
        const anchorBottom = dragState.originY + dragState.originHeight;

        let nextLeft = anchorLeft;
        let nextRight = anchorRight;
        let nextTop = anchorTop;
        let nextBottom = anchorBottom;

        if (isWest) nextLeft = clamp(anchorLeft + dx, area.left, anchorRight - resizeMinSize.width);
        if (isEast) nextRight = clamp(anchorRight + dx, anchorLeft + resizeMinSize.width, area.right);
        if (isNorth) nextTop = clamp(anchorTop + dy, area.top, anchorBottom - resizeMinSize.height);
        if (isSouth) nextBottom = clamp(anchorBottom + dy, anchorTop + resizeMinSize.height, area.bottom);

        updateActiveTemplate((template) => ({
          ...template,
          elements: template.elements.map((element) => element.id === dragState.id
            ? clampDesignerElementToWorkArea(normalizeDocumentDesignerElement({
              ...element,
              x: nextLeft,
              y: nextTop,
              width: nextRight - nextLeft,
              height: nextBottom - nextTop
            }), template.margins)
            : element)
        }), { trackHistory: false });
        return;
      }
      const target = activeTemplate.elements.find((element) => element.id === dragState.id);
      if (!target) return;
      const nextX = dragState.originX + dx;
      const nextY = dragState.originY + dy;
      const snappedX = snapToGrid ? Math.round(nextX / GRID_STEP) * GRID_STEP : nextX;
      const snappedY = snapToGrid ? Math.round(nextY / GRID_STEP) * GRID_STEP : nextY;
      const snappedToElements = applySmartSnap(target, snappedX, snappedY);
      updateActiveTemplate((template) => ({
        ...template,
        elements: template.elements.map((element) => element.id === dragState.id
          ? clampDesignerElementToWorkArea(normalizeDocumentDesignerElement({
            ...element,
            x: Math.min(area.right - element.width, Math.max(area.left, snappedToElements.x)),
            y: Math.min(area.bottom - element.height, Math.max(area.top, snappedToElements.y))
          }), template.margins)
          : element)
      }), { trackHistory: false });
      setDragGuides(snappedToElements.guides);
    };
    const onUp = () => {
      const snapshot = dragSnapshotRef.current;
      dragSnapshotRef.current = null;
      if (snapshot && JSON.stringify(snapshot) !== JSON.stringify(designerStateRef.current)) {
        pushHistorySnapshot(snapshot);
      }
      setDragState(null);
      setDragGuides({ vertical: [], horizontal: [] });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragState, activeScale, activeTemplate, snapToGrid, showGuides]);

  useEffect(() => {
    if (!tableColumnResize || !selectedElement || selectedElement.kind !== 'table') return undefined;
    const onMove = (event) => {
      const delta = (event.clientX - tableColumnResize.startX) / activeScale;
      const startColumns = tableColumnResize.startColumns;
      const index = startColumns.findIndex((column) => column.key === tableColumnResize.columnKey);
      if (index < 0) return;
      const minWidth = 50;
      const maxWidth = 560;
      const nextWidth = clamp(startColumns[index].width + delta, minWidth, maxWidth);
      const nextColumns = startColumns.map((column, columnIndex) => (columnIndex === index ? { ...column, width: nextWidth } : column));
      updateSelectedElement({ columns: nextColumns }, { history: 'silent' });
    };
    const onUp = () => {
      const snapshot = columnResizeSnapshotRef.current;
      columnResizeSnapshotRef.current = null;
      if (snapshot && JSON.stringify(snapshot) !== JSON.stringify(designerStateRef.current)) {
        pushHistorySnapshot(snapshot);
      }
      setTableColumnResize(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [tableColumnResize, selectedElement, activeScale, updateSelectedElement]);

  const handleCanvasDragOver = (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };

  const handleCanvasDrop = (event) => {
    event.preventDefault();
    const libraryId = event.dataTransfer.getData('text/fixer-designer-item');
    if (!libraryId || !pageRef.current) return;
    const rect = pageRef.current.getBoundingClientRect();
    const x = (event.clientX - rect.left) / activeScale;
    const y = (event.clientY - rect.top) / activeScale;
    addElementAt(libraryId, x, y);
  };

  const replaceLogoForSelectedElement = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !selectedElement || selectedElement.kind !== 'logo') return;
    if (!file.type.startsWith('image/')) {
      onNotice('Wybierz plik obrazu dla logo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => updateSelectedElement({ logoDataUrl: String(reader.result ?? '') });
    reader.readAsDataURL(file);
  };

  const moveColumn = (key, direction) => {
    if (!selectedElement || selectedElement.kind !== 'table') return;
    const next = isEquipmentDocumentTable(selectedElement, activeTypeId)
      ? mergeEquipmentDesignerColumns(selectedElement.columns, activeTypeId)
      : [...(selectedElement.columns ?? [])];
    const index = next.findIndex((column) => column.key === key);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= next.length) return;
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    updateSelectedElement({ columns: next });
  };

  const moveColumnByDrop = (sourceKey, targetKey) => {
    if (!selectedElement || selectedElement.kind !== 'table' || !sourceKey || !targetKey || sourceKey === targetKey) return;
    const next = isEquipmentDocumentTable(selectedElement, activeTypeId)
      ? mergeEquipmentDesignerColumns(selectedElement.columns, activeTypeId)
      : [...(selectedElement.columns ?? [])];
    const sourceIndex = next.findIndex((column) => column.key === sourceKey);
    const targetIndex = next.findIndex((column) => column.key === targetKey);
    if (sourceIndex < 0 || targetIndex < 0) return;
    const [moved] = next.splice(sourceIndex, 1);
    next.splice(targetIndex, 0, moved);
    updateSelectedElement({ columns: next });
  };

  const getSelectedTableColumns = () => {
    if (!selectedElement || selectedElement.kind !== 'table') return [];
    if (isEquipmentDocumentTable(selectedElement, activeTypeId)) {
      return mergeEquipmentDesignerColumns(selectedElement.columns, activeTypeId);
    }
    return selectedElement.columns ?? [];
  };

  const updateTableColumn = (columnKey, patch, { history = 'immediate' } = {}) => {
    if (!selectedElement || selectedElement.kind !== 'table') return;
    const base = getSelectedTableColumns();
    updateSelectedElement({
      columns: base.map((item) => item.key === columnKey ? { ...item, ...patch } : item)
    }, { history });
  };

  const tableColumnsForEditor = selectedElement?.kind === 'table' ? getSelectedTableColumns() : [];

  const closeToolbarMenus = () => {
    setToolbarMenuOpen(false);
    setTemplateMenuOpen(false);
  };

  const runDesignerPdf = ({ preview = false, archive = true } = {}) => {
    if (!activeTemplate) return;
    printHtmlInIframe(buildDocumentDesignerHtml(activeTemplate, designerPreviewContext, { preview, company: companyProfile }));
    if (archive) {
      onGeneratePdf({
        type: activeTypeId,
        number: designerPreviewContext.documentNumber || 'DOC/DESIGNER',
        relation: 'Projektant dokumentów'
      });
    }
    closeToolbarMenus();
  };

  const openDesignerDocumentPreview = () => {
    if (!activeTemplate) return;
    const html = buildDocumentDesignerHtml(activeTemplate, designerPreviewContext, { preview: true, company: companyProfile });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    closeToolbarMenus();
  };

  const pageSelected = !selectedElement;
  const zoomPercentLabel = `${Math.round(activeScale * 100)}%`;

  return <div className={`document-designer-workspace ${fullscreen ? 'document-designer-workspace--fullscreen' : ''}`}>
    <div className="document-designer-top-toolbar">
      <div className="document-designer-toolbar-main">
        {onClose && <button type="button" className="document-designer-panel-toggle document-designer-toolbar-icon-btn" onClick={onClose} title="Zamknij kreator" aria-label="Zamknij kreator"><X size={16} /></button>}

        <div className="document-designer-toolbar-group document-designer-toolbar-group--save">
          <div className={`document-designer-save-button-wrap${hasUnsavedChanges ? ' is-dirty' : ''}`}>
            <AppButton
              variant="primary"
              size="sm"
              onClick={saveDraft}
              disabled={!hasUnsavedChanges}
              title={hasUnsavedChanges ? 'Niezapisane zmiany — kliknij, aby zapisać' : saveFlash ? 'Zapisano' : 'Zapisz szablon dokumentu'}
              aria-label={hasUnsavedChanges ? 'Zapisz — niezapisane zmiany' : 'Zapisz szablon dokumentu'}
            ><Save size={14} />Zapisz</AppButton>
          </div>
        </div>

        <div className="document-designer-toolbar-group">
          <AppButton variant="secondary" size="sm" onClick={undo} disabled={!canUndo} title="Cofnij" aria-label="Cofnij"><RotateCcw size={14} /></AppButton>
          <AppButton variant="secondary" size="sm" onClick={redo} disabled={!canRedo} title="Ponów" aria-label="Ponów"><History size={14} /></AppButton>
        </div>

        <span className="document-designer-toolbar-divider" aria-hidden="true" />

        <div className="document-designer-toolbar-group document-designer-zoom-group">
          <AppButton variant="secondary" size="sm" onClick={() => setZoomMode(String(Math.max(0.15, activeScale - 0.1).toFixed(2)))} title="Pomniejsz" aria-label="Pomniejsz"><Minus size={14} /></AppButton>
          <span className="document-designer-zoom-value" aria-live="polite">{zoomPercentLabel}</span>
          <AppButton variant="secondary" size="sm" onClick={() => setZoomMode(String(Math.min(2, activeScale + 0.1).toFixed(2)))} title="Powiększ" aria-label="Powiększ"><Plus size={14} /></AppButton>
          <AppButton variant={zoomMode === 'fit' ? 'primary' : 'secondary'} size="sm" onClick={() => setZoomMode('fit')}>Dopasuj</AppButton>
        </div>

        <span className="document-designer-toolbar-divider document-designer-toolbar-divider--view" aria-hidden="true" />

        <div className="document-designer-toolbar-group document-designer-view-group" role="group" aria-label="Widok dokumentu">
          <button type="button" className={`document-designer-toolbar-toggle${showGrid ? ' is-active' : ''}`} onClick={() => setShowGrid((current) => !current)} title="Siatka" aria-label="Siatka" aria-pressed={showGrid}><Grid3X3 size={14} /><span>Siatka</span></button>
          <button type="button" className={`document-designer-toolbar-toggle${snapToGrid ? ' is-active' : ''}`} onClick={() => setSnapToGrid((current) => !current)} title="Snap do siatki" aria-label="Snap do siatki" aria-pressed={snapToGrid}><span>Snap</span></button>
          <button type="button" className={`document-designer-toolbar-toggle${showGuides ? ' is-active' : ''}`} onClick={() => setShowGuides((current) => !current)} title="Prowadnice" aria-label="Prowadnice" aria-pressed={showGuides}><Columns3 size={14} /><span>Prowadnice</span></button>
        </div>

        <span className="document-designer-toolbar-spacer" aria-hidden="true" />

        <div className="document-designer-toolbar-doc-group">
          <label className="document-designer-toolbar-field">
            <span className="document-designer-toolbar-field-label">Typ dokumentu</span>
            <AppSelect value={activeTypeId} onChange={(event) => requestTypeSwitch(event.target.value)}>
              {DOCUMENT_TEMPLATE_TYPES.map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}
            </AppSelect>
          </label>
          <label className="document-designer-toolbar-field">
            <span className="document-designer-toolbar-field-label">Szablon</span>
            <AppSelect value={activeTemplate?.id ?? ''} onChange={(event) => { commitPropertyEditSession(); setActiveTemplateId(event.target.value); }}>
              {activeTypeTemplates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
            </AppSelect>
          </label>

          <div className="document-designer-toolbar-menu-host" ref={templateMenuRef}>
            <button
              type="button"
              className="document-designer-toolbar-menu-trigger"
              title="Akcje szablonu"
              aria-label="Akcje szablonu"
              aria-expanded={templateMenuOpen}
              aria-haspopup="menu"
              onClick={() => { setTemplateMenuOpen((current) => !current); setToolbarMenuOpen(false); }}
            ><FilePlus2 size={14} /><ChevronDown size={12} /></button>
            {templateMenuOpen && <div className="document-designer-toolbar-menu" role="menu" aria-label="Akcje szablonu">
              <button type="button" className="document-designer-toolbar-menu-item" role="menuitem" onClick={() => { createTemplate(); closeToolbarMenus(); }}><Plus size={14} /><span>Nowy szablon</span></button>
              <button type="button" className="document-designer-toolbar-menu-item" role="menuitem" onClick={() => { duplicateTemplate(); closeToolbarMenus(); }} disabled={!activeTemplate}><Copy size={14} /><span>Duplikuj szablon</span></button>
              <button type="button" className="document-designer-toolbar-menu-item is-danger" role="menuitem" onClick={() => { deleteTemplate(); closeToolbarMenus(); }} disabled={!activeTemplate}><Trash2 size={14} /><span>Usuń szablon</span></button>
            </div>}
          </div>

          <div className="document-designer-toolbar-menu-host" ref={toolbarMenuRef}>
            <button
              type="button"
              className="document-designer-toolbar-menu-trigger"
              title="Więcej akcji"
              aria-label="Więcej akcji"
              aria-expanded={toolbarMenuOpen}
              aria-haspopup="menu"
              onClick={() => { setToolbarMenuOpen((current) => !current); setTemplateMenuOpen(false); }}
            ><MoreHorizontal size={14} /><span>Więcej</span><ChevronDown size={12} /></button>
            {toolbarMenuOpen && <div className="document-designer-toolbar-menu" role="menu" aria-label="Więcej akcji kreatora">
              <button type="button" className="document-designer-toolbar-menu-item" role="menuitem" onClick={() => runDesignerPdf({ preview: false })} disabled={!activeTemplate}><FileText size={14} /><span>Generuj PDF</span></button>
              <button type="button" className="document-designer-toolbar-menu-item" role="menuitem" onClick={openDesignerDocumentPreview} disabled={!activeTemplate}><Printer size={14} /><span>Podgląd PDF</span></button>
              <button type="button" className="document-designer-toolbar-menu-item" role="menuitem" onClick={() => runDesignerPdf({ preview: false })} disabled={!activeTemplate}><Download size={14} /><span>Pobierz PDF</span></button>
              <span className="document-designer-toolbar-menu-divider" aria-hidden="true" />
              <button type="button" className="document-designer-toolbar-menu-item" role="menuitem" onClick={() => { exportTemplates(); closeToolbarMenus(); }}><Download size={14} /><span>Eksportuj szablony</span></button>
              <button type="button" className="document-designer-toolbar-menu-item" role="menuitem" onClick={() => { importInputRef.current?.click(); closeToolbarMenus(); }}><FolderOpen size={14} /><span>Importuj szablony</span></button>
              <span className="document-designer-toolbar-menu-divider" aria-hidden="true" />
              <button type="button" className="document-designer-toolbar-menu-item" role="menuitem" onClick={() => { resetTemplateLayout(); closeToolbarMenus(); }} disabled={!activeTemplate}><RotateCcw size={14} /><span>Przywróć domyślny układ</span></button>
              {hasUnsavedChanges && <button type="button" className="document-designer-toolbar-menu-item" role="menuitem" onClick={() => { discardDraft(); closeToolbarMenus(); }}><Eraser size={14} /><span>Odrzuć niezapisane zmiany</span></button>}
            </div>}
          </div>
          <input ref={importInputRef} type="file" accept="application/json,.json" onChange={importTemplates} className="backup-file-input" />

          <button type="button" className="document-designer-panel-toggle document-designer-toolbar-icon-btn" onClick={() => setLibraryCollapsed((current) => !current)} title={libraryCollapsed ? 'Pokaż bibliotekę' : 'Ukryj bibliotekę'} aria-label={libraryCollapsed ? 'Pokaż bibliotekę' : 'Ukryj bibliotekę'}>
            <PanelLeft size={16} />
          </button>
          <button type="button" className="document-designer-panel-toggle document-designer-toolbar-icon-btn" onClick={() => setPropertiesCollapsed((current) => !current)} title={propertiesCollapsed ? 'Pokaż właściwości' : 'Ukryj właściwości'} aria-label={propertiesCollapsed ? 'Pokaż właściwości' : 'Ukryj właściwości'}>
            <SlidersHorizontal size={16} />
          </button>
        </div>
      </div>
    </div>

    <div
      ref={layoutRef}
      className={`document-designer-layout ${libraryCollapsed ? 'library-collapsed' : ''} ${propertiesCollapsed ? 'properties-collapsed' : ''}`}
      style={{ gridTemplateColumns: designerLayoutColumns }}
    >
      {!libraryCollapsed && <aside className="document-designer-library">
        <div className="document-designer-panel-head">
          <strong>Biblioteka elementów</strong>
          <button type="button" className="document-designer-panel-close" onClick={() => setLibraryCollapsed(true)} aria-label="Ukryj bibliotekę"><ChevronLeft size={16} /></button>
        </div>
        <div className="document-designer-library-list">
          {DOCUMENT_DESIGNER_LIBRARY.map((item) => <button
            key={item.id}
            type="button"
            draggable
            className="document-designer-library-tile"
            onDragStart={(event) => event.dataTransfer.setData('text/fixer-designer-item', item.id)}
            onDoubleClick={() => addElementAt(item.id)}
          >
            <strong>{item.label}</strong>
            <small>{item.hint || 'Przeciągnij na dokument A4'}</small>
          </button>)}
        </div>
      </aside>}

      <div className="document-designer-stage">
        {libraryCollapsed && <button type="button" className="document-designer-edge-toggle left" onClick={() => setLibraryCollapsed(false)} title="Pokaż bibliotekę"><PanelLeft size={16} /></button>}
        {propertiesCollapsed && <button type="button" className="document-designer-edge-toggle right" onClick={() => setPropertiesCollapsed(false)} title="Pokaż właściwości"><SlidersHorizontal size={16} /></button>}

        <div ref={viewportRef} className={`document-designer-canvas ${isFitZoom ? 'document-designer-canvas--fit' : 'document-designer-canvas--manual'}`} onDragOver={handleCanvasDragOver} onDrop={handleCanvasDrop}>
          <div className="document-designer-canvas-center">
            {activeTemplate && <div className="document-designer-page-wrap" style={{ width: `${DOCUMENT_DESIGNER_PAGE.width * activeScale}px`, height: `${DOCUMENT_DESIGNER_PAGE.height * activeScale}px` }}>
            <div
              ref={pageRef}
              className={`document-designer-page ${showGrid ? 'with-grid' : ''}`}
              style={{ transform: `scale(${activeScale})`, transformOrigin: 'top left' }}
              onMouseDown={() => {
                commitInlineTextEdit();
                setSelectedElementId('');
              }}
            >
              <div
                className="document-designer-margins-guide"
                style={{
                  left: `${activeTemplate.margins.left * DESIGNER_MM_TO_PX}px`,
                  top: `${activeTemplate.margins.top * DESIGNER_MM_TO_PX}px`,
                  right: `${activeTemplate.margins.right * DESIGNER_MM_TO_PX}px`,
                  bottom: `${activeTemplate.margins.bottom * DESIGNER_MM_TO_PX}px`
                }}
              />
              {showGuides && dragGuides.vertical.map((value) => <div key={`v-${value}`} className="document-designer-guide-line vertical" style={{ left: `${value}px` }} />)}
              {showGuides && dragGuides.horizontal.map((value) => <div key={`h-${value}`} className="document-designer-guide-line horizontal" style={{ top: `${value}px` }} />)}
              {activeTemplate.elements.map((element) => {
                const visibleColumns = element.kind === 'table' && isEquipmentDocumentTable(element, activeTypeId)
                  ? resolveDesignerEquipmentTableColumns(element, activeTypeId, designerPreviewContext)
                  : (element.columns ?? []).filter((column) => column.visible !== false);
                const safeColumns = visibleColumns.length ? visibleColumns : [{ key: 'name', label: 'Kolumna', width: 160 }];
                const selectedTable = selectedElementId === element.id && element.kind === 'table';
                const isInlineEditing = inlineTextEditId === element.id;
                return <div
                  key={element.id}
                  className={`document-designer-element ${selectedElementId === element.id ? 'selected' : ''}${isInlineEditing ? ' is-inline-editing' : ''}`}
                  style={{
                    left: `${element.x}px`,
                    top: `${element.y}px`,
                    width: `${element.width}px`,
                    height: `${element.height}px`,
                    textAlign: element.align,
                    color: element.color,
                    fontSize: `${element.fontSize}px`,
                    fontWeight: element.fontWeight,
                    display: element.visible === false ? 'none' : 'block'
                  }}
                  onMouseDown={(event) => {
                    if (isInlineEditing) {
                      event.stopPropagation();
                      return;
                    }
                    startDrag(event, element, 'move');
                  }}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    if (isDesignerInlineTextEditable(element)) beginInlineTextEdit(element);
                  }}
                >
                  {element.kind === 'logo' && <div className="document-designer-logo-preview">{(element.logoDataUrl || companyProfile.logoDataUrl) ? <img src={element.logoDataUrl || companyProfile.logoDataUrl} alt="Logo" /> : 'Logo'}</div>}
                  {element.kind === 'table' && <div className="document-designer-table-preview">
                    <div className="document-designer-table-head">
                      {safeColumns.map((column) => <div
                        key={column.key}
                        className="document-designer-table-col"
                        style={{ width: `${column.width}px` }}
                      >
                        <span>{column.label}</span>
                        {selectedTable && <button
                          type="button"
                          className="document-designer-col-resize"
                          onMouseDown={(event) => {
                            event.stopPropagation();
                            commitPropertyEditSession();
                            columnResizeSnapshotRef.current = designerStateRef.current;
                            setTableColumnResize({
                              columnKey: column.key,
                              startX: event.clientX,
                              startColumns: (element.columns ?? []).map((item) => ({ ...item }))
                            });
                          }}
                          aria-label={`Zmień szerokość kolumny ${column.label}`}
                        />}
                      </div>)}
                    </div>
                    <div className="document-designer-table-body">
                      {(() => {
                        const previewRows = resolveDocumentTableRows(designerPreviewContext, activeTypeId);
                        const previewRow = previewRows[0];
                        if (!previewRow) return <span>Podgląd wierszy tabeli</span>;
                        return <div className="document-designer-table-preview-row">{safeColumns.map((column) => <span key={column.key} style={{ width: `${column.width}px`, flex: `0 0 ${column.width}px` }}>{formatDocumentTableCell(previewRow[column.key])}</span>)}</div>;
                      })()}
                    </div>
                  </div>}
                  {element.kind === 'line' && <div className="document-designer-line-preview" style={{ background: element.color, height: '100%', minHeight: '1px' }} />}
                  {element.kind === 'signature' && <div className="document-designer-signature-preview"><strong>{applyDesignerTokens(element.text, designerPreviewContext)}</strong><em>podpis</em></div>}
                  {isDesignerInlineTextEditable(element) && isInlineEditing && <DocumentDesignerInlineTextEditor
                    value={inlineTextDraft}
                    onChange={handleInlineTextDraftChange}
                    onCommit={commitInlineTextEdit}
                    onCancel={cancelInlineTextEdit}
                  />}
                  {!['logo', 'table', 'line', 'signature'].includes(element.kind) && !isInlineEditing && <div className="document-designer-text-preview">{applyDesignerTokens(element.text, designerPreviewContext)}</div>}
                  {selectedElementId === element.id && !isInlineEditing && <>
                    <button type="button" className="document-designer-resize-handle top-left" onMouseDown={(event) => startDrag(event, element, 'resize-nw')} aria-label="Zmień rozmiar z lewego górnego rogu" />
                    <button type="button" className="document-designer-resize-handle top-right" onMouseDown={(event) => startDrag(event, element, 'resize-ne')} aria-label="Zmień rozmiar z prawego górnego rogu" />
                    <button type="button" className="document-designer-resize-handle bottom-left" onMouseDown={(event) => startDrag(event, element, 'resize-sw')} aria-label="Zmień rozmiar z lewego dolnego rogu" />
                    <button type="button" className="document-designer-resize-handle bottom-right" onMouseDown={(event) => startDrag(event, element, 'resize-se')} aria-label="Zmień rozmiar z prawego dolnego rogu" />
                  </>}
                </div>;
              })}
            </div>
            </div>}
          </div>
        </div>
      </div>

      {!propertiesCollapsed && <aside className="document-designer-properties">
        <div
          className="document-designer-properties-resizer"
          onMouseDown={startPropertiesPanelResize}
          role="separator"
          aria-orientation="vertical"
          aria-label="Zmień szerokość panelu właściwości"
          title="Zmień szerokość panelu właściwości"
        />
        <div className={`document-designer-panel-head${selectedElement ? ' document-designer-panel-head--element' : ''}`}>
          <strong>{pageSelected ? 'Właściwości strony' : 'Właściwości elementu'}</strong>
          {selectedElement && <div className="document-designer-element-actions-bar" role="toolbar" aria-label="Akcje elementu">
            <div className="document-designer-element-actions-inline">
              <button type="button" className="dictionary-icon-button document-designer-element-action-compact" title="Wyrównaj do lewej" aria-label="Wyrównaj do lewej" onClick={() => alignSelectedElement('left')}><AlignLeft size={14} /></button>
              <button type="button" className="dictionary-icon-button document-designer-element-action-compact" title="Wyrównaj do środka" aria-label="Wyrównaj do środka" onClick={() => alignSelectedElement('center')}><AlignCenter size={14} /></button>
              <button type="button" className="dictionary-icon-button document-designer-element-action-compact" title="Wyrównaj do prawej" aria-label="Wyrównaj do prawej" onClick={() => alignSelectedElement('right')}><AlignRight size={14} /></button>
              <span className="document-designer-element-actions-divider document-designer-element-action-compact" aria-hidden="true" />
              <button type="button" className="dictionary-icon-button" title="Duplikuj element" aria-label="Duplikuj element" onClick={duplicateElement}><Copy size={14} /></button>
              <button type="button" className="dictionary-icon-button remove" title="Usuń element" aria-label="Usuń element" onClick={deleteElement}><Trash2 size={14} /></button>
            </div>
            <div className="document-designer-element-actions-overflow" ref={elementActionsMenuRef}>
              <button
                type="button"
                className="dictionary-icon-button"
                title="Więcej akcji"
                aria-label="Więcej akcji"
                aria-expanded={elementActionsMenuOpen}
                aria-haspopup="menu"
                onClick={() => setElementActionsMenuOpen((current) => !current)}
              ><MoreHorizontal size={14} /></button>
              {elementActionsMenuOpen && <div className="document-designer-element-actions-menu" role="menu" aria-label="Dodatkowe akcje elementu">
                <button type="button" className="document-designer-element-actions-menu-item" role="menuitem" title="Wyrównaj do lewej" aria-label="Wyrównaj do lewej" onClick={() => { alignSelectedElement('left'); setElementActionsMenuOpen(false); }}><AlignLeft size={14} /><span>Do lewej</span></button>
                <button type="button" className="document-designer-element-actions-menu-item" role="menuitem" title="Wyrównaj do środka" aria-label="Wyrównaj do środka" onClick={() => { alignSelectedElement('center'); setElementActionsMenuOpen(false); }}><AlignCenter size={14} /><span>Do środka</span></button>
                <button type="button" className="document-designer-element-actions-menu-item" role="menuitem" title="Wyrównaj do prawej" aria-label="Wyrównaj do prawej" onClick={() => { alignSelectedElement('right'); setElementActionsMenuOpen(false); }}><AlignRight size={14} /><span>Do prawej</span></button>
              </div>}
            </div>
          </div>}
          <button type="button" className="document-designer-panel-close" onClick={() => setPropertiesCollapsed(true)} aria-label="Ukryj właściwości"><ChevronRight size={16} /></button>
        </div>

        <div className="document-designer-properties-scroll">
          {pageSelected && activeTemplate && <>
            <EmptyState
              className="document-designer-properties-empty"
              title="Nie wybrano elementu"
              description="Kliknij element na dokumencie, aby edytować jego właściwości."
            />
            <div className="settings-form-section">
            <div className="settings-section-title"><h4>Strona A4</h4></div>
            <div className="settings-section-title"><h4>Marginesy (mm)</h4></div>
            <div className="settings-field-grid two-columns">
              <label className="firm-field">Górny<AppInput type="number" value={activeTemplate.margins.top} onFocus={beginPropertyEditSession} onChange={(event) => updateTemplateMargins({ top: Number(event.target.value) || 0 })} onBlur={commitPropertyEditSession} /></label>
              <label className="firm-field">Dolny<AppInput type="number" value={activeTemplate.margins.bottom} onFocus={beginPropertyEditSession} onChange={(event) => updateTemplateMargins({ bottom: Number(event.target.value) || 0 })} onBlur={commitPropertyEditSession} /></label>
              <label className="firm-field">Lewy<AppInput type="number" value={activeTemplate.margins.left} onFocus={beginPropertyEditSession} onChange={(event) => updateTemplateMargins({ left: Number(event.target.value) || 0 })} onBlur={commitPropertyEditSession} /></label>
              <label className="firm-field">Prawy<AppInput type="number" value={activeTemplate.margins.right} onFocus={beginPropertyEditSession} onChange={(event) => updateTemplateMargins({ right: Number(event.target.value) || 0 })} onBlur={commitPropertyEditSession} /></label>
            </div>
          </div>
          </>}

          {selectedElement && <div className="settings-form-section document-designer-element-props">
          <div className="settings-section-title"><h4>{getDesignerLibraryItem(selectedElement.libraryId).label}</h4></div>
          <div className="settings-field-grid two-columns">
            <label className="firm-field">Pozycja X<DocumentDesignerDeferredNumberInput elementId={selectedElement.id} value={Math.round(selectedElement.x)} min={0} max={DOCUMENT_DESIGNER_PAGE.width} fallback={0} onFocus={beginPropertyEditSession} onCommit={(nextValue) => updateSelectedElementGeometry({ x: nextValue })} onBlurCommit={commitPropertyEditSession} /></label>
            <label className="firm-field">Pozycja Y<DocumentDesignerDeferredNumberInput elementId={selectedElement.id} value={Math.round(selectedElement.y)} min={0} max={DOCUMENT_DESIGNER_PAGE.height} fallback={0} onFocus={beginPropertyEditSession} onCommit={(nextValue) => updateSelectedElementGeometry({ y: nextValue })} onBlurCommit={commitPropertyEditSession} /></label>
            <label className="firm-field">Szerokość<DocumentDesignerDeferredNumberInput elementId={selectedElement.id} value={Math.round(selectedElement.width)} min={DOCUMENT_DESIGNER_MIN_SIZE.width} max={DOCUMENT_DESIGNER_PAGE.width} fallback={DOCUMENT_DESIGNER_MIN_SIZE.width} onFocus={beginPropertyEditSession} onCommit={(nextValue) => updateSelectedElementGeometry({ width: nextValue })} onBlurCommit={commitPropertyEditSession} /></label>
            <label className="firm-field">Wysokość<DocumentDesignerDeferredNumberInput elementId={selectedElement.id} value={Math.round(selectedElement.height)} min={selectedElement.kind === 'line' ? 1 : DOCUMENT_DESIGNER_MIN_SIZE.height} max={DOCUMENT_DESIGNER_PAGE.height} fallback={selectedElement.kind === 'line' ? resolveDesignerElementHeight(selectedElement, getDesignerLibraryItem(selectedElement.libraryId)) : DOCUMENT_DESIGNER_MIN_SIZE.height} onFocus={beginPropertyEditSession} onCommit={(nextValue) => updateSelectedElementGeometry({ height: nextValue })} onBlurCommit={commitPropertyEditSession} /></label>
            <label className="firm-field">Rozmiar<DocumentDesignerDeferredNumberInput elementId={selectedElement.id} value={selectedElement.fontSize} min={8} max={72} fallback={10} onFocus={beginPropertyEditSession} onCommit={(nextValue) => updateSelectedElementGeometry({ fontSize: nextValue })} onBlurCommit={commitPropertyEditSession} /></label>
            <label className="firm-field">Pogrubienie<AppSelect value={String(selectedElement.fontWeight)} onChange={(event) => updateSelectedElement({ fontWeight: Number(event.target.value) })}><option value="400">Normal</option><option value="500">Średni</option><option value="700">Mocny</option></AppSelect></label>
            <label className="firm-field">Kolor<AppInput className="system-color-input" type="color" value={selectedElement.color} onFocus={beginPropertyEditSession} onChange={(event) => updateSelectedElement({ color: event.target.value }, { history: 'deferred' })} onBlur={commitPropertyEditSession} /></label>
            <label className="firm-field">Wyrównanie<AppSelect value={selectedElement.align} onChange={(event) => updateSelectedElement({ align: event.target.value })}><option value="left">Do lewej</option><option value="center">Wyśrodkuj</option><option value="right">Do prawej</option></AppSelect></label>
          </div>
          <label className="settings-check"><input type="checkbox" checked={selectedElement.visible !== false} onChange={(event) => updateSelectedElement({ visible: event.target.checked })} />Widoczny</label>

          {selectedElement.kind === 'logo' && <>
            <AppButton variant="secondary" size="sm" onClick={() => logoInputRef.current?.click()}><FolderOpen size={14} />Podmień logo</AppButton>
            <input ref={logoInputRef} type="file" accept="image/*" onChange={replaceLogoForSelectedElement} className="backup-file-input" />
          </>}

          {!['logo', 'table', 'line', 'signature'].includes(selectedElement.kind) && <label className="firm-field document-designer-content-field-wrap">Treść<AppTextarea className="document-designer-content-field" resizeKey="fixer:ui-resize:document-designer:content" rows={10} value={selectedElement.text} onFocus={beginPropertyEditSession} onChange={(event) => updateSelectedElement({ text: event.target.value }, { history: 'deferred' })} onBlur={commitPropertyEditSession} /></label>}
          {selectedElement.kind === 'signature' && <label className="firm-field">Nazwa podpisu<AppInput value={selectedElement.text} onFocus={beginPropertyEditSession} onChange={(event) => updateSelectedElement({ text: event.target.value }, { history: 'deferred' })} onBlur={commitPropertyEditSession} /></label>}
          {selectedElement.kind === 'table' && <div className="document-designer-columns-editor">
            <strong>Kolumny tabeli</strong>
            {tableColumnsForEditor.map((column, index) => <div
              key={column.key}
              className={`document-designer-column-item${column.visible === false ? ' is-hidden' : ''}`}
              draggable
              onDragStart={() => setColumnDragKey(column.key)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => { moveColumnByDrop(columnDragKey, column.key); setColumnDragKey(''); }}
            >
              <div className="document-designer-column-item-head">
                <label className="settings-check document-designer-column-check">
                  <input type="checkbox" checked={column.visible !== false} onChange={(event) => updateTableColumn(column.key, { visible: event.target.checked })} />
                  <span>{column.label}</span>
                </label>
                <div className="document-designer-column-item-actions">
                  <button type="button" className="dictionary-icon-button" title="Węższa kolumna" aria-label="Węższa kolumna" onClick={() => updateTableColumn(column.key, { width: Math.max(50, column.width - 10) })}><ChevronLeft size={14} /></button>
                  <button type="button" className="dictionary-icon-button" title="Szersza kolumna" aria-label="Szersza kolumna" onClick={() => updateTableColumn(column.key, { width: column.width + 10 })}><ChevronRight size={14} /></button>
                  <button type="button" className="dictionary-icon-button order" title="Wyżej" aria-label="Przenieś kolumnę wyżej" onClick={() => moveColumn(column.key, -1)} disabled={index === 0}><ArrowUp size={14} /></button>
                  <button type="button" className="dictionary-icon-button order" title="Niżej" aria-label="Przenieś kolumnę niżej" onClick={() => moveColumn(column.key, 1)} disabled={index === tableColumnsForEditor.length - 1}><ArrowDown size={14} /></button>
                </div>
              </div>
              <div className="document-designer-column-item-fields">
                <label className="firm-field document-designer-column-field">Nagłówek<AppInput value={column.label} onFocus={beginPropertyEditSession} onChange={(event) => updateTableColumn(column.key, { label: event.target.value }, { history: 'deferred' })} onBlur={commitPropertyEditSession} /></label>
                <label className="firm-field document-designer-column-field">Szer.
                  <input
                    className="document-designer-column-width-range"
                    type="range"
                    min="50"
                    max="360"
                    value={column.width}
                    onMouseDown={beginPropertyEditSession}
                    onChange={(event) => updateTableColumn(column.key, { width: Number(event.target.value) || column.width }, { history: 'deferred' })}
                    onMouseUp={commitPropertyEditSession}
                  />
                </label>
              </div>
            </div>)}
          </div>}
          </div>}

          {!selectedElement && !activeTemplate && <div className="settings-form-section">
            <p className="muted">Wybierz szablon lub utwórz nowy, aby rozpocząć projektowanie.</p>
          </div>}
        </div>
      </aside>}
    </div>

    {pendingTypeId && <ModalFrame
      className="confirm-dialog"
      title="Niezapisane zmiany"
      onClose={() => setPendingTypeId('')}
      footer={<>
        <ButtonSecondary size="sm" onClick={() => setPendingTypeId('')}>Anuluj</ButtonSecondary>
        <ButtonSecondary size="sm" onClick={() => {
          discardCurrentTemplateChanges();
          applyTypeSwitch(pendingTypeId);
        }}>Odrzuć i przełącz</ButtonSecondary>
        <ButtonPrimary size="sm" onClick={() => {
          saveDraft();
          applyTypeSwitch(pendingTypeId);
        }}>Zapisz i przełącz</ButtonPrimary>
      </>}
    >
      <p className="confirm-dialog-message">Masz niezapisane zmiany w aktualnym szablonie.</p>
    </ModalFrame>}
  </div>;
}
