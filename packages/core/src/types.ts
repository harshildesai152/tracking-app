/** A position in WGS84 degrees. */
export interface LatLng {
  lat: number;
  lon: number;
}

/** A recorded or planned point. `time` is milliseconds since the Unix epoch. */
export interface TrackPoint extends LatLng {
  /** Elevation in metres above sea level. */
  ele?: number;
  time?: number;
  /** Horizontal accuracy radius in metres, as reported by the device. */
  accuracy?: number;
  /** Speed in metres per second, as reported by the device. */
  speed?: number;
  /** Heading in degrees clockwise from north, as reported by the device. */
  heading?: number;
}

export type Sport =
  | 'hiking'
  | 'walking'
  | 'running'
  | 'road-cycling'
  | 'gravel-cycling'
  | 'mountain-biking'
  | 'trekking'
  | 'car'
  | 'two-wheeler'
  // Train or bus (added in 0.2.31): someone else drives, so no route planning or road matching.
  | 'transit';

export const SPORTS: readonly Sport[] = [
  'hiking',
  'walking',
  'running',
  'road-cycling',
  'gravel-cycling',
  'mountain-biking',
  'trekking',
  'car',
  'two-wheeler',
  'transit',
];

/** Recording modes for driving. They use speed instead of pace and are routed on roads. */
export const VEHICLES: readonly Sport[] = ['car', 'two-wheeler'];
export const isVehicle = (s: Sport) => s === 'car' || s === 'two-wheeler';
/** Moved by an engine: a car, a two-wheeler, or a train or bus. Speed instead of pace, no calories or effort. */
export const isMotorised = (s: Sport) => isVehicle(s) || s === 'transit';

export interface BBox {
  west: number;
  south: number;
  east: number;
  north: number;
}
