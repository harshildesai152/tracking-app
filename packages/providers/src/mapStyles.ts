/**
 * Vector map styles from OpenFreeMap: free, no key, commercial use allowed.
 * Attribution must stay visible on the map.
 */
export const MAP_STYLES = {
  outdoor: { label: 'Outdoor', url: 'https://tiles.openfreemap.org/styles/liberty' },
  light: { label: 'Light', url: 'https://tiles.openfreemap.org/styles/positron' },
  dark: { label: 'Night', url: 'https://tiles.openfreemap.org/styles/dark' },
} as const;

export type MapStyleId = keyof typeof MAP_STYLES;

export const MAP_ATTRIBUTION = '© OpenFreeMap © OpenMapTiles Data from OpenStreetMap';

/** OpenFreeMap asks offline downloads to stay small. Larger areas are refused in the app. */
export const OFFLINE_LIMITS = { maxTiles: 3000, maxZoom: 14, minZoom: 6 } as const;
