import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarDays, ChevronLeft, MoreHorizontal, Settings, SlidersHorizontal, Copy, Download, FileText, FolderOpen, Printer, RotateCcw, Save, ShieldCheck, Trash2, Sun, Moon, SunMoon, List, Palette } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTabs, AppTextarea, ButtonPrimary, ButtonSecondary, ModalFrame, AppNotice } from '../../design-system';

const DOCUMENT_PANELS = [
  ['templates', 'Szablony dokumentów', 'Umowy, protokoły, raporty i dokumenty wewnętrzne'],
  ['numbering', 'Numeracja dokumentów', 'Formaty numerów dla każdego typu dokumentu'],
  ['company', 'Logo i dane firmy', 'Jedno źródło danych dla wszystkich dokumentów'],
  ['designer', 'Projektant dokumentów', 'Edytor pełnoekranowy A4: układ i elementy']
];
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { addClientTypeRecord, deleteClientTypeRecord, fetchClientTypes, resetClientTypesRecords, updateClientTypeRecord } from '../../services/clientTypesService';
import { addEquipmentDictionaryRecord, deleteEquipmentDictionaryRecord, fetchEquipmentDictionary, resetEquipmentDictionaryRecords, updateEquipmentDictionaryRecord } from '../../services/equipmentDictionariesService';
import { addServiceDictionaryRecord, deleteServiceDictionaryRecord, fetchServiceDictionary, reorderServiceDictionaryRecords, resetServiceDictionaryRecords, SERVICE_DICTIONARY_TYPES, updateServiceDictionaryRecord } from '../../services/serviceDictionariesService';
import { addOrganizerCategory, deleteOrganizerCategory, fetchOrganizerCategories, resetOrganizerCategories, updateOrganizerCategory } from '../../services/organizerService';
import UsersPermissionsPanel from '../../components/UsersPermissionsPanel.jsx';
import { WORK_STATUSES } from '../../services/projectsService';
import { addWorkDictionaryRecord, deleteWorkDictionaryRecord, fetchWorkDictionary, reorderWorkDictionaryRecords, resetWorkDictionaryRecords, toggleWorkDictionaryRecordActive, updateWorkDictionaryRecord, WORK_DICTIONARY_TYPES } from '../../services/workDictionariesService';
import { BACKUP_FULL_ERROR_MESSAGE, BACKUP_INCLUDED_TABLES, createBackupArchive, createCsvExport, downloadBackupSnapshot, listBackupSnapshots, parseBackupText, restoreBackupArchive } from '../../services/backupService';
import { APP_SETTING_KEYS, hydrateAppSettings, persistAppSetting } from '../../services/appSettingsService';
import { getColorThemeLabel } from '../../app/Topbar.jsx';
import { formatBackupTableLabel } from '../../app/navigation.js';
import { NOTIFICATIONS_BACKUP_FAILURE_KEY } from '../../app/storageKeys.js';
import { BUILTIN_UI_THEME_PRESETS, UI_THEME_TOKEN_DEFINITIONS, calculateContrastRatio, getDefaultUiThemePresetIdForMode, getThemePresetPalette, getUiThemeCustomPresets, getUiThemePresetColorMode, isUiThemePresetInCollection, normalizeHexColor, normalizeUiThemeTokens, saveUiThemeCustomPresets } from '../../app/uiTheme.js';
import { buildRentalAgreementDocumentHtml } from '../../documents/documentRender.js';
import { formatDocumentNumber, getDocumentSettings, persistDocumentSettings, saveDocumentSettings } from '../../documents/documentSettings.js';
import { DEFAULT_DOCUMENT_SETTINGS, DEFAULT_DOCUMENT_TEMPLATES, DEFAULT_RENTAL_AGREEMENT_COLUMNS, DEFAULT_RENTAL_AGREEMENT_SECTION_ORDER, DEFAULT_RENTAL_AGREEMENT_TERMS, DEFAULT_SHARED_TEMPLATE_SECTION_ORDER, DOCUMENT_TEMPLATE_TYPES, RENTAL_AGREEMENT_TEMPLATE_KEY, buildRentalEquipmentTableRows, getDefaultDocumentTemplateLibrary, getDocumentEquipmentTableColumns, getDocumentTemplateLibrary, getDocumentTemplateTypeById, normalizeRentalAgreementTemplate, normalizeSharedDocumentTemplate, persistDocumentTemplateLibrary } from '../../documents/documentTemplates.js';
import { DEFAULT_CONFIG_DICTIONARIES, DEFAULT_RENTAL_NUMBERING, RENTAL_NUMBER_FORMATS, formatRentalNumber, getConfigDictionaries, getRentalNumberingSettings, normalizeConfigDictionary, persistRentalNumberingSettings, saveConfigDictionaries, saveRentalNumberingSettings } from '../../documents/numbering.js';
import { CALENDAR_ACTIVE_SOURCES_STORAGE_KEY, CALENDAR_SOURCES, DEFAULT_CALENDAR_SOURCE_COLORS, getCalendarSourceSettings, saveCalendarSourceSettings } from '../calendar/calendarHelpers.js';
import { DEFAULT_CLIENT_TYPES, getClientTypes, saveClientTypes } from '../clients/clientTypes.js';
import { DASHBOARD_ITEMS, getDashboardSettings, resetDashboardSettings, saveDashboardSettings } from '../dashboard/dashboardHelpers.js';
import { DocumentPreviewModal } from '../rentals/RentalDocumentModals.jsx';
import { buildGenericDocumentTemplateHtml, buildRentalFinancialContext, formatAgreementDate, formatDocumentAddressLines, getRentalAgreementTemplate, mapClientToDocumentContext } from '../rentals/rentalAgreement.js';
import { getLocalIsoDate } from '../rentals/rentalHelpers.jsx';
import { getRentalBaseItems } from '../rentals/rentalMoney.js';
import { DictionaryEditor } from './DictionaryEditor.jsx';
import { DocumentDesignerPanel } from './DocumentDesignerPanel.jsx';
import { StyleGuidePanel } from './StyleGuidePanel.jsx';
import { DEFAULT_COMPANY_PROFILE, getCompanyProfile, isEmptyCompanyProfile, persistCompanyProfile, saveCompanyProfile } from './companyProfile.js';
import { CompanySettingsPanel, DictionariesSettingsPanel, DocumentsSettingsPanel, IntegrationsSettingsPanel, InterfaceSettingsPanel, SettingsNavigation, SettingsSearch, SettingsSectionShell, SystemSettingsPanel } from './settingsLayout.jsx';
import { formatCompanyAddress, formatCompanyContact, formatCompanyTaxData } from '../../shared/companyFormatting.js';
import { ConfirmDialog } from '../../shared/dialogs.jsx';
import { downloadTextFile, printHtmlInIframe } from '../../shared/exportTable.js';
import { getStoredJson } from '../../shared/storage.js';
import { demoUser } from '../../shared/users.js';

export function DocumentTemplateRowActions({ type, menuOpen, onToggleMenu, onEdit, onPreview, onDuplicate, onResetDefault }) {
  return <div className="documents-template-row-actions-inner">
    <button type="button" className="compact-table-button documents-template-row-edit" onClick={onEdit}>Edytuj</button>
    <div className="documents-template-row-menu">
      <button
        type="button"
        className="dictionary-icon-button"
        title="Więcej akcji"
        aria-label="Więcej akcji"
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        onClick={onToggleMenu}
      ><MoreHorizontal size={14} /></button>
      {menuOpen && <div className="documents-template-row-menu-panel" role="menu" aria-label={`Akcje szablonu ${type.label}`}>
        <button type="button" role="menuitem" className="documents-template-row-menu-item" title="Podgląd" aria-label="Podgląd" onClick={onPreview}><FileText size={14} /><span>Podgląd</span></button>
        <button type="button" role="menuitem" className="documents-template-row-menu-item" title="Duplikuj" aria-label="Duplikuj" onClick={onDuplicate}><Copy size={14} /><span>Duplikuj</span></button>
        <button type="button" role="menuitem" className="documents-template-row-menu-item danger" title="Przywróć domyślny" aria-label="Przywróć domyślny" onClick={onResetDefault}><RotateCcw size={14} /><span>Przywróć domyślny</span></button>
      </div>}
    </div>
  </div>;
}

export function SettingsV2({ isActive = false, mode = 'settings', dashboardIntent, onConsumeDashboardIntent, colorTheme, onChangeColorTheme, onApplyUiThemePreset, statusColors = {}, onStatusColorChange = () => {}, activeUiTheme, onChangeActiveUiTheme, onPreferenceChange = () => {}, appSettingsReady = true, currentUser = null }) {
  const isDocumentsMode = mode === 'documents';
  const isAdmin = currentUser?.profile?.role === 'admin' && currentUser?.profile?.is_active !== false;
  const themeOptions = [
    { id: 'light', label: 'Jasny', icon: Sun },
    { id: 'soft-dark', label: 'Pośredni', icon: SunMoon },
    { id: 'dark', label: 'Ciemny', icon: Moon }
  ];
  const sections = isDocumentsMode
    ? [{ id: 'documents', label: 'Dokumenty', icon: FileText, description: 'Szablony, numeracja, profil firmy i projektant.' }]
    : [
      { id: 'interface', label: 'Interfejs', icon: SlidersHorizontal, description: 'Motyw, dashboard, tabele, widoki i preferencje pracy.' },
      { id: 'dictionaries', label: 'Słowniki', icon: List, description: 'Statusy, kategorie, priorytety, lokalizacje i stany w modułach.' },
      { id: 'documents', label: 'Dokumenty i szablony', icon: FileText, description: 'Szablony, numeracja, profil firmy i projektant.' },
      { id: 'integrations', label: 'Integracje', icon: CalendarDays, description: 'Kalendarz, powiadomienia, import, eksport i przyszłe połączenia.' },
      { id: 'system', label: 'System', icon: Settings, description: 'Backup, restore, diagnostyka, migracje i przyszła administracja.' },
      { id: 'styleguide', label: 'Wzornik wyglądu', icon: Palette, description: 'Standard wyglądu: czcionki, przyciski, pola, kolory. Wszystkie moduły używają tylko tych elementów.' },
      ...(isAdmin ? [{ id: 'users', label: 'Użytkownicy i uprawnienia', icon: ShieldCheck, description: 'Konta, role, statusy i przyszłe permissions.' }] : [])
    ];
  const [activeSection, setActiveSection] = useState(isDocumentsMode ? 'documents' : 'interface');
  const [activeSubs, setActiveSubs] = useState({});
  const subSectionsMap = {
    company: [],
    dictionaries: [
      { id: 'clients', label: 'Klienci' },
      { id: 'equipment', label: 'Sprzęt' },
      { id: 'service', label: 'Serwis' },
      { id: 'rentals', label: 'Wypożyczenia' },
      { id: 'projects', label: 'Zadania i projekty' }
    ],
    integrations: [],
    system: [],
    users: [],
    documents: [],
    interface: []
  };
  const getActiveSub = (section) => activeSubs[section] || subSectionsMap[section]?.[0]?.id || null;
  const handleSectionChange = (sectionId) => {
    if (isDocumentsMode) {
      setActiveSection('documents');
      return;
    }
    requestDocumentTemplateExitGuard(() => setActiveSection(sectionId), { leavingSection: sectionId !== 'documents' });
  };
  const [activeDocumentPanel, setActiveDocumentPanel] = useState('agreement');
  const [documentsMainSection, setDocumentsMainSection] = useState('templates');
  const [documentsDesignerFullscreen, setDocumentsDesignerFullscreen] = useState(false);
  const [pdfArchiveRows, setPdfArchiveRows] = useState(() => getStoredJson('fixer:pdf-archive', []));
  const [activeAgreementTab, setActiveAgreementTab] = useState('content');
  const [documentTemplateViewMode, setDocumentTemplateViewMode] = useState('list');
  const [activeDocumentTemplateType, setActiveDocumentTemplateType] = useState('rentalAgreement');
  const [activeIntegrationPanel, setActiveIntegrationPanel] = useState('calendar');
  const [activeSystemPanel, setActiveSystemPanel] = useState('backup');
  const [settingsSearch, setSettingsSearch] = useState('');
  const [clientTypes, setClientTypes] = useState([]);
  const [equipmentCategories, setEquipmentCategories] = useState([]);
  const [equipmentStatuses, setEquipmentStatuses] = useState([]);
  const [equipmentLocations, setEquipmentLocations] = useState([]);
  const [serviceStatusesSettings, setServiceStatusesSettings] = useState([]);
  const [servicePrioritiesSettings, setServicePrioritiesSettings] = useState([]);
  const [serviceDeviceCategoriesSettings, setServiceDeviceCategoriesSettings] = useState([]);
  const [serviceIntakeConditionsSettings, setServiceIntakeConditionsSettings] = useState([]);
  const [serviceExternalServicesSettings, setServiceExternalServicesSettings] = useState([]);
  const [serviceProgressTemplatesSettings, setServiceProgressTemplatesSettings] = useState([]);
  const [configDictionaries, setConfigDictionaries] = useState(getConfigDictionaries);
  const [notice, setNotice] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [preferences, setPreferences] = useState(() => getStoredJson('fixer-ui-preferences', {
    rememberWindowSize: true,
    rememberWindowPosition: true,
    rememberColumnLayout: true,
    confirmDelete: true,
    rememberFilters: true,
    defaultRowsPerPage: '10',
    tableVerticalLines: false
  }));
  const [companyProfile, setCompanyProfile] = useState(getCompanyProfile);
  const [companySaveNotice, setCompanySaveNotice] = useState('');
  const [companySaving, setCompanySaving] = useState(false);
  const [companyFormSynced, setCompanyFormSynced] = useState(false);
  const [rentalNumbering, setRentalNumbering] = useState(getRentalNumberingSettings);
  const [documentSettings, setDocumentSettings] = useState(getDocumentSettings);
  const [documentSettingsNotice, setDocumentSettingsNotice] = useState('');
  const [documentSettingsSaving, setDocumentSettingsSaving] = useState(false);
  const templateImportInputRef = useRef(null);
  const termsImportInputRef = useRef(null);
  const documentTemplateImportInputRef = useRef(null);
  const templateHeaderToolsRef = useRef(null);
  const [templateRowMenuTypeId, setTemplateRowMenuTypeId] = useState(null);
  const [templateHeaderToolsOpen, setTemplateHeaderToolsOpen] = useState(false);
  const [backupNotice, setBackupNotice] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreCandidate, setRestoreCandidate] = useState(null);
  const [backupSnapshots, setBackupSnapshots] = useState([]);
  const isBackupAdmin = !isSupabaseConfigured || currentUser?.profile?.role === 'admin';
  const restoreInputRef = useRef(null);
  const [dashboardSettings, setDashboardSettings] = useState(getDashboardSettings);
  const [organizerCategoryItems, setOrganizerCategoryItems] = useState([]);
  const [workPriorityItems, setWorkPriorityItems] = useState([]);
  const [calendarSourceSettings, setCalendarSourceSettings] = useState(getCalendarSourceSettings);
  const [agreementPreviewOpen, setAgreementPreviewOpen] = useState(false);
  const [copiedTemplateVariable, setCopiedTemplateVariable] = useState('');
  const [documentTemplateLibrary, setDocumentTemplateLibrary] = useState(getDocumentTemplateLibrary);
  const [savedDocumentTemplateLibrary, setSavedDocumentTemplateLibrary] = useState(getDocumentTemplateLibrary);
  const documentTemplateLibraryRef = useRef(documentTemplateLibrary);
  const activeDocumentTemplateTypeRef = useRef(activeDocumentTemplateType);
  const documentTemplateLibraryTouchedRef = useRef(false);
  const [pendingTemplateExitAction, setPendingTemplateExitAction] = useState(null);
  const [uiThemeNameInput, setUiThemeNameInput] = useState('');
  const [uiThemeNotice, setUiThemeNotice] = useState('');

  const loadOrganizerSettings = async () => {
    const result = await fetchOrganizerCategories();
    setOrganizerCategoryItems(result.data ?? []);
  };
  const loadWorkPrioritySettings = async () => {
    const result = await fetchWorkDictionary(WORK_DICTIONARY_TYPES.priority);
    setWorkPriorityItems(result.data ?? []);
  };
  useEffect(() => {
    if (!isActive) return;
    loadOrganizerSettings();
    loadWorkPrioritySettings();
  }, [isActive]);

  useEffect(() => {
    documentTemplateLibraryRef.current = documentTemplateLibrary;
  }, [documentTemplateLibrary]);

  useEffect(() => {
    activeDocumentTemplateTypeRef.current = activeDocumentTemplateType;
  }, [activeDocumentTemplateType]);

  useEffect(() => {
    if (!templateRowMenuTypeId && !templateHeaderToolsOpen) return undefined;
    const onPointerDown = (event) => {
      if (templateHeaderToolsRef.current?.contains(event.target)) return;
      if (event.target.closest('.documents-template-row-menu')) return;
      setTemplateRowMenuTypeId(null);
      setTemplateHeaderToolsOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [templateRowMenuTypeId, templateHeaderToolsOpen]);

  const updateCalendarSourceSetting = (sourceId, field, value) => {
    if (field === 'enabledByDefault') localStorage.removeItem(CALENDAR_ACTIVE_SOURCES_STORAGE_KEY);
    setCalendarSourceSettings((current) => saveCalendarSourceSettings({
      ...current,
      [sourceId]: { ...current[sourceId], [field]: value }
    }));
  };

  const resetCalendarSourceSettings = () => {
    const defaults = Object.fromEntries(CALENDAR_SOURCES.map((source) => [source.id, {
      sourceId: source.id,
      label: source.label,
      enabledByDefault: true,
      color: DEFAULT_CALENDAR_SOURCE_COLORS[source.id]
    }]));
    setCalendarSourceSettings(saveCalendarSourceSettings(defaults));
    localStorage.removeItem(CALENDAR_ACTIVE_SOURCES_STORAGE_KEY);
  };

  const resetOrganizerCategoryItems = async () => {
    setConfirmDialog({
      title: 'Przywróć kategorie zadań',
      message: 'Przywrócić domyślną listę kategorii?',
      confirmLabel: 'Przywróć',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: async () => {
        setConfirmDialog(null);
        const { error } = await resetOrganizerCategories();
        if (error) { setNotice(`Nie udało się przywrócić domyślnych kategorii: ${error.message}`); return; }
        await loadOrganizerSettings();
      }
    });
  };

  useEffect(() => {
    if (!appSettingsReady || companyFormSynced) return;
    setCompanyProfile(getCompanyProfile());
    setDocumentSettings(getDocumentSettings());
    setRentalNumbering(getRentalNumberingSettings());
    const hydrated = getDocumentTemplateLibrary();
    if (documentTemplateLibraryTouchedRef.current) {
      setSavedDocumentTemplateLibrary(hydrated);
    } else {
      setDocumentTemplateLibrary(hydrated);
      setSavedDocumentTemplateLibrary(hydrated);
    }
    setCompanyFormSynced(true);
  }, [appSettingsReady, companyFormSynced]);

  useEffect(() => {
    if (!companySaveNotice) return undefined;

    const timer = window.setTimeout(() => {
      setCompanySaveNotice('');
    }, 4000);

    return () => window.clearTimeout(timer);
  }, [companySaveNotice]);

  useEffect(() => {
    if (!documentSettingsNotice) return undefined;

    const timer = window.setTimeout(() => {
      setDocumentSettingsNotice('');
    }, 4000);

    return () => window.clearTimeout(timer);
  }, [documentSettingsNotice]);

  const updatePreference = (key, value) => {
    setPreferences((current) => {
      const next = { ...current, [key]: value };
      localStorage.setItem('fixer-ui-preferences', JSON.stringify(next));
      onPreferenceChange(key, value, next);
      return next;
    });
  };

  const saveDashboardPreferenceState = (next) => {
    setDashboardSettings(saveDashboardSettings(next));
  };

  const toggleDashboardItem = (id) => {
    const currentVisible = dashboardSettings.visible[id] !== false;
    saveDashboardPreferenceState({ ...dashboardSettings, visible: { ...dashboardSettings.visible, [id]: !currentVisible } });
  };


  const resetDashboardPreferences = () => {
    setConfirmDialog({
      title: 'Przywróć układ Dashboardu',
      message: 'Przywrócić domyślny układ Dashboardu? Zapisane preferencje widoczności zostaną zastąpione ustawieniami domyślnymi.',
      confirmLabel: 'Przywróć',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: () => {
        setConfirmDialog(null);
        setDashboardSettings(resetDashboardSettings());
      }
    });
  };

  const uiThemeCustomPresets = useMemo(() => getUiThemeCustomPresets(), [activeUiTheme]);
  const uiThemePresets = useMemo(() => [...BUILTIN_UI_THEME_PRESETS, ...uiThemeCustomPresets], [uiThemeCustomPresets]);
  const uiThemeLightPresets = useMemo(() => BUILTIN_UI_THEME_PRESETS.filter((item) => item.group === 'light'), []);
  const uiThemeSoftDarkPresets = useMemo(() => BUILTIN_UI_THEME_PRESETS.filter((item) => item.group === 'soft-dark'), []);
  const uiThemeDarkPresets = useMemo(() => BUILTIN_UI_THEME_PRESETS.filter((item) => item.group === 'dark'), []);
  const uiThemeBuiltinPresetsForCollection = useMemo(
    () => colorTheme === 'light' ? uiThemeLightPresets : colorTheme === 'soft-dark' ? uiThemeSoftDarkPresets : uiThemeDarkPresets,
    [colorTheme, uiThemeLightPresets, uiThemeSoftDarkPresets, uiThemeDarkPresets]
  );
  const uiThemeCustomPresetsForCollection = useMemo(
    () => uiThemeCustomPresets.filter((preset) => isUiThemePresetInCollection(preset, colorTheme, activeUiTheme?.presetId)),
    [uiThemeCustomPresets, colorTheme, activeUiTheme?.presetId]
  );
  const selectedUiThemePreset = useMemo(
    () => uiThemePresets.find((item) => item.id === activeUiTheme?.presetId) ?? null,
    [uiThemePresets, activeUiTheme]
  );
  const uiThemeLooksCustom = useMemo(() => {
    if (!selectedUiThemePreset) return true;
    const current = normalizeUiThemeTokens(activeUiTheme?.tokens ?? {});
    const preset = normalizeUiThemeTokens(selectedUiThemePreset.tokens ?? {});
    return UI_THEME_TOKEN_DEFINITIONS.some((token) => current[token.key] !== preset[token.key]);
  }, [selectedUiThemePreset, activeUiTheme]);
  const activeThemePreviewPreset = useMemo(() => {
    if (uiThemeLooksCustom) {
      return {
        id: 'custom-live',
        name: 'Własny',
        description: 'Aktualne kolory odbiegają od zapisanych presetów.',
        builtIn: false,
        group: 'custom',
        tokens: normalizeUiThemeTokens(activeUiTheme?.tokens ?? {})
      };
    }
    return selectedUiThemePreset ?? {
      id: 'custom-live',
      name: 'Własny',
      description: 'Aktualny zestaw niestandardowy.',
      builtIn: false,
      group: 'custom',
      tokens: normalizeUiThemeTokens(activeUiTheme?.tokens ?? {})
    };
  }, [uiThemeLooksCustom, selectedUiThemePreset, activeUiTheme]);
  const activeThemePreviewPalette = useMemo(() => getThemePresetPalette(activeThemePreviewPreset), [activeThemePreviewPreset]);

  const uiThemeContrastWarnings = useMemo(() => {
    const tokens = normalizeUiThemeTokens(activeUiTheme?.tokens ?? {});
    const appContrast = calculateContrastRatio(tokens.appBg, tokens.textMain);
    const panelContrast = calculateContrastRatio(tokens.panelBg, tokens.textMain);
    const warningContrast = calculateContrastRatio(tokens.panelBg, tokens.textMuted);
    const warnings = [];
    if (appContrast < 4.5) warnings.push(`Niski kontrast tekstu głównego do tła aplikacji (${appContrast.toFixed(2)}:1).`);
    if (panelContrast < 4.5) warnings.push(`Niski kontrast tekstu głównego do paneli (${panelContrast.toFixed(2)}:1).`);
    if (warningContrast < 3) warnings.push(`Słaby kontrast tekstu drugorzędnego (${warningContrast.toFixed(2)}:1).`);
    return warnings;
  }, [activeUiTheme]);

  const applyUiThemePreset = (presetId) => {
    if (onApplyUiThemePreset) {
      onApplyUiThemePreset(presetId);
    } else {
      const preset = uiThemePresets.find((item) => item.id === presetId);
      if (!preset) return;
      const presetMode = getUiThemePresetColorMode(preset);
      if (presetMode) onChangeColorTheme(presetMode);
      onChangeActiveUiTheme({ presetId: preset.id, tokens: normalizeUiThemeTokens(preset.tokens) });
    }
    setUiThemeNotice('');
  };

  const applyUiThemeCollectionMode = (mode) => {
    if (mode === colorTheme) return;
    onChangeColorTheme(mode);
  };

  const updateUiThemeToken = (tokenKey, value) => {
    const nextValue = normalizeHexColor(value, activeUiTheme?.tokens?.[tokenKey] ?? '#000000');
    onChangeActiveUiTheme({
      presetId: activeUiTheme?.presetId ?? 'custom-live',
      tokens: {
        ...normalizeUiThemeTokens(activeUiTheme?.tokens ?? {}),
        [tokenKey]: nextValue
      }
    });
  };

  const saveCustomUiThemePreset = () => {
    const name = String(uiThemeNameInput ?? '').trim();
    if (!name) {
      setUiThemeNotice('Podaj nazwę presetu, aby zapisać własny motyw.');
      return;
    }
    const existing = uiThemeCustomPresets.find((item) => item.name.toLowerCase() === name.toLowerCase());
    const nextPreset = {
      id: existing?.id ?? `custom-${Date.now()}`,
      name,
      builtIn: false,
      group: colorTheme,
      tokens: normalizeUiThemeTokens(activeUiTheme?.tokens ?? {})
    };
    const nextCustom = existing
      ? uiThemeCustomPresets.map((item) => item.id === existing.id ? nextPreset : item)
      : [...uiThemeCustomPresets, nextPreset];
    saveUiThemeCustomPresets(nextCustom);
    onChangeActiveUiTheme({ presetId: nextPreset.id, tokens: nextPreset.tokens });
    setUiThemeNameInput('');
    setUiThemeNotice(existing ? 'Zaktualizowano istniejący preset.' : 'Zapisano nowy preset.');
  };

  const deleteCustomUiThemePreset = (presetId) => {
    const target = uiThemeCustomPresets.find((item) => item.id === presetId);
    if (!target) return;
    setConfirmDialog({
      title: 'Usuń preset motywu',
      message: `Usunąć preset „${target.name}”?`,
      confirmLabel: 'Usuń',
      cancelLabel: 'Anuluj',
      variant: 'danger',
      onConfirm: () => {
        setConfirmDialog(null);
        const nextCustom = uiThemeCustomPresets.filter((item) => item.id !== presetId);
        saveUiThemeCustomPresets(nextCustom);
        if (activeUiTheme?.presetId === presetId) applyUiThemePreset(getDefaultUiThemePresetIdForMode(colorTheme));
        setUiThemeNotice('Preset został usunięty.');
      }
    });
  };

  const resetUiThemeToDefaults = () => {
    setConfirmDialog({
      title: 'Przywróć domyślne kolory',
      message: 'Przywrócić domyślny preset kolorów interfejsu?',
      confirmLabel: 'Przywróć',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: () => {
        setConfirmDialog(null);
        applyUiThemePreset(getDefaultUiThemePresetIdForMode(colorTheme));
        setUiThemeNotice('Przywrócono domyślne kolory.');
      }
    });
  };

  const updateCompanyProfile = (key, value) => {
    setCompanyProfile((current) => ({ ...current, [key]: value }));
    setCompanySaveNotice('');
  };

  const saveCompanySettings = async () => {
    if (!appSettingsReady) {
      setCompanySaveNotice('Trwa ładowanie danych firmy z bazy. Spróbuj ponownie za chwilę.');
      return;
    }
    if (isEmptyCompanyProfile(companyProfile)) {
      setCompanySaveNotice('Uzupełnij dane firmy przed zapisem.');
      return;
    }
    setCompanySaving(true);
    setCompanySaveNotice('');
    try {
      const saved = await persistCompanyProfile(companyProfile);
      setCompanyProfile(saved);
      setCompanySaveNotice('Dane firmy zapisane. Będą dostępne na wszystkich urządzeniach.');
    } catch (error) {
      console.error('Company profile save failed', error);
      setCompanySaveNotice(error?.message === 'EMPTY_COMPANY_PROFILE'
        ? 'Uzupełnij dane firmy przed zapisem.'
        : 'Nie udało się zapisać danych firmy w bazie.');
    } finally {
      setCompanySaving(false);
    }
  };

  const addPdfArchiveRow = ({ type, number, relation }) => {
    setPdfArchiveRows((current) => {
      const next = [{
        id: `pdf-${Date.now()}-${Math.round(Math.random() * 1000)}`,
        type: String(type || 'Dokument'),
        number: String(number || '—'),
        createdAt: new Date().toISOString(),
        relation: String(relation || 'Ręcznie'),
        createdBy: currentUser?.name || demoUser.name
      }, ...current].slice(0, 500);
      localStorage.setItem('fixer:pdf-archive', JSON.stringify(next));
      return next;
    });
  };

  const deletePdfArchiveRow = (rowId) => {
    setPdfArchiveRows((current) => {
      const next = current.filter((row) => row.id !== rowId);
      localStorage.setItem('fixer:pdf-archive', JSON.stringify(next));
      return next;
    });
  };

  const updateRentalNumbering = (key, value) => {
    setRentalNumbering((current) => ({ ...current, [key]: value }));
  };

  const updateDocumentTemplate = (key, value) => {
    setDocumentSettings((current) => ({ ...current, templates: { ...current.templates, [key]: value } }));
    setDocumentSettingsNotice('');
  };

  const updateDocumentNumbering = (key, field, value) => {
    setDocumentSettings((current) => ({
      ...current,
      numbering: {
        ...current.numbering,
        [key]: {
          ...current.numbering[key],
          [field]: field === 'padding' ? Math.max(1, Number(value) || 1) : value
        }
      }
    }));
    setDocumentSettingsNotice('');
  };

  const updateRentalAgreementTemplate = (updater) => {
    setDocumentSettings((current) => {
      const currentTemplate = getRentalAgreementTemplate(current);
      const nextTemplate = normalizeRentalAgreementTemplate(typeof updater === 'function' ? updater(currentTemplate) : updater);
      return {
        ...current,
        documentTemplates: {
          ...current.documentTemplates,
          [RENTAL_AGREEMENT_TEMPLATE_KEY]: nextTemplate
        }
      };
    });
    setDocumentSettingsNotice('');
  };

  const toggleRentalAgreementColumn = (key) => {
    updateRentalAgreementTemplate((template) => ({
      ...template,
      columns: template.columns.map((column) => column.key === key ? { ...column, enabled: !column.enabled } : column)
    }));
  };

  const moveRentalAgreementColumn = (key, direction) => {
    updateRentalAgreementTemplate((template) => {
      const columns = [...template.columns];
      const index = columns.findIndex((column) => column.key === key);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= columns.length) return template;
      const [item] = columns.splice(index, 1);
      columns.splice(nextIndex, 0, item);
      return { ...template, columns };
    });
  };

  const resetRentalAgreementColumns = () => {
    updateRentalAgreementTemplate((template) => ({ ...template, columns: DEFAULT_RENTAL_AGREEMENT_COLUMNS }));
    setDocumentSettingsNotice('Przywrócono domyślne kolumny umowy.');
  };

  const updateRentalAgreementTerm = (index, value) => {
    updateRentalAgreementTemplate((template) => ({
      ...template,
      terms: template.terms.map((term, termIndex) => termIndex === index ? value : term)
    }));
  };

  const addRentalAgreementTerm = () => {
    updateRentalAgreementTemplate((template) => ({ ...template, terms: [...template.terms, 'Nowy punkt umowy.'] }));
  };

  const removeRentalAgreementTerm = (index) => {
    updateRentalAgreementTemplate((template) => ({ ...template, terms: template.terms.filter((_, termIndex) => termIndex !== index) }));
  };

  const moveRentalAgreementTerm = (index, direction) => {
    updateRentalAgreementTemplate((template) => {
      const terms = [...template.terms];
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= terms.length) return template;
      const [item] = terms.splice(index, 1);
      terms.splice(nextIndex, 0, item);
      return { ...template, terms };
    });
  };

  const updateAgreementTemplateField = (field, value) => {
    updateRentalAgreementTemplate((template) => ({ ...template, [field]: value }));
  };

  const toggleAgreementSection = (sectionId) => {
    updateRentalAgreementTemplate((template) => ({
      ...template,
      sectionVisibility: {
        ...template.sectionVisibility,
        [sectionId]: template.sectionVisibility?.[sectionId] === false
      }
    }));
  };

  const moveAgreementSection = (sectionId, direction) => {
    updateRentalAgreementTemplate((template) => {
      const order = [...(template.sectionOrder ?? DEFAULT_RENTAL_AGREEMENT_SECTION_ORDER)];
      const index = order.indexOf(sectionId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= order.length) return template;
      const [item] = order.splice(index, 1);
      order.splice(nextIndex, 0, item);
      return { ...template, sectionOrder: order };
    });
  };

  const resetAgreementTemplateToDefaults = () => {
    updateRentalAgreementTemplate(DEFAULT_DOCUMENT_TEMPLATES[RENTAL_AGREEMENT_TEMPLATE_KEY]);
    setDocumentSettingsNotice('Przywrócono domyślny szablon umowy.');
  };

  const copyAgreementVariable = async (token) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopiedTemplateVariable(token);
      window.setTimeout(() => setCopiedTemplateVariable(''), 1800);
    } catch {
      setDocumentSettingsNotice('Nie udało się skopiować zmiennej do schowka.');
    }
  };

  const resetRentalAgreementTerms = () => {
    updateRentalAgreementTemplate((template) => ({ ...template, terms: DEFAULT_RENTAL_AGREEMENT_TERMS }));
    setDocumentSettingsNotice('Przywrócono domyślne warunki umowy.');
  };

  const exportRentalAgreementTemplate = () => {
    const template = getRentalAgreementTemplate(documentSettings);
    downloadTextFile(`fixer-szablon-umowy-wypozyczenia-${getLocalIsoDate()}.json`, JSON.stringify({ type: RENTAL_AGREEMENT_TEMPLATE_KEY, version: 1, template }, null, 2), 'application/json;charset=utf-8');
    setDocumentSettingsNotice('Wyeksportowano konfigurację szablonu umowy.');
  };

  const exportRentalAgreementTerms = () => {
    const template = getRentalAgreementTemplate(documentSettings);
    downloadTextFile(`fixer-warunki-umowy-wypozyczenia-${getLocalIsoDate()}.json`, JSON.stringify({ type: 'rentalAgreementTerms', version: 1, terms: template.terms }, null, 2), 'application/json;charset=utf-8');
    setDocumentSettingsNotice('Wyeksportowano warunki umowy.');
  };

  const importRentalAgreementTerms = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setConfirmDialog({
      title: 'Import warunków umowy',
      message: 'Zaimportować warunki umowy? Obecna lista warunków w formularzu zostanie zastąpiona zawartością pliku.',
      confirmLabel: 'Importuj',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: () => {
        setConfirmDialog(null);
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const payload = JSON.parse(String(reader.result ?? ''));
            const terms = Array.isArray(payload.terms) ? payload.terms : Array.isArray(payload) ? payload : [];
            if (!terms.length) throw new Error('Brak punktów umowy.');
            updateRentalAgreementTemplate((template) => ({ ...template, terms }));
            setDocumentSettingsNotice('Zaimportowano warunki umowy. Zapisz ustawienia, aby utrwalić zmianę.');
          } catch (error) {
            console.error('Rental agreement terms import failed', error);
            setDocumentSettingsNotice('Nie udało się zaimportować warunków umowy.');
          }
        };
        reader.readAsText(file);
      }
    });
  };

  const importRentalAgreementTemplate = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setConfirmDialog({
      title: 'Import szablonu umowy',
      message: 'Zaimportować szablon umowy? Obecna konfiguracja szablonu w formularzu zostanie zastąpiona zawartością pliku.',
      confirmLabel: 'Importuj',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: () => {
        setConfirmDialog(null);
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const payload = JSON.parse(String(reader.result ?? ''));
            const template = payload.template ?? payload;
            updateRentalAgreementTemplate(template);
            setDocumentSettingsNotice('Zaimportowano konfigurację szablonu. Zapisz ustawienia, aby utrwalić zmianę.');
          } catch (error) {
            console.error('Rental agreement template import failed', error);
            setDocumentSettingsNotice('Nie udało się zaimportować konfiguracji szablonu.');
          }
        };
        reader.readAsText(file);
      }
    });
  };

  const saveDocumentSettingsState = async () => {
    if (!appSettingsReady) {
      setDocumentSettingsNotice('Trwa ładowanie ustawień dokumentów. Spróbuj ponownie za chwilę.');
      return;
    }
    const numberingRowsToValidate = [
      { label: 'Wypożyczenia', value: rentalNumbering },
      ...Object.entries(documentSettings.numbering ?? {}).map(([key, value]) => ({ label: key, value }))
    ];
    const invalidNumbering = numberingRowsToValidate.find((row) => !String(row.value?.prefix ?? '').trim() || !String(row.value?.format ?? '').trim());
    if (invalidNumbering) {
      setDocumentSettingsNotice('Uzupełnij prefiks i format numeracji przed zapisem dokumentów.');
      setActiveDocumentPanel('numbering');
      return;
    }
    setDocumentSettingsSaving(true);
    setDocumentSettingsNotice('');
    try {
      const savedDocumentSettings = await persistDocumentSettings(documentSettings);
      const savedRentalSettings = await persistRentalNumberingSettings(rentalNumbering);
      if (!isEmptyCompanyProfile(companyProfile)) {
        await persistCompanyProfile(companyProfile);
      }
      setDocumentSettings(savedDocumentSettings);
      setRentalNumbering(savedRentalSettings);
      setDocumentSettingsNotice('Ustawienia dokumentów zapisane.');
    } catch (error) {
      console.error('Document settings save failed', error);
      setDocumentSettingsNotice('Nie udało się zapisać ustawień dokumentów w bazie.');
    } finally {
      setDocumentSettingsSaving(false);
    }
  };

  const resetDocumentNumberingState = () => {
    setConfirmDialog({
      title: 'Przywróć numerację dokumentów',
      message: 'Przywrócić domyślną numerację dokumentów?',
      confirmLabel: 'Przywróć',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: () => {
        setConfirmDialog(null);
        const savedDocumentSettings = saveDocumentSettings({ ...documentSettings, numbering: DEFAULT_DOCUMENT_SETTINGS.numbering });
        const savedRentalSettings = saveRentalNumberingSettings(DEFAULT_RENTAL_NUMBERING);
        setDocumentSettings(savedDocumentSettings);
        setRentalNumbering(savedRentalSettings);
        setDocumentSettingsNotice('Przywrócono domyślną numerację dokumentów.');
      }
    });
  };

  const createBackupFile = async ({ silent = false } = {}) => {
    if (!silent) {
      setBackupBusy(true);
      setBackupNotice('');
    }
    try {
      const { backup, fileName, warnings } = await createBackupArchive();
      downloadTextFile(fileName, JSON.stringify(backup, null, 2), 'application/json;charset=utf-8');
      localStorage.removeItem(NOTIFICATIONS_BACKUP_FAILURE_KEY);
      if (!silent) setBackupNotice(warnings.length ? `Backup utworzony z ostrzeżeniami: ${warnings.length}.` : 'Backup został utworzony.');
      return true;
    } catch (error) {
      console.error('Backup failed', error);
      localStorage.setItem(NOTIFICATIONS_BACKUP_FAILURE_KEY, JSON.stringify({ at: new Date().toISOString(), message: error?.message || 'Nie udało się utworzyć backupu.' }));
      if (!silent) setBackupNotice(error?.message === BACKUP_FULL_ERROR_MESSAGE ? BACKUP_FULL_ERROR_MESSAGE : 'Nie udało się utworzyć pełnej kopii bezpieczeństwa. Backup nie został zapisany.');
      return false;
    } finally {
      if (!silent) setBackupBusy(false);
    }
  };

  const loadBackupSnapshots = async () => {
    if (!isSupabaseConfigured || !isBackupAdmin) return;
    const { data, error } = await listBackupSnapshots();
    if (error) {
      console.warn('Failed to load backup snapshots', error);
      return;
    }
    setBackupSnapshots(data);
  };

  useEffect(() => {
    if (activeSection === 'system' && activeSystemPanel === 'restore') loadBackupSnapshots();
  }, [activeSection, activeSystemPanel, isBackupAdmin]);

  const downloadSnapshotFile = async (snapshotId) => {
    setBackupBusy(true);
    setBackupNotice('');
    try {
      const { backup, fileName } = await downloadBackupSnapshot(snapshotId);
      downloadTextFile(fileName, JSON.stringify(backup, null, 2), 'application/json;charset=utf-8');
    } catch (error) {
      setBackupNotice(error.message || 'Nie udało się pobrać kopii automatycznej.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result ?? '');
        const backup = parseBackupText(text);
        setRestoreCandidate({ fileName: file.name, backup });
        setBackupNotice('');
      } catch (error) {
        console.error('Backup validation failed', error);
        setBackupNotice(error.message || 'Nieprawidłowy plik backupu.');
      }
    };
    reader.onerror = () => setBackupNotice('Nie udało się odczytać pliku backupu.');
    reader.readAsText(file);
  };

  const restoreBackupFromCandidate = async (makeCurrentBackup) => {
    if (!restoreCandidate?.backup) return;
    setBackupBusy(true);
    setBackupNotice('');
    try {
      if (makeCurrentBackup) await createBackupFile({ silent: true });
      const { warnings, restoredAppSettings } = await restoreBackupArchive(restoreCandidate.backup);
      if (isSupabaseConfigured && restoredAppSettings) {
        // Kopia w nowym formacie przywraca ustawienia i wzory umów w bazie: wczytaj je stamtąd.
        await hydrateAppSettings({ force: true }).catch((error) => {
          console.warn('Failed to reload restored app settings', error);
        });
      }
      setCompanyProfile(getCompanyProfile());
      setDocumentSettings(getDocumentSettings());
      setRentalNumbering(getRentalNumberingSettings());
      setConfigDictionaries(getConfigDictionaries());
      setDashboardSettings(getDashboardSettings());
      if (isSupabaseConfigured && !restoredAppSettings) {
        // Starsze kopie (wersja 1.0.0) trzymały ustawienia firmy tylko w pliku.
        await Promise.all([
          persistAppSetting(APP_SETTING_KEYS.companyProfile, getCompanyProfile()),
          persistAppSetting(APP_SETTING_KEYS.documentSettings, getDocumentSettings()),
          persistAppSetting(APP_SETTING_KEYS.rentalNumbering, getRentalNumberingSettings())
        ].map((promise) => promise.catch((error) => {
          console.warn('Failed to sync restored app settings to Supabase', error);
        })));
      }
      loadBackupSnapshots();
      setRestoreCandidate(null);
      setBackupNotice(warnings.length ? `Backup przywrócony z ostrzeżeniami: ${warnings.length}.` : 'Backup został przywrócony.');
    } catch (error) {
      console.error('Backup restore failed', error);
      setBackupNotice(error.message || 'Nie udało się przywrócić backupu.');
    } finally {
      setBackupBusy(false);
    }
  };

  const exportBackupCsv = async (moduleKey) => {
    setBackupBusy(true);
    setBackupNotice('');
    try {
      const { fileName, content } = await createCsvExport(moduleKey);
      downloadTextFile(fileName, content);
      setBackupNotice('Eksport CSV został utworzony.');
    } catch (error) {
      console.error('CSV export failed', error);
      setBackupNotice('Nie udało się utworzyć eksportu CSV.');
    } finally {
      setBackupBusy(false);
    }
  };

  const saveConfigDictionaryState = (next) => {
    const saved = saveConfigDictionaries(next);
    setConfigDictionaries(saved);
  };

  const resetConfigDictionary = (key) => {
    setConfirmDialog({
      title: 'Przywróć listę',
      message: 'Przywrócić domyślną listę?',
      confirmLabel: 'Przywróć',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: () => {
        setConfirmDialog(null);
        saveConfigDictionaryState({ ...configDictionaries, [key]: DEFAULT_CONFIG_DICTIONARIES[key].map((name) => ({ name, active: true })) });
      }
    });
  };

  const resetCompanySettings = () => {
    setConfirmDialog({
      title: 'Wyczyść dane firmy',
      message: 'Przywrócić puste dane firmy?',
      confirmLabel: 'Wyczyść',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: async () => {
        setConfirmDialog(null);
        const saved = saveCompanyProfile(DEFAULT_COMPANY_PROFILE);
        setCompanyProfile(saved);
        try {
          await persistAppSetting(APP_SETTING_KEYS.companyProfile, saved);
          setCompanySaveNotice('Dane firmy zostały wyczyszczone.');
        } catch (error) {
          console.error('Company profile reset save failed', error);
          setCompanySaveNotice('Dane firmy wyczyszczono lokalnie, ale zapis w bazie nie powiódł się.');
        }
      }
    });
  };

  const handleCompanyLogoUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('Wybierz plik graficzny logo, np. PNG, JPG albo SVG.');
      event.target.value = '';
      return;
    }
    if (file.size > 1500 * 1024) {
      alert('Logo jest za duże. Wybierz plik do 1,5 MB.');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => updateCompanyProfile('logoDataUrl', String(reader.result || ''));
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const removeCompanyLogo = () => updateCompanyProfile('logoDataUrl', '');

  const loadTypes = async () => {
    const { data, error, local } = await fetchClientTypes();
    if (error) {
      setNotice('Nie udało się pobrać rodzajów klientów. Program używa lokalnej listy zapasowej.');
      console.error('Client types load error:', error.message);
      setClientTypes(getClientTypes().map((name, index) => ({ id: name, name, sort_order: index })));
      return;
    }
    setClientTypes(data);
    saveClientTypes(data.map((item) => item.name));
    setNotice('');
  };

  useEffect(() => {
    if (isActive) loadTypes();
  }, [isActive]);

  const loadEquipmentSettings = async () => {
    const [categoriesResult, statusesResult, locationsResult] = await Promise.all([
      fetchEquipmentDictionary('category'),
      fetchEquipmentDictionary('status'),
      fetchEquipmentDictionary('location')
    ]);
    setEquipmentCategories(categoriesResult.data);
    setEquipmentStatuses(statusesResult.data);
    setEquipmentLocations(locationsResult.data);
    if (categoriesResult.error || statusesResult.error || locationsResult.error) {
      setNotice('Nie udało się pobrać ustawień sprzętu z bazy. Program używa lokalnej listy zapasowej.');
    }
  };

  useEffect(() => {
    if (isActive) loadEquipmentSettings();
  }, [isActive]);

  useEffect(() => {
    if (isDocumentsMode) return;
    if (dashboardIntent?.type !== 'settings') return;
    const sectionMap = {
      company: { section: 'company' },
      documents: { section: 'documents', documentPanel: 'agreement' },
      documentTemplates: { section: 'documents', documentPanel: 'agreement' },
      templates: { section: 'documents', documentPanel: 'agreement' },
      numbering: { section: 'documents', documentPanel: 'numbering' },
      documentNumbering: { section: 'documents', documentPanel: 'numbering' },
      documentCompany: { section: 'documents', documentPanel: 'company' },
      designer: { section: 'documents', documentPanel: 'designer' },
      documentDesigner: { section: 'documents', documentPanel: 'designer' },
      archive: { section: 'documents', documentPanel: 'agreement' },
      pdfArchive: { section: 'documents', documentPanel: 'agreement' },
      interface: { section: 'interface' },
      clients: { section: 'dictionaries', sub: 'clients' },
      equipment: { section: 'dictionaries', sub: 'equipment' },
      service: { section: 'dictionaries', sub: 'service' },
      rentals: { section: 'dictionaries', sub: 'rentals' },
      projects: { section: 'dictionaries', sub: 'projects' },
      organizer: { section: 'dictionaries', sub: 'projects' },
      calendar: { section: 'integrations', integrationPanel: 'calendar' },
      integrations: { section: 'integrations', integrationPanel: 'calendar' },
      backups: { section: 'system', systemPanel: 'backup' },
      backup: { section: 'system', systemPanel: 'backup' },
      restore: { section: 'system', systemPanel: 'restore' },
      system: { section: 'system', systemPanel: 'backup' }
    };
    const target = sectionMap[dashboardIntent.section] ?? sectionMap[dashboardIntent.settingsSection];
    if (target?.section) {
      setActiveSection(target.section);
      if (target.sub) setActiveSubs((current) => ({ ...current, [target.section]: target.sub }));
      if (target.documentPanel) setActiveDocumentPanel(target.documentPanel);
      if (target.integrationPanel) setActiveIntegrationPanel(target.integrationPanel);
      if (target.systemPanel) setActiveSystemPanel(target.systemPanel);
    }
    onConsumeDashboardIntent?.();
  }, [dashboardIntent, onConsumeDashboardIntent]);

  const resetEquipmentDictionary = async (type) => {
    setConfirmDialog({
      title: 'Przywróć listę',
      message: 'Przywrócić domyślną listę?',
      confirmLabel: 'Przywróć',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: async () => {
        setConfirmDialog(null);
        const { error } = await resetEquipmentDictionaryRecords(type);
        if (error) { setNotice('Nie udało się zapisać ustawienia. Program zachowa lokalną listę zapasową.'); return; }
        await loadEquipmentSettings();
      }
    });
  };

  const serviceDictionaryList = (type) => {
    if (type === SERVICE_DICTIONARY_TYPES.priority) return servicePrioritiesSettings;
    if (type === SERVICE_DICTIONARY_TYPES.customerDeviceCategory) return serviceDeviceCategoriesSettings;
    if (type === SERVICE_DICTIONARY_TYPES.intakeCondition) return serviceIntakeConditionsSettings;
    if (type === SERVICE_DICTIONARY_TYPES.externalService) return serviceExternalServicesSettings;
    if (type === SERVICE_DICTIONARY_TYPES.progressTemplate) return serviceProgressTemplatesSettings;
    return serviceStatusesSettings;
  };

  const setServiceDictionaryList = (type, rows) => {
    if (type === SERVICE_DICTIONARY_TYPES.priority) setServicePrioritiesSettings(rows);
    else if (type === SERVICE_DICTIONARY_TYPES.customerDeviceCategory) setServiceDeviceCategoriesSettings(rows);
    else if (type === SERVICE_DICTIONARY_TYPES.intakeCondition) setServiceIntakeConditionsSettings(rows);
    else if (type === SERVICE_DICTIONARY_TYPES.externalService) setServiceExternalServicesSettings(rows);
    else if (type === SERVICE_DICTIONARY_TYPES.progressTemplate) setServiceProgressTemplatesSettings(rows);
    else setServiceStatusesSettings(rows);
  };

  const loadServiceSettings = async () => {
    const [statusesResult, prioritiesResult, categoriesResult, conditionsResult, externalServicesResult, progressTemplatesResult] = await Promise.all([
      fetchServiceDictionary(SERVICE_DICTIONARY_TYPES.status),
      fetchServiceDictionary(SERVICE_DICTIONARY_TYPES.priority),
      fetchServiceDictionary(SERVICE_DICTIONARY_TYPES.customerDeviceCategory),
      fetchServiceDictionary(SERVICE_DICTIONARY_TYPES.intakeCondition),
      fetchServiceDictionary(SERVICE_DICTIONARY_TYPES.externalService),
      fetchServiceDictionary(SERVICE_DICTIONARY_TYPES.progressTemplate)
    ]);
    setServiceStatusesSettings(statusesResult.data ?? []);
    setServicePrioritiesSettings(prioritiesResult.data ?? []);
    setServiceDeviceCategoriesSettings(categoriesResult.data ?? []);
    setServiceIntakeConditionsSettings(conditionsResult.data ?? []);
    setServiceExternalServicesSettings(externalServicesResult.data ?? []);
    setServiceProgressTemplatesSettings(progressTemplatesResult.data ?? []);
    if (statusesResult.error || prioritiesResult.error || categoriesResult.error || conditionsResult.error || externalServicesResult.error || progressTemplatesResult.error) {
      setNotice('Nie udało się pobrać ustawień Serwisu z Supabase. Uruchom migracje słowników Serwisu.');
    } else if (statusesResult.local || prioritiesResult.local || categoriesResult.local || conditionsResult.local || externalServicesResult.local || progressTemplatesResult.local) {
      setNotice('');
    }
  };

  useEffect(() => {
    if (isActive) loadServiceSettings();
  }, [isActive]);

  const resetServiceDictionary = async (type) => {
    setConfirmDialog({
      title: 'Przywróć listę',
      message: 'Przywrócić domyślną listę?',
      confirmLabel: 'Przywróć',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: async () => {
        setConfirmDialog(null);
        const { error } = await resetServiceDictionaryRecords(type);
        if (error) { setNotice(`Nie udało się przywrócić domyślnych ustawień Serwisu w Supabase: ${error.message}`); return; }
        await loadServiceSettings();
      }
    });
  };

  const renderEquipmentDictionaryEditor = (type, title, description, items, addLabel) => <DictionaryEditor
    title={title}
    description={description}
    items={items}
    addLabel={addLabel}
    supportsColor={type === 'status'}
    statusColors={statusColors}
    onColorChange={onStatusColorChange}
    onAdd={async (name) => {
      const { error } = await addEquipmentDictionaryRecord(type, name, items.length + 1);
      if (error) throw new Error('Nie udało się zapisać ustawienia. Program zachowa lokalną listę zapasową.');
      await loadEquipmentSettings();
    }}
    onEdit={async (item, name) => {
      const { error } = await updateEquipmentDictionaryRecord(item.id, type, name);
      if (error) throw new Error('Nie udało się zapisać ustawienia. Program zachowa lokalną listę zapasową.');
      await loadEquipmentSettings();
    }}
    onDelete={async (item) => {
      if (items.length <= 1) throw new Error('Musi zostać przynajmniej jedna pozycja.');
      setConfirmDialog({
        title: 'Usuń pozycję',
        message: `Usunąć pozycję: ${item.name}? Jeśli była używana w starych rekordach, lepiej zostawić ją na liście.`,
        confirmLabel: 'Usuń',
        cancelLabel: 'Anuluj',
        variant: 'danger',
        onConfirm: async () => {
          setConfirmDialog(null);
          const { error } = await deleteEquipmentDictionaryRecord(item.id, type);
          if (error) { setNotice('Nie udało się zapisać ustawienia. Program zachowa lokalną listę zapasową.'); return; }
          await loadEquipmentSettings();
        }
      });
    }}
    onReset={() => resetEquipmentDictionary(type)}
  />;

  const renderServiceDictionaryEditor = (type, title, description, addLabel) => {
    const items = serviceDictionaryList(type);
    return <DictionaryEditor
      title={title}
      description={description}
      items={items}
      addLabel={addLabel}
      supportsColor={type === SERVICE_DICTIONARY_TYPES.status}
      statusColors={statusColors}
      onColorChange={onStatusColorChange}
      onAdd={async (name) => {
        const { error } = await addServiceDictionaryRecord(type, name, items.length + 1);
        if (error) throw new Error(`Nie udało się zapisać ustawienia Serwisu: ${error.message}`);
        await loadServiceSettings();
      }}
      onEdit={async (item, name) => {
        const { error } = await updateServiceDictionaryRecord(item.id, type, name);
        if (error) throw new Error(`Nie udało się zapisać ustawienia Serwisu: ${error.message}`);
        await loadServiceSettings();
      }}
      onDelete={async (item) => {
        if (items.length <= 1) throw new Error('Musi zostać przynajmniej jedna pozycja.');
        setConfirmDialog({
          title: 'Usuń pozycję',
          message: `Usunąć pozycję: ${item.name}? Jeśli była używana w starych zleceniach, lepiej zostawić ją na liście.`,
          confirmLabel: 'Usuń',
          cancelLabel: 'Anuluj',
          variant: 'danger',
          onConfirm: async () => {
            setConfirmDialog(null);
            const { error } = await deleteServiceDictionaryRecord(item.id, type);
            if (error) { setNotice(`Nie udało się usunąć ustawienia Serwisu: ${error.message}`); return; }
            await loadServiceSettings();
          }
        });
      }}
      onMove={async (item, direction) => {
        const index = items.findIndex((row) => row.id === item.id);
        const nextIndex = index + direction;
        if (index < 0 || nextIndex < 0 || nextIndex >= items.length) return;
        const next = [...items];
        next.splice(index, 1);
        next.splice(nextIndex, 0, item);
        setServiceDictionaryList(type, next.map((row, rowIndex) => ({ ...row, sort_order: rowIndex + 1 })));
        const { error } = await reorderServiceDictionaryRecords(type, next);
        if (error) {
          await loadServiceSettings();
          throw new Error(`Nie udało się zmienić kolejności: ${error.message}`);
        }
      }}
      onReset={() => resetServiceDictionary(type)}
    />;
  };

  const renderConfigDictionaryEditor = (key, title, description) => {
    const items = normalizeConfigDictionary(key, configDictionaries[key]).map((item, index) => ({ ...item, id: `${key}-${index}`, raw: { index, item } }));
    return <DictionaryEditor
      title={title}
      description={description}
      items={items}
      supportsActiveState
      onAdd={async (name) => saveConfigDictionaryState({ ...configDictionaries, [key]: [...normalizeConfigDictionary(key, configDictionaries[key]), { name, active: true }] })}
      onEdit={async (raw, name) => {
        const list = normalizeConfigDictionary(key, configDictionaries[key]);
        saveConfigDictionaryState({ ...configDictionaries, [key]: list.map((item, index) => index === raw.index ? { ...item, name } : item) });
      }}
      onToggleActive={async (raw) => {
        const list = normalizeConfigDictionary(key, configDictionaries[key]);
        const activeCount = list.filter((item) => item.active).length;
        const item = list[raw.index];
        if (item.active && activeCount <= 1) throw new Error('Musi zostać przynajmniej jedna aktywna pozycja.');
        saveConfigDictionaryState({ ...configDictionaries, [key]: list.map((row, index) => index === raw.index ? { ...row, active: !row.active } : row) });
      }}
      onDelete={async (raw) => {
        const list = normalizeConfigDictionary(key, configDictionaries[key]);
        if (list.length <= 1) throw new Error('Musi zostać przynajmniej jedna pozycja.');
        setConfirmDialog({
          title: 'Usuń pozycję',
          message: `Usunąć pozycję: ${list[raw.index].name}? Jeśli była używana w starych rekordach, lepiej ją dezaktywować.`,
          confirmLabel: 'Usuń',
          cancelLabel: 'Anuluj',
          variant: 'danger',
          onConfirm: () => {
            setConfirmDialog(null);
            saveConfigDictionaryState({ ...configDictionaries, [key]: list.filter((_, index) => index !== raw.index) });
          }
        });
      }}
      onReset={() => resetConfigDictionary(key)}
    />;
  };

  const resetTypes = async () => {
    if (!confirm('Przywrócić domyślną listę?')) return;
    const { error, local } = await resetClientTypesRecords(DEFAULT_CLIENT_TYPES);
    if (error) {
      alert('Nie udało się zapisać ustawienia. Program zachowa lokalną listę zapasową.');
      return;
    }
    await loadTypes();
  };

  const renderClientTypesDictionaryEditor = () => <DictionaryEditor
    title="Statusy klientów"
    description="Lista wartości widoczna w kartotece klienta."
    items={clientTypes}
    addLabel="np. Partner, VIP, Problemowy"
    supportsColor
    statusColors={statusColors}
    onColorChange={onStatusColorChange}
    onAdd={async (name) => {
      const { error } = await addClientTypeRecord(name, clientTypes.length + 1);
      if (error) throw new Error('Nie udało się zapisać ustawienia. Program zachowa lokalną listę zapasową.');
      await loadTypes();
    }}
    onEdit={async (item, name) => {
      const { error } = await updateClientTypeRecord(item.id, name);
      if (error) throw new Error('Nie udało się zapisać ustawienia. Program zachowa lokalną listę zapasową.');
      await loadTypes();
    }}
    onDelete={async (item) => {
      if (clientTypes.length <= 1) throw new Error('Musi zostać przynajmniej jeden status klienta.');
      if (!confirm(`Usunąć pozycję: ${item.name}? Jeśli była używana w starych rekordach, lepiej zostawić ją na liście.`)) return;
      const { error } = await deleteClientTypeRecord(item.id);
      if (error) throw new Error('Nie udało się zapisać ustawienia. Program zachowa lokalną listę zapasową.');
      await loadTypes();
    }}
    onReset={() => resetTypes()}
    emptyText="Brak statusów klientów."
  />;

  const renderReadonlyDictionaryEditor = (title, description, values, { supportsColor = false } = {}) => <DictionaryEditor
    title={title}
    description={description}
    items={values.map((name) => ({ id: name, name, readonly: true, readonlyLabel: 'Systemowy' }))}
    supportsColor={supportsColor}
    statusColors={statusColors}
    onColorChange={onStatusColorChange}
    emptyText="Brak pozycji systemowych."
  />;

  const renderWorkPriorityDictionaryEditor = () => <DictionaryEditor
    title="Priorytety zadań i projektów"
    description="Wspólne priorytety używane przy zadaniach prostych, projektach i zadaniach projektowych."
    items={workPriorityItems}
    addLabel="np. Ekspresowy"
    supportsColor
    supportsActiveState
    statusColors={statusColors}
    onColorChange={onStatusColorChange}
    onAdd={async (name) => {
      const { error } = await addWorkDictionaryRecord(WORK_DICTIONARY_TYPES.priority, name, workPriorityItems.length + 1);
      if (error) throw new Error(error.message || 'Nie udało się dodać priorytetu.');
      await loadWorkPrioritySettings();
    }}
    onEdit={async (item, name) => {
      const { error } = await updateWorkDictionaryRecord(item.id, WORK_DICTIONARY_TYPES.priority, name);
      if (error) throw new Error(error.message || 'Nie udało się zapisać priorytetu.');
      await loadWorkPrioritySettings();
    }}
    onToggleActive={async (item) => {
      const { error } = await toggleWorkDictionaryRecordActive(item.id, WORK_DICTIONARY_TYPES.priority);
      if (error) throw new Error(error.message || 'Nie udało się zmienić aktywności priorytetu.');
      await loadWorkPrioritySettings();
    }}
    onDelete={async (item) => {
      if (workPriorityItems.filter((row) => row.active !== false).length <= 1 && item.active !== false) {
        throw new Error('Musi zostać przynajmniej jeden aktywny priorytet.');
      }
      setConfirmDialog({
        title: 'Usuń priorytet',
        message: `Usunąć priorytet: ${item.name}? Jeśli był używany w starych rekordach, lepiej go dezaktywować.`,
        confirmLabel: 'Usuń',
        cancelLabel: 'Anuluj',
        variant: 'danger',
        onConfirm: async () => {
          setConfirmDialog(null);
          const { error } = await deleteWorkDictionaryRecord(item.id, WORK_DICTIONARY_TYPES.priority);
          if (error) { setNotice(error.message || 'Nie udało się usunąć priorytetu.'); return; }
          await loadWorkPrioritySettings();
        }
      });
    }}
    onMove={async (item, direction) => {
      const index = workPriorityItems.findIndex((row) => row.id === item.id);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= workPriorityItems.length) return;
      const next = [...workPriorityItems];
      next.splice(index, 1);
      next.splice(nextIndex, 0, item);
      setWorkPriorityItems(next.map((row, rowIndex) => ({ ...row, sort_order: rowIndex + 1 })));
      const { error } = await reorderWorkDictionaryRecords(WORK_DICTIONARY_TYPES.priority, next);
      if (error) {
        await loadWorkPrioritySettings();
        throw new Error(error.message || 'Nie udało się zmienić kolejności.');
      }
    }}
    onReset={() => {
      setConfirmDialog({
        title: 'Przywróć listę',
        message: 'Przywrócić domyślną listę priorytetów?',
        confirmLabel: 'Przywróć',
        cancelLabel: 'Anuluj',
        variant: 'warning',
        onConfirm: async () => {
          setConfirmDialog(null);
          const { error } = await resetWorkDictionaryRecords(WORK_DICTIONARY_TYPES.priority);
          if (error) { setNotice(error.message || 'Nie udało się przywrócić priorytetów.'); return; }
          await loadWorkPrioritySettings();
        }
      });
    }}
    emptyText="Brak priorytetów."
  />;

  const renderOrganizerCategoryDictionaryEditor = () => <DictionaryEditor
    title="Kategorie zadań"
    description="Lista kategorii / tagów widoczna przy prostych zadaniach w module Zadania i projekty."
    items={organizerCategoryItems}
    addLabel="np. Finanse"
    onAdd={async (name) => {
      const { error } = await addOrganizerCategory(name, organizerCategoryItems.length + 1);
      if (error) throw new Error(`Nie udało się zapisać kategorii: ${error.message}`);
      await loadOrganizerSettings();
    }}
    onEdit={async (item, name) => {
      const { error } = await updateOrganizerCategory(item.id, name);
      if (error) throw new Error(`Nie udało się zapisać kategorii: ${error.message}`);
      await loadOrganizerSettings();
    }}
    onDelete={async (item) => {
      if (organizerCategoryItems.length <= 1) throw new Error('Musi zostać przynajmniej jedna kategoria.');
      setConfirmDialog({
        title: 'Usuń kategorię',
        message: `Usunąć kategorię: ${item.name}?`,
        confirmLabel: 'Usuń',
        cancelLabel: 'Anuluj',
        variant: 'danger',
        onConfirm: async () => {
          setConfirmDialog(null);
          const { error } = await deleteOrganizerCategory(item.id);
          if (error) { setNotice(`Nie udało się usunąć kategorii: ${error.message}`); return; }
          await loadOrganizerSettings();
        }
      });
    }}
    onReset={() => resetOrganizerCategoryItems()}
  />;

  const documentTemplateRows = [
    ['rentals', 'Wypożyczenie'],
    ['returns', 'Zwrot'],
    ['service', 'Zlecenie serwisowe'],
    ['estimates', 'Kosztorys serwisowy'],
    ['tableExport', 'Eksport tabel PDF']
  ];
  const documentNumberingRows = [
    { key: 'rentals', label: 'Wypożyczenia', value: rentalNumbering, onChange: (_key, field, value) => updateRentalNumbering(field, value), preview: formatRentalNumber(rentalNumbering, 1, new Date('2026-06-03T12:00:00')) },
    { key: 'returns', label: 'Zwroty', value: documentSettings.numbering.returns, onChange: updateDocumentNumbering, preview: formatDocumentNumber(documentSettings.numbering.returns, 1, new Date('2026-06-03T12:00:00')) },
    { key: 'service', label: 'Serwisy', value: documentSettings.numbering.service, onChange: updateDocumentNumbering, preview: formatDocumentNumber(documentSettings.numbering.service, 1, new Date('2026-06-03T12:00:00')) },
    { key: 'estimates', label: 'Kosztorysy', value: documentSettings.numbering.estimates, onChange: updateDocumentNumbering, preview: formatDocumentNumber(documentSettings.numbering.estimates, 1, new Date('2026-06-03T12:00:00')) },
    { key: 'projects', label: 'Projekty', value: documentSettings.numbering.projects, onChange: updateDocumentNumbering, preview: formatDocumentNumber(documentSettings.numbering.projects, 1, new Date('2026-06-03T12:00:00')) }
  ];
  const rentalAgreementTemplate = getRentalAgreementTemplate(documentSettings);
  const currentTemplateType = getDocumentTemplateTypeById(activeDocumentTemplateType);
  const currentDocumentTemplate = normalizeSharedDocumentTemplate(documentTemplateLibrary[activeDocumentTemplateType], currentTemplateType.defaultTemplate, activeDocumentTemplateType);
  const normalizeTemplateLibraryState = (library) => Object.fromEntries(DOCUMENT_TEMPLATE_TYPES.map((type) => [
    type.id,
    normalizeSharedDocumentTemplate(library?.[type.id], type.defaultTemplate, type.id)
  ]));
  const areTemplateLibrariesEqual = (left, right) => DOCUMENT_TEMPLATE_TYPES.every((type) => {
    const leftTemplate = normalizeSharedDocumentTemplate(left?.[type.id], type.defaultTemplate, type.id);
    const rightTemplate = normalizeSharedDocumentTemplate(right?.[type.id], type.defaultTemplate, type.id);
    return JSON.stringify(leftTemplate) === JSON.stringify(rightTemplate);
  });
  const templateDirtyByType = Object.fromEntries(DOCUMENT_TEMPLATE_TYPES.map((type) => [
    type.id,
    !areTemplateLibrariesEqual({ [type.id]: documentTemplateLibrary?.[type.id] }, { [type.id]: savedDocumentTemplateLibrary?.[type.id] })
  ]));
  const hasUnsavedTemplateChanges = Object.values(templateDirtyByType).some(Boolean);
  const currentTemplateHasUnsavedChanges = templateDirtyByType[activeDocumentTemplateType] === true;
  const buildPersistableTemplateLibrary = (
    library = documentTemplateLibraryRef.current,
    activeTypeId = activeDocumentTemplateTypeRef.current
  ) => {
    const activeType = getDocumentTemplateTypeById(activeTypeId);
    return normalizeTemplateLibraryState({
      ...library,
      [activeTypeId]: normalizeSharedDocumentTemplate(
        library?.[activeTypeId],
        activeType.defaultTemplate,
        activeTypeId
      )
    });
  };
  const saveDocumentTemplateDrafts = async (noticeMessage = 'Zapisano szablon dokumentu.') => {
    if (!appSettingsReady) {
      setDocumentSettingsNotice('Trwa ładowanie ustawień dokumentów. Spróbuj ponownie za chwilę.');
      return null;
    }
    try {
      const saved = await persistDocumentTemplateLibrary(buildPersistableTemplateLibrary());
      setDocumentTemplateLibrary(saved);
      setSavedDocumentTemplateLibrary(saved);
      documentTemplateLibraryTouchedRef.current = false;
      setDocumentSettingsNotice(noticeMessage);
      return saved;
    } catch (error) {
      console.error('Document template save failed', error);
      setDocumentSettingsNotice('Nie udało się zapisać szablonu dokumentu. Spróbuj ponownie.');
      return null;
    }
  };
  const discardDocumentTemplateDrafts = (noticeMessage = 'Odrzucono niezapisane zmiany.') => {
    const restored = normalizeTemplateLibraryState(savedDocumentTemplateLibrary);
    setDocumentTemplateLibrary(restored);
    setDocumentSettingsNotice(noticeMessage);
    return restored;
  };
  const requestDocumentTemplateExitGuard = (action, { leavingSection = false } = {}) => {
    const leavingAgreementView = leavingSection || (activeSection === 'documents' && activeDocumentPanel === 'agreement');
    if (!leavingAgreementView || !hasUnsavedTemplateChanges) {
      action();
      return;
    }
    setPendingTemplateExitAction(() => action);
  };
  const confirmTemplateExitWithSave = async () => {
    const saved = await saveDocumentTemplateDrafts('Zapisano szablon dokumentu.');
    if (!saved) return;
    const pendingAction = pendingTemplateExitAction;
    setPendingTemplateExitAction(null);
    pendingAction?.();
  };
  const confirmTemplateExitWithDiscard = () => {
    discardDocumentTemplateDrafts();
    const pendingAction = pendingTemplateExitAction;
    setPendingTemplateExitAction(null);
    pendingAction?.();
  };
  const cancelTemplateExit = () => {
    setPendingTemplateExitAction(null);
  };
  const requestReturnToTemplateList = () => {
    if (!currentTemplateHasUnsavedChanges) {
      setDocumentTemplateViewMode('list');
      return;
    }
    setPendingTemplateExitAction(() => () => setDocumentTemplateViewMode('list'));
  };
  const openTemplateEditor = (typeId) => {
    setActiveDocumentTemplateType(typeId);
    setActiveAgreementTab('content');
    setDocumentTemplateViewMode('edit');
  };
  const requestTemplateTypeSwitch = (nextTypeId) => {
    if (nextTypeId === activeDocumentTemplateType) return;
    if (currentTemplateHasUnsavedChanges) {
      setPendingTemplateExitAction(() => () => {
        setActiveDocumentTemplateType(nextTypeId);
        setActiveAgreementTab('content');
      });
      return;
    }
    setActiveDocumentTemplateType(nextTypeId);
    setActiveAgreementTab('content');
  };
  const updateCurrentDocumentTemplate = (updater) => {
    documentTemplateLibraryTouchedRef.current = true;
    setDocumentTemplateLibrary((current) => {
      const base = normalizeSharedDocumentTemplate(current[activeDocumentTemplateType], currentTemplateType.defaultTemplate, activeDocumentTemplateType);
      const nextTemplate = normalizeSharedDocumentTemplate(typeof updater === 'function' ? updater(base) : updater, currentTemplateType.defaultTemplate, activeDocumentTemplateType);
      return { ...current, [activeDocumentTemplateType]: nextTemplate };
    });
  };
  useEffect(() => {
    if (!hasUnsavedTemplateChanges || !appSettingsReady) return undefined;
    let cancelled = false;
    const autosaveTimer = window.setTimeout(async () => {
      try {
        const saved = await persistDocumentTemplateLibrary(buildPersistableTemplateLibrary());
        if (cancelled) return;
        setDocumentTemplateLibrary(saved);
        setSavedDocumentTemplateLibrary(saved);
        documentTemplateLibraryTouchedRef.current = false;
      } catch (error) {
        if (!cancelled) console.error('Document template autosave failed', error);
      }
    }, 1400);
    return () => {
      cancelled = true;
      window.clearTimeout(autosaveTimer);
    };
  }, [documentTemplateLibrary, hasUnsavedTemplateChanges, appSettingsReady]);
  const resetCurrentDocumentTemplate = () => {
    setDocumentTemplateLibrary((current) => {
      return { ...current, [activeDocumentTemplateType]: normalizeSharedDocumentTemplate(currentTemplateType.defaultTemplate, currentTemplateType.defaultTemplate, activeDocumentTemplateType) };
    });
    setDocumentSettingsNotice('Przywrócono domyślny szablon bieżącego dokumentu. Kliknij „Zapisz szablon”, aby zatwierdzić.');
  };
  const resetAllDocumentTemplates = () => {
    setConfirmDialog({
      title: 'Przywróć wszystkie szablony',
      message: 'Przywrócić wszystkie domyślne szablony dokumentów?',
      confirmLabel: 'Przywróć',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: () => {
        setConfirmDialog(null);
        const defaults = getDefaultDocumentTemplateLibrary();
        setDocumentTemplateLibrary(defaults);
        setDocumentSettingsNotice('Przywrócono wszystkie domyślne szablony dokumentów. Kliknij „Zapisz szablon”, aby zatwierdzić.');
      }
    });
  };
  const exportDocumentTemplatesJson = () => {
    downloadTextFile(`fixer-document-templates-${getLocalIsoDate()}.json`, JSON.stringify(documentTemplateLibrary, null, 2), 'application/json;charset=utf-8');
    setDocumentSettingsNotice('Wyeksportowano szablony dokumentów.');
  };
  const importDocumentTemplatesJson = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setConfirmDialog({
      title: 'Import szablonów',
      message: 'Zaimportować szablony dokumentów z pliku JSON? Obecne lokalne szablony zostaną nadpisane.',
      confirmLabel: 'Importuj',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: () => {
        setConfirmDialog(null);
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const payload = JSON.parse(String(reader.result ?? '{}'));
            const normalized = normalizeTemplateLibraryState(payload);
            setDocumentTemplateLibrary(normalized);
            setDocumentSettingsNotice('Zaimportowano szablony dokumentów. Kliknij „Zapisz szablon”, aby zatwierdzić.');
          } catch (error) {
            console.error('Document template import failed', error);
            setDocumentSettingsNotice('Nie udało się zaimportować szablonów dokumentów.');
          }
        };
        reader.readAsText(file);
      }
    });
  };
  const duplicateDocumentTemplate = (type) => {
    const source = normalizeSharedDocumentTemplate(documentTemplateLibrary[type.id], type.defaultTemplate, type.id);
    setDocumentTemplateLibrary((current) => ({
      ...current,
      [type.id]: normalizeSharedDocumentTemplate({
        ...source,
        title: `${source.title} (kopia)`
      }, type.defaultTemplate, type.id)
    }));
    setDocumentSettingsNotice(`Utworzono kopię szablonu „${type.label}”.`);
    setTemplateRowMenuTypeId(null);
  };
  const resetDocumentTemplate = (type) => {
    setTemplateRowMenuTypeId(null);
    setConfirmDialog({
      title: 'Przywróć domyślny szablon',
      message: `Przywrócić domyślną wersję szablonu „${type.label}”?`,
      confirmLabel: 'Przywróć',
      cancelLabel: 'Anuluj',
      variant: 'warning',
      onConfirm: () => {
        setConfirmDialog(null);
        setDocumentTemplateLibrary((current) => ({
          ...current,
          [type.id]: normalizeSharedDocumentTemplate(type.defaultTemplate, type.defaultTemplate, type.id)
        }));
        setDocumentSettingsNotice(`Przywrócono domyślny szablon „${type.label}”. Kliknij „Zapisz szablon” w edycji, aby zatwierdzić.`);
      }
    });
  };
  const openDocumentTemplatePreview = (typeId) => {
    setActiveDocumentTemplateType(typeId);
    setAgreementPreviewOpen(true);
    setTemplateRowMenuTypeId(null);
  };
  const rentalAgreementPreviewRental = {
    rental_number: formatRentalNumber(rentalNumbering, 1, new Date('2026-06-03T12:00:00')),
    client_id: 'preview-client',
    clients: {
      type: 'Firma',
      name: 'Przykładowy klient Sp. z o.o.',
      nip: '1234567890',
      street: 'Testowa',
      building_number: '12',
      postal_code: '00-001',
      city: 'Warszawa',
      phone: '+48 000 000 000',
      email: 'kontakt@example.com'
    },
    start_date: '2026-06-03',
    planned_return_date: '2026-06-10',
    rental_type: 'Płatne',
    vat_rate: '23',
    total_price: '246.00',
    total_deposit: '500',
    rental_items: [
      { id: 'preview-1', name_snapshot: 'Kamera Sony PXW-Z190', brand_snapshot: 'Sony', model_snapshot: 'PXW-Z190', serial_snapshot: 'SN-001', barcode_snapshot: '590000000001', inventory_number_snapshot: 'EQ/001', condition_out: 'Dobry', price_day: '100' },
      { id: 'preview-2', name_snapshot: 'Statyw Manfrotto', brand_snapshot: 'Manfrotto', model_snapshot: '504HD', serial_snapshot: 'SN-002', barcode_snapshot: '590000000002', inventory_number_snapshot: 'EQ/002', condition_out: 'Bardzo dobry', price_day: '100' }
    ]
  };
  const templatePreviewContext = {
    documentNumber: 'DOC/2026/06/01',
    issueDate: formatAgreementDate(getLocalIsoDate()),
    rentalIssueDate: formatAgreementDate('2026-06-03'),
    plannedReturnDate: formatAgreementDate('2026-06-10'),
    actualReturnDate: formatAgreementDate('2026-06-10'),
    ...mapClientToDocumentContext(rentalAgreementPreviewRental.clients),
    ...buildRentalFinancialContext(rentalAgreementPreviewRental),
    companyName: companyProfile.legalName || companyProfile.name || 'FIXER WEB',
    companyAddress: formatCompanyAddress(companyProfile),
    companyTaxData: formatCompanyTaxData(companyProfile),
    companyContact: formatCompanyContact(companyProfile),
    operatorName: 'Operator FIXER WEB',
    rentalNumber: rentalAgreementPreviewRental.rental_number,
    rentalTotal: '1230,00 PLN',
    serviceNumber: 'SER/2026/06/04',
    deviceName: 'Kamera Sony PXW-Z190',
    deviceSerialNumber: 'SN-001',
    faultDescription: 'Brak obrazu po uruchomieniu',
    diagnosis: 'Uszkodzenie układu zasilania',
    repairDescription: 'Wymieniono moduł i wykonano testy',
    serviceStatus: 'Zakończone',
    serviceCost: '450,00 PLN',
    notes: 'Brak dodatkowych uwag',
    documentFooter: companyProfile.documentFooter || '',
    documentCityClause: companyProfile.documentCity ? ` w ${companyProfile.documentCity}` : '',
    rentalItems: getRentalBaseItems(rentalAgreementPreviewRental),
    equipmentRows: buildRentalEquipmentTableRows(
      getRentalBaseItems(rentalAgreementPreviewRental),
      getDocumentEquipmentTableColumns(currentTemplateType.id)
    )
  };
  const currentDocumentTemplatePreviewHtml = currentTemplateType.id === 'rentalAgreement'
    ? buildRentalAgreementDocumentHtml(rentalAgreementPreviewRental, {
      preview: true,
      company: companyProfile,
      sharedTemplate: currentDocumentTemplate
    })
    : buildGenericDocumentTemplateHtml(currentTemplateType, currentDocumentTemplate, templatePreviewContext, { preview: true, company: companyProfile });
  const settingsSearchTargets = [
    { section: 'documents', documentPanel: 'agreement', label: 'Szablony dokumentów', keywords: 'dokumenty szablony umowy protokoly raporty wydruki pdf' },
    { section: 'documents', documentPanel: 'numbering', label: 'Numeracja dokumentów', keywords: 'dokumenty numeracja numery format prefix prefiks wypozyczenia serwis projekty' },
    { section: 'documents', documentPanel: 'company', label: 'Logo i dane firmy', keywords: 'dokumenty firma logo dane firmowe stopka naglowek' },
    { section: 'documents', documentPanel: 'designer', label: 'Projektant dokumentów', keywords: 'dokumenty projektant kreator edytor szablon a4 layout' },
    { section: 'integrations', integrationPanel: 'calendar', label: 'Kalendarz', keywords: 'kalendarz zrodla kolory filtr roboczy wydarzenia' },
    { section: 'system', systemPanel: 'backup', label: 'Backup', keywords: 'backup kopie bezpieczenstwa pelna kopia json' },
    { section: 'system', systemPanel: 'restore', label: 'Restore', keywords: 'restore przywroc import backup przywracanie' },
    { section: 'system', systemPanel: 'csv', label: 'Eksport CSV', keywords: 'csv eksport klienci sprzet wypozyczenia serwis zadania' },
    ...(isAdmin ? [{ section: 'users', label: 'Użytkownicy i uprawnienia', keywords: 'uzytkownicy użytkownicy uprawnienia permissions role admin konta' }] : []),
    { section: 'dictionaries', sub: 'service', label: 'Statusy serwisu', keywords: 'status statusy serwis zlecenia priorytet priorytety' },
    { section: 'dictionaries', sub: 'equipment', label: 'Statusy i kategorie sprzętu', keywords: 'status statusy sprzet kategorie lokalizacje stany' },
    { section: 'dictionaries', sub: 'rentals', label: 'Wypożyczenia', keywords: 'wypozyczenia zwroty termin waluta numeracja typy stany' },
    { section: 'dictionaries', sub: 'projects', label: 'Zadania i projekty', keywords: 'zadania projekty organizer kategorie status priorytet' },
    { section: 'dictionaries', sub: 'clients', label: 'Klienci', keywords: 'klienci statusy typy rodzaje' }
  ];
  const normalizedSettingsSearch = settingsSearch.trim().toLocaleLowerCase('pl');
  const searchMatchesTarget = (target) => {
    if (!normalizedSettingsSearch) return true;
    return `${target.label} ${target.keywords}`.toLocaleLowerCase('pl').includes(normalizedSettingsSearch);
  };
  const visibleSections = isDocumentsMode
    ? sections
    : normalizedSettingsSearch
      ? sections.filter((section) => settingsSearchTargets.some((target) => target.section === section.id && searchMatchesTarget(target)))
      : sections;
  const settingsSearchResults = isDocumentsMode
    ? []
    : normalizedSettingsSearch ? settingsSearchTargets.filter(searchMatchesTarget).slice(0, 6) : [];
  const openDocumentPanel = (panelId) => {
    if (isDocumentsMode) {
      const leavingTemplates = documentsMainSection === 'templates' && panelId !== 'templates';
      if (leavingTemplates && hasUnsavedTemplateChanges) {
        requestDocumentTemplateExitGuard(() => {
          setDocumentsMainSection(panelId);
          setDocumentTemplateViewMode('list');
        }, { leavingSection: true });
        return;
      }
      setDocumentsMainSection(panelId);
      if (panelId !== 'templates') setDocumentTemplateViewMode('list');
      return;
    }
    requestDocumentTemplateExitGuard(() => setActiveDocumentPanel(panelId), { leavingSection: panelId !== 'agreement' });
  };
  const documentsSectionToPanel = {
    templates: 'agreement',
    numbering: 'numbering',
    company: 'company',
    designer: 'designer',
    archive: 'agreement'
  };
  const effectiveDocumentPanel = isDocumentsMode ? (documentsSectionToPanel[documentsMainSection] ?? 'agreement') : activeDocumentPanel;

  useEffect(() => {
    if (!isDocumentsMode) return;
    if (effectiveDocumentPanel === 'designer') setDocumentsDesignerFullscreen(true);
  }, [isDocumentsMode, effectiveDocumentPanel]);

  const openSettingsSearchTarget = (target) => {
    requestDocumentTemplateExitGuard(() => {
      setActiveSection(target.section);
      if (target.sub) setActiveSubs((current) => ({ ...current, [target.section]: target.sub }));
      if (target.documentPanel) setActiveDocumentPanel(target.documentPanel);
      if (target.agreementTab) setActiveAgreementTab(target.agreementTab);
      if (target.integrationPanel) setActiveIntegrationPanel(target.integrationPanel);
      if (target.systemPanel) setActiveSystemPanel(target.systemPanel);
    }, { leavingSection: target.section !== 'documents' || target.documentPanel !== 'agreement' });
  };


  const activeSubsInSection = getActiveSub(activeSection);
  const currentSubSections = subSectionsMap[activeSection] || [];
  const currentSection = sections.find((section) => section.id === activeSection) ?? sections[0];
  const CurrentSectionIcon = currentSection?.icon ?? Settings;
  const companyFieldErrors = {
    email: companyProfile.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(companyProfile.email) ? 'Sprawdź format adresu e-mail.' : '',
    website: companyProfile.website && !/^(https?:\/\/)?[\w.-]+\.[a-z]{2,}/i.test(companyProfile.website) ? 'Sprawdź format adresu WWW.' : ''
  };

  return <div className="settings-v2-layout">
    <div className="settings-v2-header">
      <div className="settings-v2-context">
        {!isDocumentsMode && <span className="settings-v2-context-icon"><CurrentSectionIcon size={18} /></span>}
        <div>
          <p className="eyebrow">{isDocumentsMode ? 'Moduł biznesowy' : 'Ustawienia'}</p>
          <h2>{isDocumentsMode ? 'Dokumenty' : currentSection?.label}</h2>
          <p className="muted">{isDocumentsMode ? 'Szablony, numeracja, dane firmy, projektant A4 i archiwum PDF.' : currentSection?.description}</p>
        </div>
      </div>
      {!isDocumentsMode && <SettingsSearch value={settingsSearch} onChange={setSettingsSearch} results={settingsSearchResults} onOpenResult={openSettingsSearchTarget} />}
    </div>
    <div className="settings-sidebar-layout settings-v2-body">
      {!isDocumentsMode && <SettingsNavigation sections={visibleSections} activeSection={activeSection} onSelect={handleSectionChange} />}
      <SettingsSectionShell subSections={currentSubSections} activeSub={activeSubsInSection} onSubChange={(subId) => setActiveSubs((prev) => ({ ...prev, [activeSection]: subId }))}>

      {activeSection === 'company' && <CompanySettingsPanel><div className="settings-form-screen company-v2-screen">
        <div className="settings-screen-toolbar">
          <div>
            <h3>Profil firmy</h3>
            <p className="muted">Dane używane w aplikacji, na wydrukach i dokumentach PDF.</p>
          </div>
          <div className="settings-action-row">
            <AppButton variant="secondary" size="sm" onClick={resetCompanySettings} disabled={!appSettingsReady || companySaving}>Wyczyść</AppButton>
            <AppButton variant="primary" size="sm" onClick={saveCompanySettings} disabled={!appSettingsReady || companySaving}><Save size={15} />Zapisz</AppButton>
          </div>
        </div>
        {(!appSettingsReady || companySaving) && <div className="notice settings-inline-notice">{companySaving ? 'Zapisywanie danych firmy…' : 'Ładowanie danych firmy z bazy…'}</div>}
        {companySaveNotice && <div className="notice firm-save-notice settings-inline-notice">{companySaveNotice}</div>}

        <div className="settings-form-layout">
          <div className="settings-form-main">
            <section className="settings-form-section">
              <div className="settings-section-title"><h4>Dane firmy</h4><p className="muted">Nazwa i identyfikatory widoczne w kartotece oraz dokumentach.</p></div>
              <div className="settings-field-grid two-columns">
                <label className="firm-field field-wide">Nazwa firmy<AppInput value={companyProfile.name} onChange={(event) => updateCompanyProfile('name', event.target.value)} placeholder="np. BMX Media" /></label>
                <label className="firm-field field-wide">Nazwa na dokumentach<AppInput value={companyProfile.legalName} onChange={(event) => updateCompanyProfile('legalName', event.target.value)} placeholder="np. BMX Media Sp. z o.o." /></label>
                <label className="firm-field">NIP<AppInput value={companyProfile.nip} onChange={(event) => updateCompanyProfile('nip', event.target.value)} placeholder="0000000000" /></label>
                <label className="firm-field">REGON<AppInput value={companyProfile.regon} onChange={(event) => updateCompanyProfile('regon', event.target.value)} /></label>
                <label className="firm-field">KRS<AppInput value={companyProfile.krs || ''} onChange={(event) => updateCompanyProfile('krs', event.target.value)} /></label>
              </div>
            </section>

            <section className="settings-form-section">
              <div className="settings-section-title"><h4>Adres</h4><p className="muted">Adres firmy oraz miejscowość używana w treści dokumentów.</p></div>
              <div className="settings-field-grid address-grid-v2">
                <label className="firm-field field-street">Ulica<AppInput value={companyProfile.street} onChange={(event) => updateCompanyProfile('street', event.target.value)} /></label>
                <label className="firm-field">Nr budynku<AppInput value={companyProfile.buildingNumber} onChange={(event) => updateCompanyProfile('buildingNumber', event.target.value)} /></label>
                <label className="firm-field">Nr lokalu<AppInput value={companyProfile.apartmentNumber} onChange={(event) => updateCompanyProfile('apartmentNumber', event.target.value)} /></label>
                <label className="firm-field">Kod pocztowy<AppInput value={companyProfile.postalCode} onChange={(event) => updateCompanyProfile('postalCode', event.target.value)} placeholder="00-000" /></label>
                <label className="firm-field">Miasto<AppInput value={companyProfile.city} onChange={(event) => updateCompanyProfile('city', event.target.value)} /></label>
                <label className="firm-field">Kraj<AppInput value={companyProfile.country} onChange={(event) => updateCompanyProfile('country', event.target.value)} /></label>
                <label className="firm-field field-wide">Miejscowość dokumentów<AppInput value={companyProfile.documentCity} onChange={(event) => updateCompanyProfile('documentCity', event.target.value)} placeholder="np. Zabrzu" /><small>Forma używana w zdaniu „Umowa została zawarta w ...”.</small></label>
              </div>
            </section>

            <section className="settings-form-section">
              <div className="settings-section-title"><h4>Kontakt</h4><p className="muted">Dane kontaktowe drukowane na dokumentach, jeśli są uzupełnione.</p></div>
              <div className="settings-field-grid three-columns">
                <label className="firm-field">Telefon<AppInput value={companyProfile.phone} onChange={(event) => updateCompanyProfile('phone', event.target.value)} /></label>
                <label className="firm-field">E-mail<AppInput value={companyProfile.email} onChange={(event) => updateCompanyProfile('email', event.target.value)} />{companyFieldErrors.email && <small className="settings-field-error">{companyFieldErrors.email}</small>}</label>
                <label className="firm-field">Strona WWW<AppInput value={companyProfile.website} onChange={(event) => updateCompanyProfile('website', event.target.value)} placeholder="https://..." />{companyFieldErrors.website && <small className="settings-field-error">{companyFieldErrors.website}</small>}</label>
              </div>
            </section>

            <section className="settings-form-section">
              <div className="settings-section-title"><h4>Logo</h4><p className="muted">Logo jest zapisywane lokalnie w profilu firmy i używane na dokumentach.</p></div>
              <div className="company-logo-row-v2">
                <div className="firm-logo-preview compact">
                  {companyProfile.logoDataUrl ? <img src={companyProfile.logoDataUrl} alt="Logo firmy" /> : <span>Logo</span>}
                </div>
                <div className="firm-logo-actions">
                  <label className="app-button app-button-secondary app-button-sm file-button"><FolderOpen size={14} />Dodaj / zmień<input type="file" accept="image/*" onChange={handleCompanyLogoUpload} /></label>
                  <AppButton variant="secondary" size="sm" onClick={removeCompanyLogo} disabled={!companyProfile.logoDataUrl}>Usuń</AppButton>
                  <label className="settings-check compact-check"><input type="checkbox" checked={companyProfile.showLogoOnDocuments !== false} onChange={(event) => updateCompanyProfile('showLogoOnDocuments', event.target.checked)} />Pokazuj na dokumentach</label>
                </div>
              </div>
            </section>

            <section className="settings-form-section">
              <div className="settings-section-title"><h4>Dane dokumentów</h4><p className="muted">Dodatkowe informacje wykorzystywane przy generowaniu dokumentów.</p></div>
              <div className="settings-field-grid two-columns">
                <label className="firm-field field-wide">Numer konta<AppInput value={companyProfile.bankAccount} onChange={(event) => updateCompanyProfile('bankAccount', event.target.value)} /></label>
                <label className="firm-field">Waluta<AppInput value={rentalNumbering.currency || 'zł'} disabled /></label>
                <label className="firm-field field-wide">Nagłówek dokumentów<AppTextarea resizeKey="fixer:textarea:settings:document_header" value={companyProfile.documentHeader} onChange={(event) => updateCompanyProfile('documentHeader', event.target.value)} rows={2} /></label>
                <label className="firm-field field-wide">Stopka dokumentów<AppTextarea resizeKey="fixer:textarea:settings:document_footer" value={companyProfile.documentFooter} onChange={(event) => updateCompanyProfile('documentFooter', event.target.value)} rows={2} placeholder="np. Dziękujemy za współpracę." /></label>
              </div>
            </section>
          </div>

          <aside className="settings-preview-panel company-preview-panel">
            <div className="settings-section-title"><h4>Podgląd na dokumentach</h4><p className="muted">Tak dane firmy będą prezentowane w dokumentach.</p></div>
            <div className="firm-document-preview">
              {companyProfile.logoDataUrl && companyProfile.showLogoOnDocuments !== false && <img src={companyProfile.logoDataUrl} alt="Logo firmy" />}
              <strong>{companyProfile.legalName || companyProfile.name || 'Nazwa na dokumentach'}</strong>
              {formatDocumentAddressLines(companyProfile).map((line) => <span key={line}>{line}</span>)}
              {!formatDocumentAddressLines(companyProfile).length && <>
                <span>Ulica i numer</span>
                <span>Kod pocztowy i miasto</span>
              </>}
              <dl>
                <dt>NIP</dt><dd>{companyProfile.nip || '—'}</dd>
                <dt>REGON</dt><dd>{companyProfile.regon || '—'}</dd>
                <dt>KRS</dt><dd>{companyProfile.krs || '—'}</dd>
                <dt>Telefon</dt><dd>{companyProfile.phone || '—'}</dd>
                <dt>Email</dt><dd>{companyProfile.email || '—'}</dd>
                <dt>WWW</dt><dd>{companyProfile.website || '—'}</dd>
              </dl>
            </div>
          </aside>
        </div>
      </div></CompanySettingsPanel>}

      {activeSection === 'interface' && <InterfaceSettingsPanel><div className="settings-config-screen interface-v2-screen">
        <section className="settings-config-card">
          <div className="settings-config-card-header">
            <div><p className="eyebrow">Wygląd</p><h3>Motyw aplikacji</h3><p className="muted">Motyw jest zapamiętywany lokalnie w przeglądarce.</p></div>
          </div>
          <div className="theme-choice-row interface-theme-switch">
            {themeOptions.map((option) => {
              const Icon = option.icon;
              return <button key={option.id} type="button" className={`theme-choice-button ${colorTheme === option.id ? 'active' : ''}`} onClick={() => applyUiThemeCollectionMode(option.id)}><Icon size={16} /><span>{option.label}</span></button>;
            })}
          </div>
        </section>

        <section className="settings-config-card">
          <div className="settings-config-card-header">
            <div><p className="eyebrow">Kolory interfejsu</p><h3>Presety i personalizacja</h3><p className="muted">Zmiany są widoczne natychmiast i zapisywane lokalnie.</p></div>
          </div>

          <div className="ui-theme-toolbar">
            <label className="firm-field">
              Preset kolorów
              <AppSelect
                value={uiThemeLooksCustom ? 'custom-live' : (activeUiTheme?.presetId ?? getDefaultUiThemePresetIdForMode(colorTheme))}
                onChange={(event) => {
                  const next = event.target.value;
                  if (next === 'custom-live') {
                    onChangeActiveUiTheme({
                      presetId: 'custom-live',
                      tokens: normalizeUiThemeTokens(activeUiTheme?.tokens ?? {})
                    });
                    return;
                  }
                  applyUiThemePreset(next);
                }}
              >
                <optgroup label={getColorThemeLabel(colorTheme)}>
                  {uiThemeBuiltinPresetsForCollection.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
                </optgroup>
                <optgroup label="Własne">
                  <option value="custom-live">Własny (bieżący)</option>
                  {uiThemeCustomPresetsForCollection.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
                </optgroup>
              </AppSelect>
            </label>
            <div className="ui-theme-toolbar-preview">
              <div className="ui-theme-preset-palette">{activeThemePreviewPalette.map((color, index) => <span key={`active-palette-${index}`} style={{ background: color }} />)}</div>
              <small>{activeThemePreviewPreset.description || 'Preset kolorystyczny'}</small>
            </div>
          </div>

          <details className="settings-advanced-disclosure">
            <summary><span>Zaawansowana personalizacja kolorów</span><small>Własne kolory i presety</small></summary>
            <div className="settings-advanced-content">
              <div className="ui-theme-actions-row">
                <AppButton variant="primary" size="sm" onClick={saveCustomUiThemePreset}><Save size={14} />Zapisz jako preset</AppButton>
                <AppButton variant="danger" size="sm" onClick={() => selectedUiThemePreset && deleteCustomUiThemePreset(selectedUiThemePreset.id)} disabled={!selectedUiThemePreset || selectedUiThemePreset.builtIn}><Trash2 size={13} />Usuń własny preset</AppButton>
                <AppButton variant="secondary" size="sm" onClick={resetUiThemeToDefaults}><RotateCcw size={14} />Przywróć domyślne</AppButton>
              </div>

              {uiThemeContrastWarnings.length > 0 && <AppNotice variant="warning" title="Słaby kontrast">
                {uiThemeContrastWarnings.map((warning, index) => <div key={`${warning}-${index}`}>{warning}</div>)}
              </AppNotice>}
              {uiThemeNotice && <AppNotice variant="info">{uiThemeNotice}</AppNotice>}

              <div className="ui-theme-token-list">
                {UI_THEME_TOKEN_DEFINITIONS.map((token) => {
                  const tokenValue = activeUiTheme?.tokens?.[token.key] ?? '#000000';
                  return <div key={token.key} className="ui-theme-token-row">
                    <div className="ui-theme-token-meta">
                      <strong>{token.label}</strong>
                      <small>{token.description}</small>
                    </div>
                    <input
                      type="color"
                      className="ui-theme-color-input"
                      value={tokenValue}
                      onChange={(event) => updateUiThemeToken(token.key, event.target.value)}
                      aria-label={`Wybierz kolor: ${token.label}`}
                    />
                    <AppInput
                      value={tokenValue}
                      onChange={(event) => updateUiThemeToken(token.key, event.target.value)}
                      placeholder="#000000"
                    />
                  </div>;
                })}
              </div>

              <div className="ui-theme-save-row">
                <AppInput value={uiThemeNameInput} onChange={(event) => setUiThemeNameInput(event.target.value)} placeholder="Nazwa nowego presetu (dla przycisku „Zapisz jako preset”)" />
              </div>
            </div>
          </details>
        </section>

        <section className="settings-config-card">
          <div className="settings-config-card-header">
            <div><p className="eyebrow">Dashboard</p><h3>Widoczność elementów</h3><p className="muted">Włącz elementy, które mają być widoczne na ekranie głównym.</p></div>
            <AppButton variant="secondary" size="sm" onClick={resetDashboardPreferences}><RotateCcw size={14} />Resetuj</AppButton>
          </div>
          <div className="settings-toggle-grid settings-check-list">
            {DASHBOARD_ITEMS.map((item) => <label className="settings-option-row" key={item.id}>
              <input type="checkbox" checked={dashboardSettings.visible[item.id] !== false} onChange={() => toggleDashboardItem(item.id)} />
              <span><strong>{item.label}</strong></span>
            </label>)}
          </div>
        </section>

        <section className="settings-config-card">
          <div className="settings-config-card-header">
            <div><p className="eyebrow">Tabele</p><h3>Wygląd tabel</h3><p className="muted">Opcjonalne elementy wizualne tabel w modułach FIXER WEB.</p></div>
          </div>
          <div className="settings-toggle-grid">
            <label className="settings-option-row"><input type="checkbox" checked={Boolean(preferences.tableVerticalLines)} onChange={(event) => updatePreference('tableVerticalLines', event.target.checked)} /><span><strong>Pionowe linie w tabelach</strong><small>Pokazuje delikatne linie oddzielające kolumny w tabelach.</small></span></label>
          </div>
        </section>
      </div></InterfaceSettingsPanel>}

      {activeSection === 'dictionaries' && activeSubsInSection === 'clients' && <DictionariesSettingsPanel><div className="settings-pane-grid settings-pane-grid-wide compact-settings-grid">
        {renderClientTypesDictionaryEditor()}
        {renderReadonlyDictionaryEditor('Typy klientów', 'Wartości systemowe używane w kartotece klienta.', ['Firma', 'Osoba prywatna'])}
      </div></DictionariesSettingsPanel>}

      {activeSection === 'dictionaries' && activeSubsInSection === 'equipment' && <DictionariesSettingsPanel><div className="settings-pane-grid settings-pane-grid-wide compact-settings-grid">
        {renderEquipmentDictionaryEditor('category', 'Kategorie sprzętu', 'Lista kategorii widoczna w karcie sprzętu.', equipmentCategories, 'np. Reżyserka, Statyw, Recorder')}
        {renderEquipmentDictionaryEditor('status', 'Statusy sprzętu', 'Lista statusów widoczna w karcie sprzętu i tabelach.', equipmentStatuses, 'np. Do sprawdzenia, Zarezerwowany')}
        {renderEquipmentDictionaryEditor('location', 'Lokalizacje sprzętu', 'Lista lokalizacji widoczna w karcie sprzętu i wyborze sprzętu.', equipmentLocations, 'np. Magazyn A')}
        {renderConfigDictionaryEditor('equipmentConditions', 'Stany techniczne sprzętu', 'Lista stanów technicznych widoczna w karcie sprzętu.')}
      </div></DictionariesSettingsPanel>}

      {activeSection === 'dictionaries' && activeSubsInSection === 'service' && <DictionariesSettingsPanel><div className="settings-pane-grid settings-pane-grid-wide compact-settings-grid">
        {renderServiceDictionaryEditor(SERVICE_DICTIONARY_TYPES.status, 'Statusy zleceń', 'Lista statusów widoczna w module Serwis, filtrach i kartotece.', 'np. Czeka na klienta')}
        {renderServiceDictionaryEditor(SERVICE_DICTIONARY_TYPES.priority, 'Priorytety', 'Lista priorytetów widoczna w kartotece zlecenia.', 'np. Ekspresowy')}
        {renderServiceDictionaryEditor(SERVICE_DICTIONARY_TYPES.customerDeviceCategory, 'Kategorie sprzętu klienta', 'Kategorie używane przy sprzęcie przyjmowanym do serwisu.', 'np. Monitor, Rekorder')}
        {renderServiceDictionaryEditor(SERVICE_DICTIONARY_TYPES.intakeCondition, 'Stany przyjęcia', 'Lista stanów sprzętu klienta przy przyjęciu do serwisu.', 'np. Porysowany')}
        {renderServiceDictionaryEditor(SERVICE_DICTIONARY_TYPES.externalService, 'Serwisy zewnętrzne', 'Lista serwisów, do których może zostać przekazany sprzęt klienta.', 'np. Sony Polska')}
        {renderServiceDictionaryEditor(SERVICE_DICTIONARY_TYPES.progressTemplate, 'Szablony postępów', 'Szybkie wpisy dodawane w historii zgłoszenia.', 'np. Klient poinformowany')}
      </div></DictionariesSettingsPanel>}

      {activeSection === 'users' && isAdmin && <UsersPermissionsPanel isActive={isActive} currentUser={currentUser} />}

      {activeSection === 'documents' && <DocumentsSettingsPanel><div className="documents-settings-pane documents-workspace documents-v2-workspace">
        {isDocumentsMode ? <aside className="documents-nav-panel documents-v2-nav">
          {DOCUMENT_PANELS.map(([id, label, description]) => <button key={id} type="button" className={`documents-nav-item ${documentsMainSection === id ? 'active' : ''}`} onClick={() => openDocumentPanel(id)}>
            <strong>{label}</strong><small>{description}</small>
          </button>)}
        </aside> : <AppTabs className="settings-sub-tabs-bar documents-sub-tabs" aria-label="Dokumenty">
          {DOCUMENT_PANELS.map(([id, label]) => <button key={id} type="button" aria-selected={activeDocumentPanel === id} className={`settings-sub-tab ${activeDocumentPanel === id ? 'active' : ''}`} onClick={() => openDocumentPanel(id)}>{label}</button>)}
        </AppTabs>}
        <div className="documents-detail-panel documents-v2-detail">
          {documentSettingsNotice && <div className="notice firm-save-notice settings-inline-notice">{documentSettingsNotice}</div>}

          {effectiveDocumentPanel === 'company' && <section className="settings-config-card documents-config-card">
            <div className="settings-config-card-header">
              <div><p className="eyebrow">Dokumenty</p><h3>Logo i dane firmy</h3><p className="muted">Zmiana tutaj aktualizuje wszystkie dokumenty i podglądy PDF.</p></div>
              <AppButton variant="primary" size="sm" onClick={() => { saveCompanySettings(); saveDocumentSettingsState(); }} disabled={!appSettingsReady || companySaving || documentSettingsSaving}><Save size={14} />Zapisz</AppButton>
            </div>
            <div className="documents-profile-grid">
              <div className="settings-form-section">
                <div className="settings-section-title"><h4>Dane firmy</h4><p className="muted">Centralne dane używane w każdym dokumencie.</p></div>
                <div className="settings-field-grid two-columns">
                  <label className="firm-field field-wide">Nazwa firmy<AppInput value={companyProfile.name} onChange={(event) => updateCompanyProfile('name', event.target.value)} /></label>
                  <label className="firm-field field-wide">Nazwa na dokumentach<AppInput value={companyProfile.legalName} onChange={(event) => updateCompanyProfile('legalName', event.target.value)} /></label>
                  <label className="firm-field">NIP<AppInput value={companyProfile.nip} onChange={(event) => updateCompanyProfile('nip', event.target.value)} /></label>
                  <label className="firm-field">Telefon<AppInput value={companyProfile.phone} onChange={(event) => updateCompanyProfile('phone', event.target.value)} /></label>
                  <label className="firm-field">E-mail<AppInput value={companyProfile.email} onChange={(event) => updateCompanyProfile('email', event.target.value)} /></label>
                  <label className="firm-field">WWW<AppInput value={companyProfile.website} onChange={(event) => updateCompanyProfile('website', event.target.value)} /></label>
                  <label className="firm-field">Ulica<AppInput value={companyProfile.street} onChange={(event) => updateCompanyProfile('street', event.target.value)} /></label>
                  <label className="firm-field">Nr budynku<AppInput value={companyProfile.buildingNumber} onChange={(event) => updateCompanyProfile('buildingNumber', event.target.value)} /></label>
                  <label className="firm-field">Kod pocztowy<AppInput value={companyProfile.postalCode} onChange={(event) => updateCompanyProfile('postalCode', event.target.value)} /></label>
                  <label className="firm-field">Miasto<AppInput value={companyProfile.city} onChange={(event) => updateCompanyProfile('city', event.target.value)} /></label>
                  <label className="firm-field field-wide">Nagłówek dokumentów<AppTextarea value={companyProfile.documentHeader} onChange={(event) => updateCompanyProfile('documentHeader', event.target.value)} rows={2} /></label>
                  <label className="firm-field field-wide">Stopka dokumentów<AppTextarea value={companyProfile.documentFooter} onChange={(event) => updateCompanyProfile('documentFooter', event.target.value)} rows={2} /></label>
                </div>
              </div>
              <div className="settings-form-section">
                <div className="settings-section-title"><h4>Logo firmy</h4><p className="muted">Logo działa jak obiekt graficzny w projektancie.</p></div>
                <div className="company-logo-row-v2">
                  <div className="firm-logo-preview compact">
                    {companyProfile.logoDataUrl ? <img src={companyProfile.logoDataUrl} alt="Logo firmy" /> : <span>Logo</span>}
                  </div>
                  <div className="firm-logo-actions">
                    <label className="app-button app-button-secondary app-button-sm file-button"><FolderOpen size={14} />Dodaj / zmień<input type="file" accept="image/*" onChange={handleCompanyLogoUpload} /></label>
                    <AppButton variant="secondary" size="sm" onClick={removeCompanyLogo} disabled={!companyProfile.logoDataUrl}>Usuń</AppButton>
                    <label className="settings-check compact-check"><input type="checkbox" checked={companyProfile.showLogoOnDocuments !== false} onChange={(event) => updateCompanyProfile('showLogoOnDocuments', event.target.checked)} />Pokazuj na dokumentach</label>
                  </div>
                </div>
              </div>
            </div>
          </section>}

          {effectiveDocumentPanel === 'numbering' && <section className="settings-config-card documents-config-card">
            <div className="settings-config-card-header">
              <div><p className="eyebrow">Dokumenty</p><h3>Numeracja</h3><p className="muted">Aktualny mechanizm generowania numerów pozostaje bez zmian. Puste prefiksy i formaty nie zostaną zapisane.</p></div>
              <div className="settings-action-row">
                <AppButton variant="secondary" size="sm" onClick={resetDocumentNumberingState}><RotateCcw size={14} />Domyślne</AppButton>
                <AppButton variant="primary" size="sm" onClick={saveDocumentSettingsState} disabled={!appSettingsReady || documentSettingsSaving}><Save size={14} />Zapisz</AppButton>
              </div>
            </div>
            <div className="document-numbering-list documents-numbering-v2">
              {documentNumberingRows.map((row) => {
                const prefixEmpty = !String(row.value.prefix ?? '').trim();
                const formatEmpty = !String(row.value.format ?? '').trim();
                return <div className={`document-numbering-row ${prefixEmpty || formatEmpty ? 'invalid' : ''}`} key={row.key}>
                  <strong>{row.label}</strong>
                  <label className="firm-field">Prefiks<AppInput value={row.value.prefix} onChange={(event) => row.onChange(row.key, 'prefix', event.target.value)} />{prefixEmpty && <small className="settings-field-error">Prefiks jest wymagany.</small>}</label>
                  <label className="firm-field">Format<AppSelect value={row.value.format} onChange={(event) => row.onChange(row.key, 'format', event.target.value)}>{RENTAL_NUMBER_FORMATS.map((format) => <option key={format.value} value={format.value}>{format.label}</option>)}</AppSelect>{formatEmpty && <small className="settings-field-error">Format jest wymagany.</small>}</label>
                  <label className="firm-field">Cyfry<AppInput type="number" min="1" value={row.value.padding ?? 3} onChange={(event) => row.onChange(row.key, 'padding', event.target.value)} /></label>
                  <span className="document-number-preview"><small>Przykład</small>{row.preview}</span>
                </div>;
              })}
            </div>
          </section>}

          {effectiveDocumentPanel === 'agreement' && <section className={`settings-config-card documents-config-card documents-templates-card ${documentTemplateViewMode === 'edit' ? 'documents-templates-card--edit' : 'documents-templates-card--list'}`}>
            {documentTemplateViewMode === 'list' ? <>
              <div className="settings-config-card-header">
                <div>
                  <p className="eyebrow">Szablony dokumentów</p>
                  <h3>Lista szablonów</h3>
                  <p className="muted">Wybierz szablon, aby go edytować, podejrzeć lub przywrócić domyślną wersję.</p>
                </div>
                <div className="documents-template-header-actions">
                  <AppButton variant="secondary" size="sm" onClick={resetAllDocumentTemplates}><RotateCcw size={13} />Przywróć wszystkie domyślne</AppButton>
                  <div className="documents-template-header-menu" ref={templateHeaderToolsRef}>
                    <AppButton
                      variant="secondary"
                      size="sm"
                      title="Import i eksport szablonów"
                      aria-label="Import i eksport szablonów"
                      aria-expanded={templateHeaderToolsOpen}
                      aria-haspopup="menu"
                      onClick={() => {
                        setTemplateRowMenuTypeId(null);
                        setTemplateHeaderToolsOpen((current) => !current);
                      }}
                    ><Download size={13} />Import/Eksport</AppButton>
                    {templateHeaderToolsOpen && <div className="documents-template-header-menu-panel" role="menu" aria-label="Import i eksport szablonów">
                      <button type="button" role="menuitem" className="documents-template-row-menu-item" title="Eksport JSON" aria-label="Eksport JSON" onClick={() => { exportDocumentTemplatesJson(); setTemplateHeaderToolsOpen(false); }}><Download size={14} /><span>Eksport JSON</span></button>
                      <button type="button" role="menuitem" className="documents-template-row-menu-item" title="Import JSON" aria-label="Import JSON" onClick={() => { documentTemplateImportInputRef.current?.click(); setTemplateHeaderToolsOpen(false); }}><FolderOpen size={14} /><span>Import JSON</span></button>
                    </div>}
                    <input ref={documentTemplateImportInputRef} type="file" accept="application/json,.json" onChange={importDocumentTemplatesJson} className="backup-file-input" />
                  </div>
                </div>
              </div>
              <div className="data-table-shell documents-template-catalog">
                <table className="data-table documents-template-table">
                  <colgroup>
                    <col className="documents-template-col-lp" />
                    <col className="documents-template-col-name" />
                    <col className="documents-template-col-type" />
                    <col className="documents-template-col-modified" />
                    <col className="documents-template-col-actions" />
                  </colgroup>
                  <thead><tr><th>LP</th><th>Nazwa</th><th>Zmiany</th><th>Akcje</th></tr></thead>
                  <tbody>
                    {DOCUMENT_TEMPLATE_TYPES.map((type, index) => {
                      const isDirty = templateDirtyByType[type.id];
                      return <tr key={type.id}>
                        <td className="documents-template-cell-lp">{index + 1}</td>
                        <td>{type.label}</td>
                        <td>{isDirty ? 'Niezapisane zmiany' : '—'}</td>
                        <td className="documents-template-row-actions">
                          <DocumentTemplateRowActions
                            type={type}
                            menuOpen={templateRowMenuTypeId === type.id}
                            onToggleMenu={() => {
                              setTemplateHeaderToolsOpen(false);
                              setTemplateRowMenuTypeId((current) => current === type.id ? null : type.id);
                            }}
                            onEdit={() => openTemplateEditor(type.id)}
                            onPreview={() => openDocumentTemplatePreview(type.id)}
                            onDuplicate={() => duplicateDocumentTemplate(type)}
                            onResetDefault={() => resetDocumentTemplate(type)}
                          />
                        </td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>
            </> : <>
              <div className="settings-config-card-header">
                <div>
                  <p className="eyebrow">Edycja szablonu</p>
                  <h3>{currentTemplateType.label}</h3>
                  <p className="muted">{currentTemplateType.description}</p>
                  {currentTemplateHasUnsavedChanges && <p className="document-template-unsaved-indicator">● Niezapisane zmiany</p>}
                </div>
                <div className="settings-action-row">
                  <AppButton variant="secondary" size="sm" onClick={requestReturnToTemplateList}><ChevronLeft size={14} />Wróć do listy</AppButton>
                  <AppButton variant="secondary" size="sm" onClick={resetCurrentDocumentTemplate}><RotateCcw size={13} />Przywróć domyślny</AppButton>
                  <AppButton variant="primary" size="sm" onClick={() => saveDocumentTemplateDrafts('Zapisano szablon dokumentu.')} disabled={!appSettingsReady || !currentTemplateHasUnsavedChanges}><Save size={13} />Zapisz szablon</AppButton>
                </div>
              </div>

              <div className="document-template-editor-layout">
                <div className="document-template-editor-toolbar">
                  <label className="firm-field document-template-type-picker">
                    Typ dokumentu
                    <AppSelect value={activeDocumentTemplateType} onChange={(event) => requestTemplateTypeSwitch(event.target.value)}>
                      {DOCUMENT_TEMPLATE_TYPES.map((type) => <option key={type.id} value={type.id}>{type.label}</option>)}
                    </AppSelect>
                  </label>
                </div>

                <div className="agreement-subtabs">
                  {[
                    ['content', 'Treść'],
                    ['sections', 'Sekcje'],
                    ['columns', 'Kolumny tabel'],
                    ['variables', 'Zmienne'],
                    ['preview', 'Podgląd']
                  ].map(([id, label]) => <button key={id} type="button" className={`agreement-subtab ${activeAgreementTab === id ? 'active' : ''}`} onClick={() => setActiveAgreementTab(id)}>{label}</button>)}
                </div>

                <div className="document-template-editor-scroll">
                  {activeAgreementTab === 'content' && <div className="document-section-content compact-document-form">
                    <div className="settings-form-section">
                      <label className="firm-field">Tytuł dokumentu<AppInput value={currentDocumentTemplate.title} onChange={(event) => updateCurrentDocumentTemplate((template) => ({ ...template, title: event.target.value }))} /></label>
                      <label className="firm-field">Nagłówek<AppTextarea value={currentDocumentTemplate.headerText} onChange={(event) => updateCurrentDocumentTemplate((template) => ({ ...template, headerText: event.target.value }))} rows={3} /></label>
                      <label className="firm-field">Tekst wstępny<AppTextarea value={currentDocumentTemplate.introText} onChange={(event) => updateCurrentDocumentTemplate((template) => ({ ...template, introText: event.target.value }))} rows={3} /></label>
                      <label className="firm-field">Sekcja „Wydający”<AppTextarea value={currentDocumentTemplate.issuerText} onChange={(event) => updateCurrentDocumentTemplate((template) => ({ ...template, issuerText: event.target.value }))} rows={4} /></label>
                      <label className="firm-field">Sekcja „Biorący”<AppTextarea value={currentDocumentTemplate.borrowerText} onChange={(event) => updateCurrentDocumentTemplate((template) => ({ ...template, borrowerText: event.target.value }))} rows={4} /></label>
                      <label className="firm-field">Treść warunków<AppTextarea value={currentDocumentTemplate.termsText} onChange={(event) => updateCurrentDocumentTemplate((template) => ({ ...template, termsText: event.target.value }))} rows={6} /></label>
                      <label className="firm-field">Stopka<AppTextarea value={currentDocumentTemplate.footerText} onChange={(event) => updateCurrentDocumentTemplate((template) => ({ ...template, footerText: event.target.value }))} rows={3} /></label>
                      <div className="settings-field-grid two-columns">
                        <label className="firm-field">Podpis lewy<AppInput value={currentDocumentTemplate.signatureIssuer} onChange={(event) => updateCurrentDocumentTemplate((template) => ({ ...template, signatureIssuer: event.target.value }))} /></label>
                        <label className="firm-field">Podpis prawy<AppInput value={currentDocumentTemplate.signatureBorrower} onChange={(event) => updateCurrentDocumentTemplate((template) => ({ ...template, signatureBorrower: event.target.value }))} /></label>
                      </div>
                    </div>
                  </div>}

                  {activeAgreementTab === 'sections' && <div className="document-section-content">
                    <div className="document-column-list compact-column-list">
                      {(currentDocumentTemplate.sectionOrder ?? DEFAULT_SHARED_TEMPLATE_SECTION_ORDER).map((sectionId, index) => {
                        const labels = {
                          header: 'Nagłówek',
                          intro: 'Wstęp',
                          issuer: 'Wydający',
                          borrower: 'Biorący',
                          period: 'Okres',
                          equipment: 'Tabela pozycji',
                          terms: 'Warunki',
                          signatures: 'Podpisy',
                          footer: 'Stopka'
                        };
                        const active = currentDocumentTemplate.sectionVisibility?.[sectionId] !== false;
                        return <div key={sectionId} className="document-column-row compact">
                          <label className="settings-check"><input type="checkbox" checked={active} onChange={() => updateCurrentDocumentTemplate((template) => ({ ...template, sectionVisibility: { ...template.sectionVisibility, [sectionId]: !active } }))} /><span>{labels[sectionId] ?? sectionId}</span></label>
                          <div className="dictionary-row-actions dictionary-icon-actions">
                            <button type="button" className="dictionary-icon-button" onClick={() => updateCurrentDocumentTemplate((template) => {
                              const order = [...template.sectionOrder];
                              const source = order.indexOf(sectionId);
                              const target = source - 1;
                              if (source < 0 || target < 0) return template;
                              const [moved] = order.splice(source, 1);
                              order.splice(target, 0, moved);
                              return { ...template, sectionOrder: order };
                            })} disabled={index === 0} aria-label="Przenieś wyżej"><ArrowUp size={14} /></button>
                            <button type="button" className="dictionary-icon-button" onClick={() => updateCurrentDocumentTemplate((template) => {
                              const order = [...template.sectionOrder];
                              const source = order.indexOf(sectionId);
                              const target = source + 1;
                              if (source < 0 || target >= order.length) return template;
                              const [moved] = order.splice(source, 1);
                              order.splice(target, 0, moved);
                              return { ...template, sectionOrder: order };
                            })} disabled={index === (currentDocumentTemplate.sectionOrder ?? DEFAULT_SHARED_TEMPLATE_SECTION_ORDER).length - 1} aria-label="Przenieś niżej"><ArrowDown size={14} /></button>
                          </div>
                        </div>;
                      })}
                    </div>
                  </div>}

                  {activeAgreementTab === 'columns' && <div className="document-section-content">
                    <div className="documents-subheader">
                      <strong>Kolumny tabeli</strong>
                    </div>
                    <div className="document-column-list compact-column-list">
                      {(currentDocumentTemplate.columns ?? []).map((column, index) => <div key={column.key} className="document-column-row compact">
                        <label className="settings-check"><input type="checkbox" checked={column.enabled !== false} onChange={() => updateCurrentDocumentTemplate((template) => ({ ...template, columns: template.columns.map((item) => item.key === column.key ? { ...item, enabled: item.enabled === false } : item) }))} /><span>{column.label}</span></label>
                        <div className="dictionary-row-actions dictionary-icon-actions">
                          <button type="button" className="dictionary-icon-button" onClick={() => updateCurrentDocumentTemplate((template) => {
                            const list = [...template.columns];
                            const source = list.findIndex((item) => item.key === column.key);
                            const target = source - 1;
                            if (source < 0 || target < 0) return template;
                            const [moved] = list.splice(source, 1);
                            list.splice(target, 0, moved);
                            return { ...template, columns: list };
                          })} disabled={index === 0} aria-label="Przenieś wyżej"><ArrowUp size={14} /></button>
                          <button type="button" className="dictionary-icon-button" onClick={() => updateCurrentDocumentTemplate((template) => {
                            const list = [...template.columns];
                            const source = list.findIndex((item) => item.key === column.key);
                            const target = source + 1;
                            if (source < 0 || target >= list.length) return template;
                            const [moved] = list.splice(source, 1);
                            list.splice(target, 0, moved);
                            return { ...template, columns: list };
                          })} disabled={index === currentDocumentTemplate.columns.length - 1} aria-label="Przenieś niżej"><ArrowDown size={14} /></button>
                        </div>
                      </div>)}
                    </div>
                  </div>}

                  {activeAgreementTab === 'variables' && <div className="document-section-content">
                    <div className="documents-subheader">
                      <strong>Dostępne zmienne</strong>
                      {copiedTemplateVariable && <span className="muted">Skopiowano: {copiedTemplateVariable}</span>}
                    </div>
                    <div className="document-column-list compact-column-list">
                      {currentTemplateType.variables.map((variable) => <button key={variable.key} type="button" className="backup-action-button template-variable-button" onClick={() => copyAgreementVariable(variable.key)}>
                        <span><strong>{variable.key}</strong><small>{variable.description}</small></span>
                      </button>)}
                    </div>
                  </div>}

                  {activeAgreementTab === 'preview' && <div className="document-section-content document-preview-tab">
                    <div className="documents-card-header-row">
                      <div><strong>Podgląd i eksport</strong><p className="muted">Podgląd A4 w osobnym oknie z zoomem i pełną skalą.</p></div>
                      <div className="settings-action-row">
                        <AppButton variant="secondary" size="sm" onClick={() => setAgreementPreviewOpen(true)}><FileText size={14} />Podgląd</AppButton>
                        <AppButton variant="secondary" size="sm" onClick={() => { printHtmlInIframe(currentDocumentTemplatePreviewHtml); addPdfArchiveRow({ type: currentTemplateType.label, number: templatePreviewContext.documentNumber, relation: 'Szablony dokumentów' }); }}><FileText size={14} />Generuj PDF</AppButton>
                        <AppButton variant="secondary" size="sm" onClick={() => { printHtmlInIframe(currentDocumentTemplatePreviewHtml); addPdfArchiveRow({ type: currentTemplateType.label, number: templatePreviewContext.documentNumber, relation: 'Szablony dokumentów' }); }}><Printer size={14} />Drukuj</AppButton>
                        <AppButton variant="primary" size="sm" onClick={() => { printHtmlInIframe(currentDocumentTemplatePreviewHtml); addPdfArchiveRow({ type: currentTemplateType.label, number: templatePreviewContext.documentNumber, relation: 'Szablony dokumentów' }); }}><Download size={14} />Pobierz</AppButton>
                      </div>
                    </div>
                  </div>}
                </div>
              </div>
            </>}

            {agreementPreviewOpen && <DocumentPreviewModal
              title={`Podgląd: ${currentTemplateType.label}`}
              html={currentDocumentTemplatePreviewHtml}
              onClose={() => setAgreementPreviewOpen(false)}
              onGeneratePdf={() => { printHtmlInIframe(currentDocumentTemplatePreviewHtml); addPdfArchiveRow({ type: currentTemplateType.label, number: templatePreviewContext.documentNumber, relation: 'Podgląd szablonu' }); }}
              onPrint={() => { printHtmlInIframe(currentDocumentTemplatePreviewHtml); addPdfArchiveRow({ type: currentTemplateType.label, number: templatePreviewContext.documentNumber, relation: 'Podgląd szablonu' }); }}
              onDownload={() => { printHtmlInIframe(currentDocumentTemplatePreviewHtml); addPdfArchiveRow({ type: currentTemplateType.label, number: templatePreviewContext.documentNumber, relation: 'Podgląd szablonu' }); }}
            />}
          </section>}

          {effectiveDocumentPanel === 'designer' && <section className="settings-config-card documents-config-card documents-designer-launch-card">
            <div className="settings-config-card-header">
              <div><p className="eyebrow">Projektant dokumentów</p><h3>Projektant A4</h3><p className="muted">Pełnoekranowy edytor z kartką A4 na środku, biblioteką elementów i panelem właściwości. Dokument jest zawsze głównym obszarem pracy.</p></div>
              <AppButton variant="primary" size="sm" onClick={() => setDocumentsDesignerFullscreen(true)}><FileText size={14} />Otwórz projektant</AppButton>
            </div>
          </section>}

          {effectiveDocumentPanel === 'archive' && <section className="settings-config-card documents-config-card">
            <div className="settings-config-card-header">
              <div><p className="eyebrow">Dokumenty</p><h3>Archiwum PDF</h3><p className="muted">Historia wygenerowanych dokumentów PDF z modułu Dokumenty.</p></div>
            </div>
            <div className="data-table-shell">
              <table className="data-table">
                <thead><tr><th>LP</th><th>Typ dokumentu</th><th>Numer</th><th>Data utworzenia</th><th>Powiązanie</th><th>Utworzył</th><th>Akcje</th></tr></thead>
                <tbody>
                  {pdfArchiveRows.length === 0 && <tr><td colSpan="7">Archiwum jest puste. Dodawanie wpisów następuje przy generowaniu PDF w module Dokumenty.</td></tr>}
                  {pdfArchiveRows.map((row, index) => <tr key={row.id}>
                    <td>{index + 1}</td>
                    <td>{row.type}</td>
                    <td>{row.number}</td>
                    <td>{new Date(row.createdAt).toLocaleString('pl-PL')}</td>
                    <td>{row.relation}</td>
                    <td>{row.createdBy}</td>
                    <td>
                      <div className="settings-action-row">
                        <AppButton variant="secondary" size="sm" onClick={() => setDocumentSettingsNotice('Podgląd PDF dla wpisów archiwalnych będzie dostępny po podłączeniu trwałego pliku.')}>Podgląd PDF</AppButton>
                        <AppButton variant="secondary" size="sm" onClick={() => setDocumentSettingsNotice('Pobieranie PDF dla wpisów archiwalnych będzie dostępne po podłączeniu trwałego pliku.')}>Pobierz PDF</AppButton>
                        <AppButton variant="danger" size="sm" onClick={() => deletePdfArchiveRow(row.id)}>Usuń</AppButton>
                      </div>
                    </td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          </section>}
        </div>
        {documentsDesignerFullscreen && <div className="documents-designer-fullscreen">
          <DocumentDesignerPanel
            fullscreen
            onClose={() => setDocumentsDesignerFullscreen(false)}
            companyProfile={companyProfile}
            previewContext={templatePreviewContext}
            onNotice={setDocumentSettingsNotice}
            onGeneratePdf={addPdfArchiveRow}
          />
        </div>}
      </div></DocumentsSettingsPanel>}

      {activeSection === 'system' && <SystemSettingsPanel><div className="documents-settings-pane documents-workspace documents-v2-workspace settings-subsystem-workspace system-subsystem-workspace">
        <aside className="documents-nav-panel documents-v2-nav settings-subsystem-nav">
          {[
            ['backup', 'Backup', 'Pełna kopia danych'],
            ['restore', 'Restore', 'Przywracanie z pliku'],
            ['csv', 'Eksport CSV', 'Szybkie eksporty tabel']
          ].map(([id, label, description]) => <button key={id} type="button" className={`documents-nav-item ${activeSystemPanel === id ? 'active' : ''}`} onClick={() => setActiveSystemPanel(id)}>
            <strong>{label}</strong><small>{description}</small>
          </button>)}
        </aside>
        <div className="documents-detail-panel documents-v2-detail settings-subsystem-detail">
          {backupNotice && <div className="notice firm-save-notice settings-inline-notice">{backupNotice}</div>}
          <input ref={restoreInputRef} type="file" accept="application/json,.json" onChange={handleRestoreFile} className="backup-file-input" />

          {activeSystemPanel === 'backup' && <section className="settings-config-card system-config-card">
            <div className="settings-config-card-header">
              <div><p className="eyebrow">System</p><h3>Backup</h3><p className="muted">Pełna kopia danych, relacji i ustawień programu do jednego pliku JSON.</p></div>
            </div>
            <div className="system-action-grid">
              <div className="system-backup-card">
                <strong>Pełna kopia zapasowa</strong>
                <p className="muted">{isBackupAdmin ? 'Plik obejmuje wszystkie dane programu: także notatki, czat, użytkowników i wzory umów.' : 'Kopię zapasową może zrobić tylko administrator.'}</p>
                <AppButton variant="primary" onClick={() => createBackupFile()} disabled={backupBusy || !isBackupAdmin}><Download size={16} />Utwórz pełną kopię</AppButton>
              </div>
              <div className="system-info-panel">
                <strong>Zakres kopii</strong>
                <p className="muted">Backup obejmuje wszystkie aktualnie obsługiwane obszary danych w FIXER WEB.</p>
                <div className="backup-scope-list compact-scope-list">
                  {BACKUP_INCLUDED_TABLES.map((table) => <span key={table}>{formatBackupTableLabel(table)}</span>)}
                </div>
              </div>
            </div>
          </section>}

          {activeSystemPanel === 'restore' && <section className="settings-config-card system-config-card">
            <div className="settings-config-card-header">
              <div><p className="eyebrow">System</p><h3>Restore</h3><p className="muted">Przywracanie danych z pliku backupu. Przed nadpisaniem danych pojawi się potwierdzenie.</p></div>
            </div>
            <div className="system-action-grid one-column">
              <div className="system-backup-card">
                <strong>Przywróć z pliku kopii</strong>
                <p className="muted">{isBackupAdmin ? 'Po wybraniu pliku program pokaże podsumowanie i poprosi o potwierdzenie.' : 'Przywracać kopię może tylko administrator.'}</p>
                <AppButton variant="secondary" onClick={() => restoreInputRef.current?.click()} disabled={backupBusy || !isBackupAdmin}><FolderOpen size={16} />Wybierz plik kopii…</AppButton>
              </div>
              <div className="system-warning-panel">
                <strong>Bezpieczny import</strong>
                <p>Przywracanie niczego nie kasuje. Wpisy z kopii wracają na swoje miejsce, a wpisy dodane później zostają. Przed każdym przywróceniem program sam zapisuje kopię obecnego stanu (poniżej).</p>
              </div>
              {isSupabaseConfigured && isBackupAdmin && <div className="system-info-panel">
                <strong>Kopie automatyczne</strong>
                <p className="muted">Stan danych sprzed ostatnich przywróceń (10 ostatnich). Pobrany plik można przywrócić jak zwykły backup.</p>
                {backupSnapshots.length === 0
                  ? <p className="muted">Brak kopii automatycznych.</p>
                  : <div className="backup-scope-list">
                    {backupSnapshots.map((snapshot) => <AppButton key={snapshot.id} variant="secondary" size="sm" onClick={() => downloadSnapshotFile(snapshot.id)} disabled={backupBusy}>
                      {new Date(snapshot.created_at).toLocaleString('pl-PL')}{snapshot.created_by_name ? ` · ${snapshot.created_by_name}` : ''}
                    </AppButton>)}
                  </div>}
              </div>}
            </div>
          </section>}

          {activeSystemPanel === 'csv' && <section className="settings-config-card system-config-card">
            <div className="settings-config-card-header">
              <div><p className="eyebrow">System</p><h3>Eksport CSV</h3><p className="muted">Szybki eksport danych operacyjnych do arkuszy. Format eksportu pozostaje bez zmian.</p></div>
            </div>
            <div className="backup-csv-grid system-csv-grid">
              <AppButton variant="secondary" size="sm" onClick={() => exportBackupCsv('clients')} disabled={backupBusy}>Klienci CSV</AppButton>
              <AppButton variant="secondary" size="sm" onClick={() => exportBackupCsv('equipment')} disabled={backupBusy}>Sprzęt CSV</AppButton>
              <AppButton variant="secondary" size="sm" onClick={() => exportBackupCsv('rentals')} disabled={backupBusy}>Wypożyczenia CSV</AppButton>
              <AppButton variant="secondary" size="sm" onClick={() => exportBackupCsv('service')} disabled={backupBusy}>Serwis CSV</AppButton>
              <AppButton variant="secondary" size="sm" onClick={() => exportBackupCsv('organizer')} disabled={backupBusy}>Zadania CSV</AppButton>
            </div>
          </section>}

          {activeSystemPanel === 'diagnostics' && <section className="settings-config-card system-config-card">
            <div className="settings-config-card-header">
              <div><p className="eyebrow">System</p><h3>Diagnostyka</h3><p className="muted">Krótki, użytkowy przegląd konfiguracji administracyjnej bez technicznych tabel.</p></div>
            </div>
            <div className="system-diagnostics-grid">
              <div className="system-diagnostic-row"><strong>Backup</strong><span>{BACKUP_INCLUDED_TABLES.length} obszarów danych w pełnej kopii</span></div>
              <div className="system-diagnostic-row"><strong>Eksport CSV</strong><span>Klienci, Sprzęt, Wypożyczenia, Serwis i Zadania</span></div>
              <div className="system-diagnostic-row"><strong>Kalendarz</strong><span>{CALENDAR_SOURCES.length} źródeł skonfigurowanych w Integracjach</span></div>
              <div className="system-diagnostic-row"><strong>Ustawienia lokalne</strong><span>Preferencje interfejsu i dokumentów są przechowywane lokalnie zgodnie z dotychczasowym mechanizmem.</span></div>
            </div>
          </section>}
        </div>
      </div></SystemSettingsPanel>}

      {activeSection === 'dictionaries' && activeSubsInSection === 'rentals' && <DictionariesSettingsPanel><div className="settings-pane-grid settings-pane-grid-wide compact-settings-grid">
        {renderConfigDictionaryEditor('rentalTypes', 'Typy wypożyczeń', 'Lista typów widoczna w kartotece wypożyczenia.')}
        {renderConfigDictionaryEditor('returnConditions', 'Stany zwrotu', 'Lista stanów widoczna w oknie rejestracji zwrotu.')}
        {renderReadonlyDictionaryEditor('Statusy wypożyczeń', 'Statusy systemowe widoczne w tabelach i na Dashboardzie.', ['Aktywne', 'Częściowo zwrócone', 'Zwrócone', 'Po terminie'], { supportsColor: true })}
      </div></DictionariesSettingsPanel>}

      {activeSection === 'dictionaries' && activeSubsInSection === 'projects' && <DictionariesSettingsPanel><div className="settings-pane-grid settings-pane-grid-wide compact-settings-grid">
        {renderOrganizerCategoryDictionaryEditor()}
        {renderReadonlyDictionaryEditor('Statusy zadań i projektów', 'Wspólne statusy systemowe w module Zadania i projekty.', WORK_STATUSES, { supportsColor: true })}
        {renderWorkPriorityDictionaryEditor()}
        <div className="settings-card compact-admin-card">
          <h3>Numeracja projektów</h3>
          <p className="muted">Numerację projektów można skonfigurować w sekcji <strong>Dokumenty → Numeracja</strong>.</p>
        </div>
      </div></DictionariesSettingsPanel>}

      {activeSection === 'styleguide' && <StyleGuidePanel />}

      {activeSection === 'integrations' && <IntegrationsSettingsPanel><div className="documents-settings-pane documents-workspace documents-v2-workspace settings-subsystem-workspace integration-subsystem-workspace">
        <aside className="documents-nav-panel documents-v2-nav settings-subsystem-nav">
          {[
            ['calendar', 'Kalendarz', 'Źródła, kolory i widoczność']
          ].map(([id, label, description]) => <button key={id} type="button" className={`documents-nav-item ${activeIntegrationPanel === id ? 'active' : ''}`} onClick={() => setActiveIntegrationPanel(id)}>
            <strong>{label}</strong><small>{description}</small>
          </button>)}
        </aside>
        <div className="documents-detail-panel documents-v2-detail settings-subsystem-detail">
          {activeIntegrationPanel === 'calendar' && <section className="settings-config-card integration-config-card">
            <div className="settings-config-card-header">
              <div><p className="eyebrow">Integracje</p><h3>Kalendarz</h3><p className="muted">Domyślna widoczność i kolor każdego źródła kalendarza. Ustawienia są zapisywane dotychczasowym mechanizmem.</p></div>
              <AppButton variant="secondary" size="sm" onClick={resetCalendarSourceSettings}><RotateCcw size={14} />Domyślne</AppButton>
            </div>
            <div className="calendar-source-settings-grid integrations-calendar-grid">
              {CALENDAR_SOURCES.map((source) => {
                const settings = calendarSourceSettings[source.id] ?? {};
                const color = settings.color || DEFAULT_CALENDAR_SOURCE_COLORS[source.id];
                return <div className="calendar-source-settings-card-item integration-source-card" key={source.id}>
                  <div className="calendar-source-preview" style={{ borderColor: color }}>
                    <span style={{ background: color }} />
                    <strong>{source.label}</strong>
                  </div>
                  <label className="settings-check calendar-source-default-toggle">
                    <input type="checkbox" checked={settings.enabledByDefault !== false} onChange={(event) => updateCalendarSourceSetting(source.id, 'enabledByDefault', event.target.checked)} />
                    Widoczność
                  </label>
                  <label className="calendar-source-color-field">
                    Kolor źródła
                    <AppInput className="system-color-input" type="color" value={color} onChange={(event) => updateCalendarSourceSetting(source.id, 'color', event.target.value)} />
                  </label>
                </div>;
              })}
            </div>
          </section>}
        </div>
      </div></IntegrationsSettingsPanel>}

      {restoreCandidate && <ModalFrame
        className="backup-restore-modal"
        eyebrow="Kopie bezpieczeństwa"
        title="Przywrócić backup?"
        description={`Plik: ${restoreCandidate.fileName}. Wpisy z kopii wrócą na swoje miejsce, a wpisy dodane później zostaną. Nic nie zostanie skasowane.`}
        onClose={() => setRestoreCandidate(null)}
        footer={<>
          <ButtonSecondary onClick={() => setRestoreCandidate(null)} disabled={backupBusy}>Anuluj</ButtonSecondary>
          <ButtonSecondary onClick={() => restoreBackupFromCandidate(false)} disabled={backupBusy}>Nie</ButtonSecondary>
          <ButtonPrimary onClick={() => restoreBackupFromCandidate(true)} disabled={backupBusy}>Tak</ButtonPrimary>
        </>}
      >
        <div className="backup-restore-question">
          <strong>Czy wykonać kopię obecnych danych przed importem?</strong>
          <p>Opcja „Tak” zapisze dodatkowo aktualny stan do pliku JSON na tym komputerze. Niezależnie od wyboru program zapisze też kopię automatyczną w bazie.</p>
        </div>
      </ModalFrame>}

      </SettingsSectionShell>
    </div>
    {pendingTemplateExitAction && <ModalFrame
      className="confirm-dialog"
      title="Masz niezapisane zmiany."
      onClose={cancelTemplateExit}
      footer={<>
        <ButtonSecondary size="sm" onClick={cancelTemplateExit}>Anuluj</ButtonSecondary>
        <ButtonSecondary size="sm" onClick={confirmTemplateExitWithDiscard}>Odrzuć</ButtonSecondary>
        <ButtonPrimary size="sm" onClick={confirmTemplateExitWithSave}>Zapisz</ButtonPrimary>
      </>}
    >
      <p className="confirm-dialog-message">Przed opuszczeniem widoku zapisz zmiany albo je odrzuć.</p>
    </ModalFrame>}
    {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
  </div>;
}
