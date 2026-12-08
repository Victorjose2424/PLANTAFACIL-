import type { Point2D } from './types';

export type TurnDirection = 'direita' | 'esquerda' | 'reto';

export interface SensorSightPoint {
  pitchDeg: number;   // DeviceOrientation beta (0° = flat horizontal, 90° = vertical upright)
  azimuthDeg: number; // Device compass heading (0..360° clockwise from North)
}

/**
 * Computes horizontal distance along the floor from the user's standing position
 * to the floor-wall baseboard point based on camera height and pitch angle.
 * On Android/Web DeviceOrientation:
 *   beta ~ 0° when phone lies flat face-up (looking straight down at floor)
 *   beta ~ 90° when phone is held upright facing the horizon
 * So angle from downward vertical is `beta` (clamped between 5° and 85° for ground targets).
 */
export function distanceToFloorPoint(cameraHeightM: number, pitchBetaDeg: number): number {
  const clampedBeta = Math.max(5, Math.min(85, pitchBetaDeg));
  const rad = (clampedBeta * Math.PI) / 180;
  return cameraHeightM * Math.tan(rad);
}

/**
 * Normalizes angle difference to [-180, +180] degrees.
 * Positive delta means clockwise rotation (turning right).
 * Negative delta means counter-clockwise rotation (turning left).
 */
export function shortestAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  let delta = ((toDeg - fromDeg) % 360 + 540) % 360 - 180;
  if (delta === -180) delta = 180;
  return delta;
}

/**
 * Computes wall length and wall orientation azimuth from two floor-corner sights
 * captured with the phone camera + orientation sensor.
 */
export function computeTrigonometricWallMeasurement(
  cameraHeightM: number,
  p1: SensorSightPoint,
  p2: SensorSightPoint
): {
  lengthM: number;
  dist1M: number;
  dist2M: number;
  sweepAngleDeg: number;
  wallAzimuthDeg: number;
} {
  const dist1M = distanceToFloorPoint(cameraHeightM, p1.pitchDeg);
  const dist2M = distanceToFloorPoint(cameraHeightM, p2.pitchDeg);

  const deltaDeg = shortestAngleDeltaDeg(p1.azimuthDeg, p2.azimuthDeg);
  const deltaRad = (deltaDeg * Math.PI) / 180;

  // Law of cosines for triangle (observer, corner1, corner2)
  const sq = Math.max(0.0001, dist1M * dist1M + dist2M * dist2M - 2 * dist1M * dist2M * Math.cos(deltaRad));
  const lengthM = Math.sqrt(sq);

  // Wall vector from corner1 to corner2 in local ground coordinates
  // Let azimuth 0° be +Y (North), 90° be +X (East)
  const a1 = (p1.azimuthDeg * Math.PI) / 180;
  const a2 = (p2.azimuthDeg * Math.PI) / 180;
  const x1 = dist1M * Math.sin(a1);
  const y1 = dist1M * Math.cos(a1);
  const x2 = dist2M * Math.sin(a2);
  const y2 = dist2M * Math.cos(a2);

  const wx = x2 - x1;
  const wy = y2 - y1;
  const wallAzimuthDeg = ((Math.atan2(wx, wy) * 180) / Math.PI + 360) % 360;

  return {
    lengthM: Math.round(lengthM * 100) / 100,
    dist1M: Math.round(dist1M * 100) / 100,
    dist2M: Math.round(dist2M * 100) / 100,
    sweepAngleDeg: Math.round(Math.abs(deltaDeg) * 10) / 10,
    wallAzimuthDeg: Math.round(wallAzimuthDeg * 10) / 10,
  };
}

/**
 * Given the previous wall's compass azimuth and the new wall's compass azimuth,
 * automatically classifies whether the room turned Right (+90°), Left (-90°),
 * or continued straight (0°), and optionally returns snapped vs exact turn angle.
 */
export function detectTurnFromWallHeadings(
  prevWallAzimuthDeg: number,
  currentWallAzimuthDeg: number,
  snapToOrtho = true
): {
  rawDeltaDeg: number;
  direction: TurnDirection;
  turnAngleDeg: number;
  label: string;
} {
  const delta = shortestAngleDeltaDeg(prevWallAzimuthDeg, currentWallAzimuthDeg);
  const absDelta = Math.abs(delta);

  let direction: TurnDirection = 'reto';
  if (absDelta >= 25) {
    direction = delta > 0 ? 'direita' : 'esquerda';
  }

  let turnAngleDeg = Math.round(delta);
  if (snapToOrtho) {
    if (absDelta < 25) {
      turnAngleDeg = 0;
    } else if (absDelta >= 60 && absDelta <= 120) {
      turnAngleDeg = delta > 0 ? 90 : -90;
    }
  }

  const label =
    direction === 'direita'
      ? `Direita (${turnAngleDeg > 0 ? `+${turnAngleDeg}` : turnAngleDeg}°)`
      : direction === 'esquerda'
      ? `Esquerda (${turnAngleDeg}°)`
      : 'Em frente (0°)';

  return {
    rawDeltaDeg: Math.round(delta * 10) / 10,
    direction,
    turnAngleDeg,
    label,
  };
}

/**
 * Optical 2-point pixel-scale measurement on live camera frame.
 * User marks a known reference segment (e.g., 1.00m tape or 0.80m door),
 * then marks the two ends of the wall on screen.
 */
export function computePixelScaleWallLength(
  refPt1: Point2D,
  refPt2: Point2D,
  refLengthM: number,
  wallPt1: Point2D,
  wallPt2: Point2D
): number | null {
  if (refLengthM <= 0) return null;
  const refPx = Math.hypot(refPt2.x - refPt1.x, refPt2.y - refPt1.y);
  const wallPx = Math.hypot(wallPt2.x - wallPt1.x, wallPt2.y - wallPt1.y);
  if (refPx < 4 || wallPx < 2) return null;
  const meters = (wallPx / refPx) * refLengthM;
  return Math.round(meters * 100) / 100;
}

export type HeadingSource = 'wall' | 'facing';

/**
 * Ensures we only compare compass headings that share the same physical frame
 * (both along-wall azimuths from sensor sighting OR both camera-facing azimuths).
 */
export function canAutoDetectTurn(
  prevHeadingDeg: number | undefined,
  prevSource: HeadingSource | undefined,
  currentSource: HeadingSource
): boolean {
  if (prevHeadingDeg === undefined || !Number.isFinite(prevHeadingDeg)) return false;
  // Backward compatible if legacy wall omitted compassHeadingSource (default was sensor 'wall')
  const resolvedPrev = prevSource ?? 'wall';
  return resolvedPrev === currentSource;
}

/**
 * Applies small centimeter adjustments (-5cm, -1cm, +1cm, +5cm) cleanly,
 * clamped to minimum 0.05 m.
 */
export function nudgeLengthMeters(lengthM: number, deltaM: number): number {
  return Math.max(0.05, Math.round((lengthM + deltaM) * 100) / 100);
}

