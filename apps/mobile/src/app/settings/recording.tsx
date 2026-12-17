import type { AppSettings } from '@tracking/db';
import { InfoTip } from '../../components/InfoTip';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { LineColorPicker } from '../../components/LineColorPicker';
import { Segmented, T, ToggleRow } from '../../components/ui';
import { useApp } from '../../state/app';

export default function RecordingSettingsScreen() {
  const { settings, setSetting } = useApp();
  return (
    <Screen
      title="Recording and GPS"
      right={
        <InfoTip title="Recording and GPS">
          Best GPS takes a position every second. Battery saver takes one every 10 seconds or 20 metres. Road matching and height correction are off unless you turn them on, and run when you first open a finished recording. Your own recorded line and heights are always kept, so you can switch back on the activity page. Each activity keeps the line colour it was recorded with.
        </InfoTip>
      }
    >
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
      <SettingsGroup>
        <ToggleRow icon="location-on" title="Record with the screen off" subtitle="Needs location access set to Allow all the time" value={settings.backgroundTracking} onChange={(v) => setSetting('backgroundTracking', v)} />
        <ToggleRow icon="light-mode" title="Keep the screen on while recording" value={settings.keepScreenOn} onChange={(v) => setSetting('keepScreenOn', v)} />
        <ToggleRow
          icon="pause-circle-outline"
          title="Auto-pause when you stop"
          subtitle={settings.autoPause ? 'On: pauses when you stop, carries on when you move' : 'Off: you pause and resume yourself'}
          value={settings.autoPause}
          onChange={(v) => setSetting('autoPause', v)}
        />
        <ToggleRow
          icon="timer"
          title="Speak each split"
          subtitle={settings.units === 'imperial' ? 'Time and pace at every mile, when spoken directions are on' : 'Time and pace at every kilometre, when spoken directions are on'}
          value={settings.announceSplits}
          onChange={(v) => setSetting('announceSplits', v)}
        />
        <ToggleRow
          icon="rule"
          title="Warn about a wrong activity type"
          subtitle="Suggests a better type, never changes it"
          value={settings.sportCheck}
          onChange={(v) => setSetting('sportCheck', v)}
        />
      </SettingsGroup>
      <T v="titleMd">After each recording</T>
      <SettingsGroup>
        <ToggleRow
          icon="alt-route"
          title="Match the line to roads"
          subtitle="Sends positions to your route server"
          value={settings.autoMatchRoads}
          onChange={(v) => setSetting('autoMatchRoads', v)}
        />
        <ToggleRow
          icon="terrain"
          title="Correct heights with map data"
          subtitle="Sends positions to Open-Meteo"
          value={settings.autoCorrectElevation}
          onChange={(v) => setSetting('autoCorrectElevation', v)}
        />
      </SettingsGroup>
      {!settings.allowOnlineServices ? (
        <T v="bodySm" tone="muted">
          These need online services, which are off in Visibility and privacy.
        </T>
      ) : null}
      <LineColorPicker value={settings.recordLineColor} onChange={(col) => setSetting('recordLineColor', col)} />
      <T v="bodySm" tone="muted">
        Line colour while you record.
      </T>
    </Screen>
  );
}
