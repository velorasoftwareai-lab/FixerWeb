import { describe, expect, it } from 'vitest';
import { getCalendarRange, getMonday } from '../src/features/calendar/calendarHelpers.js';
import { calculateContrastRatio, normalizeHexColor } from '../src/app/uiTheme.js';

describe('kalendarz', () => {
  it('tydzień zaczyna się w poniedziałek', () => {
    const monday = getMonday(new Date(2026, 11, 10));
    expect([monday.getFullYear(), monday.getMonth(), monday.getDate(), monday.getDay()]).toEqual([2026, 11, 7, 1]);
  });

  it('widok miesiąca pokazuje 6 pełnych tygodni', () => {
    const { start, end } = getCalendarRange(new Date(2026, 11, 15), 'month');
    expect(start.getDay()).toBe(1);
    expect(Math.round((end - start) / 86400000)).toBe(42);
  });
});

describe('kolory motywu', () => {
  it('ujednolica zapis kolorów', () => {
    expect(normalizeHexColor('#abc')).toBe('#AABBCC');
    expect(normalizeHexColor('zly', '#111111')).toBe('#111111');
  });

  it('liczy kontrast tekstu', () => {
    expect(calculateContrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(calculateContrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
  });
});

import { THEME_MODE_BASE, UI_ACCENTS, getThemeTokens, normalizeUiAppearance } from '../src/app/uiTheme.js';

describe('akcenty motywu', () => {
  for (const mode of Object.keys(THEME_MODE_BASE)) {
    for (const accent of UI_ACCENTS) {
      it(`${accent.label} / ${mode}: czytelny kontrast`, () => {
        const t = getThemeTokens(mode, accent.id);
        expect(calculateContrastRatio(t.primaryButton, '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
        expect(calculateContrastRatio(t.panelBg, t.accent)).toBeGreaterThanOrEqual(4.5);
        expect(calculateContrastRatio(t.panelBg, t.menuActive)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it('nieznane wartości wracają do domyślnych', () => {
    expect(normalizeUiAppearance({ colorTheme: 'x', accent: 'y' })).toEqual({ colorTheme: 'light', accent: 'navy' });
  });
});
