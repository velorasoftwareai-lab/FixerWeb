import React, { useEffect, useState } from 'react';
import { AppNotice, ButtonPrimary, ButtonSecondary } from '../../design-system';
import { fetchAiAssistantSettings } from '../../services/aiAssistantService';
import { DEFAULT_PUSH_PREFERENCES, PUSH_KINDS, fetchPushPreferences, getPushDeviceState, savePushPreferences, turnOffPush, turnOnPush } from '../../services/pushService';

const DEVICE_TEXT = {
  checking: 'Sprawdzam…',
  on: 'Powiadomienia są włączone na tym urządzeniu.',
  off: 'Powiadomienia są wyłączone na tym urządzeniu.',
  denied: 'Powiadomienia są zablokowane w ustawieniach telefonu lub przeglądarki. Zezwól na nie dla Fixera i wróć tutaj.',
  unsupported: 'Ta przeglądarka nie obsługuje powiadomień.'
};

// Ustawienia → Powiadomienia: włącznik dla tego urządzenia i wybór rodzajów (dla konta, na wszystkich urządzeniach).
export function PushNotificationsPanel({ currentUserId }) {
  const [deviceState, setDeviceState] = useState('checking');
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [deviceError, setDeviceError] = useState('');
  const [preferences, setPreferences] = useState(DEFAULT_PUSH_PREFERENCES);
  const [preferencesError, setPreferencesError] = useState('');
  // Kto dostaje poranny raport od asystenta na czacie, nie dostaje „Plan na dziś” (żeby się nie dublowało).
  const [hasAssistantReport, setHasAssistantReport] = useState(false);

  useEffect(() => {
    let active = true;
    getPushDeviceState()
      .then((state) => { if (active) setDeviceState(state); })
      .catch(() => { if (active) setDeviceState('unsupported'); });
    fetchPushPreferences(currentUserId).then(({ data, error }) => {
      if (!active) return;
      setPreferences(data);
      if (error) setPreferencesError('Nie udało się odczytać wybranych rodzajów powiadomień.');
    });
    fetchAiAssistantSettings().then(({ data }) => {
      if (active) setHasAssistantReport(Boolean(currentUserId) && data?.recipient_user_id === currentUserId);
    });
    return () => { active = false; };
  }, [currentUserId]);

  const visibleKinds = hasAssistantReport ? PUSH_KINDS.filter((kind) => kind.id !== 'summary' && kind.parent !== 'summary') : PUSH_KINDS;

  const toggleDevice = async () => {
    setDeviceBusy(true);
    setDeviceError('');
    try {
      setDeviceState(deviceState === 'on' ? await turnOffPush() : await turnOnPush());
    } catch (error) {
      setDeviceError(error?.message ? `Nie udało się: ${error.message}` : 'Nie udało się zmienić ustawienia.');
      setDeviceState(await getPushDeviceState().catch(() => 'off'));
    } finally {
      setDeviceBusy(false);
    }
  };

  const changePreference = async (kindId, value) => {
    const previous = preferences;
    const next = { ...preferences, [kindId]: value };
    setPreferences(next);
    setPreferencesError('');
    const { error } = await savePushPreferences(currentUserId, next);
    if (error) {
      setPreferences(previous);
      setPreferencesError('Nie udało się zapisać. Spróbuj ponownie.');
    }
  };

  return <div className="settings-flat-sections">
    <section className="settings-flat-section">
      <h3 className="settings-flat-title">Na tym urządzeniu</h3>
      {deviceState === 'needs-app'
        ? <AppNotice variant="info">Na iPhonie powiadomienia działają tylko z ikony na ekranie głównym: w Safari dotknij Udostępnij → „Do ekranu początkowego”, otwórz Fixera z tej ikony i wróć tutaj.</AppNotice>
        : <div className="settings-action-line">
          <p>{DEVICE_TEXT[deviceState] ?? DEVICE_TEXT.off}</p>
          {deviceState === 'on' && <ButtonSecondary onClick={toggleDevice} disabled={deviceBusy}>Wyłącz powiadomienia</ButtonSecondary>}
          {deviceState === 'off' && <ButtonPrimary onClick={toggleDevice} disabled={deviceBusy}>Włącz powiadomienia</ButtonPrimary>}
        </div>}
      {deviceError && <AppNotice variant="error">{deviceError}</AppNotice>}
    </section>

    <section className="settings-flat-section">
      <h3 className="settings-flat-title">Rodzaje powiadomień</h3>
      <p className="settings-flat-hint">Wybór dotyczy Twojego konta na wszystkich urządzeniach.</p>
      <div className="settings-push-list">
        {visibleKinds.map((kind) => {
          const disabled = kind.parent ? preferences[kind.parent] === false : false;
          return <label key={kind.id} className={`settings-push-row ${kind.parent ? 'is-child' : ''} ${disabled ? 'is-disabled' : ''}`}>
            <span className="settings-push-text">
              <strong>{kind.label}</strong>
              <small>{kind.description}</small>
            </span>
            <input type="checkbox" checked={preferences[kind.id] !== false} disabled={disabled} onChange={(event) => changePreference(kind.id, event.target.checked)} aria-label={kind.label} />
          </label>;
        })}
      </div>
      {preferencesError && <AppNotice variant="error">{preferencesError}</AppNotice>}
    </section>
  </div>;
}
