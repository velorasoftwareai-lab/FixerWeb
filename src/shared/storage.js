import { useState } from 'react';

export function getStoredJson(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : fallback;
  } catch {
    return fallback;
  }
}

export function readUiPreference(key, fallback) {
  const preferences = getStoredJson('fixer-ui-preferences', {});
  return preferences[key] ?? fallback;
}

export function useStoredState(key, fallback) {
  const [value, setValue] = useState(() => getStoredJson(key, fallback));
  const updateValue = (nextValue) => {
    setValue((current) => {
      const resolved = typeof nextValue === 'function' ? nextValue(current) : nextValue;
      localStorage.setItem(key, JSON.stringify(resolved));
      return resolved;
    });
  };
  return [value, updateValue];
}
