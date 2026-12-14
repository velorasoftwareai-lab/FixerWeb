import React, { useCallback, useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { AppButton, AppNotice } from '../../design-system';
import { describeAiChange, fetchAiActivity } from '../../services/aiAssistantService';

// Ustawienia → Asystent AI: co asystent zmienił w Fixerze (tylko do odczytu).
export function AiAssistantPanel({ isActive = true }) {
  const [rows, setRows] = useState([]);
  const [state, setState] = useState({ loading: true, error: '', missingTable: false, local: false });

  const load = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: '' }));
    const result = await fetchAiActivity();
    setRows(result.data);
    setState({ loading: false, error: result.error ? 'Nie udało się wczytać historii asystenta.' : '', missingTable: Boolean(result.missingTable), local: Boolean(result.local) });
  }, []);

  useEffect(() => {
    if (isActive) load();
  }, [isActive, load]);

  return (
    <div className="settings-flat-sections">
      <section className="settings-flat-section">
        <h3 className="settings-flat-title">Jak to działa</h3>
        <p className="ai-activity-intro">Asystent AI (Claude) może sprawdzać dane i dodawać lub zmieniać wpisy w modułach: zadania, wypożyczenia, serwis, kalendarz, klienci, notatki i projekty. Magazyn tylko podgląda. Nie może niczego usuwać ani zmieniać ustawień. Każda jego zmiana jest zapisana poniżej.</p>
      </section>

      <section className="settings-flat-section">
        <div className="ai-activity-head">
          <h3 className="settings-flat-title">Ostatnie zmiany asystenta</h3>
          <AppButton variant="secondary" size="sm" onClick={load} disabled={state.loading}><RotateCcw size={14} />Odśwież</AppButton>
        </div>
        {state.error && <AppNotice variant="error">{state.error}</AppNotice>}
        {state.missingTable && <AppNotice variant="info">Historia pojawi się po włączeniu asystenta w bazie danych.</AppNotice>}
        {state.local && <p className="muted">Historia asystenta jest dostępna tylko przy połączeniu z bazą danych.</p>}
        {!state.loading && !state.error && !state.missingTable && !state.local && rows.length === 0 && <p className="muted">Asystent jeszcze niczego nie zmienił.</p>}
        {rows.length > 0 && <ul className="ai-activity-list">
          {rows.map((row) => {
            const changes = describeAiChange(row);
            return (
              <li key={row.id} className="ai-activity-row">
                <span className="ai-activity-time">{new Date(row.created_at).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' })}</span>
                <span className="ai-activity-summary">{row.summary || row.tool}</span>
                {changes.length > 0 && <details className="ai-activity-details">
                  <summary>Przed i po</summary>
                  <dl>
                    {changes.map((change) => <div key={change.field} className="ai-activity-change">
                      <dt>{change.field}</dt>
                      <dd><span className="ai-activity-before">{change.before}</span> → <span>{change.after}</span></dd>
                    </div>)}
                  </dl>
                </details>}
              </li>
            );
          })}
        </ul>}
      </section>
    </div>
  );
}
