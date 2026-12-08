import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAutoDetectTurn,
  computePixelScaleWallLength,
  computeTrigonometricWallMeasurement,
  detectTurnFromWallHeadings,
  distanceToFloorPoint,
  nudgeLengthMeters,
} from './cameraMeasure';
import { computeCompartmentGeometry } from './geometry';
import type { Compartment } from './types';

test('computes floor distance from camera height and pitch angle', () => {
  // At 45 deg pitch and 1.50m height, horizontal floor distance is 1.50m
  const d = distanceToFloorPoint(1.5, 45);
  assert.ok(Math.abs(d - 1.5) < 1e-4);
});

test('computes trigonometric wall length and azimuth from two camera sights', () => {
  // Standing 1.5m tall, sighting two points both at 45 deg pitch (1.5m away) separated by 90 deg azimuth
  // Hypotenuse distance between points = sqrt(1.5^2 + 1.5^2) = 2.12m
  const res = computeTrigonometricWallMeasurement(
    1.5,
    { pitchDeg: 45, azimuthDeg: 0 },
    { pitchDeg: 45, azimuthDeg: 90 }
  );
  assert.ok(Math.abs(res.lengthM - 2.12) < 0.02);
  assert.equal(res.sweepAngleDeg, 90);
});

test('automatically detects right vs left vs straight turns from compass headings', () => {
  // Previous wall went North (0°), new wall goes East (90°) -> Right turn (+90°)
  const rightTurn = detectTurnFromWallHeadings(0, 90, true);
  assert.equal(rightTurn.direction, 'direita');
  assert.equal(rightTurn.turnAngleDeg, 90);

  // Previous wall went East (90°), new wall goes North (0°) -> Left turn (-90°)
  const leftTurn = detectTurnFromWallHeadings(90, 0, true);
  assert.equal(leftTurn.direction, 'esquerda');
  assert.equal(leftTurn.turnAngleDeg, -90);

  // Wrap-around across 360°: 350° -> 80° is +90° Right turn
  const wrapRight = detectTurnFromWallHeadings(350, 80, true);
  assert.equal(wrapRight.direction, 'direita');
  assert.equal(wrapRight.turnAngleDeg, 90);

  // Straight ahead: 90° -> 95° is Reto (0°)
  const straight = detectTurnFromWallHeadings(90, 95, true);
  assert.equal(straight.direction, 'reto');
  assert.equal(straight.turnAngleDeg, 0);
});

test('computes optical 2-point pixel scale measurement accurately', () => {
  // Reference 100px = 1.00m, wall 450px = 4.50m
  const meters = computePixelScaleWallLength(
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    1.0,
    { x: 50, y: 50 },
    { x: 50, y: 500 }
  );
  assert.equal(meters, 4.5);
});

test('builds L-shaped floor plan with both Right (+90) and Left (-90) turns and computes exact area', () => {
  // L-shaped room:
  // W1: 6m (+X)
  // W2: 2m Right (-Y)
  // W3: 3m Right (-X)
  // W4: 3m Left (-Y)
  // W5: 3m Right (-X)
  // W6: 5m Right (+Y) -> closes back to (0,0)
  // Area = 6*2 + 3*3 = 12 + 9 = 21 m²
  const lRoom: Compartment = {
    id: 'l_room',
    name: 'Sala em L',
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
      { id: 'w6', length: 5, thickness: 0.15, turnAngleDeg: 90, elements: [] },
    ],
  };

  const geom = computeCompartmentGeometry(lRoom);
  assert.ok(Math.abs(geom.floorAreaM2 - 21.0) < 1e-4, `Expected 21 m², got ${geom.floorAreaM2}`);
  assert.ok(geom.closureGapM < 1e-4);
  assert.equal(geom.perimeterM, 22);
});

test('orients wall normals outward even when room is surveyed counter-clockwise (all left turns)', () => {
  const ccwRoom: Compartment = {
    id: 'ccw',
    name: 'Quarto Anti-Horário',
    spaceType: 'compartimento',
    ceilingHeight: 2.8,
    defaultThickness: 0.15,
    closed: true,
    walls: [
      { id: 'w1', length: 4, thickness: 0.15, elements: [] },
      { id: 'w2', length: 3, thickness: 0.15, turnAngleDeg: -90, elements: [] },
      { id: 'w3', length: 4, thickness: 0.15, turnAngleDeg: -90, elements: [] },
      { id: 'w4', length: 3, thickness: 0.15, turnAngleDeg: -90, elements: [] },
    ],
  };

  const geom = computeCompartmentGeometry(ccwRoom);
  assert.ok(Math.abs(geom.floorAreaM2 - 12.0) < 1e-4);
  // Wall 1 goes (0,0)->(4,0) and room goes UP (+Y), so interior is +Y and exterior outNormal MUST be -Y (0, -1)!
  assert.ok(geom.walls[0].outNormal.y < -0.9);
  assert.ok(geom.walls[0].inNormal.y > 0.9);
});

test('checks compass heading source compatibility and centimeter nudges cleanly', () => {
  assert.equal(canAutoDetectTurn(90, 'wall', 'wall'), true);
  assert.equal(canAutoDetectTurn(90, 'wall', 'facing'), false);
  assert.equal(canAutoDetectTurn(undefined, 'wall', 'wall'), false);
  assert.equal(nudgeLengthMeters(3.02, 0.05), 3.07);
  assert.equal(nudgeLengthMeters(0.06, -0.05), 0.05);
});

