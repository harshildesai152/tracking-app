import { cumulativeDistances, projectOnLine } from './geo';
import type { LatLng } from './types';

/** What a trail note marks along a route. */
export type NoteKind = 'water' | 'campsite' | 'shelter' | 'hazard' | 'viewpoint' | 'food' | 'other';

export const NOTE_KINDS: NoteKind[] = ['water', 'campsite', 'shelter', 'hazard', 'viewpoint', 'food', 'other'];

export const NOTE_KIND_LABEL: Record<NoteKind, string> = {
  water: 'Water',
  campsite: 'Campsite',
  shelter: 'Shelter',
  hazard: 'Hazard',
  viewpoint: 'Viewpoint',
  food: 'Food',
  other: 'Note',
};

export interface TrailNoteLike extends LatLng {
  id: string;
  kind: NoteKind;
  text: string;
}

export interface PlacedNote<T extends TrailNoteLike = TrailNoteLike> {
  note: T;
  /** Metres from the start of the route to the point nearest the note. */
  along: number;
  /** Metres between the note and the route line. */
  offset: number;
}

/** Notes further than this from the line are kept but not counted as on the route. */
export const NOTE_MAX_OFFSET = 250;

/** Puts each note at its place along the route, start first. */
export function placeNotes<T extends TrailNoteLike>(notes: readonly T[], line: readonly LatLng[]): PlacedNote<T>[] {
  if (line.length === 0) return notes.map((note) => ({ note, along: 0, offset: Infinity }));
  const cum = cumulativeDistances(line);
  return notes
    .map((note) => {
      const p = projectOnLine(note, line, cum);
      return { note, along: p?.distanceAlong ?? 0, offset: p?.distance ?? Infinity };
    })
    .sort((a, b) => a.along - b.along);
}

/**
 * Notes still ahead of `along` metres on the route, nearest first, with the distance to each.
 * Notes far from the line are left out. A note just passed (within `behind` metres) still counts,
 * so it doesn't vanish while you stand at it.
 */
export function notesAhead<T extends TrailNoteLike>(
  placed: readonly PlacedNote<T>[],
  along: number,
  options: { limit?: number; behind?: number; maxOffset?: number } = {},
): Array<PlacedNote<T> & { ahead: number }> {
  const { limit = 3, behind = 20, maxOffset = NOTE_MAX_OFFSET } = options;
  return placed
    .filter((p) => p.offset <= maxOffset && p.along >= along - behind)
    .map((p) => ({ ...p, ahead: Math.max(0, p.along - along) }))
    .slice(0, limit);
}

/** The next note within `radius` metres ahead that hasn't been announced yet, if any. */
export function noteToAnnounce<T extends TrailNoteLike>(
  placed: readonly PlacedNote<T>[],
  along: number,
  announced: ReadonlySet<string>,
  radius = 200,
): (PlacedNote<T> & { ahead: number }) | null {
  for (const p of notesAhead(placed, along, { limit: placed.length, behind: 0 })) {
    if (p.ahead > radius) return null;
    if (!announced.has(p.note.id)) return p;
  }
  return null;
}
