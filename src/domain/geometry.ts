import type {
  Compartment,
  CompartmentGeometry,
  ComputedWallGeometry,
  DoorElement,
  Point2D,
  UnitMode,
  WallElement,
} from './types';

const EPS = 1e-6;

export function toDisplayValue(meters: number, unit: UnitMode): string {
  if (!Number.isFinite(meters)) return '0';
  if (unit === 'cm') {
    const cm = Math.round(meters * 1000) / 10;
    return Number.isInteger(cm) ? String(cm) : cm.toFixed(1);
  }
  return meters.toFixed(2);
}

export function parseUnitInput(rawValue: string | number, unit: UnitMode): number {
  const normalized = typeof rawValue === 'number' ? rawValue : parseFloat(String(rawValue).replace(',', '.'));
  if (!Number.isFinite(normalized)) return NaN;
  return unit === 'cm' ? normalized / 100 : normalized;
}

export function formatMeters(meters: number): string {
  return `${meters.toFixed(2)} m`;
}

export function formatUnit(meters: number, unit: UnitMode): string {
  if (unit === 'cm') {
    const cm = Math.round(meters * 100);
    return `${cm} cm`;
  }
  return `${meters.toFixed(2)} m`;
}

export function validatePositiveMeasure(valueMeters: number, label: string): string | null {
  if (!Number.isFinite(valueMeters) || valueMeters <= 0) {
    return `${label} deve ser maior que zero.`;
  }
  return null;
}

export function validateWallElement(
  element: Pick<WallElement, 'type' | 'distance' | 'width'> & {
    height?: number;
    sillHeight?: number;
    depth?: number;
  },
  wallLength: number,
  ceilingHeight: number
): string | null {
  if (!Number.isFinite(element.distance) || element.distance < 0) {
    return 'A distância do canto não pode ser negativa.';
  }
  if (!Number.isFinite(element.width) || element.width <= 0) {
    return 'A largura deve ser maior que zero.';
  }
  if (element.distance + element.width > wallLength + 1e-4) {
    return `Distância + largura (${(element.distance + element.width).toFixed(2)} m) ultrapassa o comprimento da parede (${wallLength.toFixed(2)} m).`;
  }
  if (element.type === 'porta') {
    if (!Number.isFinite(element.height) || (element.height ?? 0) <= 0) {
      return 'A altura da porta deve ser maior que zero.';
    }
    if ((element.height ?? 0) > ceilingHeight + 1e-4) {
      return `A altura da porta não pode ultrapassar o pé-direito (${ceilingHeight.toFixed(2)} m).`;
    }
  }
  if (element.type === 'janela') {
    if (!Number.isFinite(element.height) || (element.height ?? 0) <= 0) {
      return 'A altura da janela deve ser maior que zero.';
    }
    if (!Number.isFinite(element.sillHeight) || (element.sillHeight ?? -1) < 0) {
      return 'O peitoril não pode ser negativo.';
    }
    if ((element.sillHeight ?? 0) + (element.height ?? 0) > ceilingHeight + 1e-4) {
      return `Peitoril + altura da janela ultrapassa o pé-direito (${ceilingHeight.toFixed(2)} m).`;
    }
  }
  if (element.type === 'pilar') {
    if (!Number.isFinite(element.depth) || (element.depth ?? 0) <= 0) {
      return 'A profundidade do pilar deve ser maior que zero.';
    }
  }
  return null;
}

function lineIntersection(p1: Point2D, d1: Point2D, p2: Point2D, d2: Point2D): Point2D | null {
  const denom = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(denom) < 1e-7) return null;
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const t = (dx * d2.y - dy * d2.x) / denom;
  return {
    x: p1.x + t * d1.x,
    y: p1.y + t * d1.y,
  };
}

export function signedPolygonArea(points: Point2D[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const curr = points[i];
    const next = points[(i + 1) % points.length];
    sum += curr.x * next.y - next.x * curr.y;
  }
  return sum / 2;
}

export function polygonArea(points: Point2D[]): number {
  return Math.abs(signedPolygonArea(points));
}

/**
 * Computes 2D CAD coordinates (X right, Y up) for a compartment.
 * Wall 0 starts at (0,0) pointing +X (1,0).
 * turnAngleDeg > 0 turns Right (clockwise, e.g. +90°).
 * turnAngleDeg < 0 turns Left (counter-clockwise, e.g. -90°).
 * turnAngleDeg === 0 continues straight.
 */
export function computeCompartmentGeometry(comp: Compartment): CompartmentGeometry {
  const walls = comp.walls;
  const warnings: string[] = [];

  if (walls.length === 0) {
    return {
      vertices: [],
      walls: [],
      boundingBox: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
      floorAreaM2: 0,
      perimeterM: 0,
      grossWallAreaM2: 0,
      openingsAreaM2: 0,
      netWallAreaM2: 0,
      closureGapM: 0,
      isClosedPolygon: false,
      warnings,
    };
  }

  const vertices: Point2D[] = [{ x: 0, y: 0 }];
  const wallAnglesDeg: Array<number | undefined> = [];
  const diagStatuses: Array<'ok' | 'invalid' | undefined> = [];
  const diagErrors: Array<string | undefined> = [];

  let currentHeadingRad = 0; // Wall 0 goes East (+X)

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const len = Math.max(0.01, w.length);
    const prevStart = vertices[i];

    if (i === 0) {
      vertices.push({
        x: prevStart.x + len * Math.cos(currentHeadingRad),
        y: prevStart.y + len * Math.sin(currentHeadingRad),
      });
      wallAnglesDeg.push(undefined);
      diagStatuses.push(undefined);
      diagErrors.push(undefined);
      continue;
    }

    const vPrevPrev = vertices[i - 1];
    const vPrev = vertices[i];
    const prevDx = vPrev.x - vPrevPrev.x;
    const prevDy = vPrev.y - vPrevPrev.y;
    const prevLen = Math.hypot(prevDx, prevDy);
    const prevHeading = Math.atan2(prevDy, prevDx);

    if (w.diagonalToPrev !== undefined && w.diagonalToPrev > 0 && prevLen > EPS) {
      const a = prevLen;
      const b = len;
      const d = w.diagonalToPrev;

      if (d <= Math.abs(a - b) + 1e-4 || d >= a + b - 1e-4) {
        const msg = `Diagonal (${d.toFixed(2)} m) na Parede ${i + 1} geometricamente impossível para lados ${a.toFixed(2)} m e ${b.toFixed(2)} m.`;
        warnings.push(msg);
        diagStatuses.push('invalid');
        diagErrors.push(msg);
        const turnRad = ((w.turnAngleDeg ?? (comp.spaceType === 'fachada' ? 0 : 90)) * Math.PI) / 180;
        currentHeadingRad = prevHeading - turnRad;
        wallAnglesDeg.push(undefined);
      } else {
        const cosGamma = Math.max(-1, Math.min(1, (a * a + b * b - d * d) / (2 * a * b)));
        const gamma = Math.acos(cosGamma);
        const isLeftTurn = (w.turnAngleDeg ?? 90) < 0;
        currentHeadingRad = isLeftTurn
          ? prevHeading + Math.PI - gamma
          : prevHeading + Math.PI + gamma;
        const gammaDeg = (gamma * 180) / Math.PI;
        wallAnglesDeg.push(gammaDeg);
        diagStatuses.push('ok');
        diagErrors.push(undefined);
      }
    } else {
      const defaultTurn = comp.spaceType === 'fachada' ? 0 : 90;
      const turnDeg = w.turnAngleDeg ?? defaultTurn;
      const turnRad = (turnDeg * Math.PI) / 180;
      currentHeadingRad = prevHeading - turnRad;
      wallAnglesDeg.push(turnDeg === 0 ? 180 : Math.abs(180 - Math.abs(turnDeg)));
      diagStatuses.push(undefined);
      diagErrors.push(undefined);
    }

    vertices.push({
      x: vPrev.x + len * Math.cos(currentHeadingRad),
      y: vPrev.y + len * Math.sin(currentHeadingRad),
    });
  }

  const endVertex = vertices[vertices.length - 1];
  const closureGapM = Math.hypot(endVertex.x - vertices[0].x, endVertex.y - vertices[0].y);

  const isClosedPolygon = comp.closed && comp.spaceType !== 'fachada' && walls.length >= 3;
  const polyVertices = vertices.slice(0, walls.length);

  // Determine overall winding: signedArea < 0 means clockwise; > 0 means counter-clockwise
  const signedArea = isClosedPolygon ? signedPolygonArea(polyVertices) : -1;
  const isCounterClockwiseWinding = isClosedPolygon && signedArea > 0;

  // Compute raw inner segments and normals
  const computedWalls: ComputedWallGeometry[] = [];

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const innerStart = vertices[i];
    const innerEnd = i === walls.length - 1 && isClosedPolygon && closureGapM < 0.05
      ? vertices[0]
      : vertices[i + 1];

    const dx = innerEnd.x - innerStart.x;
    const dy = innerEnd.y - innerStart.y;
    const segLen = Math.hypot(dx, dy) || w.length;
    const dir = { x: dx / segLen, y: dy / segLen };
    // Clockwise: exterior is left (-dir.y, dir.x), interior is right (dir.y, -dir.x)
    // Counter-clockwise: exterior is right (dir.y, -dir.x), interior is left (-dir.y, dir.x)
    const outNormal = isCounterClockwiseWinding
      ? { x: dir.y, y: -dir.x }
      : { x: -dir.y, y: dir.x };
    const inNormal = isCounterClockwiseWinding
      ? { x: -dir.y, y: dir.x }
      : { x: dir.y, y: -dir.x };

    const t = Math.max(0.02, w.thickness || comp.defaultThickness);
    computedWalls.push({
      wall: w,
      index: i,
      innerStart,
      innerEnd,
      outerStart: {
        x: innerStart.x + outNormal.x * t,
        y: innerStart.y + outNormal.y * t,
      },
      outerEnd: {
        x: innerEnd.x + outNormal.x * t,
        y: innerEnd.y + outNormal.y * t,
      },
      dir,
      outNormal,
      inNormal,
      angleWithPrevDeg: wallAnglesDeg[i],
      diagonalStatus: diagStatuses[i],
      diagonalError: diagErrors[i],
    });
  }

  // Miter outer corners between consecutive walls
  for (let i = 0; i < computedWalls.length; i++) {
    const curr = computedWalls[i];
    const hasNext = i < computedWalls.length - 1 || isClosedPolygon;
    if (!hasNext) continue;

    const next = computedWalls[(i + 1) % computedWalls.length];
    // Only miter if curr.innerEnd touches next.innerStart closely
    if (Math.hypot(curr.innerEnd.x - next.innerStart.x, curr.innerEnd.y - next.innerStart.y) < 0.25) {
      const inter = lineIntersection(curr.outerEnd, curr.dir, next.outerStart, next.dir);
      if (inter) {
        const miterDist = Math.hypot(inter.x - curr.innerEnd.x, inter.y - curr.innerEnd.y);
        const maxMiter = Math.max(curr.wall.thickness, next.wall.thickness) * 3.5;
        if (miterDist <= maxMiter) {
          curr.outerEnd = inter;
          next.outerStart = inter;
        }
      }
    }
  }

  // Bounding box across all inner and outer points (including door swings if fora)
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const expandPoint = (p: Point2D) => {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  };

  for (const cw of computedWalls) {
    expandPoint(cw.innerStart);
    expandPoint(cw.innerEnd);
    expandPoint(cw.outerStart);
    expandPoint(cw.outerEnd);

    for (const el of cw.wall.elements) {
      if (el.type === 'porta') {
        const doorGeom = computeDoorGeometry(cw, el);
        expandPoint(doorGeom.hinge);
        expandPoint(doorGeom.openTip);
        expandPoint(doorGeom.arcMid);
      } else if (el.type === 'pilar') {
        const p0 = {
          x: cw.innerStart.x + cw.dir.x * el.distance,
          y: cw.innerStart.y + cw.dir.y * el.distance,
        };
        const p2 = {
          x: p0.x + cw.dir.x * el.width + cw.inNormal.x * el.depth,
          y: p0.y + cw.dir.y * el.width + cw.inNormal.y * el.depth,
        };
        expandPoint(p0);
        expandPoint(p2);
      }
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0; minY = 0; maxX = 1; maxY = 1;
  }

  // Area & perimeter metrics
  const floorAreaM2 = isClosedPolygon ? polygonArea(polyVertices) : 0;
  const perimeterM = walls.reduce((acc, w) => acc + w.length, 0);
  const grossWallAreaM2 = perimeterM * comp.ceilingHeight;

  let openingsAreaM2 = 0;
  for (const w of walls) {
    for (const el of w.elements) {
      if (el.type === 'porta' || el.type === 'janela') {
        openingsAreaM2 += el.width * el.height;
      }
    }
  }

  const netWallAreaM2 = Math.max(0, grossWallAreaM2 - openingsAreaM2);

  return {
    vertices,
    walls: computedWalls,
    boundingBox: {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(0.1, maxX - minX),
      height: Math.max(0.1, maxY - minY),
    },
    floorAreaM2,
    perimeterM,
    grossWallAreaM2,
    openingsAreaM2,
    netWallAreaM2,
    closureGapM,
    isClosedPolygon,
    warnings,
  };
}

export interface DoorGeometry {
  hinge: Point2D;
  latchWallPoint: Point2D;
  openTip: Point2D;
  arcMid: Point2D;
  startAngleRad: number;
  endAngleRad: number;
  sweepCounterClockwise: boolean; // in CAD Y-up coordinates
}

export function computeDoorGeometry(cw: ComputedWallGeometry, door: DoorElement): DoorGeometry {
  const startOnWall = {
    x: cw.innerStart.x + cw.dir.x * door.distance,
    y: cw.innerStart.y + cw.dir.y * door.distance,
  };
  const endOnWall = {
    x: cw.innerStart.x + cw.dir.x * (door.distance + door.width),
    y: cw.innerStart.y + cw.dir.y * (door.distance + door.width),
  };

  // Looking from inside the room facing the wall (along outNormal):
  // Left is -dir, Right is +dir! Wait:
  // If dir is +X (right) and outNormal is +Y (up, facing wall), left is -X (startOnWall) and right is +X (endOnWall)!
  // Let's verify: standing inside room at (2, -1) looking up (+Y) at top wall (0,0)->(4,0):
  // Left hand is at x=0 (startOnWall), Right hand is at x=4 (endOnWall).
  // So 'esquerda' => hinge at startOnWall, 'direita' => hinge at endOnWall!
  const hingeOnInner = door.side === 'esquerda' ? startOnWall : endOnWall;
  const latchOnInner = door.side === 'esquerda' ? endOnWall : startOnWall;

  const thicknessOffset = door.swing === 'fora' ? cw.wall.thickness : 0;
  const hinge = {
    x: hingeOnInner.x + cw.outNormal.x * thicknessOffset,
    y: hingeOnInner.y + cw.outNormal.y * thicknessOffset,
  };
  const latchWallPoint = {
    x: latchOnInner.x + cw.outNormal.x * thicknessOffset,
    y: latchOnInner.y + cw.outNormal.y * thicknessOffset,
  };

  const swingNormal = door.swing === 'dentro' ? cw.inNormal : cw.outNormal;
  const openTip = {
    x: hinge.x + swingNormal.x * door.width,
    y: hinge.y + swingNormal.y * door.width,
  };

  const closedVec = {
    x: latchWallPoint.x - hinge.x,
    y: latchWallPoint.y - hinge.y,
  };
  const openVec = {
    x: openTip.x - hinge.x,
    y: openTip.y - hinge.y,
  };

  const startAngleRad = Math.atan2(closedVec.y, closedVec.x);
  const endAngleRad = Math.atan2(openVec.y, openVec.x);

  // Cross product closedVec x openVec determines CCW vs CW in Y-up
  const cross = closedVec.x * openVec.y - closedVec.y * openVec.x;
  const sweepCounterClockwise = cross > 0;

  const midDir = {
    x: (closedVec.x + openVec.x) / Math.SQRT2,
    y: (closedVec.y + openVec.y) / Math.SQRT2,
  };
  const midLen = Math.hypot(midDir.x, midDir.y) || 1;
  const arcMid = {
    x: hinge.x + (midDir.x / midLen) * door.width,
    y: hinge.y + (midDir.y / midLen) * door.width,
  };

  return {
    hinge,
    latchWallPoint,
    openTip,
    arcMid,
    startAngleRad,
    endAngleRad,
    sweepCounterClockwise,
  };
}

/**
 * Computes the exact wall length and turn angle from the last wall's endpoint
 * back to Vertex A (0,0) so a room closes cleanly even after L-turns or diagonals.
 */
export function computeClosingWallToOrigin(
  comp: Compartment
): { lengthM: number; turnAngleDeg: number } | null {
  if (comp.walls.length < 2 || comp.spaceType === 'fachada') return null;
  const geom = computeCompartmentGeometry(comp);
  if (geom.vertices.length < 3 || geom.walls.length === 0) return null;

  const origin = geom.vertices[0];
  const lastV = geom.vertices[geom.vertices.length - 1];
  const dx = origin.x - lastV.x;
  const dy = origin.y - lastV.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.05) return null;

  const lastWall = geom.walls[geom.walls.length - 1];
  const prevHeadingRad = Math.atan2(lastWall.dir.y, lastWall.dir.x);
  const targetHeadingRad = Math.atan2(dy, dx);

  // currentHeadingRad = prevHeadingRad - turnRad  =>  turnRad = prevHeadingRad - targetHeadingRad
  let turnDeg = ((prevHeadingRad - targetHeadingRad) * 180) / Math.PI;
  turnDeg = ((turnDeg % 360) + 540) % 360 - 180;
  if (turnDeg === -180) turnDeg = 180;

  return {
    lengthM: Math.round(dist * 100) / 100,
    turnAngleDeg: Math.round(turnDeg * 10) / 10,
  };
}

