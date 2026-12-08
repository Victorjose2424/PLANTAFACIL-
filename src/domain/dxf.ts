import { computeCompartmentGeometry, computeDoorGeometry } from './geometry';
import type { Compartment, Point2D, SurveyProject } from './types';

function fmt(n: number): string {
  return n.toFixed(4);
}

function dxfLine(layer: string, p1: Point2D, p2: Point2D, color?: number): string {
  const lines = [
    '0',
    'LINE',
    '8',
    layer,
  ];
  if (color !== undefined) {
    lines.push('62', String(color));
  }
  lines.push(
    '10', fmt(p1.x),
    '20', fmt(p1.y),
    '30', '0.0000',
    '11', fmt(p2.x),
    '21', fmt(p2.y),
    '31', '0.0000'
  );
  return lines.join('\n');
}

function dxfLwPolyline(layer: string, points: Point2D[], closed: boolean): string {
  const lines = [
    '0',
    'LWPOLYLINE',
    '8',
    layer,
    '90',
    String(points.length),
    '70',
    closed ? '1' : '0',
  ];
  for (const pt of points) {
    lines.push('10', fmt(pt.x), '20', fmt(pt.y));
  }
  return lines.join('\n');
}

function dxfArc(layer: string, center: Point2D, radius: number, startDeg: number, endDeg: number): string {
  const norm = (deg: number) => ((deg % 360) + 360) % 360;
  return [
    '0',
    'ARC',
    '8',
    layer,
    '10', fmt(center.x),
    '20', fmt(center.y),
    '30', '0.0000',
    '40', fmt(radius),
    '50', fmt(norm(startDeg)),
    '51', fmt(norm(endDeg)),
  ].join('\n');
}

function dxfText(
  layer: string,
  pos: Point2D,
  height: number,
  text: string,
  rotationDeg = 0,
  hAlign = 1, // 0=left, 1=center, 2=right
  vAlign = 2  // 0=baseline, 2=middle
): string {
  return [
    '0',
    'TEXT',
    '8',
    layer,
    '10', fmt(pos.x),
    '20', fmt(pos.y),
    '30', '0.0000',
    '40', fmt(height),
    '1', text,
    '50', fmt(rotationDeg),
    '72', String(hAlign),
    '73', String(vAlign),
    '11', fmt(pos.x),
    '21', fmt(pos.y),
    '31', '0.0000',
  ].join('\n');
}

export const DXF_LAYERS = [
  { name: '01_PAREDES', color: 7 },  // White/Black
  { name: '02_PORTAS', color: 30 },  // Orange
  { name: '03_JANELAS', color: 5 },  // Blue
  { name: '04_PILARES', color: 1 },  // Red
  { name: '05_COTAS', color: 3 },    // Green
  { name: '06_TEXTOS', color: 7 },   // White/Black
];

export function generateCompartmentDxfEntities(
  comp: Compartment,
  offsetX = 0,
  offsetY = 0
): string[] {
  const geom = computeCompartmentGeometry(comp);
  const entities: string[] = [];
  const shift = (p: Point2D): Point2D => ({ x: p.x + offsetX, y: p.y + offsetY });

  let doorCounter = 1;
  let windowCounter = 1;
  let pillarCounter = 1;

  // 1. Walls on 01_PAREDES
  for (const cw of geom.walls) {
    const poly = [
      shift(cw.innerStart),
      shift(cw.innerEnd),
      shift(cw.outerEnd),
      shift(cw.outerStart),
    ];
    entities.push(dxfLwPolyline('01_PAREDES', poly, true));

    const wallAngleDeg = (Math.atan2(cw.dir.y, cw.dir.x) * 180) / Math.PI;
    let textAngleDeg = wallAngleDeg;
    if (textAngleDeg > 90 || textAngleDeg < -90) {
      textAngleDeg += 180;
    }

    // Wall elements: Portas, Janelas, Pilares
    for (const el of cw.wall.elements) {
      if (el.type === 'porta') {
        const dg = computeDoorGeometry(cw, el);
        const h = shift(dg.hinge);
        const tip = shift(dg.openTip);
        entities.push(dxfLine('02_PORTAS', h, tip));

        const sDeg = (dg.startAngleRad * 180) / Math.PI;
        const eDeg = (dg.endAngleRad * 180) / Math.PI;
        if (dg.sweepCounterClockwise) {
          entities.push(dxfArc('02_PORTAS', h, el.width, sDeg, eDeg));
        } else {
          entities.push(dxfArc('02_PORTAS', h, el.width, eDeg, sDeg));
        }

        // Jamb lines across wall thickness
        const pA1 = shift({
          x: cw.innerStart.x + cw.dir.x * el.distance,
          y: cw.innerStart.y + cw.dir.y * el.distance,
        });
        const pA2 = shift({
          x: pA1.x - offsetX + cw.outNormal.x * cw.wall.thickness,
          y: pA1.y - offsetY + cw.outNormal.y * cw.wall.thickness,
        });
        const pB1 = shift({
          x: cw.innerStart.x + cw.dir.x * (el.distance + el.width),
          y: cw.innerStart.y + cw.dir.y * (el.distance + el.width),
        });
        const pB2 = shift({
          x: pB1.x - offsetX + cw.outNormal.x * cw.wall.thickness,
          y: pB1.y - offsetY + cw.outNormal.y * cw.wall.thickness,
        });
        entities.push(dxfLine('02_PORTAS', pA1, pA2));
        entities.push(dxfLine('02_PORTAS', pB1, pB2));

        const tag = el.label || `P${doorCounter}`;
        doorCounter++;
        entities.push(
          dxfText(
            '06_TEXTOS',
            shift({
              x: (dg.hinge.x + dg.openTip.x) / 2 + cw.inNormal.x * 0.18,
              y: (dg.hinge.y + dg.openTip.y) / 2 + cw.inNormal.y * 0.18,
            }),
            0.12,
            `${tag} (${el.width.toFixed(2)}x${el.height.toFixed(2)})`,
            0
          )
        );
      } else if (el.type === 'janela') {
        const t = cw.wall.thickness;
        const j1In = shift({
          x: cw.innerStart.x + cw.dir.x * el.distance,
          y: cw.innerStart.y + cw.dir.y * el.distance,
        });
        const j2In = shift({
          x: cw.innerStart.x + cw.dir.x * (el.distance + el.width),
          y: cw.innerStart.y + cw.dir.y * (el.distance + el.width),
        });
        const j1Out = { x: j1In.x + cw.outNormal.x * t, y: j1In.y + cw.outNormal.y * t };
        const j2Out = { x: j2In.x + cw.outNormal.x * t, y: j2In.y + cw.outNormal.y * t };
        const j1Mid1 = { x: j1In.x + cw.outNormal.x * (t * 0.35), y: j1In.y + cw.outNormal.y * (t * 0.35) };
        const j2Mid1 = { x: j2In.x + cw.outNormal.x * (t * 0.35), y: j2In.y + cw.outNormal.y * (t * 0.35) };
        const j1Mid2 = { x: j1In.x + cw.outNormal.x * (t * 0.65), y: j1In.y + cw.outNormal.y * (t * 0.65) };
        const j2Mid2 = { x: j2In.x + cw.outNormal.x * (t * 0.65), y: j2In.y + cw.outNormal.y * (t * 0.65) };

        entities.push(dxfLine('03_JANELAS', j1In, j1Out));
        entities.push(dxfLine('03_JANELAS', j2In, j2Out));
        entities.push(dxfLine('03_JANELAS', j1Mid1, j2Mid1));
        entities.push(dxfLine('03_JANELAS', j1Mid2, j2Mid2));

        const tag = el.label || `J${windowCounter}`;
        windowCounter++;
        entities.push(
          dxfText(
            '06_TEXTOS',
            {
              x: (j1In.x + j2In.x) / 2 + cw.outNormal.x * (t + 0.16),
              y: (j1In.y + j2In.y) / 2 + cw.outNormal.y * (t + 0.16),
            },
            0.11,
            `${tag} (${el.width.toFixed(2)}x${el.height.toFixed(2)}/${el.sillHeight.toFixed(2)})`,
            textAngleDeg
          )
        );
      } else if (el.type === 'pilar') {
        const p0 = shift({
          x: cw.innerStart.x + cw.dir.x * el.distance,
          y: cw.innerStart.y + cw.dir.y * el.distance,
        });
        const p1 = { x: p0.x + cw.dir.x * el.width, y: p0.y + cw.dir.y * el.width };
        const p2 = { x: p1.x + cw.inNormal.x * el.depth, y: p1.y + cw.inNormal.y * el.depth };
        const p3 = { x: p0.x + cw.inNormal.x * el.depth, y: p0.y + cw.inNormal.y * el.depth };
        entities.push(dxfLwPolyline('04_PILARES', [p0, p1, p2, p3], true));
        // Diagonal X cross inside pillar
        entities.push(dxfLine('04_PILARES', p0, p2));
        entities.push(dxfLine('04_PILARES', p1, p3));

        const tag = el.label || `PL${pillarCounter}`;
        pillarCounter++;
        entities.push(
          dxfText(
            '06_TEXTOS',
            {
              x: (p0.x + p2.x) / 2,
              y: (p0.y + p2.y) / 2 - 0.18,
            },
            0.10,
            tag,
            0
          )
        );
      }
    }

    // Internal wall dimension on 05_COTAS
    const dimOffset = 0.35;
    const dStart = shift({
      x: cw.innerStart.x + cw.inNormal.x * dimOffset,
      y: cw.innerStart.y + cw.inNormal.y * dimOffset,
    });
    const dEnd = shift({
      x: cw.innerEnd.x + cw.inNormal.x * dimOffset,
      y: cw.innerEnd.y + cw.inNormal.y * dimOffset,
    });
    entities.push(dxfLine('05_COTAS', dStart, dEnd));
    // Extension lines
    entities.push(
      dxfLine(
        '05_COTAS',
        shift({ x: cw.innerStart.x + cw.inNormal.x * 0.08, y: cw.innerStart.y + cw.inNormal.y * 0.08 }),
        shift({ x: cw.innerStart.x + cw.inNormal.x * (dimOffset + 0.08), y: cw.innerStart.y + cw.inNormal.y * (dimOffset + 0.08) })
      )
    );
    entities.push(
      dxfLine(
        '05_COTAS',
        shift({ x: cw.innerEnd.x + cw.inNormal.x * 0.08, y: cw.innerEnd.y + cw.inNormal.y * 0.08 }),
        shift({ x: cw.innerEnd.x + cw.inNormal.x * (dimOffset + 0.08), y: cw.innerEnd.y + cw.inNormal.y * (dimOffset + 0.08) })
      )
    );
    entities.push(
      dxfText(
        '05_COTAS',
        {
          x: (dStart.x + dEnd.x) / 2 + cw.inNormal.x * 0.12,
          y: (dStart.y + dEnd.y) / 2 + cw.inNormal.y * 0.12,
        },
        0.13,
        `${cw.wall.length.toFixed(2)}m`,
        textAngleDeg
      )
    );
  }

  // Overall external bounding box dimensions on 05_COTAS
  const bb = geom.boundingBox;
  const topY = bb.maxY + offsetY + 0.55;
  const rightX = bb.maxX + offsetX + 0.55;
  entities.push(dxfLine('05_COTAS', { x: bb.minX + offsetX, y: topY }, { x: bb.maxX + offsetX, y: topY }));
  entities.push(
    dxfText(
      '05_COTAS',
      { x: (bb.minX + bb.maxX) / 2 + offsetX, y: topY + 0.14 },
      0.15,
      `${bb.width.toFixed(2)}m`,
      0
    )
  );
  entities.push(dxfLine('05_COTAS', { x: rightX, y: bb.minY + offsetY }, { x: rightX, y: bb.maxY + offsetY }));
  entities.push(
    dxfText(
      '05_COTAS',
      { x: rightX + 0.16, y: (bb.minY + bb.maxY) / 2 + offsetY },
      0.15,
      `${bb.height.toFixed(2)}m`,
      90
    )
  );

  // Room label & area on 06_TEXTOS
  const cx = (bb.minX + bb.maxX) / 2 + offsetX;
  const cy = (bb.minY + bb.maxY) / 2 + offsetY;
  entities.push(dxfText('06_TEXTOS', { x: cx, y: cy + 0.15 }, 0.20, comp.name.toUpperCase(), 0));
  if (geom.floorAreaM2 > 0) {
    entities.push(dxfText('06_TEXTOS', { x: cx, y: cy - 0.12 }, 0.14, `A = ${geom.floorAreaM2.toFixed(2)} m2`, 0));
  }
  entities.push(dxfText('06_TEXTOS', { x: cx, y: cy - 0.34 }, 0.12, `PD = ${comp.ceilingHeight.toFixed(2)} m`, 0));

  return entities;
}

export function generateProjectDxf(project: SurveyProject): string {
  const layerDefs = DXF_LAYERS.map((layer) =>
    [
      '0',
      'LAYER',
      '2',
      layer.name,
      '70',
      '0',
      '62',
      String(layer.color),
      '6',
      'CONTINUOUS',
    ].join('\n')
  ).join('\n');

  const allEntities: string[] = [];
  let cursorX = 0;

  for (const comp of project.compartments) {
    const geom = computeCompartmentGeometry(comp);
    const shiftX = cursorX - geom.boundingBox.minX;
    const shiftY = -geom.boundingBox.minY;
    allEntities.push(...generateCompartmentDxfEntities(comp, shiftX, shiftY));
    cursorX += geom.boundingBox.width + 2.5;
  }

  return [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1015',
    '9',
    '$INSUNITS',
    '70',
    '6', // 6 = Meters in AutoCAD DXF
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'TABLES',
    '0',
    'TABLE',
    '2',
    'LAYER',
    '70',
    String(DXF_LAYERS.length),
    layerDefs,
    '0',
    'ENDTAB',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    ...allEntities,
    '0',
    'ENDSEC',
    '0',
    'EOF',
    '',
  ].join('\n');
}
