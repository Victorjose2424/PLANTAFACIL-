import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeClosingWallToOrigin,
  computeCompartmentGeometry,
  parseUnitInput,
  toDisplayValue,
  validatePositiveMeasure,
  validateWallElement,
} from './geometry';
import type { Compartment } from './types';

test('unit conversions between meters and centimeters work accurately', () => {
  assert.equal(parseUnitInput('450', 'cm'), 4.5);
  assert.equal(parseUnitInput('4.50', 'm'), 4.5);
  assert.equal(parseUnitInput('4,50', 'm'), 4.5);
  assert.equal(toDisplayValue(4.5, 'cm'), '450');
  assert.equal(toDisplayValue(4.5, 'm'), '4.50');
});

test('rejects zero or negative measurements and invalid wall element spans', () => {
  assert.ok(validatePositiveMeasure(0, 'Comprimento'));
  assert.ok(validatePositiveMeasure(-2.5, 'Comprimento'));
  assert.equal(validatePositiveMeasure(3.2, 'Comprimento'), null);

  // distance + width > wallLength
  const err = validateWallElement(
    { type: 'porta', distance: 2.5, width: 0.9, height: 2.1 },
    3.0,
    2.8
  );
  assert.ok(err && err.includes('ultrapassa o comprimento'));

  // valid door
  const ok = validateWallElement(
    { type: 'porta', distance: 0.5, width: 0.9, height: 2.1 },
    3.0,
    2.8
  );
  assert.equal(ok, null);
});

test('computes square room floor area, perimeter and net wall area discounting openings', () => {
  const comp: Compartment = {
    id: 'c1',
    name: 'Quarto 1',
    spaceType: 'compartimento',
    ceilingHeight: 2.8,
    defaultThickness: 0.15,
    closed: true,
    walls: [
      {
        id: 'w1',
        length: 4.0,
        thickness: 0.15,
        elements: [
          { id: 'd1', type: 'porta', distance: 0.2, width: 0.8, height: 2.1, side: 'esquerda', swing: 'dentro' },
        ],
      },
      {
        id: 'w2',
        length: 3.0,
        thickness: 0.15,
        elements: [
          { id: 'j1', type: 'janela', distance: 0.8, width: 1.5, height: 1.2, sillHeight: 1.0 },
        ],
      },
      { id: 'w3', length: 4.0, thickness: 0.15, elements: [] },
      { id: 'w4', length: 3.0, thickness: 0.15, elements: [] },
    ],
  };

  const geom = computeCompartmentGeometry(comp);
  assert.ok(Math.abs(geom.floorAreaM2 - 12.0) < 1e-4);
  assert.ok(Math.abs(geom.perimeterM - 14.0) < 1e-4);
  // Gross wall = 14 * 2.8 = 39.20; Openings = 0.8*2.1 (1.68) + 1.5*1.2 (1.80) = 3.48; Net = 35.72
  assert.ok(Math.abs(geom.grossWallAreaM2 - 39.2) < 1e-4);
  assert.ok(Math.abs(geom.openingsAreaM2 - 3.48) < 1e-4);
  assert.ok(Math.abs(geom.netWallAreaM2 - 35.72) < 1e-4);
  assert.ok(geom.closureGapM < 1e-4);
});

test('triangulates out-of-square walls accurately using Law of Cosines diagonal', () => {
  // 4.0m and 3.0m walls with 5.0m diagonal = exact 90 deg;
  // With 5.20m diagonal, corner angle becomes obtuse (> 90 deg) and vertex C shifts outward!
  const comp: Compartment = {
    id: 'c2',
    name: 'Sala Fora de Esquadro',
    spaceType: 'compartimento',
    ceilingHeight: 2.8,
    defaultThickness: 0.15,
    closed: false,
    walls: [
      { id: 'w1', length: 4.0, thickness: 0.15, elements: [] },
      { id: 'w2', length: 3.0, thickness: 0.15, diagonalToPrev: 5.2, elements: [] },
    ],
  };

  const geom = computeCompartmentGeometry(comp);
  const angle = geom.walls[1].angleWithPrevDeg!;
  assert.ok(angle > 94 && angle < 95, `Expected obtuse angle ~94.78°, got ${angle}`);
  assert.equal(geom.walls[1].diagonalStatus, 'ok');

  // Verify exact distance from V0 to V2 equals 5.20m
  const v0 = geom.vertices[0];
  const v2 = geom.vertices[2];
  const actualDiag = Math.hypot(v2.x - v0.x, v2.y - v0.y);
  assert.ok(Math.abs(actualDiag - 5.2) < 1e-4);
});

test('flags geometrically impossible diagonal via triangle inequality', () => {
  const comp: Compartment = {
    id: 'c3',
    name: 'Erro Diagonal',
    spaceType: 'compartimento',
    ceilingHeight: 2.8,
    defaultThickness: 0.15,
    closed: false,
    walls: [
      { id: 'w1', length: 4.0, thickness: 0.15, elements: [] },
      { id: 'w2', length: 3.0, thickness: 0.15, diagonalToPrev: 8.5, elements: [] },
    ],
  };
  const geom = computeCompartmentGeometry(comp);
  assert.equal(geom.walls[1].diagonalStatus, 'invalid');
  assert.ok(geom.warnings.length > 0);
});

test('computes exact closing wall length and turn angle back to vertex A', () => {
  const openL: Compartment = {
    id: 'open_l',
    name: 'L Aberto',
    spaceType: 'compartimento',
    ceilingHeight: 2.8,
    defaultThickness: 0.15,
    closed: true,
    walls: [
      { id: 'w1', length: 6, thickness: 0.15, elements: [] },
      { id: 'w2', length: 2, thickness: 0.15, turnAngleDeg: 90, elements: [] },
      { id: 'w3', length: 3, thickness: 0.15, turnAngleDeg: 90, elements: [] },
      { id: 'w4', length: 3, thickness: 0.15, turnAngleDeg: -90, elements: [] },
      { id: 'w5', length: 3, thickness: 0.15, turnAngleDeg: 90, elements: [] },
    ],
  };

  const closing = computeClosingWallToOrigin(openL);
  assert.ok(closing);
  assert.equal(closing.lengthM, 5);
  assert.equal(closing.turnAngleDeg, 90);

  const closedGeom = computeCompartmentGeometry({
    ...openL,
    walls: [
      ...openL.walls,
      { id: 'w6', length: closing.lengthM, thickness: 0.15, turnAngleDeg: closing.turnAngleDeg, elements: [] },
    ],
  });
  assert.ok(closedGeom.closureGapM < 0.01);
  assert.ok(Math.abs(closedGeom.floorAreaM2 - 21) < 1e-4);
});

