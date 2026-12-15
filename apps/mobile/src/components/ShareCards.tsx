import { bboxOf, type LatLng } from '@tracking/core';
import type { ReactNode } from 'react';
import { Image, StyleSheet, Text, View, type TextStyle } from 'react-native';
import Svg, { Circle, Defs, Path, Pattern, Rect } from 'react-native-svg';
import { Icon } from './ui';

/**
 * Picture cards for sharing an activity (added in 0.2.30). Each card is drawn at any width and
 * keeps a 4:5 shape; see-through cards have no background, so the saved PNG can sit on a photo
 * in a story. Tracking App's own name, colours and layouts.
 */

export const CARD_STYLES = ['map', 'panel', 'stack', 'header', 'badge', 'big', 'footer', 'pills', 'route', 'list'] as const;
export type CardStyle = (typeof CARD_STYLES)[number];

/** Cards with their own background; the rest are see-through. */
export const SOLID_CARDS: readonly CardStyle[] = ['map', 'panel'];

export interface CardStat {
  key: string;
  label: string;
  value: string;
  unit: string;
}

export interface CardData {
  title: string;
  sport: string;
  date: string;
  stats: CardStat[];
  lines: LatLng[][];
  mapUri: string | null;
  attribution: string;
}

export interface CardLook {
  line: string;
  ink: 'light' | 'dark';
  title: boolean;
  brand: boolean;
}

export const BRAND = { green: '#4F7B00', panel: '#E3EDC6', panelInk: '#1D2414', panelMuted: '#55604A', accent: '#E07A1F' };
export const LINE_COLOURS = [
  { key: '#4F7B00', label: 'Green' },
  { key: '#E07A1F', label: 'Orange' },
  { key: '#2F6FD6', label: 'Blue' },
  { key: '#FFFFFF', label: 'White' },
  { key: '#1D2414', label: 'Black' },
];

/** Splits "1.77 km" into its number and unit, so the number can be drawn bigger. */
export function splitValue(s: string): { value: string; unit: string } {
  const i = s.lastIndexOf(' ');
  if (i <= 0) return { value: s, unit: '' };
  const unit = s.slice(i + 1);
  return /\d/.test(unit) ? { value: s, unit: '' } : { value: s.slice(0, i), unit };
}

function RouteLine({ lines, width, height, color, stroke }: { lines: LatLng[][]; width: number; height: number; color: string; stroke: number }) {
  const pts = lines.flat();
  if (pts.length < 2 || width <= 0 || height <= 0) return <View style={{ width, height }} />;
  const b = bboxOf(pts);
  if (!b) return <View style={{ width, height }} />;
  const pad = stroke * 2;
  const kx = Math.cos((((b.north + b.south) / 2) * Math.PI) / 180);
  const spanX = Math.max((b.east - b.west) * kx, 1e-6);
  const spanY = Math.max(b.north - b.south, 1e-6);
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const ox = (width - spanX * scale) / 2;
  const oy = (height - spanY * scale) / 2;
  const xy = (p: LatLng): [number, number] => [ox + (p.lon - b.west) * kx * scale, oy + (b.north - p.lat) * scale];
  const d = lines
    .filter((l) => l.length > 1)
    .map((l) => l.map((p, i) => `${i ? 'L' : 'M'}${xy(p)[0].toFixed(1)},${xy(p)[1].toFixed(1)}`).join(' '))
    .join(' ');
  const first = xy(pts[0] as LatLng);
  const last = xy(pts[pts.length - 1] as LatLng);
  return (
    <Svg width={width} height={height}>
      <Path d={d} stroke={color} strokeWidth={stroke} strokeLinejoin="round" strokeLinecap="round" fill="none" />
      <Circle cx={first[0]} cy={first[1]} r={stroke * 1.1} fill={color} />
      <Circle cx={last[0]} cy={last[1]} r={stroke * 1.1} fill="none" stroke={color} strokeWidth={stroke * 0.7} />
    </Svg>
  );
}

function Brand({ s, color, size = 12 }: { s: number; color: string; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 * s }}>
      <View style={{ width: (size + 6) * s, height: (size + 6) * s, borderRadius: 99, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="navigation" size={size * 0.8 * s} color={color === '#FFFFFF' ? BRAND.green : '#FFFFFF'} />
      </View>
      <Text style={{ color, fontSize: size * s, fontFamily: 'MonaSans_700Bold' }}>Tracking App</Text>
    </View>
  );
}

function Stat({ st, s, color, muted, size = 22, align = 'flex-start' }: { st: CardStat; s: number; color: string; muted: string; size?: number; align?: 'flex-start' | 'center' | 'flex-end' }) {
  return (
    <View style={{ alignItems: align }}>
      <Text style={{ color, fontSize: size * s, fontFamily: 'MonaSans_700Bold' }}>
        {st.value}
        {st.unit ? <Text style={{ fontSize: size * 0.55 * s, fontFamily: 'Commissioner_500Medium' }}> {st.unit}</Text> : null}
      </Text>
      <Text style={{ color: muted, fontSize: 10 * s, fontFamily: 'Commissioner_500Medium' }}>{st.label}</Text>
    </View>
  );
}

/** One share card. `width` is in screen points; the height is 1.25 times the width. */
export function ShareCard({ style, data, look, width }: { style: CardStyle; data: CardData; look: CardLook; width: number }) {
  const s = width / 320;
  const height = width * 1.25;
  const ink = look.ink === 'light' ? '#FFFFFF' : BRAND.panelInk;
  const muted = look.ink === 'light' ? 'rgba(255,255,255,0.82)' : 'rgba(29,36,20,0.72)';
  const stats = data.stats.slice(0, 3);
  const pad = 22 * s;
  const title = (size: number, color = ink, extra?: TextStyle) =>
    look.title ? <Text style={[{ color, fontSize: size * s, fontFamily: 'MonaSans_800ExtraBold' }, extra]} numberOfLines={2}>{data.title}</Text> : null;
  const row = (color: string, mut: string, size = 20) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 * s }}>
      {stats.map((st, i) => (
        <Stat key={st.key} st={st} s={s} color={color} muted={mut} size={size} align={stats.length === 1 ? 'flex-start' : i === 0 ? 'flex-start' : i === stats.length - 1 ? 'flex-end' : 'center'} />
      ))}
    </View>
  );
  const box = (children: ReactNode, extra?: object) => <View style={[{ width, height, overflow: 'hidden' }, extra]}>{children}</View>;
  const lineW = 4 * s;

  switch (style) {
    case 'map': {
      const mapH = height * 0.55;
      return box(
        <>
          {data.mapUri ? (
            <Image source={{ uri: data.mapUri }} style={{ width, height: mapH }} resizeMode="cover" />
          ) : (
            <View style={{ width, height: mapH, backgroundColor: '#CFDAB5', alignItems: 'center', justifyContent: 'center' }}>
              <RouteLine lines={data.lines} width={width} height={mapH} color={look.line === '#FFFFFF' ? BRAND.green : look.line} stroke={lineW} />
            </View>
          )}
          {data.mapUri ? <Text style={{ position: 'absolute', top: mapH - 13 * s, right: 4 * s, fontSize: 6.5 * s, color: '#333', backgroundColor: 'rgba(255,255,255,0.7)', paddingHorizontal: 2 }}>{data.attribution}</Text> : null}
          <View style={{ flex: 1, padding: pad, justifyContent: 'space-between' }}>
            {look.brand ? <Brand s={s} color={BRAND.green} /> : <View />}
            {title(20, BRAND.panelInk)}
            {row(BRAND.panelInk, BRAND.panelMuted, 20)}
          </View>
        </>,
        { backgroundColor: BRAND.panel, borderRadius: 18 * s },
      );
    }
    case 'panel':
      return box(
        <View style={{ flex: 1, padding: pad, justifyContent: 'space-between' }}>
          <View style={{ gap: 6 * s }}>
            {look.brand ? <Brand s={s} color={BRAND.green} /> : null}
            {title(30, BRAND.panelInk)}
            <Text style={{ color: BRAND.panelMuted, fontSize: 11 * s, fontFamily: 'Commissioner_500Medium' }}>
              {data.sport} • {data.date}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <RouteLine lines={data.lines} width={width * 0.55} height={height * 0.28} color={look.line === '#FFFFFF' ? BRAND.green : look.line} stroke={lineW} />
          </View>
          {row(BRAND.panelInk, BRAND.panelMuted, 20)}
        </View>,
        { backgroundColor: BRAND.panel, borderRadius: 18 * s },
      );
    case 'stack':
      return box(
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 * s }}>
          {look.brand ? <Brand s={s} color={ink} /> : null}
          <RouteLine lines={data.lines} width={width * 0.55} height={height * 0.22} color={look.line} stroke={lineW} />
          {stats.map((st) => (
            <Stat key={st.key} st={st} s={s} color={ink} muted={muted} size={24} align="center" />
          ))}
        </View>,
      );
    case 'header':
      return box(
        <View style={{ flex: 1, padding: pad, justifyContent: 'center', gap: 14 * s }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            {look.brand ? <Brand s={s} color={ink} /> : <View />}
            <Text style={{ color: muted, fontSize: 11 * s, fontFamily: 'Commissioner_500Medium' }}>{data.date}</Text>
          </View>
          <View style={{ height: StyleSheet.hairlineWidth * 2, backgroundColor: muted }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 * s }}>
            <RouteLine lines={data.lines} width={width * 0.36} height={height * 0.16} color={look.line} stroke={lineW} />
            <View style={{ flex: 1 }}>{title(20)}</View>
          </View>
          {row(ink, muted, 19)}
        </View>,
      );
    case 'badge':
      return box(
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: width * 0.8, borderWidth: 1.5 * s, borderColor: ink, borderRadius: 14 * s, overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12 * s, paddingVertical: 8 * s, borderBottomWidth: 1.5 * s, borderColor: ink }}>
              <Text style={{ color: ink, fontSize: 13 * s, fontFamily: 'MonaSans_700Bold', flex: 1 }} numberOfLines={1}>
                {look.title ? data.title : data.sport}
              </Text>
              {look.brand ? <Brand s={s} color={ink} size={10} /> : null}
            </View>
            <View style={{ flexDirection: 'row' }}>
              {stats.slice(0, 2).map((st, i) => (
                <View key={st.key} style={{ flex: 1, padding: 12 * s, borderLeftWidth: i ? 1.5 * s : 0, borderColor: ink }}>
                  <Stat st={st} s={s} color={ink} muted={muted} size={22} />
                </View>
              ))}
            </View>
          </View>
        </View>,
      );
    case 'big': {
      const first = stats[0];
      return box(
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 * s }}>
          {look.brand ? <Brand s={s} color={ink} /> : null}
          {first ? (
            <Text style={{ color: ink, fontSize: 64 * s, fontFamily: 'MonaSans_800ExtraBold' }}>
              {first.value}
              <Text style={{ fontSize: 26 * s, fontFamily: 'MonaSans_600SemiBold' }}> {first.unit}</Text>
            </Text>
          ) : null}
          <Text style={{ color: muted, fontSize: 13 * s, fontFamily: 'Commissioner_600SemiBold' }}>
            {stats
              .slice(1)
              .map((st) => `${st.value} ${st.unit}`.trim())
              .join('   ')}
          </Text>
        </View>,
      );
    }
    case 'footer':
      return box(
        <View style={{ flex: 1, padding: pad, justifyContent: 'flex-end', gap: 10 * s }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>{title(16) ?? <Text style={{ color: ink, fontSize: 14 * s, fontFamily: 'MonaSans_700Bold' }}>{data.sport}</Text>}</View>
            {look.brand ? <Brand s={s} color={ink} /> : null}
          </View>
          <View style={{ height: StyleSheet.hairlineWidth * 2, backgroundColor: muted }} />
          {row(ink, muted, 19)}
        </View>,
      );
    case 'pills':
      return box(
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 * s }}>
          <View style={{ flexDirection: 'row', gap: 8 * s, alignItems: 'center' }}>
            {stats[0] ? (
              <View style={{ width: width * 0.36, height: width * 0.5, borderRadius: 999, borderWidth: 1.5 * s, borderColor: ink, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: muted, fontSize: 10 * s, fontFamily: 'Commissioner_500Medium' }}>{data.sport}</Text>
                <Stat st={stats[0]} s={s} color={ink} muted={muted} size={22} align="center" />
              </View>
            ) : null}
            <View style={{ gap: 8 * s }}>
              {stats.slice(1).map((st) => (
                <View key={st.key} style={{ width: width * 0.38, height: width * 0.24, borderRadius: 999, borderWidth: 1.5 * s, borderColor: ink, alignItems: 'center', justifyContent: 'center' }}>
                  <Stat st={st} s={s} color={ink} muted={muted} size={20} align="center" />
                </View>
              ))}
            </View>
          </View>
          {look.brand ? <Brand s={s} color={ink} /> : null}
        </View>,
      );
    case 'route':
      return box(
        <View style={{ flex: 1, padding: pad, justifyContent: 'flex-end', gap: 12 * s }}>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <RouteLine lines={data.lines} width={width - pad * 2} height={height * 0.5} color={look.line} stroke={lineW * 1.2} />
          </View>
          {look.brand ? (
            <View style={{ alignItems: 'center' }}>
              <Brand s={s} color={ink} />
            </View>
          ) : null}
          {row(ink, muted, 19)}
        </View>,
      );
    case 'list':
      return box(
        <View style={{ flex: 1, paddingHorizontal: pad * 1.6, justifyContent: 'center', gap: 8 * s }}>
          {title(22)}
          <Text style={{ color: muted, fontSize: 11 * s, fontFamily: 'Commissioner_500Medium' }}>
            {data.sport} • {data.date}
          </Text>
          <View style={{ height: StyleSheet.hairlineWidth * 2, backgroundColor: muted }} />
          {data.stats.slice(0, 4).map((st) => (
            <View key={st.key} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text style={{ color: muted, fontSize: 13 * s, fontFamily: 'Commissioner_500Medium' }}>{st.label}</Text>
              <Text style={{ color: ink, fontSize: 18 * s, fontFamily: 'MonaSans_700Bold' }}>
                {st.value}
                <Text style={{ fontSize: 11 * s }}> {st.unit}</Text>
              </Text>
            </View>
          ))}
          <View style={{ height: StyleSheet.hairlineWidth * 2, backgroundColor: muted }} />
          {look.brand ? <Brand s={s} color={ink} /> : null}
        </View>,
      );
  }
}

/** The grey squares shown behind see-through cards on screen; never part of the saved picture. */
export function Checker({ width, height, radius }: { width: number; height: number; radius: number }) {
  const size = width / 12;
  return (
    <View style={{ position: 'absolute', left: 0, top: 0, width, height, borderRadius: radius, overflow: 'hidden' }}>
      <Svg width={width} height={height}>
        <Defs>
          <Pattern id="checker" width={size * 2} height={size * 2} patternUnits="userSpaceOnUse">
            <Rect x={0} y={0} width={size * 2} height={size * 2} fill="#2C2F29" />
            <Rect x={0} y={0} width={size} height={size} fill="#3A3D36" />
            <Rect x={size} y={size} width={size} height={size} fill="#3A3D36" />
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#checker)" />
      </Svg>
    </View>
  );
}
