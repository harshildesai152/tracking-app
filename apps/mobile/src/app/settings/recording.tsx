import type { AppSettings } from '@tracking/db';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { LineColorPicker } from '../../components/LineColorPicker';
import { Segmented, T, ToggleRow } from '../../components/ui';
import { useApp } from '../../state/app';

export default function RecordingSettingsScreen() {
  const { settings, setSetting } = useApp();
  return (
    <Screen title="Recording and GPS">
      <T v="titleMd">GPS accuracy</T>
      <Segmented<AppSettings['gpsMode']>
        options={[
          { key: 'high', label: 'Best GPS' },
          { key: 'balanced', label: 'Balanced' },
          { key: 'low-power', label: 'Battery saver' },
        ]}
        value={settings.gpsMode}
        onChange={(v) => setSetting('gpsMode', v)}
      />
      <T v="bodySm" tone="muted">
        Best GPS takes a position every second. Battery saver takes one every 10 seconds or 20 metres.
      </T>
      <SettingsGroup>
        <ToggleRow icon="location-on" title="Record with the screen off" subtitle="Needs location access set to Allow all the time" value={settings.backgroundTracking} onChange={(v) => setSetting('backgroundTracking', v)} />
        <ToggleRow icon="light-mode" title="Keep the screen on while recording" value={settings.keepScreenOn} onChange={(v) => setSetting('keepScreenOn', v)} />
        <ToggleRow
          icon="timer"
          title="Speak each split"
          subtitle={settings.units === 'imperial' ? 'Time and pace at every mile, when spoken directions are on' : 'Time and pace at every kilometre, when spoken directions are on'}
          value={settings.announceSplits}
          onChange={(v) => setSetting('announceSplits', v)}
        />
      </SettingsGroup>
      <LineColorPicker value={settings.recordLineColor} onChange={(col) => setSetting('recordLineColor', col)} />
      <T v="bodySm" tone="muted">
        The colour of the line drawn while you record. Each activity keeps the colour it was recorded with.
      </T>
    </Screen>
  );
}
