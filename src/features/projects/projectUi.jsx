import React, { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { AppInput, ButtonPrimary, ButtonSecondary, ModalFrame, FormField } from '../../design-system';
import { normalizeAccentColor } from '../../services/projectsService';
import { channelToLinear, hexToRgb } from '../../app/uiTheme.js';

export function resolveProjectAccentColor(project) {
  return normalizeAccentColor(project?.accent_color);
}

export function ProjectColorPicker({ value, onChange, disabled = false }) {
  const selectedColor = normalizeAccentColor(value) ?? '#64748B';
  return <input
    type="color"
    className="system-color-input"
    value={selectedColor}
    onChange={(event) => onChange?.(event.target.value.toUpperCase())}
    disabled={disabled}
    aria-label="Wybierz kolor projektu"
    title="Wybierz kolor projektu"
  />;
}

export function ProjectTableTitle({ project, title, titleClassName = '' }) {
  return <span className="project-table-title">
    <span className={titleClassName}>{title}</span>
  </span>;
}

export function WorkTypeBadge({ type }) {
  const isProject = type === 'project';
  return <span className={`work-type-pill work-type-pill-inline work-type-pill-compact ${isProject ? 'project' : 'task'}`} title={isProject ? 'Projekt' : 'Zadanie'} aria-label={isProject ? 'Projekt' : 'Zadanie'}>
    {isProject ? 'Projekt' : 'Zadanie'}
  </span>;
}

export const PROJECT_SECTION_TYPE_ACCENTS = {
  equipment: '#14B8A6',
  tasks: '#8B5CF6'
};

export const PROJECT_SECTION_NEUTRAL_ACCENTS = {
  default: '#475569',
  unsectioned: '#64748B'
};

export const PROJECT_SECTION_TYPE_MATCHERS = [
  { type: 'equipment', labels: ['sprzęt', 'sprzet'] },
  { type: 'tasks', labels: ['zadania', 'zadanie'] }
];

export function resolveProjectSectionType(sectionName, { unsectioned = false } = {}) {
  if (unsectioned) return 'default';
  const normalized = String(sectionName ?? '').trim().toLocaleLowerCase('pl-PL');
  const folded = normalized.normalize('NFD').replace(/\p{M}/gu, '');
  const match = PROJECT_SECTION_TYPE_MATCHERS.find((matcher) =>
    matcher.labels.some((label) => normalized === label || folded === label)
  );
  return match?.type ?? 'default';
}

export function getDefaultProjectSectionAccentColor(sectionName, options = {}) {
  if (options.unsectioned) return PROJECT_SECTION_NEUTRAL_ACCENTS.unsectioned;
  const type = resolveProjectSectionType(sectionName, options);
  return PROJECT_SECTION_TYPE_ACCENTS[type] ?? PROJECT_SECTION_NEUTRAL_ACCENTS.default;
}

export function resolveSectionHeaderColor(section, options = {}) {
  const stored = normalizeAccentColor(section?.header_color);
  if (stored) return stored;
  return getDefaultProjectSectionAccentColor(section?.name ?? section, options);
}

export function getAccentRelativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const rl = channelToLinear(r);
  const gl = channelToLinear(g);
  const bl = channelToLinear(b);
  return 0.2126 * rl + 0.7152 * gl + 0.0722 * bl;
}

export function getProjectSectionHeadStyle(section, colorTheme = 'dark', options = {}) {
  const accent = resolveSectionHeaderColor(section, options);
  const isLight = colorTheme === 'light';
  const background = isLight
    ? `color-mix(in srgb, ${accent} 44%, #ffffff)`
    : `color-mix(in srgb, ${accent} 56%, #0f172a)`;
  const accentLum = getAccentRelativeLuminance(accent);
  const text = (isLight ? accentLum > 0.58 : accentLum > 0.42) ? '#0f172a' : '#f8fafc';
  const muted = text === '#f8fafc' ? 'rgba(248,250,252,.78)' : 'rgba(15,23,42,.62)';
  return {
    '--project-section-header-bg': background,
    '--project-section-header-text': text,
    '--project-section-header-muted': muted,
    '--project-section-header-action-bg': text === '#f8fafc' ? 'rgba(255,255,255,.14)' : 'rgba(15,23,42,.08)',
    '--project-section-header-action-border': text === '#f8fafc' ? 'rgba(255,255,255,.28)' : 'rgba(15,23,42,.16)',
    '--project-section-header-delete-bg': text === '#f8fafc' ? 'rgba(248,113,113,.22)' : 'rgba(248,113,113,.14)',
    '--project-section-header-delete-border': text === '#f8fafc' ? 'rgba(254,202,202,.34)' : 'rgba(248,113,113,.28)'
  };
}

export const PROJECT_SECTION_COLOR_PRESETS = [
  { color: '#14B8A6', label: 'Sprzęt' },
  { color: '#8B5CF6', label: 'Zadania' },
  { color: '#3B82F6', label: 'Niebieski' },
  { color: '#22C55E', label: 'Zielony' },
  { color: '#F97316', label: 'Pomarańczowy' },
  { color: '#F43F5E', label: 'Różowy' },
  { color: '#64748B', label: 'Neutralny' }
];

export function clampProjectSectionMenuPosition(x, y, menuWidth = 232, menuHeight = 248) {
  const margin = 12;
  const maxX = Math.max(margin, window.innerWidth - menuWidth - margin);
  const maxY = Math.max(margin, window.innerHeight - menuHeight - margin);
  return {
    left: Math.min(Math.max(margin, x), maxX),
    top: Math.min(Math.max(margin, y), maxY)
  };
}

export function AppRowContextMenu({ x, y, title, items = [], onClose, colorTheme = 'dark' }) {
  const menuRef = useRef(null);

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (menuRef.current?.contains(event.target)) return;
      onClose?.();
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const visibleItems = items.filter((item) => item.visible !== false);
  if (!visibleItems.length) return null;
  const position = clampProjectSectionMenuPosition(x, y, 220, Math.max(72, 16 + visibleItems.length * 36));

  return createPortal(
    <div
      ref={menuRef}
      className={`row-context-menu${colorTheme === 'light' ? ' theme-light' : ''}`}
      style={{ left: `${position.left}px`, top: `${position.top}px` }}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
      role="menu"
      aria-label={title || 'Menu kontekstowe'}
    >
      {title && <div className="context-menu-title">{title}</div>}
      {visibleItems.map((item) => (
        <Fragment key={item.key}>
          {item.separator && <div className="context-menu-separator" />}
          <button type="button" className={item.className ?? ''} onClick={() => { onClose?.(); item.onClick?.(); }}>
            {item.icon}{item.label}
          </button>
        </Fragment>
      ))}
    </div>,
    document.body
  );
}

export function ProjectSectionRenameModal({ section, onClose, onSave }) {
  const [name, setName] = useState(String(section?.name ?? ''));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) { setError('Nazwa sekcji jest wymagana.'); return; }
    if (trimmed.length > 100) { setError('Nazwa sekcji może mieć maksymalnie 100 znaków.'); return; }
    if (trimmed === String(section?.name ?? '').trim()) { onClose?.(); return; }
    setBusy(true);
    const saved = await onSave(trimmed);
    setBusy(false);
    if (!saved) return;
  };

  return <ModalFrame
    className="project-section-modal"
    title="Zmień nazwę sekcji"
    onClose={onClose}
    footer={<><ButtonSecondary onClick={onClose} disabled={busy}>Anuluj</ButtonSecondary><ButtonPrimary onClick={handleSave} disabled={busy}><Save size={15} />Zapisz</ButtonPrimary></>}
  >
    <FormField label="Nazwa sekcji" error={error}>
      <AppInput
        value={name}
        onChange={(event) => { setName(event.target.value.slice(0, 100)); setError(''); }}
        onKeyDown={(event) => { if (event.key === 'Enter') handleSave(); }}
        maxLength={100}
        autoFocus
      />
    </FormField>
  </ModalFrame>;
}

export const PROJECT_SECTION_PRESET_COLORS = PROJECT_SECTION_COLOR_PRESETS.map((preset) => preset.color.toUpperCase());

export function ProjectSectionContextMenu({
  section,
  x,
  y,
  colorTheme = 'dark',
  onChangeColor,
  onResetColor,
  onAddTask,
  onRename,
  onDelete,
  onClose
}) {
  const menuRef = useRef(null);
  const colorPickActiveRef = useRef(false);

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (colorPickActiveRef.current) return;
      if (menuRef.current?.contains(event.target)) return;
      onClose?.();
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  if (!section) return null;
  const currentColor = resolveSectionHeaderColor(section);
  const isCustomColor = !PROJECT_SECTION_PRESET_COLORS.includes(currentColor);
  const position = clampProjectSectionMenuPosition(x, y);

  const handleColorPickStart = (event) => {
    event.stopPropagation();
    colorPickActiveRef.current = true;
  };

  const handleColorPickChange = (event) => {
    event.stopPropagation();
    const color = normalizeAccentColor(event.target.value);
    colorPickActiveRef.current = false;
    if (color) onChangeColor(color);
  };

  const handleColorPickEnd = () => {
    window.setTimeout(() => {
      colorPickActiveRef.current = false;
    }, 250);
  };

  const runAction = (action) => {
    onClose?.();
    action?.();
  };

  return createPortal(
    <div
      ref={menuRef}
      className={`project-section-context-menu row-context-menu${colorTheme === 'light' ? ' theme-light' : ''}`}
      style={{ left: `${position.left}px`, top: `${position.top}px` }}
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
      role="menu"
      aria-label={`Menu sekcji ${section.name}`}
    >
      <div className="context-menu-title">Sekcja · {section.name}</div>

      {onChangeColor && <div className="project-section-menu-color-block">
        <div className="project-section-menu-color-label">Kolor paska</div>
        <div className="project-section-color-palette" role="group" aria-label="Presety koloru paska">
          {PROJECT_SECTION_COLOR_PRESETS.map((preset) => {
            const presetColor = preset.color.toUpperCase();
            const isActive = currentColor === presetColor;
            return <button
              key={presetColor}
              type="button"
              className={`project-section-color-chip ${isActive ? 'is-active' : ''}`}
              style={{ backgroundColor: presetColor }}
              onClick={() => onChangeColor(presetColor)}
              title={preset.label}
              aria-label={`Kolor: ${preset.label}`}
              aria-pressed={isActive}
            />;
          })}
          <label
            className={`project-section-color-add${isCustomColor ? ' is-active' : ''}`}
            style={isCustomColor ? { '--project-section-color-add-accent': currentColor } : undefined}
            title="Własny kolor"
            onMouseDown={handleColorPickStart}
          >
            <Plus size={14} aria-hidden="true" />
            <input
              type="color"
              className="project-section-color-input"
              value={currentColor}
              onClick={handleColorPickStart}
              onFocus={handleColorPickStart}
              onChange={handleColorPickChange}
              onBlur={handleColorPickEnd}
              aria-label="Wybierz własny kolor paska"
            />
          </label>
        </div>
      </div>}

      <div className="context-menu-separator" aria-hidden="true" />

      {onRename && <button type="button" onClick={() => runAction(onRename)}><Pencil size={14} />Zmień nazwę sekcji</button>}
      {onAddTask && <button type="button" onClick={() => runAction(onAddTask)}><Plus size={14} />Dodaj zadanie do sekcji</button>}
      {onDelete && <button type="button" className="danger-action" onClick={() => runAction(onDelete)}><Trash2 size={14} />Usuń sekcję</button>}
    </div>,
    document.body
  );
}
