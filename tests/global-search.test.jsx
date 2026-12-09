import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../src/services/globalSearchService', () => ({
  searchGlobalRecords: vi.fn(async () => [{ id: 'clients', label: 'Klienci', results: [] }])
}));

import { searchGlobalRecords } from '../src/services/globalSearchService';
import { App } from '../src/app/App.jsx';

describe('wyszukiwarka „Szukaj wszędzie” (Ctrl+K)', () => {
  afterEach(() => { cleanup(); localStorage.clear(); });

  it('po wpisaniu tekstu uruchamia wyszukiwanie', async () => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
    render(<App />);
    await act(async () => { fireEvent.click(screen.getByText('Wejdź lokalnie')); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Szukaj wszędzie' })); });
    const input = screen.getByRole('searchbox', { name: 'Szukaj wszędzie' });
    await act(async () => {
      fireEvent.change(input, { target: { value: 'wiertarka' } });
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(searchGlobalRecords).toHaveBeenCalledWith('wiertarka', expect.anything());
  });

  it('Ctrl+K otwiera wyszukiwarkę', async () => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
    render(<App />);
    await act(async () => { fireEvent.click(screen.getByText('Wejdź lokalnie')); });
    await act(async () => { fireEvent.keyDown(window, { key: 'k', ctrlKey: true }); });
    expect(screen.getByRole('searchbox', { name: 'Szukaj wszędzie' })).toBeTruthy();
  });
});
