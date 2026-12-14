import { useCallback, useRef, useState } from 'react';

// Jedno kliknięcie „Zapisz” = jeden zapis. Przy wolnym internecie (np. iPhone)
// kolejne stuknięcia w czasie zapisu są pomijane, a przycisk pokazuje „Zapisywanie…”.
// Użycie: const { saving, runLocked } = useSaveLock(); onClick={() => runLocked(submit)}
export function useSaveLock() {
  const lockRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const runLocked = useCallback(async (action) => {
    if (lockRef.current) return undefined;
    lockRef.current = true;
    setSaving(true);
    try {
      return await action();
    } finally {
      lockRef.current = false;
      setSaving(false);
    }
  }, []);
  return { saving, runLocked };
}
