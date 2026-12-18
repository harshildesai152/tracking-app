import type { AutoRoute, Sport, UnitSystem } from '@tracking/core';
import type { SqlDriver } from './driver';

export interface AppSettings {
  theme: 'system' | 'light' | 'dark';
  units: UnitSystem;
  defaultSport: Sport;
  voiceEnabled: boolean;
  voiceLanguage: string;
  voiceId: string | null;
  voiceVolume: number;
  /** Distance multiplier for announcement points (1 = default 500/150/25 m). */
  announcementScale: number;
  mapStyle: 'outdoor' | 'light' | 'dark';
  backgroundTracking: boolean;
  /** GPS accuracy setting: higher accuracy uses more battery. */
  gpsMode: 'high' | 'balanced' | 'low-power';
  keepScreenOn: boolean;
  /** Weather and place search are optional online features. */
  allowOnlineServices: boolean;
  defaultVisibility: 'private' | 'public';
  /** True once the first-run sport picker has been completed. */
  onboarded: boolean;
  /** Sports picked at first run, shown first in the planner. */
  sports: Sport[];
  /** 1 (casual) to 5 (very fast). Scales planned durations. */
  fitnessLevel: 1 | 2 | 3 | 4 | 5;
  rerouteEnabled: boolean;
  weatherAlerts: boolean;
  hapticTurns: boolean;
  /** Points within this zone are left out of exported and shared tracks. */
  privacyZone: { lat: number; lon: number; radius: number } | null;
  profileName: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  /** Local emergency number, dialled from the SOS screen. */
  emergencyNumber: string;
  medicalNotes: string;
  /** 'default' is the vector map above; other ids are raster maps from @tracking/providers. */
  baseMap: string;
  sportOverlay: 'none' | 'hiking' | 'cycling' | 'mtb';
  /** Personal heatmap is drawn from this phone's own activities. */
  heatmap: 'none' | 'personal';
  showWildfires: boolean;
  showOfflineAreas: boolean;
  /** Path of the profile photo inside the app's own files, or empty. */
  profilePhoto: string;
  /** What the Record tab last tracked: a vehicle, or a sport on foot or by bike. */
  recordSport: Sport | null;
  /** Recorded activities whose lines are switched on in Route history. */
  historyShown: string[];
  historyColorMode: 'route' | 'distance';
  /** Home address, kept only on this phone. */
  homeAddress: { lat: number; lon: number; label: string } | null;
  temperatureUnit: 'celsius' | 'fahrenheit';
  /** How much detail offline downloads keep: the most the limit allows, or less to save space. */
  offlineDetail: 'full' | 'compact';
  /** Which map style offline downloads save. 'app' follows the app's map style. */
  offlineStyle: 'app' | 'outdoor' | 'light' | 'dark';
  /** Valhalla server used to plan routes when no openrouteservice key is saved. */
  routingServer: string;
  /** Colour of the line drawn while recording, saved with each activity. */
  recordLineColor: string;
  /** Speak the time and pace at every kilometre or mile while recording. */
  announceSplits: boolean;
  /** The Navigate screen's bottom panel is folded down to show more map. */
  navPanelCollapsed: boolean;
  /** The tip about turning on live updates (the timer next to the clock) was closed. */
  liveUpdateTipClosed: boolean;
  /** After each recording, look up ground heights online (sends the track to Open-Meteo). Off until turned on. */
  autoCorrectElevation: boolean;
  /** After each car, two-wheeler or bike recording, match the line to roads online (sends the track to the route server). Off until turned on. */
  autoMatchRoads: boolean;
  /** Where the map was last centred on this phone, so the map opens there instead of a world view. Never leaves the phone. */
  lastMapCenter: { lat: number; lon: number } | null;
  /** Pause the timer by itself while standing still, and carry on when moving again. */
  autoPause: boolean;
  /**
   * The daily plan: a step target that makes a day count for the streak. Null until set.
   * Older versions also saved time, distance or activity plans; the app turns those into steps when it opens.
   */
  dailyGoal: { kind: 'steps' | 'time' | 'distance' | 'activities'; value: number; sports: Sport[] } | null;
  /** A daily reminder for the plan, at this local time, on these days (1 = Sunday to 7 = Saturday; empty = every day). */
  dailyReminder: { on: boolean; hour: number; minute: number; days: number[]; extraDates?: string[]; skipDates?: string[] };
  /** Challenges the person joined, with the local day they joined (YYYY-MM-DD). */
  challenges: Array<{ id: string; joined: string }>;
  /** Count steps with the phone's step sensor while recording on foot. */
  countSteps: boolean;
  /** Count all the steps the phone's step counter sees during the day towards the daily step goal, not only recorded walks. */
  allDaySteps: boolean;
  /** Body weight in kg, for calories. Null until entered; calories then use an average weight. */
  weightKg: number | null;
  /** Show the music bar at the bottom of every screen while music is playing or paused. */
  musicMiniPlayer: boolean;
  /** What the music bar controls: songs saved in the app, another music app, or ask each time. */
  musicMode: 'ask' | 'internal' | 'external';
  /** Start and stop recordings by themselves during set time windows. Off until turned on. */
  autoRecord: boolean;
  /** The routes auto recording watches for, with their points and time windows. */
  autoRoutes: AutoRoute[];
  /** Kept by the phone, not the settings page: the auto recording running now, if any. */
  autoActive: { routeId: string; day: string; activityId: string } | null;
  /** Kept by the phone: route id to the day (YYYY-MM-DD) of the window that already recorded. */
  autoLastRun: Record<string, string>;
  /** Kept by the phone (added in build 70): route id to when it saw you leave the start area. */
  autoLeftAt: Record<string, number>;
  /** Kept by the phone (added in build 73): route id to the day it last said you left outside its hours. */
  autoOffHoursDay: Record<string, string>;
  /** Kept by the phone (added in build 76): the last things auto recording did, newest last, shown on its page. */
  autoLog: Array<{ t: number; m: string }>;
  /** Share cards: open the share page after each saved recording. */
  shareAfterRecording: boolean;
  /** Added in 0.2.31: warn while recording when the speed doesn't fit the activity type. */
  sportCheck: boolean;
  /** Saved activities where Keep was pressed on the wrong-type message, newest first (at most 50). */
  sportCheckKept: string[];
  /** Share cards: last chosen style, line colour, text colour and which numbers show. */
  shareLook: { style: string; line: string; ink: 'light' | 'dark'; title: boolean; brand: boolean; stats: string[] };
  /** Which activities lists, charts and history show: fitness (on foot and bike), travel (car, two-wheeler, train or bus) or both. */
  trackMode: 'all' | 'fitness' | 'travel';
  /** Live group rides (added in build 56): show the group button on the Record tab. */
  groupRides: boolean;
  /** When the rider agreed to share their position in group rides, or null if never or withdrawn. */
  groupConsentAt: number | null;
  /** Name shown to the group. Empty uses the profile name. */
  groupName: string;
  /** The phone-to-phone link: on by itself when the signal drops, always on, or never. */
  groupNearby: 'auto' | 'always' | 'off';
  /** Group rides (added in build 60): say when a rider stops, leaves the route or goes quiet. */
  groupAlerts: boolean;
  /** Group rides (added in build 61): send nothing while inside the privacy zone. */
  groupHideInZone: boolean;
  /** In-app updates (added in build 65): look for a new version when the app opens, at most every 6 hours. */
  updateCheck: boolean;
  /** Kept by the phone: the group this phone is in now, if any. */
  groupActive: { code: string; uid: string; slot: number; role: 'rider' | 'viewer'; owner: boolean; joinedAt: number } | null;
  /** Kept by the phone: codes of groups it was in, so expired ones can be deleted from the server. */
  groupKnown: string[];
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  units: 'metric',
  defaultSport: 'hiking',
  voiceEnabled: true,
  voiceLanguage: 'en-US',
  voiceId: null,
  voiceVolume: 1,
  announcementScale: 1,
  mapStyle: 'outdoor',
  backgroundTracking: true,
  gpsMode: 'high',
  keepScreenOn: true,
  allowOnlineServices: true,
  defaultVisibility: 'private',
  onboarded: false,
  sports: ['hiking'],
  fitnessLevel: 3,
  rerouteEnabled: true,
  weatherAlerts: true,
  hapticTurns: true,
  privacyZone: null,
  profileName: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  emergencyNumber: '112',
  medicalNotes: '',
  baseMap: 'default',
  sportOverlay: 'none',
  heatmap: 'none',
  showWildfires: false,
  showOfflineAreas: false,
  profilePhoto: '',
  recordSport: null,
  historyShown: [],
  historyColorMode: 'route',
  homeAddress: null,
  temperatureUnit: 'celsius',
  offlineDetail: 'full',
  offlineStyle: 'app',
  routingServer: 'https://valhalla1.openstreetmap.de',
  recordLineColor: '#C85A17',
  announceSplits: false,
  navPanelCollapsed: false,
  liveUpdateTipClosed: false,
  autoCorrectElevation: false,
  autoMatchRoads: false,
  lastMapCenter: null,
  autoPause: false,
  dailyGoal: null,
  dailyReminder: { on: false, hour: 18, minute: 0, days: [] },
  challenges: [],
  countSteps: true,
  allDaySteps: true,
  weightKg: null,
  musicMiniPlayer: true,
  musicMode: 'ask',
  autoRecord: false,
  autoRoutes: [],
  autoActive: null,
  autoLastRun: {},
  autoLeftAt: {},
  autoOffHoursDay: {},
  autoLog: [],
  shareAfterRecording: true,
  sportCheck: true,
  sportCheckKept: [],
  shareLook: { style: 'panel', line: '#4F7B00', ink: 'light', title: true, brand: true, stats: ['distance', 'time', 'speed'] },
  trackMode: 'all',
  groupRides: true,
  groupConsentAt: null,
  groupName: '',
  groupNearby: 'auto',
  groupAlerts: true,
  groupHideInZone: true,
  updateCheck: true,
  groupActive: null,
  groupKnown: [],
};

/** How much faster or slower than the model's average the user moves, by fitness level. */
export const FITNESS_SPEED_FACTOR: Record<AppSettings['fitnessLevel'], number> = { 1: 0.8, 2: 0.9, 3: 1, 4: 1.12, 5: 1.25 };

/**
 * Non-secret settings stored in SQLite so they are included in backups.
 * API keys never go here; the apps keep them in secure storage.
 */
export class SettingsRepository {
  constructor(private readonly db: SqlDriver) {}

  async getAll(): Promise<AppSettings> {
    const rows = await this.db.all<{ key: string; value: string }>('SELECT key, value FROM app_settings');
    const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    for (const r of rows) {
      if (r.key in DEFAULT_SETTINGS) {
        try {
          out[r.key] = JSON.parse(r.value);
        } catch {
          // Ignore a corrupt value and keep the default.
        }
      }
    }
    return out as unknown as AppSettings;
  }

  async set<K extends keyof AppSettings>(key: K, value: AppSettings[K]): Promise<void> {
    await this.db.run(
      'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      [key, JSON.stringify(value)],
    );
  }

  async reset(): Promise<void> {
    await this.db.run('DELETE FROM app_settings');
  }
}
