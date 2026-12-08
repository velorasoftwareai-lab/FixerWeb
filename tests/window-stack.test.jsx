import React, { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ResizableModalFrame } from '../src/shared/floatingModal.jsx';

function Parent() {
  const [childOpen, setChildOpen] = useState(false);
  return <>
    <ResizableModalFrame storageKey="t-parent" defaultSize={{ width: 800, height: 600 }} minSize={{ width: 400, height: 300 }} title="WYP/001" onClose={() => {}}>
      <button type="button" onClick={() => setChildOpen(true)}>Otwórz klienta</button>
    </ResizableModalFrame>
    {childOpen && <ResizableModalFrame storageKey="t-child" defaultSize={{ width: 600, height: 400 }} minSize={{ width: 400, height: 300 }} title="Budmax" onClose={() => setChildOpen(false)}>treść klienta</ResizableModalFrame>}
  </>;
}

describe('stos okien', () => {
  afterEach(() => { cleanup(); localStorage.clear(); });

  it('okno otwarte z okna chowa rodzica i ma przycisk powrotu', () => {
    const { container } = render(<Parent />);
    fireEvent.click(screen.getByText('Otwórz klienta'));
    const backdrops = container.querySelectorAll('.modal-backdrop');
    expect(backdrops[0].classList.contains('is-window-stacked')).toBe(true);
    expect(backdrops[1].classList.contains('is-window-stacked')).toBe(false);
    const back = screen.getByRole('button', { name: 'Wróć do: WYP/001' });
    fireEvent.click(back);
    const after = container.querySelectorAll('.modal-backdrop');
    expect(after).toHaveLength(1);
    expect(after[0].classList.contains('is-window-stacked')).toBe(false);
    expect(screen.queryByRole('button', { name: /Wróć do/ })).toBeNull();
  });
});
