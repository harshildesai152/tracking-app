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
  | 'two-wheeler';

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
];

/** Recording modes for driving. They use speed instead of pace and are routed on roads. */
export const VEHICLES: readonly Sport[] = ['car', 'two-wheeler'];
export const isVehicle = (s: Sport) => s === 'car' || s === 'two-wheeler';

export interface BBox {
  west: number;
  south: number;
  east: number;
  north: number;
}
