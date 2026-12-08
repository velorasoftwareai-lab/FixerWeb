import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, DatabaseBackup, LayoutDashboard, CalendarDays, MoreHorizontal, SlidersHorizontal, Copy, Download, FileText, FolderOpen, RotateCcw, Save, ShieldCheck, Trash2, Sun, Moon, SunMoon, List, Palette } from 'lucide-react';
import { AppButton, AppInput, AppSelect, AppTabs, AppTextarea, ButtonPrimary, ButtonSecondary, ModalFrame, AppNotice } from '../../design-system';

const DOCUMENT_PANELS = [
  ['templates', 'Wzory dokumentów', 'Wygląd i treść umów, protokołów i dokumentów serwisu'],
  ['numbering', 'Numeracja', 'Formaty numerów dla każdego typu dokumentu'],
  ['company', 'Logo i dane firmy', 'Jedno źródło danych dla wszystkich dokumentów']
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
import { formatDocumentNumber, getDocumentSettings, persistDocumentSettings, saveDocumentSettings } from '../../documents/documentSettings.js';
import { DEFAULT_DOCUMENT_SETTINGS } from '../../documents/documentTemplates.js';
import { DEFAULT_CONFIG_DICTIONARIES, DEFAULT_RENTAL_NUMBERING, RENTAL_NUMBER_FORMATS, formatRentalNumber, getConfigDictionaries, getRentalNumberingSettings, normalizeConfigDictionary, persistRentalNumberingSettings, saveConfigDictionaries, saveRentalNumberingSettings } from '../../documents/numbering.js';
import { CALENDAR_ACTIVE_SOURCES_STORAGE_KEY, CALENDAR_SOURCES, DEFAULT_CALENDAR_SOURCE_COLORS, getCalendarSourceSettings, saveCalendarSourceSettings } from '../calendar/calendarHelpers.js';
import { DEFAULT_CLIENT_TYPES, getClientTypes, saveClientTypes } from '../clients/clientTypes.js';
import { DASHBOARD_ITEMS, getDashboardSettings, resetDashboardSettings, saveDashboardSettings } from '../dashboard/dashboardHelpers.js';
import { formatDocumentAddressLines } from '../rentals/rentalAgreement.js';
import { DictionaryEditor } from './DictionaryEditor.jsx';
import { DocumentTemplatesPanel } from './DocumentTemplatesPanel.jsx';
import { StyleGuidePanel } from './StyleGuidePanel.jsx';
import { DEFAULT_COMPANY_PROFILE, getCompanyProfile, isEmptyCompanyProfile, persistCompanyProfile, saveCompanyProfile } from './companyProfile.js';
import { CompanySettingsPanel, DictionariesSettingsPanel, DocumentsSettingsPanel, IntegrationsSettingsPanel, InterfaceSettingsPanel, SettingsNavigation, SettingsSearch, SettingsSectionShell, SystemSettingsPanel } from './settingsLayout.jsx';
import { askConfirm, ConfirmDialog, showMessage } from '../../shared/dialogs.jsx';
import { downloadTextFile } from '../../shared/exportTable.js';
import { getStoredJson } from '../../shared/storage.js';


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
    ? [{ id: 'documents', label: 'Dokumenty', icon: FileText, description: 'Wzory dokumentów, numeracja i dane firmy.' }]
    : [
      { id: 'company', group: 'Firma', label: 'Dane firmy', icon: Building2, description: 'Nazwa, adres, kontakt i logo. Te dane trafiają na wszystkie dokumenty.' },
      { id: 'documents', group: 'Firma', label: 'Dokumenty', icon: FileText, description: 'Wygląd i treść umów, protokołów i dokumentów serwisu, numeracja.' },
      { id: 'dictionaries', group: 'Praca', label: 'Słowniki', icon: List, description: 'Listy wyboru w modułach: statusy, kategorie, priorytety, lokalizacje.' },
      { id: 'dashboard', group: 'Praca', label: 'Pulpit', icon: LayoutDashboard, description: 'Które kafelki i listy widać na ekranie startowym.' },
      { id: 'integrations', group: 'Praca', label: 'Kalendarz', icon: CalendarDays, description: 'Co pokazuje kalendarz i w jakim kolorze.' },
      { id: 'interface', group: 'Wygląd', label: 'Motyw i kolory', icon: SlidersHorizontal, description: 'Jasny lub ciemny motyw, kolory programu i wygląd tabel. Zapisywane w tej przeglądarce.' },
      { id: 'styleguide', group: 'Wygląd', label: 'Wzornik', icon: Palette, description: 'Standard wyglądu: czcionki, przyciski, pola, kolory. Wszystkie moduły używają tylko tych elementów.' },
      { id: 'system', group: 'Dane i dostęp', label: 'Kopie i eksport', icon: DatabaseBackup, description: 'Kopia zapasowa całego programu, przywracanie z pliku i eksport tabel do arkusza.' },
      ...(isAdmin ? [{ id: 'users', group: 'Dane i dostęp', label: 'Użytkownicy', icon: ShieldCheck, description: 'Konta, role i uprawnienia osób korzystających z programu.' }] : [])
    ];
  const [activeSection, setActiveSection] = useState(isDocumentsMode ? 'documents' : 'company');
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
  const [printDocsDirty, setPrintDocsDirty] = useState(false);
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


  const updateRentalNumbering = (key, value) => {
    setRentalNumbering((current) => ({ ...current, [key]: value }));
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
    if (activeSection === 'system') loadBackupSnapshots();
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
      showMessage('Wybierz plik graficzny logo, np. PNG, JPG albo SVG.');
      event.target.value = '';
      return;
    }
    if (file.size > 1500 * 1024) {
      showMessage('Logo jest za duże. Wybierz plik do 1,5 MB.');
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
      documentCompany: { section: 'company' },
      designer: { section: 'documents', documentPanel: 'agreement' },
      documentDesigner: { section: 'documents', documentPanel: 'agreement' },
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
    if (!(await askConfirm({ title: 'Przywrócić domyślną listę?', confirmLabel: 'Przywróć', variant: 'primary' }))) return;
    const { error, local } = await resetClientTypesRecords(DEFAULT_CLIENT_TYPES);
    if (error) {
      showMessage('Nie udało się zapisać ustawienia. Program zachowa lokalną listę zapasową.');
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
      if (!(await askConfirm({ title: `Usunąć pozycję: ${item.name}?`, message: 'Jeśli była używana w starych rekordach, lepiej zostawić ją na liście.', confirmLabel: 'Usuń' }))) return;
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

  const documentNumberingRows = [
    { key: 'rentals', label: 'Wypożyczenia', value: rentalNumbering, onChange: (_key, field, value) => updateRentalNumbering(field, value), preview: formatRentalNumber(rentalNumbering, 1, new Date('2026-06-03T12:00:00')) },
    { key: 'returns', label: 'Protokoły zwrotu', value: documentSettings.numbering.returns, onChange: updateDocumentNumbering, formatNote: 'Jak numer wypożyczenia', preview: [documentSettings.numbering.returns.prefix || 'ZW', ...String(formatRentalNumber(rentalNumbering, 1, new Date('2026-06-03T12:00:00'))).split('/').slice(1)].join('/') },
    { key: 'service', label: 'Serwisy', value: documentSettings.numbering.service, onChange: updateDocumentNumbering, preview: formatDocumentNumber(documentSettings.numbering.service, 1, new Date('2026-06-03T12:00:00')) },
    { key: 'estimates', label: 'Kosztorysy', value: documentSettings.numbering.estimates, onChange: updateDocumentNumbering, formatNote: 'Jak numer zlecenia serwisowego', preview: [documentSettings.numbering.estimates.prefix || 'KOS', ...String(formatDocumentNumber(documentSettings.numbering.service, 1, new Date('2026-06-03T12:00:00'))).split('/').slice(1)].join('/') },
    { key: 'projects', label: 'Projekty', value: documentSettings.numbering.projects, onChange: updateDocumentNumbering, preview: formatDocumentNumber(documentSettings.numbering.projects, 1, new Date('2026-06-03T12:00:00')) }
  ];
  // Wzory dokumentów pilnują niezapisanych zmian: przed wyjściem pytamy, czy je porzucić.
  const requestDocumentTemplateExitGuard = async (action, { leavingSection = false } = {}) => {
    const leavingAgreementView = leavingSection || (activeSection === 'documents' && activeDocumentPanel === 'agreement');
    if (!leavingAgreementView || !printDocsDirty) {
      action();
      return;
    }
    const ok = await askConfirm({ title: 'Masz niezapisane zmiany', message: 'Zmiany we wzorach dokumentów nie zostały zapisane. Wyjść bez zapisywania?', confirmLabel: 'Wyjdź bez zapisu', cancelLabel: 'Zostań', variant: 'danger' });
    if (!ok) return;
    setPrintDocsDirty(false);
    action();
  };
  const settingsSearchTargets = [
    { section: 'documents', documentPanel: 'agreement', label: 'Szablony dokumentów', keywords: 'dokumenty szablony umowy protokoly raporty wydruki pdf' },
    { section: 'documents', documentPanel: 'numbering', label: 'Numeracja dokumentów', keywords: 'dokumenty numeracja numery format prefix prefiks wypozyczenia serwis projekty' },
    { section: 'company', label: 'Dane firmy i logo', keywords: 'firma logo dane firmowe nip adres telefon konto stopka naglowek' },
    { section: 'dashboard', label: 'Pulpit', keywords: 'pulpit dashboard kafelki ekran startowy widocznosc' },
    { section: 'interface', label: 'Motyw i kolory', keywords: 'motyw ciemny jasny kolory wyglad tabele linie' },
    { section: 'integrations', integrationPanel: 'calendar', label: 'Kalendarz', keywords: 'kalendarz zrodla kolory filtr roboczy wydarzenia' },
    { section: 'system', systemPanel: 'backup', label: 'Kopia zapasowa', keywords: 'backup kopie bezpieczenstwa pelna kopia json' },
    { section: 'system', systemPanel: 'restore', label: 'Przywracanie kopii', keywords: 'restore przywroc import backup przywracanie' },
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
      if (leavingTemplates) {
        requestDocumentTemplateExitGuard(() => setDocumentsMainSection(panelId), { leavingSection: true });
        return;
      }
      setDocumentsMainSection(panelId);
      return;
    }
    requestDocumentTemplateExitGuard(() => setActiveDocumentPanel(panelId), { leavingSection: panelId !== 'agreement' });
  };
  const documentsSectionToPanel = {
    templates: 'agreement',
    numbering: 'numbering',
    company: 'company',
    archive: 'agreement'
  };
  const effectiveDocumentPanel = isDocumentsMode ? (documentsSectionToPanel[documentsMainSection] ?? 'agreement') : activeDocumentPanel;


  const openSettingsSearchTarget = (target) => {
    requestDocumentTemplateExitGuard(() => {
      setActiveSection(target.section);
      if (target.sub) setActiveSubs((current) => ({ ...current, [target.section]: target.sub }));
      if (target.documentPanel) setActiveDocumentPanel(target.documentPanel);
      if (target.integrationPanel) setActiveIntegrationPanel(target.integrationPanel);
      if (target.systemPanel) setActiveSystemPanel(target.systemPanel);
    }, { leavingSection: target.section !== 'documents' || target.documentPanel !== 'agreement' });
  };


  const activeSubsInSection = getActiveSub(activeSection);
  const currentSubSections = subSectionsMap[activeSection] || [];
  const currentSection = sections.find((section) => section.id === activeSection) ?? sections[0];
  const companyFieldErrors = {
    email: companyProfile.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(companyProfile.email) ? 'Sprawdź format adresu e-mail.' : '',
    website: companyProfile.website && !/^(https?:\/\/)?[\w.-]+\.[a-z]{2,}/i.test(companyProfile.website) ? 'Sprawdź format adresu WWW.' : ''
  };

  const companyActions = <>
    <AppButton variant="secondary" size="sm" onClick={resetCompanySettings} disabled={!appSettingsReady || companySaving}>Wyczyść</AppButton>
    <AppButton variant="primary" size="sm" onClick={saveCompanySettings} disabled={!appSettingsReady || companySaving}><Save size={14} />Zapisz</AppButton>
  </>;
  const sectionActions = {
    company: companyActions,
    dashboard: <AppButton variant="secondary" size="sm" onClick={resetDashboardPreferences}><RotateCcw size={14} />Przywróć domyślne</AppButton>,
    integrations: <AppButton variant="secondary" size="sm" onClick={resetCalendarSourceSettings}><RotateCcw size={14} />Przywróć domyślne</AppButton>
  };

  return <div className={`settings-v2-layout ${isDocumentsMode ? '' : 'settings-v3'}`}>
    {isDocumentsMode && <div className="settings-v2-header">
      <div className="settings-v2-context">
        <div>
          <p className="eyebrow">Moduł biznesowy</p>
          <h2>Dokumenty</h2>
          <p className="muted">Wzory dokumentów, numeracja i dane firmy na wydrukach.</p>
        </div>
      </div>
    </div>}
    <div className="settings-sidebar-layout settings-v2-body">
      {!isDocumentsMode && <SettingsNavigation sections={visibleSections} activeSection={activeSection} onSelect={handleSectionChange}
        search={<SettingsSearch value={settingsSearch} onChange={setSettingsSearch} results={settingsSearchResults} onOpenResult={openSettingsSearchTarget} />} />}
      <SettingsSectionShell
        title={isDocumentsMode ? null : currentSection?.label}
        description={isDocumentsMode ? null : currentSection?.description}
        actions={isDocumentsMode ? null : sectionActions[activeSection]}
        subSections={currentSubSections} activeSub={activeSubsInSection} onSubChange={(subId) => setActiveSubs((prev) => ({ ...prev, [activeSection]: subId }))}>

      {activeSection === 'company' && <CompanySettingsPanel><div className="settings-company-v3">
        {(!appSettingsReady || companySaving) && <div className="notice settings-inline-notice">{companySaving ? 'Zapisywanie danych firmy…' : 'Ładowanie danych firmy z bazy…'}</div>}
        {companySaveNotice && <div className="notice firm-save-notice settings-inline-notice">{companySaveNotice}</div>}
        <div className="settings-company-v3-layout">
          <div className="settings-flat-sections">
            <section className="settings-flat-section">
              <h3 className="settings-flat-title">Firma</h3>
              <div className="settings-grid4">
                <label className="firm-field sg-span-2">Nazwa firmy<AppInput value={companyProfile.name} onChange={(event) => updateCompanyProfile('name', event.target.value)} placeholder="np. BMX Media" /></label>
                <label className="firm-field sg-span-2">Pełna nazwa na dokumentach<AppInput value={companyProfile.legalName} onChange={(event) => updateCompanyProfile('legalName', event.target.value)} placeholder="np. BMX Media Sp. z o.o." /></label>
                <label className="firm-field">NIP<AppInput value={companyProfile.nip} onChange={(event) => updateCompanyProfile('nip', event.target.value)} placeholder="0000000000" /></label>
                <label className="firm-field">REGON<AppInput value={companyProfile.regon} onChange={(event) => updateCompanyProfile('regon', event.target.value)} /></label>
                <label className="firm-field">KRS<AppInput value={companyProfile.krs || ''} onChange={(event) => updateCompanyProfile('krs', event.target.value)} /></label>
              </div>
            </section>
            <section className="settings-flat-section">
              <h3 className="settings-flat-title">Adres</h3>
              <div className="settings-grid4">
                <label className="firm-field sg-span-2">Ulica<AppInput value={companyProfile.street} onChange={(event) => updateCompanyProfile('street', event.target.value)} /></label>
                <label className="firm-field">Nr budynku<AppInput value={companyProfile.buildingNumber} onChange={(event) => updateCompanyProfile('buildingNumber', event.target.value)} /></label>
                <label className="firm-field">Nr lokalu<AppInput value={companyProfile.apartmentNumber} onChange={(event) => updateCompanyProfile('apartmentNumber', event.target.value)} /></label>
                <label className="firm-field">Kod pocztowy<AppInput value={companyProfile.postalCode} onChange={(event) => updateCompanyProfile('postalCode', event.target.value)} placeholder="00-000" /></label>
                <label className="firm-field">Miasto<AppInput value={companyProfile.city} onChange={(event) => updateCompanyProfile('city', event.target.value)} /></label>
                <label className="firm-field">Kraj<AppInput value={companyProfile.country} onChange={(event) => updateCompanyProfile('country', event.target.value)} /></label>
                <label className="firm-field" title="Forma używana w zdaniu „Umowa została zawarta w ...”">Miejscowość w umowie<AppInput value={companyProfile.documentCity} onChange={(event) => updateCompanyProfile('documentCity', event.target.value)} placeholder="np. Zabrzu" /></label>
              </div>
            </section>
            <section className="settings-flat-section">
              <h3 className="settings-flat-title">Kontakt i płatności</h3>
              <div className="settings-grid4">
                <label className="firm-field">Telefon<AppInput value={companyProfile.phone} onChange={(event) => updateCompanyProfile('phone', event.target.value)} /></label>
                <label className="firm-field">E-mail<AppInput value={companyProfile.email} onChange={(event) => updateCompanyProfile('email', event.target.value)} />{companyFieldErrors.email && <small className="settings-field-error">{companyFieldErrors.email}</small>}</label>
                <label className="firm-field sg-span-2">Strona WWW<AppInput value={companyProfile.website} onChange={(event) => updateCompanyProfile('website', event.target.value)} placeholder="https://..." />{companyFieldErrors.website && <small className="settings-field-error">{companyFieldErrors.website}</small>}</label>
                <label className="firm-field sg-span-4">Numer konta bankowego<AppInput value={companyProfile.bankAccount} onChange={(event) => updateCompanyProfile('bankAccount', event.target.value)} /></label>
              </div>
            </section>
            <section className="settings-flat-section">
              <h3 className="settings-flat-title">Na dokumentach</h3>
              <div className="settings-company-logo-row">
                <div className="firm-logo-preview compact">
                  {companyProfile.logoDataUrl ? <img src={companyProfile.logoDataUrl} alt="Logo firmy" /> : <span>Logo</span>}
                </div>
                <label className="app-button app-button-secondary app-button-sm file-button"><FolderOpen size={14} />{companyProfile.logoDataUrl ? 'Zmień logo' : 'Dodaj logo'}<input type="file" accept="image/*" onChange={handleCompanyLogoUpload} /></label>
                <AppButton variant="secondary" size="sm" onClick={removeCompanyLogo} disabled={!companyProfile.logoDataUrl}>Usuń logo</AppButton>
                <label className="settings-check compact-check"><input type="checkbox" checked={companyProfile.showLogoOnDocuments !== false} onChange={(event) => updateCompanyProfile('showLogoOnDocuments', event.target.checked)} />Pokazuj logo na dokumentach</label>
              </div>
              <div className="settings-grid4">
                <label className="firm-field sg-span-2">Nagłówek dokumentów<AppTextarea resizeKey="fixer:textarea:settings:document_header" value={companyProfile.documentHeader} onChange={(event) => updateCompanyProfile('documentHeader', event.target.value)} rows={2} /></label>
                <label className="firm-field sg-span-2">Stopka dokumentów<AppTextarea resizeKey="fixer:textarea:settings:document_footer" value={companyProfile.documentFooter} onChange={(event) => updateCompanyProfile('documentFooter', event.target.value)} rows={2} placeholder="np. Dziękujemy za współpracę." /></label>
              </div>
            </section>
          </div>
          <aside className="settings-company-preview">
            <h3 className="settings-flat-title">Podgląd na dokumencie</h3>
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
                <dt>Telefon</dt><dd>{companyProfile.phone || '—'}</dd>
                <dt>E-mail</dt><dd>{companyProfile.email || '—'}</dd>
                <dt>WWW</dt><dd>{companyProfile.website || '—'}</dd>
              </dl>
            </div>
          </aside>
        </div>
      </div></CompanySettingsPanel>}

      {activeSection === 'interface' && <InterfaceSettingsPanel><div className="settings-flat-sections">
        <section className="settings-flat-section">
          <h3 className="settings-flat-title">Motyw</h3>
          <div className="theme-choice-row interface-theme-switch">
            {themeOptions.map((option) => {
              const Icon = option.icon;
              return <button key={option.id} type="button" className={`theme-choice-button ${colorTheme === option.id ? 'active' : ''}`} onClick={() => applyUiThemeCollectionMode(option.id)}><Icon size={16} /><span>{option.label}</span></button>;
            })}
          </div>
        </section>

        <section className="settings-flat-section">
          <h3 className="settings-flat-title">Kolory</h3>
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

        <section className="settings-flat-section">
          <h3 className="settings-flat-title">Tabele</h3>
          <label className="settings-check compact-check"><input type="checkbox" checked={Boolean(preferences.tableVerticalLines)} onChange={(event) => updatePreference('tableVerticalLines', event.target.checked)} />Pionowe linie między kolumnami</label>
        </section>
      </div></InterfaceSettingsPanel>}

      {activeSection === 'dashboard' && <div className="settings-flat-sections">
        <section className="settings-flat-section">
          <h3 className="settings-flat-title">Widoczne na pulpicie</h3>
          <div className="settings-check-list">
            {DASHBOARD_ITEMS.map((item) => <label className="settings-check compact-check" key={item.id}>
              <input type="checkbox" checked={dashboardSettings.visible[item.id] !== false} onChange={() => toggleDashboardItem(item.id)} />
              {item.label}
            </label>)}
          </div>
        </section>
      </div>}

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
          {DOCUMENT_PANELS.filter(([id]) => id !== 'company').map(([id, label]) => <button key={id} type="button" aria-selected={activeDocumentPanel === id} className={`settings-sub-tab ${activeDocumentPanel === id ? 'active' : ''}`} onClick={() => openDocumentPanel(id)}>{label}</button>)}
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
              <div><p className="eyebrow">Dokumenty</p><h3>Numeracja</h3><p className="muted">Jak program numeruje nowe dokumenty. Zmiana dotyczy tylko nowych numerów.</p></div>
              <div className="settings-action-row">
                <AppButton variant="secondary" size="sm" onClick={resetDocumentNumberingState}><RotateCcw size={14} />Domyślne</AppButton>
                <AppButton variant="primary" size="sm" onClick={saveDocumentSettingsState} disabled={!appSettingsReady || documentSettingsSaving}><Save size={14} />Zapisz</AppButton>
              </div>
            </div>
            <div className="settings-numbering-table">
              <div className="settings-numbering-head"><span>Dokument</span><span>Prefiks</span><span>Format</span><span>Cyfry</span><span>Przykład</span></div>
              {documentNumberingRows.map((row) => {
                const prefixEmpty = !String(row.value.prefix ?? '').trim();
                const formatEmpty = !String(row.value.format ?? '').trim();
                return <div className={`settings-numbering-row ${prefixEmpty || formatEmpty ? 'invalid' : ''}`} key={row.key}>
                  <strong>{row.label}</strong>
                  <div><AppInput aria-label={`Prefiks: ${row.label}`} value={row.value.prefix} onChange={(event) => row.onChange(row.key, 'prefix', event.target.value)} />{prefixEmpty && <small className="settings-field-error">Wymagany.</small>}</div>
                  {row.formatNote
                    ? <span className="settings-numbering-note">{row.formatNote}</span>
                    : <div><AppSelect aria-label={`Format: ${row.label}`} value={row.value.format} onChange={(event) => row.onChange(row.key, 'format', event.target.value)}>{RENTAL_NUMBER_FORMATS.map((format) => <option key={format.value} value={format.value}>{format.label.replace('WYP', String(row.value.prefix || 'PREFIKS').toUpperCase())}</option>)}</AppSelect>{formatEmpty && <small className="settings-field-error">Wymagany.</small>}</div>}
                  {row.formatNote ? <span className="settings-numbering-note">—</span> : <AppInput aria-label={`Cyfry: ${row.label}`} type="number" min="1" value={row.value.padding ?? 3} onChange={(event) => row.onChange(row.key, 'padding', event.target.value)} />}
                  <code className="settings-numbering-preview">{row.preview}</code>
                </div>;
              })}
            </div>
          </section>}

          {effectiveDocumentPanel === 'agreement' && <DocumentTemplatesPanel onDirtyChange={setPrintDocsDirty} onOpenCompany={() => (isDocumentsMode ? openDocumentPanel('company') : handleSectionChange('company'))} />}

        </div>
      </div></DocumentsSettingsPanel>}

      {activeSection === 'system' && <SystemSettingsPanel><div className="settings-flat-sections">
        {backupNotice && <div className="notice firm-save-notice settings-inline-notice">{backupNotice}</div>}
        <input ref={restoreInputRef} type="file" accept="application/json,.json" onChange={handleRestoreFile} className="backup-file-input" />

        <section className="settings-flat-section">
          <h3 className="settings-flat-title">Kopia zapasowa</h3>
          <div className="settings-action-line">
            <p>{isBackupAdmin ? 'Zapisuje cały program do jednego pliku na tym komputerze: klientów, sprzęt, wypożyczenia, serwis, zadania, notatki, czat, użytkowników i ustawienia.' : 'Kopię zapasową może zrobić tylko administrator.'}</p>
            <AppButton variant="primary" size="sm" onClick={() => createBackupFile()} disabled={backupBusy || !isBackupAdmin}><Download size={14} />Utwórz kopię</AppButton>
          </div>
          <details className="settings-inline-details">
            <summary>Co jest w kopii ({BACKUP_INCLUDED_TABLES.length} obszarów)</summary>
            <div className="backup-scope-list compact-scope-list">
              {BACKUP_INCLUDED_TABLES.map((table) => <span key={table}>{formatBackupTableLabel(table)}</span>)}
            </div>
          </details>
        </section>

        <section className="settings-flat-section">
          <h3 className="settings-flat-title">Przywracanie z kopii</h3>
          <div className="settings-action-line">
            <p>{isBackupAdmin ? 'Nic nie jest kasowane: wpisy z pliku wracają na swoje miejsce, a dodane później zostają. Przed przywróceniem program sam zapisuje kopię obecnego stanu.' : 'Przywracać kopię może tylko administrator.'}</p>
            <AppButton variant="secondary" size="sm" onClick={() => restoreInputRef.current?.click()} disabled={backupBusy || !isBackupAdmin}><FolderOpen size={14} />Wybierz plik kopii…</AppButton>
          </div>
          {isSupabaseConfigured && isBackupAdmin && <div className="settings-subblock">
            <span className="settings-subblock-label">Kopie automatyczne sprzed przywróceń (10 ostatnich)</span>
            {backupSnapshots.length === 0
              ? <p className="muted">Brak kopii automatycznych.</p>
              : <div className="backup-scope-list">
                {backupSnapshots.map((snapshot) => <AppButton key={snapshot.id} variant="secondary" size="sm" onClick={() => downloadSnapshotFile(snapshot.id)} disabled={backupBusy}>
                  <Download size={13} />{new Date(snapshot.created_at).toLocaleString('pl-PL')}{snapshot.created_by_name ? ` · ${snapshot.created_by_name}` : ''}
                </AppButton>)}
              </div>}
          </div>}
        </section>

        <section className="settings-flat-section">
          <h3 className="settings-flat-title">Eksport do arkusza (CSV)</h3>
          <div className="settings-button-row">
            <AppButton variant="secondary" size="sm" onClick={() => exportBackupCsv('clients')} disabled={backupBusy}>Klienci</AppButton>
            <AppButton variant="secondary" size="sm" onClick={() => exportBackupCsv('equipment')} disabled={backupBusy}>Sprzęt</AppButton>
            <AppButton variant="secondary" size="sm" onClick={() => exportBackupCsv('rentals')} disabled={backupBusy}>Wypożyczenia</AppButton>
            <AppButton variant="secondary" size="sm" onClick={() => exportBackupCsv('service')} disabled={backupBusy}>Serwis</AppButton>
            <AppButton variant="secondary" size="sm" onClick={() => exportBackupCsv('organizer')} disabled={backupBusy}>Zadania</AppButton>
          </div>
        </section>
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
      </div></DictionariesSettingsPanel>}

      {activeSection === 'styleguide' && <StyleGuidePanel />}

      {activeSection === 'integrations' && <IntegrationsSettingsPanel><div className="settings-flat-sections">
        <section className="settings-flat-section">
          <h3 className="settings-flat-title">Źródła wydarzeń</h3>
          <div className="settings-source-list">
            {CALENDAR_SOURCES.map((source) => {
              const settings = calendarSourceSettings[source.id] ?? {};
              const color = settings.color || DEFAULT_CALENDAR_SOURCE_COLORS[source.id];
              return <div className="settings-source-row" key={source.id}>
                <span className="settings-source-dot" style={{ background: color }} />
                <strong>{source.label}</strong>
                <label className="settings-check compact-check">
                  <input type="checkbox" checked={settings.enabledByDefault !== false} onChange={(event) => updateCalendarSourceSetting(source.id, 'enabledByDefault', event.target.checked)} />
                  Pokazuj od razu
                </label>
                <label className="settings-source-color" title={`Kolor: ${source.label}`}>
                  <span>Kolor</span>
                  <input type="color" value={color} onChange={(event) => updateCalendarSourceSetting(source.id, 'color', event.target.value)} aria-label={`Kolor: ${source.label}`} />
                </label>
              </div>;
            })}
          </div>
        </section>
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
    {confirmDialog && <ConfirmDialog title={confirmDialog.title} message={confirmDialog.message} confirmLabel={confirmDialog.confirmLabel} cancelLabel={confirmDialog.cancelLabel} variant={confirmDialog.variant} onConfirm={confirmDialog.onConfirm} onCancel={() => setConfirmDialog(null)} />}
  </div>;
}
