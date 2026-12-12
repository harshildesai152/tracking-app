# Tracking App

Local-first outdoor navigation for hiking, cycling and running, built with Expo (React Native) and MapLibre. Everything you plan and record stays on your phone in SQLite. There is no account, no login and no analytics.

The look follows the Stitch mockups in [`design/`](design/README.md). The mockups are reference only; the app uses its own name and assets.

## What works

- **Plan:** tap the map to pick a place, with its address and how far it is from you, then Start here, Route to here, Add to end or Add along the way. Numbered stops on the map, a menu with Reverse route, Round trip, the waypoints list, Undo, Redo and Reset route, and distance, time, climb and descent for the route. Also search, generated loops, alternatives, reorder stops, surfaces and way types, elevation profile, climbs, water and huts along the route, wind along the route, split into days.
- **Navigate and record:** GPS recording that keeps going with the screen off, turn-by-turn voice, off-route warning and automatic rerouting, pause and resume, crash-safe (points are written to the database as they arrive). While recording, the notification shows a running timer, distance, climb and descent, with Pause or Resume and Open app; on Android 16 and later it asks to show as a live update chip next to the clock (the app's own module in `apps/mobile/modules/recording-notification`).
- **Discover:** marked trails near you from OpenStreetMap, weather from Open-Meteo, recent activities.
- **Saved:** routes, activities, collections, places with photos, GPX import and export, backup and restore.
- **Offline maps:** download the area around a route or the visible map (capped at 3,000 tiles).
- **Map layers:** national topo maps with no key (Swisstopo, IGN France, USGS, Kartverket, BKG TopPlusOpen), and with your own free key Satellite (Esri), Ordnance Survey and NLS Finland. Marked hiking, cycling and MTB routes from OpenStreetMap, a personal heatmap of your own activities, NASA FIRMS wildfires (your own free key) and your downloaded areas.
- **Car and two-wheeler tracking:** pick Car, Two-wheeler or a sport on foot or by bike before you record. The type is saved with the route and shown in history and the timeline, with speed and top speed for vehicles.
- **Route history:** show any number of recorded routes on one map with a switch for each, colours per route or by distance, filter by vehicle type, follow any route again, and join two or more routes end to start into one route with the total distance (gaps are bridged by a straight line).
- **Timeline:** activities by day with start and end time, duration, start and end place, distance and speed or pace. Place names are looked up once with Photon when online services are on, and points inside your privacy zone are never sent.
- **Settings:** one grouped screen behind the gear icon with your profile, home address (stays on the phone, offered as a quick destination), visibility and privacy, alerts, appearance, units and temperature, recording and GPS, used storage with backup, offline map preferences, troubleshooting, and all tools (statistics, route history, timeline, gear, offline maps, GPX, SOS, share location, fitness, voice, privacy zone).
- **Profile:** overview cards, collections, statistics with a map of your activities, a timeline of activities with maps, and all your photos.
- **Also:** statistics and records, gear with service reminders, SOS card with your coordinates, privacy zone that is removed from shared tracks, fitness level for time estimates, voice settings.

## Install on an Android phone

Every push to `main` builds an APK with GitHub Actions and publishes it under **Releases**.

1. On the phone, open this repository's Releases page and download `tracking-app.apk` from the latest build.
2. Open the file. Android asks once to allow installs from your browser or file app; allow it.
3. Route planning works without a key: it uses Valhalla on the free FOSSGIS route server ([terms](https://fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/): low traffic, one request a second, OpenStreetMap attribution). The server address can be changed in **Settings → Route planning**. If you add your own free openrouteservice key there, routes come from openrouteservice instead, with surface and way type details.

Expo Go cannot run this app, because MapLibre is a native module.

## Develop

```sh
pnpm install
pnpm -r typecheck
pnpm -r test
cd apps/mobile && npx expo run:android   # needs Android Studio and a phone or emulator
```

## Data sources and terms

- Map tiles: OpenFreeMap (no key). © OpenMapTiles, data © OpenStreetMap contributors.
- Extra map types: © swisstopo; © IGN Géoplateforme (Etalab); USGS The National Map (public domain); © Kartverket (CC BY 4.0); © BKG dl-de/by-2-0; with a user key: Esri World Imagery, Ordnance Survey (OpenData zoom 7 to 16), NLS Finland (CC BY 4.0). These are shown online only and never bulk-downloaded.
- Wildfires: NASA FIRMS (VIIRS), with the user's own MAP_KEY.
- Routing: openrouteservice (your own free key, stored in the phone's secure storage).
- Place search and timeline place names: Photon. Trails and points of interest: OpenStreetMap via Overpass.
- Weather and elevation: Open-Meteo (free for non-commercial use).

Online lookups only happen when you use those features and can be turned off in Settings.
