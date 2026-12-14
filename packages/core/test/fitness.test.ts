import { describe, expect, it } from 'vitest';
import { effortScore, fitnessSeries, formState, noteToAnnounce, notesAhead, placeNotes, weekSummary, type ActivityFact } from '../src';

const at = (day: string, h = 9) => Date.parse(`${day}T${String(h).padStart(2, '0')}:00:00Z`);
const act = (day: string, distance: number, gain = 0, sport: ActivityFact['sport'] = 'hiking'): ActivityFact => ({ startedAt: at(day), sport, distance, movingTime: 3_600_000, gain });

describe('effortScore', () => {
  it('counts flat kilometres plus climbing, less for bikes, nothing for cars', () => {
    expect(effortScore({ sport: 'hiking', distance: 10_000, gain: 500 })).toBe(15);
    expect(effortScore({ sport: 'road-cycling', distance: 40_000, gain: 200 })).toBe(12);
    expect(effortScore({ sport: 'car', distance: 40_000, gain: 200 })).toBe(0);
  });
});

describe('fitnessSeries', () => {
  it('rises with steady training and fatigue reacts faster than fitness', () => {
    const acts = Array.from({ length: 28 }, (_, i) => act(`2026-01-${String(i + 1).padStart(2, '0')}`, 10_000));
    const s = fitnessSeries(acts, 0, '2026-01-01', '2026-01-28');
    expect(s).toHaveLength(28);
    expect(s[27]!.fitness).toBeGreaterThan(s[6]!.fitness);
    expect(s[27]!.fatigue).toBeGreaterThan(s[27]!.fitness);
    expect(s[27]!.form).toBeLessThan(0);
  });
  it('recovers form after rest and counts activities before the range', () => {
    const acts = Array.from({ length: 28 }, (_, i) => act(`2026-01-${String(i + 1).padStart(2, '0')}`, 10_000));
    const s = fitnessSeries(acts, 0, '2026-02-10', '2026-02-10');
    expect(s).toHaveLength(1);
    expect(s[0]!.fitness).toBeGreaterThan(0);
    expect(s[0]!.form).toBeGreaterThan(0);
    expect(formState(s[0]!)).toBe('fresh');
  });
  it('says getting started with only a little history', () => {
    const s = fitnessSeries([act('2026-02-01', 2000)], 0, '2026-02-01', '2026-02-01');
    expect(formState(s[0]!)).toBe('starting');
  });
  it('says resting with no activities', () => {
    const s = fitnessSeries([], 0, '2026-02-01', '2026-02-02');
    expect(formState(s[1]!)).toBe('resting');
  });
});

describe('weekSummary', () => {
  it('splits this week from Monday and the whole week before', () => {
    // 2026-12-14 is a Monday.
    const acts = [act('2026-12-14', 5000), act('2026-12-16', 3000), act('2026-12-13', 7000), act('2026-12-07', 2000), act('2026-12-06', 9000)];
    const w = weekSummary(acts, 0, '2026-12-16');
    expect(w.thisWeek.start).toBe('2026-12-14');
    expect(w.thisWeek.count).toBe(2);
    expect(w.thisWeek.distance).toBe(8000);
    expect(w.lastWeek.count).toBe(2);
    expect(w.lastWeek.distance).toBe(9000);
    expect(w.lastWeek.activeDays).toBe(2);
  });
});

describe('trail notes', () => {
  const line = [
    { lat: 0, lon: 0 },
    { lat: 0, lon: 0.01 },
    { lat: 0, lon: 0.02 },
  ];
  const notes = [
    { id: 'b', kind: 'campsite' as const, text: 'Flat spot', lat: 0.0005, lon: 0.015 },
    { id: 'a', kind: 'water' as const, text: 'Spring', lat: 0, lon: 0.005 },
    { id: 'far', kind: 'hazard' as const, text: 'Far away', lat: 0.05, lon: 0.01 },
  ];
  it('places notes along the line, start first', () => {
    const p = placeNotes(notes, line);
    expect(p.map((x) => x.note.id)).toEqual(['a', 'far', 'b']);
    expect(p[0]!.along).toBeGreaterThan(500);
    expect(p[0]!.along).toBeLessThan(600);
    expect(p[2]!.offset).toBeGreaterThan(50);
    expect(p[1]!.offset).toBeGreaterThan(5000);
  });
  it('lists notes ahead and skips ones far from the route', () => {
    const p = placeNotes(notes, line);
    const ahead = notesAhead(p, 700);
    expect(ahead.map((x) => x.note.id)).toEqual(['b']);
    expect(ahead[0]!.ahead).toBeGreaterThan(900);
  });
  it('announces each note once when it comes within reach', () => {
    const p = placeNotes(notes, line);
    expect(noteToAnnounce(p, 0, new Set())).toBeNull();
    expect(noteToAnnounce(p, 450, new Set())?.note.id).toBe('a');
    expect(noteToAnnounce(p, 450, new Set(['a']))).toBeNull();
  });
});
