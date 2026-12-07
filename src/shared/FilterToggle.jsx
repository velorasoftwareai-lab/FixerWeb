import React from 'react';
import { SlidersHorizontal } from 'lucide-react';

// Na telefonie pasek filtrów pokazuje tylko wyszukiwarkę i ten przycisk.
// Zaznaczenie rozwija pozostałe filtry (CSS :has w responsive-phone.css). Na komputerze ukryty.
export function FilterToggle() {
  return <label className="filter-bar-toggle app-button app-button-secondary app-button-sm">
    <input type="checkbox" aria-label="Pokaż filtry" />
    <SlidersHorizontal size={14} />Filtry
  </label>;
}
