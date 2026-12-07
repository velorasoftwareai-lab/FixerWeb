import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../src/services/globalSearchService', () => ({
  searchGlobalRecords: vi.fn(async () => [{ id: 'clients', label: 'Klienci', results: [] }])
}));

import { searchGlobalRecords } from '../src/services/globalSearchService';
import { App } from '../src/app/App.jsx';

describe('wyszukiwarka u góry ekranu', () => {
  afterEach(() => { cleanup(); localStorage.clear(); });

  it('po wpisaniu tekstu uruchamia wyszukiwanie', async () => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
    render(<App />);
    await act(async () => { fireEvent.click(screen.getByText('Wejdź lokalnie')); });
    const input = screen.getByPlaceholderText(/Szukaj globalnie/);
    await act(async () => {
      fireEvent.change(input, { target: { value: 'wiertarka' } });
      await new Promise((r) => setTimeout(r, 400));
    });
    expect(searchGlobalRecords).toHaveBeenCalledWith('wiertarka', expect.anything());
  });
});
