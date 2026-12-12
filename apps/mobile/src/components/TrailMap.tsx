import { Camera, GeoJSONSource, Layer, Map, Marker, NativeUserLocation, type CameraRef } from '@maplibre/maplibre-react-native';
import { bboxOf, type LatLng } from '@tracking/core';
import { MAP_STYLES, type MapStyleId } from '@tracking/providers';
import { forwardRef, useImperativeHandle, useMemo, useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocationGranted } from '../lib/useLocationGranted';
import { useApp } from '../state/app';

export interface MapLine {
  id: string;
  points: readonly LatLng[];
  color: string;
  width?: number;
  dashed?: boolean;
}

export interface MapPin {
  id: string;
  at: LatLng;
  color: string;
  size?: number;
  /** White ring style used for via points. */
  hollow?: boolean;
  label?: string;
  onPress?: () => void;
  children?: ReactNode;
}

export interface TrailMapHandle {
  fitTo(points: readonly LatLng[], padding?: number): void;
  centerOn(p: LatLng, zoom?: number): void;
}

/**
 * The app's map: OpenFreeMap vector styles drawn by MapLibre, with route lines and pins on top.
 * Map data downloaded for offline use is picked up automatically by MapLibre.
 */
export const TrailMap = forwardRef<
  TrailMapHandle,
  {
    initialCenter?: LatLng;
    initialZoom?: number;
    lines?: MapLine[];
    pins?: MapPin[];
    onPress?: (p: LatLng) => void;
    onLongPress?: (p: LatLng) => void;
    follow?: 'default' | 'course' | 'heading' | null;
    onFollowChange?: (following: boolean) => void;
    styleId?: MapStyleId;
    showUser?: boolean;
    compassTop?: number;
    onRegionChange?: (bounds: [number, number, number, number], zoom: number) => void;
  }
>(function TrailMap({ initialCenter, initialZoom = 12, lines = [], pins = [], onPress, onLongPress, follow, onFollowChange, styleId, showUser = true, compassTop = 12, onRegionChange }, ref) {
  const { settings, dark } = useApp();
  const camera = useRef<CameraRef>(null);
  const granted = useLocationGranted();
  const style = styleId ?? (settings.mapStyle === 'outdoor' && dark ? 'dark' : settings.mapStyle);
  const initialViewState = useMemo(
    () => (initialCenter ? { center: [initialCenter.lon, initialCenter.lat] as [number, number], zoom: initialZoom } : { center: [8.2, 46.8] as [number, number], zoom: 3 }),
    // Only used when the map first mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useImperativeHandle(ref, () => ({
    fitTo(points, padding = 48) {
      if (!points.length) return;
      if (points.length === 1) {
        const p = points[0]!;
        camera.current?.flyTo({ center: [p.lon, p.lat], zoom: 14, duration: 600 });
        return;
      }
      const b = bboxOf(points);
      if (!b) return;
      camera.current?.fitBounds([b.west, b.south, b.east, b.north], { padding: { top: padding, bottom: padding, left: padding, right: padding }, duration: 600 });
    },
    centerOn(p, zoom = 15) {
      camera.current?.flyTo({ center: [p.lon, p.lat], zoom, duration: 600 });
    },
  }));

  return (
    <View style={StyleSheet.absoluteFill}>
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={MAP_STYLES[style].url}
        logo={false}
        attribution
        compass
        compassPosition={{ top: compassTop, left: 12 }}
        onPress={(e) => {
          const [lon, lat] = e.nativeEvent.lngLat;
          onPress?.({ lat, lon });
        }}
        onLongPress={(e) => {
          const [lon, lat] = e.nativeEvent.lngLat;
          onLongPress?.({ lat, lon });
        }}
        onRegionDidChange={(e) => onRegionChange?.(e.nativeEvent.bounds as [number, number, number, number], e.nativeEvent.zoom)}
      >
        <Camera
          ref={camera}
          initialViewState={initialViewState}
          {...(follow && granted ? { trackUserLocation: follow } : {})}
          onTrackUserLocationChange={(e) => onFollowChange?.(e.nativeEvent.trackUserLocation != null)}
        />
        {lines
          .filter((l) => l.points.length > 1)
          .map((l) => (
            <GeoJSONSource
              key={l.id}
              id={`src-${l.id}`}
              data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l.points.map((p) => [p.lon, p.lat]) } }}
            >
              <Layer id={`casing-${l.id}`} type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }} paint={{ 'line-color': '#FFFFFF', 'line-width': (l.width ?? 5) + 3.5, 'line-opacity': 0.9 }} />
              <Layer
                id={`line-${l.id}`}
                type="line"
                layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                paint={{ 'line-color': l.color, 'line-width': l.width ?? 5, ...(l.dashed ? { 'line-dasharray': [1.5, 1.5] } : {}) }}
              />
            </GeoJSONSource>
          ))}
        {showUser && granted ? <NativeUserLocation mode="heading" /> : null}
        {pins.map((p) => (
          <Marker key={p.id} id={p.id} lngLat={[p.at.lon, p.at.lat]} anchor="center">
            <Pressable onPress={p.onPress} disabled={!p.onPress} hitSlop={8} accessibilityLabel={p.label}>
              {p.children ?? (
                <View
                  style={{
                    width: p.size ?? 18,
                    height: p.size ?? 18,
                    borderRadius: (p.size ?? 18) / 2,
                    backgroundColor: p.hollow ? '#FFFFFF' : p.color,
                    borderColor: p.hollow ? p.color : '#FFFFFF',
                    borderWidth: 3,
                  }}
                />
              )}
            </Pressable>
          </Marker>
        ))}
      </Map>
    </View>
  );
});
