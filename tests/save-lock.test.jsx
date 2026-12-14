import React from 'react';
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useSaveLock } from '../src/shared/useSaveLock.js';

describe('useSaveLock — jedno kliknięcie Zapisz = jeden zapis', () => {
  it('pomija kolejne kliknięcia, dopóki trwa zapis', async () => {
    const { result } = renderHook(() => useSaveLock());
    let calls = 0;
    let finish;
    const slowSave = () => { calls += 1; return new Promise((resolve) => { finish = resolve; }); };
    let first;
    await act(async () => {
      first = result.current.runLocked(slowSave);
      result.current.runLocked(slowSave);
      result.current.runLocked(slowSave);
    });
    expect(calls).toBe(1);
    expect(result.current.saving).toBe(true);
    await act(async () => { finish({ ok: true }); await first; });
    expect(result.current.saving).toBe(false);
    await act(async () => { result.current.runLocked(async () => { calls += 1; }); });
    expect(calls).toBe(2);
  });

  it('po błędzie zapisu można spróbować ponownie', async () => {
    const { result } = renderHook(() => useSaveLock());
    await act(async () => { await result.current.runLocked(async () => { throw new Error('brak sieci'); }).catch(() => {}); });
    let called = false;
    await act(async () => { await result.current.runLocked(async () => { called = true; }); });
    expect(called).toBe(true);
  });
});
