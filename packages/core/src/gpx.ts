import { XMLParser } from 'fast-xml-parser';
import type { TrackPoint } from './types';

export interface GpxWaypoint extends TrackPoint {
  name?: string;
  description?: string;
  type?: string;
}

export interface GpxTrack {
  name?: string;
  type?: string;
  /** Each segment is a continuous run of points; pauses start a new segment. */
  segments: TrackPoint[][];
}

export interface GpxRoute {
  name?: string;
  points: GpxWaypoint[];
}

export interface GpxDocument {
  name?: string;
  description?: string;
  time?: number;
  tracks: GpxTrack[];
  routes: GpxRoute[];
  waypoints: GpxWaypoint[];
}

export class GpxParseError extends Error {
  override name = 'GpxParseError';
}

const asArray = <T>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

function text(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v === 'object' && '#text' in (v as Record<string, unknown>)) {
    return String((v as Record<string, unknown>)['#text']);
  }
  const s = String(v).trim();
  return s.length ? s : undefined;
}

function num(v: unknown): number | undefined {
  const s = text(v);
  if (s === undefined) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

function time(v: unknown): number | undefined {
  const s = text(v);
  if (!s) return undefined;
  const t = Date.parse(s);
  return Number.isNaN(t) ? undefined : t;
}

function point(raw: Record<string, unknown>): GpxWaypoint | null {
  const lat = num(raw['@_lat']);
  const lon = num(raw['@_lon']);
  if (lat === undefined || lon === undefined) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  const p: GpxWaypoint = { lat, lon };
  const ele = num(raw.ele);
  if (ele !== undefined) p.ele = ele;
  const t = time(raw.time);
  if (t !== undefined) p.time = t;
  const name = text(raw.name);
  if (name) p.name = name;
  const desc = text(raw.desc);
  if (desc) p.description = desc;
  const type = text(raw.type);
  if (type) p.type = type;
  return p;
}

const stripNamed = ({ name: _n, description: _d, type: _t, ...rest }: GpxWaypoint): TrackPoint => rest;

/** Parses GPX 1.0 or 1.1 text. Invalid points are skipped; a file with no data throws. */
export function parseGpx(xml: string): GpxDocument {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    removeNSPrefix: true,
    parseTagValue: false,
    trimValues: true,
    processEntities: true,
  });
  let root: Record<string, unknown>;
  try {
    root = parser.parse(xml) as Record<string, unknown>;
  } catch (err) {
    throw new GpxParseError(`Not valid XML: ${(err as Error).message}`);
  }
  const gpx = root.gpx as Record<string, unknown> | undefined;
  if (!gpx) throw new GpxParseError('Missing <gpx> root element');
  const meta = (gpx.metadata ?? {}) as Record<string, unknown>;

  const doc: GpxDocument = { tracks: [], routes: [], waypoints: [] };
  const name = text(meta.name) ?? text(gpx.name);
  if (name) doc.name = name;
  const desc = text(meta.desc) ?? text(gpx.desc);
  if (desc) doc.description = desc;
  const t = time(meta.time) ?? time(gpx.time);
  if (t !== undefined) doc.time = t;

  for (const w of asArray(gpx.wpt as Record<string, unknown>[])) {
    const p = point(w);
    if (p) doc.waypoints.push(p);
  }
  for (const r of asArray(gpx.rte as Record<string, unknown>[])) {
    const pts = asArray(r.rtept as Record<string, unknown>[])
      .map(point)
      .filter((p): p is GpxWaypoint => p !== null);
    const route: GpxRoute = { points: pts };
    const rn = text(r.name);
    if (rn) route.name = rn;
    if (pts.length) doc.routes.push(route);
  }
  for (const trk of asArray(gpx.trk as Record<string, unknown>[])) {
    const segments = asArray(trk.trkseg as Record<string, unknown>[])
      .map((seg) =>
        asArray(seg.trkpt as Record<string, unknown>[])
          .map(point)
          .filter((p): p is GpxWaypoint => p !== null)
          .map(stripNamed),
      )
      .filter((s) => s.length > 0);
    const track: GpxTrack = { segments };
    const tn = text(trk.name);
    if (tn) track.name = tn;
    const tt = text(trk.type);
    if (tt) track.type = tt;
    if (segments.length) doc.tracks.push(track);
  }
  if (!doc.tracks.length && !doc.routes.length && !doc.waypoints.length) {
    throw new GpxParseError('The file has no tracks, routes or waypoints');
  }
  return doc;
}

/** All points of the first track (segments joined) or else the first route. */
export function primaryLine(doc: GpxDocument): TrackPoint[] {
  const track = doc.tracks[0];
  if (track) return track.segments.flat();
  const route = doc.routes[0];
  if (route) return route.points.map(stripNamed);
  return [];
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const fmtCoord = (n: number) => n.toFixed(7).replace(/0+$/, '').replace(/\.$/, '');

function pointXml(tag: string, p: GpxWaypoint, indent: string): string {
  const inner: string[] = [];
  if (p.ele !== undefined) inner.push(`<ele>${p.ele.toFixed(1)}</ele>`);
  if (p.time !== undefined) inner.push(`<time>${new Date(p.time).toISOString()}</time>`);
  if (p.name) inner.push(`<name>${escapeXml(p.name)}</name>`);
  if (p.description) inner.push(`<desc>${escapeXml(p.description)}</desc>`);
  if (p.type) inner.push(`<type>${escapeXml(p.type)}</type>`);
  const open = `${indent}<${tag} lat="${fmtCoord(p.lat)}" lon="${fmtCoord(p.lon)}"`;
  return inner.length ? `${open}>${inner.join('')}</${tag}>` : `${open}/>`;
}

/** Writes GPX 1.1. */
export function serializeGpx(doc: GpxDocument, creator = 'Tracking App'): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<gpx version="1.1" creator="${escapeXml(creator)}" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">`,
  ];
  if (doc.name || doc.description || doc.time !== undefined) {
    lines.push('  <metadata>');
    if (doc.name) lines.push(`    <name>${escapeXml(doc.name)}</name>`);
    if (doc.description) lines.push(`    <desc>${escapeXml(doc.description)}</desc>`);
    if (doc.time !== undefined) lines.push(`    <time>${new Date(doc.time).toISOString()}</time>`);
    lines.push('  </metadata>');
  }
  for (const w of doc.waypoints) lines.push(pointXml('wpt', w, '  '));
  for (const r of doc.routes) {
    lines.push('  <rte>');
    if (r.name) lines.push(`    <name>${escapeXml(r.name)}</name>`);
    for (const p of r.points) lines.push(pointXml('rtept', p, '    '));
    lines.push('  </rte>');
  }
  for (const t of doc.tracks) {
    lines.push('  <trk>');
    if (t.name) lines.push(`    <name>${escapeXml(t.name)}</name>`);
    if (t.type) lines.push(`    <type>${escapeXml(t.type)}</type>`);
    for (const seg of t.segments) {
      lines.push('    <trkseg>');
      for (const p of seg) lines.push(pointXml('trkpt', p, '      '));
      lines.push('    </trkseg>');
    }
    lines.push('  </trk>');
  }
  lines.push('</gpx>', '');
  return lines.join('\n');
}
