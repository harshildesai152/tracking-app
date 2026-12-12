import { describe, expect, it } from 'vitest';
import { GpxParseError, parseGpx, primaryLine, serializeGpx } from '../src/gpx';

const SAMPLE = `<?xml version="1.0"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>Lake &amp; Ridge loop</name><time>2026-05-01T07:00:00Z</time></metadata>
  <wpt lat="46.5" lon="7.9"><name>Spring</name><type>water</type></wpt>
  <trk><name>Morning hike</name><type>hiking</type>
    <trkseg>
      <trkpt lat="46.5" lon="7.9"><ele>1200</ele><time>2026-05-01T07:00:00Z</time></trkpt>
      <trkpt lat="46.501" lon="7.9"><ele>1210.5</ele><time>2026-05-01T07:01:00Z</time></trkpt>
      <trkpt lat="not-a-number" lon="7.9"/>
    </trkseg>
    <trkseg><trkpt lat="46.502" lon="7.901"/></trkseg>
  </trk>
</gpx>`;

describe('gpx', () => {
  it('parses metadata, waypoints and track segments, skipping bad points', () => {
    const doc = parseGpx(SAMPLE);
    expect(doc.name).toBe('Lake & Ridge loop');
    expect(doc.time).toBe(Date.parse('2026-05-01T07:00:00Z'));
    expect(doc.waypoints[0]).toMatchObject({ name: 'Spring', type: 'water' });
    expect(doc.tracks[0]?.type).toBe('hiking');
    expect(doc.tracks[0]?.segments.map((s) => s.length)).toEqual([2, 1]);
    expect(doc.tracks[0]?.segments[0]?.[1]?.ele).toBe(1210.5);
    expect(primaryLine(doc)).toHaveLength(3);
  });

  it('round-trips through serialize and parse', () => {
    const doc = parseGpx(SAMPLE);
    const again = parseGpx(serializeGpx(doc));
    expect(again.name).toBe(doc.name);
    expect(again.tracks[0]?.segments).toEqual(doc.tracks[0]?.segments);
    expect(again.waypoints).toEqual(doc.waypoints);
  });

  it('escapes names when writing', () => {
    const xml = serializeGpx({ name: '<script>&"', tracks: [], routes: [], waypoints: [{ lat: 1, lon: 2 }] });
    expect(xml).toContain('&lt;script&gt;&amp;&quot;');
  });

  it('rejects files with no data or no gpx root', () => {
    expect(() => parseGpx('<gpx></gpx>')).toThrow(GpxParseError);
    expect(() => parseGpx('<kml/>')).toThrow(GpxParseError);
  });
});
