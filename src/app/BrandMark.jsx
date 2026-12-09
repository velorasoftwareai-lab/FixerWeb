import React from 'react';

// Logo Fixera (sam znak „F”). Jedno miejsce dla paska bocznego, logowania i ekranów startowych.
export function BrandMark({ className = '' }) {
  return <img className={`brand-mark ${className}`.trim()} src="/brand/fixer-mark.png" alt="Fixer" width="38" height="38" draggable="false" />;
}
