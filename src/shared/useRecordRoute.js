import { useEffect, useRef } from 'react';

// Adresy stron: #/<moduł> albo #/<moduł>/<rekord>, np. #/wypozyczenia/8f2c… albo #/serwis/nowe.
// Dzięki nim odświeżenie (F5) zostaje w tym samym miejscu, a Wstecz (też gest na telefonie)
// zamyka otwarte okno albo wraca do poprzedniego modułu, zamiast wychodzić z programu.

export function parseRouteHash(hash = window.location.hash) {
  const clean = String(hash ?? '').replace(/^#\/?/, '');
  if (!clean) return { path: '', key: null };
  const [path, ...rest] = clean.split('/');
  const key = rest.length ? decodeURIComponent(rest.join('/')) : null;
  return { path, key: key || null };
}

export function buildRouteHash(path, key = null) {
  return `#/${path}${key ? `/${encodeURIComponent(key)}` : ''}`;
}

export function pushRoute(path, key = null) {
  const next = buildRouteHash(path, key);
  if (window.location.hash === next) return;
  window.history.pushState(null, '', next);
}

export function replaceRoute(path, key = null) {
  const next = buildRouteHash(path, key);
  if (window.location.hash === next) return;
  window.history.replaceState(null, '', next);
}

// Wstecz zamyka najwyższe otwarte okno tak, jak klawisz Esc — z tymi samymi pytaniami
// („Masz niezapisane zmiany…”), więc nic nie ginie po cichu.
export function requestCloseTopWindow() {
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).filter((element) => element.offsetParent !== null || element.getClientRects().length);
  const top = dialogs[dialogs.length - 1];
  if (!top) return false;
  top.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  return true;
}

/**
 * Wiąże otwarte okno modułu z adresem strony.
 * path      — adres modułu (navigation.js, np. 'wypozyczenia')
 * recordKey — klucz otwartego rekordu ('nowe' dla nowego) albo null, gdy nic nie jest otwarte
 * onBack    — gdy nie ma okna do zamknięcia (np. widok na telefonie), cofa widok
 * active    — moduł jest na ekranie
 */
export function useRecordRoute(path, recordKey, onBack, active = true) {
  const pushedRef = useRef(false);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const keyRef = useRef(recordKey);
  keyRef.current = recordKey;

  useEffect(() => {
    if (!active || !path) return;
    const current = parseRouteHash();
    if (recordKey) {
      if (current.path === path && current.key === recordKey) return;
      if (current.path === path && !current.key) {
        window.history.pushState(null, '', buildRouteHash(path, recordKey));
        pushedRef.current = true;
      } else {
        replaceRoute(path, recordKey);
      }
      return;
    }
    if (current.path === path && current.key) {
      if (pushedRef.current) {
        pushedRef.current = false;
        window.history.back();
      } else {
        replaceRoute(path);
      }
    }
  }, [path, recordKey, active]);

  useEffect(() => {
    if (!active || !path) return undefined;
    const onPopState = () => {
      const current = parseRouteHash();
      if (current.path !== path || !keyRef.current) return;
      if (current.key === keyRef.current) return;
      const openKey = keyRef.current;
      pushedRef.current = false;
      if (!requestCloseTopWindow()) onBackRef.current?.();
      // Okno zostało (np. pytanie o niezapisane zmiany albo zamknięto tylko okno wyboru) → przywróć adres.
      window.setTimeout(() => {
        const after = parseRouteHash();
        if (keyRef.current === openKey && after.path === path && after.key !== openKey) {
          window.history.pushState(null, '', buildRouteHash(path, openKey));
          pushedRef.current = true;
        }
      }, 400);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [path, active]);
}
