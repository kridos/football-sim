/** Unit conversions and regulation field dimensions. Scene units are yards. */

export const YARDS_TO_METERS = 0.9144;
export const METERS_TO_YARDS = 1 / YARDS_TO_METERS;
export const GRAVITY = 9.81; // m/s^2

export const FIELD = {
  /** Playing field width: 53 1/3 yards (160 ft). */
  widthYds: 160 / 3,
  halfWidthYds: 80 / 3,
  playingLengthYds: 100,
  endZoneDepthYds: 10,
  /** z of the back line of the end zone the offense defends. */
  offenseEndZoneBackZ: -10,
  /** z of the back line of the end zone the offense attacks. */
  defenseEndZoneBackZ: 110,
  yardLineEveryYds: 5,
  /** NFL hash marks: 18 ft 6 in from each sideline = 20.5 yd from the center. */
  hashFromCenterYds: 20.5,
  /** Center of the yard numbers, between the hash marks and the sidelines. */
  numberXFromCenterYds: 23.1,
  /** Goal post dimensions in yards (10 ft crossbar, 10 ft tall uprights, 18 ft 6 in wide). */
  goalPostCrossbarYds: 10 / 3,
  goalPostHeightYds: 10,
  goalPostWidthYds: 18.5 / 3,
} as const;

export const ydToM = (yd: number): number => yd * YARDS_TO_METERS;
export const mToYd = (m: number): number => m * METERS_TO_YARDS;

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Convert a field position in yards [x, z] to physics meters [x, y, z]. */
export function fieldToMeters(xYds: number, zYds: number, heightM = 0): [number, number, number] {
  return [ydToM(xYds), heightM, ydToM(zYds)];
}

/** Convert a field velocity in yards/s [vx, vz] to meters/s [vx, vy, vz]. */
export function velocityToMeters(vxYds: number, vzYds: number, vyM = 0): [number, number, number] {
  return [ydToM(vxYds), vyM, ydToM(vzYds)];
}
