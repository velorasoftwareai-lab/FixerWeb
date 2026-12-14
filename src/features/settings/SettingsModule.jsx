import React from 'react';
import { SettingsV2 } from './SettingsV2.jsx';

export function SettingsModule({ isActive = false, dashboardIntent, onConsumeDashboardIntent, colorTheme, onChangeColorTheme, accent, onChangeAccent, statusColors, onStatusColorChange, onPreferenceChange = () => {}, appSettingsReady = true, currentUser = null }) {
  return <div className="module-page settings-module-page compact-settings-page">
    <SettingsV2 isActive={isActive} mode="settings" dashboardIntent={dashboardIntent} onConsumeDashboardIntent={onConsumeDashboardIntent} colorTheme={colorTheme} onChangeColorTheme={onChangeColorTheme} accent={accent} onChangeAccent={onChangeAccent} statusColors={statusColors} onStatusColorChange={onStatusColorChange} onPreferenceChange={onPreferenceChange} appSettingsReady={appSettingsReady} currentUser={currentUser} />
  </div>;
}

export function DocumentsModule({ dashboardIntent, onConsumeDashboardIntent, colorTheme, onChangeColorTheme, accent, onChangeAccent, statusColors, onStatusColorChange, appSettingsReady = true, currentUser = null }) {
  return <div className="module-page settings-module-page compact-settings-page documents-module-page">
    <SettingsV2 mode="documents" dashboardIntent={dashboardIntent} onConsumeDashboardIntent={onConsumeDashboardIntent} colorTheme={colorTheme} onChangeColorTheme={onChangeColorTheme} accent={accent} onChangeAccent={onChangeAccent} statusColors={statusColors} onStatusColorChange={onStatusColorChange} appSettingsReady={appSettingsReady} currentUser={currentUser} />
  </div>;
}
