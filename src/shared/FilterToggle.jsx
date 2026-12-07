import React from 'react';
import { SlidersHorizontal } from 'lucide-react';

// Na telefonie pasek filtrów pokazuje tylko wyszukiwarkę i ten przycisk.
// Zaznaczenie rozwija pozostałe filtry (CSS :has w responsive-phone.css). Na komputerze ukryty.
// `active` = coś jest odfiltrowane (np. inny widok niż domyślny) → kropka na przycisku.
export function FilterToggle({ active = false }) {
  return <label className={`filter-bar-toggle app-button app-button-secondary app-button-sm${active ? ' has-active-filter' : ''}`}>
    <input type="checkbox" aria-label="Pokaż filtry" />
    <SlidersHorizontal size={14} />Filtry
  </label>;
}

// Na telefonie zakładki widoku (Aktywne / Po terminie / …) chowają się, a wybór widoku
// jest pierwszym polem w panelu „Filtry”. Na komputerze ukryte (są zakładki).
// items: [{ value, label, count }]
export function PhoneViewSelect({ items, value, onChange, label = 'Widok' }) {
  return <label className="phone-view-select">{label}
    <select className="app-select" value={value} onChange={(event) => onChange(event.target.value)}>
      {items.map((item) => <option key={item.value} value={item.value}>{item.label}{item.count != null ? ` (${item.count})` : ''}</option>)}
    </select>
  </label>;
}
