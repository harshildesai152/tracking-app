import { Camera, GeoJSONSource, Layer, Map, Marker, NativeUserLocation, type CameraRef } from '@maplibre/maplibre-react-native';
import { bboxOf, directionArrows, lineLength, type LatLng } from '@tracking/core';
import { MAP_STYLES, rasterBaseMap, rasterStyle, SPORT_OVERLAY_COLOR, type MapStyleId } from '@tracking/providers';
import { spacing } from '@tracking/ui-tokens';
import { forwardRef, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useMapKeys } from '../lib/mapKeys';
import { useMapOverlays, type MapRegion } from '../lib/useMapOverlays';
import { useLocationGranted } from '../lib/useLocationGranted';
import { useApp } from '../state/app';
import { T } from './ui';

export interface MapLine {
  id: string;
  points: readonly LatLng[];
  color: string;
  width?: number;
  dashed?: boolean;
  /** Small arrows inside the line showing which way it was travelled. */
  arrows?: boolean;
  /** 0 to 1; a faded line for the part of a replay not reached yet. */
  opacity?: number;
}

/** V-shaped arrows along a line, spaced so a whole track shows about a dozen. */
function arrowShapes(points: readonly LatLng[]): number[][][] {
  const length = lineLength(points);
  if (length < 60) return [];
  const spacing = Math.min(2000, Math.max(30, length / 12));
  return directionArrows(points, spacing, spacing * 0.28).map((v) => v.map((p) => [p.lon, p.lat]));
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
  /** Moves the map to a point. Waits for the map to finish loading first, and resolves when the move is done. */
  centerOn(p: LatLng, zoom?: number): Promise<void>;
  /** Glides the map to a point without changing the zoom, for following a replay. */
  panTo(p: LatLng): void;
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
    /** Show the layers picked in the Map layers sheet (other map types, routes, heatmap, fires, offline areas). */
    layers?: boolean;
    /** A small map that only shows; it can't be moved. */
    still?: boolean;
  }
>(function TrailMap(
  { initialCenter, initialZoom = 12, lines = [], pins = [], onPress, onLongPress, follow, onFollowChange, styleId, showUser = true, compassTop = 12, onRegionChange, layers = false, still = false },
  ref,
) {
  const { settings, dark, colors } = useApp();
  const camera = useRef<CameraRef>(null);
  // A camera move asked for before the map has loaded is lost, so keep it until the map is ready.
  const loaded = useRef(false);
  const pending = useRef<{ p: LatLng; zoom: number; done: () => void } | null>(null);
  const fly = (p: LatLng, zoom: number, done: () => void) => {
    camera.current?.flyTo({ center: [p.lon, p.lat], zoom, duration: 600 });
    setTimeout(done, 700);
  };
  const granted = useLocationGranted();
  const keys = useMapKeys();
  const [region, setRegion] = useState<MapRegion | null>(null);
  const overlays = useMapOverlays(region, layers && !still);
  const vectorStyle = styleId ?? (settings.mapStyle === 'outdoor' && dark ? 'dark' : settings.mapStyle);
  const raster = layers && !styleId ? rasterBaseMap(settings.baseMap) : undefined;
  const rasterKey = raster?.key ? (keys?.[raster.key] ?? '') : '';
  // A map that needs a key falls back to the default map until the key is added.
  const useRaster = raster && (!raster.key || rasterKey);
  const mapStyle = useMemo(
    () => (useRaster && raster ? rasterStyle(raster, rasterKey, colors.surfaceContainer) : MAP_STYLES[vectorStyle].url),
    [useRaster, raster, rasterKey, colors.surfaceContainer, vectorStyle],
  );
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
      return new Promise<void>((done) => {
        if (loaded.current && camera.current) fly(p, zoom, done);
        else {
          pending.current?.done();
          pending.current = { p, zoom, done };
        }
      });
    },
    panTo(p) {
      if (loaded.current) camera.current?.easeTo({ center: [p.lon, p.lat], duration: 250 });
    },
  }));

  return (
    <View style={StyleSheet.absoluteFill}>
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={mapStyle}
        logo={false}
        attribution
        compass={!still}
        dragPan={!still}
        touchZoom={!still}
        touchRotate={!still}
        touchPitch={!still}
        doubleTapZoom={!still}
        compassPosition={{ top: compassTop, left: 12 }}
        onDidFinishLoadingMap={() => {
          loaded.current = true;
          const next = pending.current;
          pending.current = null;
          if (next) setTimeout(() => fly(next.p, next.zoom, next.done), 50);
        }}
        onPress={(e) => {
          const [lon, lat] = e.nativeEvent.lngLat;
          onPress?.({ lat, lon });
        }}
        onLongPress={(e) => {
          const [lon, lat] = e.nativeEvent.lngLat;
          onLongPress?.({ lat, lon });
        }}
        onRegionDidChange={(e) => {
          const b = e.nativeEvent.bounds as [number, number, number, number];
          setRegion({ bounds: b, zoom: e.nativeEvent.zoom });
          onRegionChange?.(b, e.nativeEvent.zoom);
        }}
      >
        <Camera
          ref={camera}
          initialViewState={initialViewState}
          {...(follow && granted ? { trackUserLocation: follow } : {})}
          onTrackUserLocationChange={(e) => onFollowChange?.(e.nativeEvent.trackUserLocation != null)}
        />
        {overlays.offline.length ? (
          <GeoJSONSource
            id="ov-offline"
            data={{
              type: 'FeatureCollection',
              features: overlays.offline.map((r) => ({
                type: 'Feature' as const,
                properties: { name: r.name },
                geometry: { type: 'Polygon' as const, coordinates: [[[r.west, r.south], [r.east, r.south], [r.east, r.north], [r.west, r.north], [r.west, r.south]]] },
              })),
            }}
          >
            <Layer id="ov-offline-fill" type="fill" paint={{ 'fill-color': colors.primary, 'fill-opacity': 0.08 }} />
            <Layer id="ov-offline-line" type="line" paint={{ 'line-color': colors.primary, 'line-width': 2, 'line-dasharray': [2, 1.5] }} />
          </GeoJSONSource>
        ) : null}
        {overlays.heat.length ? (
          <GeoJSONSource
            id="ov-heat"
            data={{
              type: 'FeatureCollection',
              features: overlays.heat.map((t) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: t.points.map((p) => [p.lon, p.lat]) } })),
            }}
          >
            <Layer id="ov-heat-glow" type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }} paint={{ 'line-color': '#E8436A', 'line-width': 9, 'line-opacity': 0.18, 'line-blur': 4 }} />
            <Layer id="ov-heat-line" type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }} paint={{ 'line-color': '#C2185B', 'line-width': 2.5, 'line-opacity': 0.55 }} />
          </GeoJSONSource>
        ) : null}
        {overlays.routes.length && overlays.sport ? (
          <GeoJSONSource
            id="ov-routes"
            data={{
              type: 'FeatureCollection',
              features: overlays.routes.map((l) => ({ type: 'Feature' as const, properties: { name: l.name }, geometry: { type: 'LineString' as const, coordinates: l.points.map((p) => [p.lon, p.lat]) } })),
            }}
          >
            <Layer id="ov-routes-casing" type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }} paint={{ 'line-color': '#FFFFFF', 'line-width': 5, 'line-opacity': 0.7 }} />
            <Layer id="ov-routes-line" type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }} paint={{ 'line-color': SPORT_OVERLAY_COLOR[overlays.sport], 'line-width': 2.5, 'line-opacity': 0.9 }} />
          </GeoJSONSource>
        ) : null}
        {overlays.fires.length ? (
          <GeoJSONSource
            id="ov-fires"
            data={{
              type: 'FeatureCollection',
              features: overlays.fires.map((f) => ({ type: 'Feature' as const, properties: { frp: f.frp }, geometry: { type: 'Point' as const, coordinates: [f.lon, f.lat] } })),
            }}
          >
            <Layer
              id="ov-fires-halo"
              type="circle"
              paint={{ 'circle-color': '#FF5722', 'circle-opacity': 0.25, 'circle-radius': ['interpolate', ['linear'], ['get', 'frp'], 0, 8, 50, 16, 300, 26] }}
            />
            <Layer id="ov-fires-dot" type="circle" paint={{ 'circle-color': '#D32F2F', 'circle-radius': 4.5, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 1.5 }} />
          </GeoJSONSource>
        ) : null}
        {lines
          .filter((l) => l.points.length > 1)
          .map((l) => (
            <GeoJSONSource
              key={l.id}
              id={`src-${l.id}`}
              data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l.points.map((p) => [p.lon, p.lat]) } }}
            >
              <Layer id={`casing-${l.id}`} type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }} paint={{ 'line-color': '#FFFFFF', 'line-width': (l.width ?? 5) + 3.5, 'line-opacity': 0.9 * (l.opacity ?? 1) }} />
              <Layer
                id={`line-${l.id}`}
                type="line"
                layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                paint={{
                  'line-color': l.color,
                  'line-width': l.width ?? 5,
                  ...(l.opacity !== undefined ? { 'line-opacity': l.opacity } : {}),
                  ...(l.dashed ? { 'line-dasharray': [1.5, 1.5] } : {}),
                }}
              />
            </GeoJSONSource>
          ))}
        {lines
          .filter((l) => l.arrows && l.points.length > 1)
          .map((l) => (
            <GeoJSONSource
              key={`arrows-${l.id}`}
              id={`src-arrows-${l.id}`}
              data={{ type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: arrowShapes(l.points) } }}
            >
              <Layer
                id={`arrows-${l.id}`}
                type="line"
                layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                paint={{ 'line-color': '#FFFFFF', 'line-width': Math.max(1.5, (l.width ?? 5) * 0.4) }}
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
      {layers && overlays.hint ? (
        <View pointerEvents="none" style={[st.hint, { backgroundColor: colors.inverseSurface }]}>
          <T v="labelSm" style={{ color: colors.inverseOnSurface }} numberOfLines={2}>
            {overlays.hint}
          </T>
        </View>
      ) : null}
    </View>
  );
});

const st = StyleSheet.create({
  hint: { position: 'absolute', alignSelf: 'center', top: spacing.md, maxWidth: '70%', paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: 999, opacity: 0.92 },
});
