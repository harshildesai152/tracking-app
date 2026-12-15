import { FOOT_SPORTS, stepGoalFrom } from '@tracking/core';
import { type AppSettings, DEFAULT_SETTINGS, type Repositories } from '@tracking/db';
import { type ColorScheme, darkColors, lightColors } from '@tracking/ui-tokens';
import * as SystemUI from 'expo-system-ui';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { getRepos } from '../lib/db';
import { applyDailyReminder } from '../lib/reminders';

interface AppState {
  repos: Repositories;
  settings: AppSettings;
  setSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => Promise<void>;
  reloadSettings: () => Promise<void>;
  colors: ColorScheme;
  dark: boolean;
  /** Bumped whenever saved routes, activities or places change, so lists reload. */
  dataVersion: number;
  dataChanged: () => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [repos, setRepos] = useState<Repositories | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [error, setError] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const system = useColorScheme();

  useEffect(() => {
    getRepos()
      .then(async (r) => {
        const s = await r.settings.getAll();
        // The daily plan is steps only now: turn an older time, distance or activity plan into a step target.
        if (s.dailyGoal && s.dailyGoal.kind !== 'steps') {
          s.dailyGoal = { kind: 'steps', value: stepGoalFrom(s.dailyGoal), sports: FOOT_SPORTS };
          await r.settings.set('dailyGoal', s.dailyGoal).catch(() => {});
          if (s.dailyReminder.on) void applyDailyReminder(s).catch(() => {});
        }
        setSettings(s);
        setRepos(r);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const setSetting = useCallback(
    async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
      setSettings((s) => ({ ...s, [key]: value }));
      await repos?.settings.set(key, value);
    },
    [repos],
  );

  const reloadSettings = useCallback(async () => {
    if (repos) setSettings(await repos.settings.getAll());
  }, [repos]);

  const dark = settings.theme === 'dark' || (settings.theme === 'system' && system === 'dark');

  // Make native parts (keyboard, dialogs, switches) follow the app's own light or dark choice.
  useEffect(() => {
    Appearance.setColorScheme(settings.theme === 'system' ? 'auto' : settings.theme);
  }, [settings.theme]);
  useEffect(() => {
    SystemUI.setBackgroundColorAsync((dark ? darkColors : lightColors).surface).catch(() => {});
  }, [dark]);
  const value = useMemo<AppState | null>(
    () =>
      repos
        ? {
            repos,
            settings,
            setSetting,
            reloadSettings,
            colors: dark ? darkColors : lightColors,
            dark,
            dataVersion,
            dataChanged: () => setDataVersion((v) => v + 1),
          }
        : null,
    [repos, settings, setSetting, reloadSettings, dark, dataVersion],
  );

  if (error) throw new Error(`The app's storage could not be opened: ${error}`);
  if (!value) return <>{fallback}</>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}

export const useColors = () => useApp().colors;
