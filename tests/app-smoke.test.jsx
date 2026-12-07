import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { App } from '../src/app/App.jsx';
import { AppErrorBoundary } from '../src/app/AppChrome.jsx';

// Sprawdza, że każdy moduł aplikacji otwiera się bez błędu (tryb lokalny, bez bazy).
describe('aplikacja w trybie lokalnym', () => {
  afterEach(() => { cleanup(); localStorage.clear(); });

  it('logowanie lokalne i przejście przez wszystkie moduły', async () => {
    const errors = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args) => errors.push(args.map(String).join(' ')));
    window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    window.scrollTo = () => {};
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

    render(<AppErrorBoundary><App /></AppErrorBoundary>);
    await act(async () => { fireEvent.click(screen.getByText('Wejdź lokalnie')); });

    const labels = ['Dashboard', 'Klienci', 'Magazyn', 'Wypożyczenia', 'Serwis', 'Zadania i projekty', 'Notatki', 'Czat', 'Kalendarz', 'Ustawienia'];
    for (const label of labels) {
      const button = document.querySelector(`.nav-item[title="${label}"]`);
      expect(button, label).not.toBeNull();
      await act(async () => { fireEvent.click(button); await new Promise((r) => setTimeout(r, 20)); });
      expect(button.className).toContain('active');
    }
    expect(document.body.textContent).not.toMatch(/Coś poszło nie tak|Wystąpił błąd aplikacji/);
    spy.mockRestore();
    expect(errors.filter((e) => !/act\(|not wrapped in act|ResizeObserver/.test(e))).toEqual([]);
  }, 30000);
});
