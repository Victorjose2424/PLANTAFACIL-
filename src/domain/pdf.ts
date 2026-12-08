import { jsPDF } from 'jspdf';
import { computeCompartmentGeometry, computeDoorGeometry } from './geometry';
import type { Compartment, Point2D, SurveyProject } from './types';

export type PaperSize = 'a4' | 'a3';

function chooseArchitecturalScale(scaleRatioRaw: number): number {
  const standardScales = [20, 25, 50, 75, 100, 125, 150, 200, 250, 500];
  for (const s of standardScales) {
    if (s >= scaleRatioRaw) return s;
  }
  return Math.ceil(scaleRatioRaw / 100) * 100;
}

export interface PdfScheduleRow {
  compartment: string;
  tag: string;
  type: string;
  dimensions: string;
  sillOrNote: string;
}

export function buildProjectSchedules(project: SurveyProject) {
  let totalArea = 0;
  let totalPerimeter = 0;
  let totalNetWallArea = 0;

  const compartmentSummaries: Array<{
    name: string;
    spaceType: string;
    ceilingHeight: number;
    floorAreaM2: number;
    perimeterM: number;
    netWallAreaM2: number;
  }> = [];

  const openingRows: PdfScheduleRow[] = [];

  for (const comp of project.compartments) {
    const geom = computeCompartmentGeometry(comp);
    totalArea += geom.floorAreaM2;
    totalPerimeter += geom.perimeterM;
    totalNetWallArea += geom.netWallAreaM2;

    compartmentSummaries.push({
      name: comp.name,
      spaceType:
        comp.spaceType === 'compartimento'
          ? 'Compartimento'
          : comp.spaceType === 'fachada'
          ? 'Fachada'
          : 'Terreno',
      ceilingHeight: comp.ceilingHeight,
      floorAreaM2: geom.floorAreaM2,
      perimeterM: geom.perimeterM,
      netWallAreaM2: geom.netWallAreaM2,
    });

    let pIdx = 1;
    let jIdx = 1;
    let plIdx = 1;
    for (const w of comp.walls) {
      for (const el of w.elements) {
        if (el.type === 'porta') {
          openingRows.push({
            compartment: comp.name,
            tag: el.label || `P${pIdx++}`,
            type: 'Porta',
            dimensions: `${el.width.toFixed(2)} x ${el.height.toFixed(2)} m`,
            sillOrNote: `Abr. ${el.side} / ${el.swing}`,
          });
        } else if (el.type === 'janela') {
          openingRows.push({
            compartment: comp.name,
            tag: el.label || `J${jIdx++}`,
            type: 'Janela',
            dimensions: `${el.width.toFixed(2)} x ${el.height.toFixed(2)} m`,
            sillOrNote: `Peit. ${el.sillHeight.toFixed(2)} m`,
          });
        } else if (el.type === 'pilar') {
          openingRows.push({
            compartment: comp.name,
            tag: el.label || `PL${plIdx++}`,
            type: 'Pilar',
            dimensions: `${el.width.toFixed(2)} x ${el.depth.toFixed(2)} m`,
            sillOrNote: `Pos. ${el.distance.toFixed(2)} m`,
          });
        }
      }
    }
  }

  return {
    totalArea,
    totalPerimeter,
    totalNetWallArea,
    compartmentSummaries,
    openingRows,
  };
}

function drawCompartmentVector(
  doc: jsPDF,
  comp: Compartment,
  originXmm: number,
  originYmm: number,
  mmPerMeter: number
) {
  const geom = computeCompartmentGeometry(comp);
  const bb = geom.boundingBox;

  // CAD Y-up -> PDF Y-down
  const mapPt = (p: Point2D) => ({
    x: originXmm + (p.x - bb.minX) * mmPerMeter,
    y: originYmm + (bb.maxY - p.y) * mmPerMeter,
  });

  // Draw walls (double line + light graphite fill)
  doc.setDrawColor(17, 24, 39);
  doc.setFillColor(203, 213, 225);
  doc.setLineWidth(0.35);

  for (const cw of geom.walls) {
    const p1 = mapPt(cw.innerStart);
    const p2 = mapPt(cw.innerEnd);
    const p3 = mapPt(cw.outerEnd);
    const p4 = mapPt(cw.outerStart);

    // Draw closed wall quadrilateral via lines + subtle fill triangles
    doc.triangle(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y, 'F');
    doc.triangle(p1.x, p1.y, p3.x, p3.y, p4.x, p4.y, 'F');
    doc.line(p1.x, p1.y, p2.x, p2.y);
    doc.line(p2.x, p2.y, p3.x, p3.y);
    doc.line(p3.x, p3.y, p4.x, p4.y);
    doc.line(p4.x, p4.y, p1.x, p1.y);
  }

  // Draw elements
  let pCount = 1;
  let jCount = 1;

  for (const cw of geom.walls) {
    for (const el of cw.wall.elements) {
      if (el.type === 'porta') {
        const dg = computeDoorGeometry(cw, el);
        const h = mapPt(dg.hinge);
        const tip = mapPt(dg.openTip);

        // White mask over wall opening
        const o1 = mapPt({
          x: cw.innerStart.x + cw.dir.x * el.distance,
          y: cw.innerStart.y + cw.dir.y * el.distance,
        });
        const o2 = mapPt({
          x: cw.innerStart.x + cw.dir.x * (el.distance + el.width),
          y: cw.innerStart.y + cw.dir.y * (el.distance + el.width),
        });
        const o3 = mapPt({
          x: cw.innerStart.x + cw.dir.x * (el.distance + el.width) + cw.outNormal.x * cw.wall.thickness,
          y: cw.innerStart.y + cw.dir.y * (el.distance + el.width) + cw.outNormal.y * cw.wall.thickness,
        });
        const o4 = mapPt({
          x: cw.innerStart.x + cw.dir.x * el.distance + cw.outNormal.x * cw.wall.thickness,
          y: cw.innerStart.y + cw.dir.y * el.distance + cw.outNormal.y * cw.wall.thickness,
        });

        doc.setFillColor(255, 255, 255);
        doc.triangle(o1.x, o1.y, o2.x, o2.y, o3.x, o3.y, 'F');
        doc.triangle(o1.x, o1.y, o3.x, o3.y, o4.x, o4.y, 'F');

        // Jambs
        doc.setDrawColor(17, 24, 39);
        doc.setLineWidth(0.3);
        doc.line(o1.x, o1.y, o4.x, o4.y);
        doc.line(o2.x, o2.y, o3.x, o3.y);

        // Door leaf & arc (approximated with 14 segments in orange/blueprint)
        doc.setDrawColor(201, 74, 0);
        doc.setLineWidth(0.45);
        doc.line(h.x, h.y, tip.x, tip.y);

        doc.setLineWidth(0.22);
        const steps = 14;
        const startA = dg.startAngleRad;
        let delta = dg.endAngleRad - startA;
        if (dg.sweepCounterClockwise && delta < 0) delta += Math.PI * 2;
        if (!dg.sweepCounterClockwise && delta > 0) delta -= Math.PI * 2;

        let prevArcPt = mapPt({
          x: dg.hinge.x + el.width * Math.cos(startA),
          y: dg.hinge.y + el.width * Math.sin(startA),
        });
        for (let s = 1; s <= steps; s++) {
          const ang = startA + (delta * s) / steps;
          const nextArcPt = mapPt({
            x: dg.hinge.x + el.width * Math.cos(ang),
            y: dg.hinge.y + el.width * Math.sin(ang),
          });
          doc.line(prevArcPt.x, prevArcPt.y, nextArcPt.x, nextArcPt.y);
          prevArcPt = nextArcPt;
        }

        doc.setFontSize(6.5);
        doc.setTextColor(201, 74, 0);
        doc.text(el.label || `P${pCount++}`, (h.x + tip.x) / 2, (h.y + tip.y) / 2, { align: 'center' });
      } else if (el.type === 'janela') {
        const t = cw.wall.thickness;
        const o1 = mapPt({
          x: cw.innerStart.x + cw.dir.x * el.distance,
          y: cw.innerStart.y + cw.dir.y * el.distance,
        });
        const o2 = mapPt({
          x: cw.innerStart.x + cw.dir.x * (el.distance + el.width),
          y: cw.innerStart.y + cw.dir.y * (el.distance + el.width),
        });
        const o3 = mapPt({
          x: cw.innerStart.x + cw.dir.x * (el.distance + el.width) + cw.outNormal.x * t,
          y: cw.innerStart.y + cw.dir.y * (el.distance + el.width) + cw.outNormal.y * t,
        });
        const o4 = mapPt({
          x: cw.innerStart.x + cw.dir.x * el.distance + cw.outNormal.x * t,
          y: cw.innerStart.y + cw.dir.y * el.distance + cw.outNormal.y * t,
        });
        doc.setFillColor(255, 255, 255);
        doc.triangle(o1.x, o1.y, o2.x, o2.y, o3.x, o3.y, 'F');
        doc.triangle(o1.x, o1.y, o3.x, o3.y, o4.x, o4.y, 'F');

        doc.setDrawColor(11, 79, 138);
        doc.setLineWidth(0.3);
        doc.line(o1.x, o1.y, o4.x, o4.y);
        doc.line(o2.x, o2.y, o3.x, o3.y);

        const m1a = mapPt({
          x: cw.innerStart.x + cw.dir.x * el.distance + cw.outNormal.x * (t * 0.4),
          y: cw.innerStart.y + cw.dir.y * el.distance + cw.outNormal.y * (t * 0.4),
        });
        const m1b = mapPt({
          x: cw.innerStart.x + cw.dir.x * (el.distance + el.width) + cw.outNormal.x * (t * 0.4),
          y: cw.innerStart.y + cw.dir.y * (el.distance + el.width) + cw.outNormal.y * (t * 0.4),
        });
        const m2a = mapPt({
          x: cw.innerStart.x + cw.dir.x * el.distance + cw.outNormal.x * (t * 0.65),
          y: cw.innerStart.y + cw.dir.y * el.distance + cw.outNormal.y * (t * 0.65),
        });
        const m2b = mapPt({
          x: cw.innerStart.x + cw.dir.x * (el.distance + el.width) + cw.outNormal.x * (t * 0.65),
          y: cw.innerStart.y + cw.dir.y * (el.distance + el.width) + cw.outNormal.y * (t * 0.65),
        });
        doc.line(m1a.x, m1a.y, m1b.x, m1b.y);
        doc.line(m2a.x, m2a.y, m2b.x, m2b.y);

        doc.setFontSize(6.5);
        doc.setTextColor(11, 79, 138);
        doc.text(el.label || `J${jCount++}`, (o4.x + o3.x) / 2, (o4.y + o3.y) / 2 - 1.5, { align: 'center' });
      } else if (el.type === 'pilar') {
        const p0 = mapPt({
          x: cw.innerStart.x + cw.dir.x * el.distance,
          y: cw.innerStart.y + cw.dir.y * el.distance,
        });
        const p1 = mapPt({
          x: cw.innerStart.x + cw.dir.x * (el.distance + el.width),
          y: cw.innerStart.y + cw.dir.y * (el.distance + el.width),
        });
        const p2 = mapPt({
          x: cw.innerStart.x + cw.dir.x * (el.distance + el.width) + cw.inNormal.x * el.depth,
          y: cw.innerStart.y + cw.dir.y * (el.distance + el.width) + cw.inNormal.y * el.depth,
        });
        const p3 = mapPt({
          x: cw.innerStart.x + cw.dir.x * el.distance + cw.inNormal.x * el.depth,
          y: cw.innerStart.y + cw.dir.y * el.distance + cw.inNormal.y * el.depth,
        });
        doc.setFillColor(55, 65, 81);
        doc.triangle(p0.x, p0.y, p1.x, p1.y, p2.x, p2.y, 'F');
        doc.triangle(p0.x, p0.y, p2.x, p2.y, p3.x, p3.y, 'F');
      }
    }

    // Wall dimension label inside
    const midIn = mapPt({
      x: (cw.innerStart.x + cw.innerEnd.x) / 2 + cw.inNormal.x * 0.25,
      y: (cw.innerStart.y + cw.innerEnd.y) / 2 + cw.inNormal.y * 0.25,
    });
    doc.setFontSize(7);
    doc.setTextColor(55, 65, 81);
    doc.text(`${cw.wall.length.toFixed(2)}m`, midIn.x, midIn.y, { align: 'center' });
  }

  // Room label in center
  const center = mapPt({
    x: (bb.minX + bb.maxX) / 2,
    y: (bb.minY + bb.maxY) / 2,
  });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(17, 24, 39);
  doc.text(comp.name.toUpperCase(), center.x, center.y, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(11, 79, 138);
  if (geom.floorAreaM2 > 0) {
    doc.text(`${geom.floorAreaM2.toFixed(2)} m²`, center.x, center.y + 4, { align: 'center' });
  }
  doc.text(`PD: ${comp.ceilingHeight.toFixed(2)} m`, center.x, center.y + 8, { align: 'center' });
}

export function generateTechnicalPdf(
  project: SurveyProject,
  paperSize: PaperSize = 'a4',
  activeCompartmentId?: string
): { doc: jsPDF; scaleLabel: string; blob: Blob } {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: paperSize,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 10;

  // Outer technical border
  doc.setDrawColor(17, 24, 39);
  doc.setLineWidth(0.5);
  doc.rect(margin, margin, pageW - margin * 2, pageH - margin * 2);

  // Right sidebar panel (for tables + carimbo)
  const sidebarW = paperSize === 'a3' ? 105 : 85;
  const drawAreaX = margin + 8;
  const drawAreaY = margin + 10;
  const drawAreaW = pageW - margin * 2 - sidebarW - 14;
  const drawAreaH = pageH - margin * 2 - 20;

  doc.setLineWidth(0.35);
  doc.line(pageW - margin - sidebarW, margin, pageW - margin - sidebarW, pageH - margin);

  // Select compartment(s) to draw
  const targetComps = activeCompartmentId
    ? project.compartments.filter((c) => c.id === activeCompartmentId)
    : project.compartments;
  const compsToDraw = targetComps.length > 0 ? targetComps : project.compartments;

  // Compute total width/height in meters if laying side-by-side
  const geoms = compsToDraw.map((c) => computeCompartmentGeometry(c));
  const totalWidthM =
    geoms.reduce((acc, g) => acc + g.boundingBox.width, 0) + Math.max(0, geoms.length - 1) * 1.5;
  const maxHeightM = Math.max(...geoms.map((g) => g.boundingBox.height), 1);

  // Architectural scale calculation: 1 meter = 1000 mm
  const rawScaleX = (totalWidthM * 1000) / Math.max(10, drawAreaW - 20);
  const rawScaleY = (maxHeightM * 1000) / Math.max(10, drawAreaH - 20);
  const scaleDenominator = chooseArchitecturalScale(Math.max(rawScaleX, rawScaleY));
  const mmPerMeter = 1000 / scaleDenominator;
  const scaleLabel = `1:${scaleDenominator}`;

  const drawnTotalW = totalWidthM * mmPerMeter;
  const drawnMaxH = maxHeightM * mmPerMeter;
  let cursorXmm = drawAreaX + Math.max(0, (drawAreaW - drawnTotalW) / 2);
  const startYmm = drawAreaY + Math.max(0, (drawAreaH - drawnMaxH) / 2);

  // Header inside drawing area
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(11, 79, 138);
  doc.text('PLANTA BAIXA AS-BUILT — LEVANTAMENTO DE OBRA', margin + 5, margin + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(75, 85, 99);
  doc.text(`Escala gráfica: ${scaleLabel} · Cotas em metros`, pageW - margin - sidebarW - 5, margin + 6, {
    align: 'right',
  });

  for (let i = 0; i < compsToDraw.length; i++) {
    const comp = compsToDraw[i];
    const g = geoms[i];
    const compYmm = startYmm + (maxHeightM - g.boundingBox.height) * mmPerMeter * 0.5;
    drawCompartmentVector(doc, comp, cursorXmm, compYmm, mmPerMeter);
    cursorXmm += (g.boundingBox.width + 1.5) * mmPerMeter;
  }

  // Right Panel: Schedules + Carimbo
  const sx = pageW - margin - sidebarW + 4;
  const sw = sidebarW - 8;
  let sy = margin + 7;

  const schedules = buildProjectSchedules(project);

  // Quadro de Áreas
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(11, 79, 138);
  doc.text('QUADRO DE ÁREAS', sx, sy);
  sy += 3;
  doc.setDrawColor(11, 79, 138);
  doc.line(sx, sy, sx + sw, sy);
  sy += 4.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(55, 65, 81);
  doc.text('Ambiente', sx, sy);
  doc.text('Piso', sx + sw * 0.56, sy, { align: 'right' });
  doc.text('Perím.', sx + sw * 0.78, sy, { align: 'right' });
  doc.text('Par. Líq', sx + sw, sy, { align: 'right' });
  sy += 2;
  doc.setDrawColor(209, 213, 219);
  doc.line(sx, sy, sx + sw, sy);
  sy += 4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  for (const row of schedules.compartmentSummaries.slice(0, 8)) {
    doc.setTextColor(17, 24, 39);
    doc.text(row.name.slice(0, 18), sx, sy);
    doc.text(`${row.floorAreaM2.toFixed(2)}`, sx + sw * 0.56, sy, { align: 'right' });
    doc.text(`${row.perimeterM.toFixed(2)}`, sx + sw * 0.78, sy, { align: 'right' });
    doc.text(`${row.netWallAreaM2.toFixed(2)}`, sx + sw, sy, { align: 'right' });
    sy += 4.2;
  }

  doc.setDrawColor(17, 24, 39);
  doc.line(sx, sy - 1.5, sx + sw, sy - 1.5);
  sy += 2.5;
  doc.setFont('helvetica', 'bold');
  doc.text('TOTAL', sx, sy);
  doc.text(`${schedules.totalArea.toFixed(2)} m²`, sx + sw * 0.56, sy, { align: 'right' });
  doc.text(`${schedules.totalPerimeter.toFixed(2)} m`, sx + sw * 0.78, sy, { align: 'right' });
  doc.text(`${schedules.totalNetWallArea.toFixed(2)} m²`, sx + sw, sy, { align: 'right' });

  // Lista de Esquadrias e Pilares
  sy += 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(11, 79, 138);
  doc.text('QUADRO DE PORTAS, JANELAS E PILARES', sx, sy);
  sy += 3;
  doc.setDrawColor(11, 79, 138);
  doc.line(sx, sy, sx + sw, sy);
  sy += 4.5;

  doc.setFontSize(6.5);
  doc.setTextColor(55, 65, 81);
  doc.text('Cód.', sx, sy);
  doc.text('Tipo', sx + 12, sy);
  doc.text('Dimensões', sx + 30, sy);
  doc.text('Obs.', sx + sw, sy, { align: 'right' });
  sy += 2;
  doc.setDrawColor(209, 213, 219);
  doc.line(sx, sy, sx + sw, sy);
  sy += 4;

  doc.setFont('helvetica', 'normal');
  const maxOpenRows = paperSize === 'a3' ? 22 : 12;
  if (schedules.openingRows.length === 0) {
    doc.setTextColor(107, 114, 128);
    doc.text('Nenhum vão ou pilar lançado.', sx, sy);
  } else {
    for (const r of schedules.openingRows.slice(0, maxOpenRows)) {
      doc.setTextColor(17, 24, 39);
      doc.text(r.tag.slice(0, 6), sx, sy);
      doc.text(r.type, sx + 12, sy);
      doc.text(r.dimensions, sx + 30, sy);
      doc.text(r.sillOrNote.slice(0, 16), sx + sw, sy, { align: 'right' });
      sy += 4;
    }
  }

  // Carimbo Técnico (Title Block at bottom right)
  const carimboH = 44;
  const cy = pageH - margin - carimboH;
  doc.setDrawColor(17, 24, 39);
  doc.setLineWidth(0.45);
  doc.rect(pageW - margin - sidebarW, cy, sidebarW, carimboH);

  doc.setFillColor(11, 79, 138);
  doc.rect(pageW - margin - sidebarW, cy, sidebarW, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text('PLANTAFÁCIL OBRA · PRANCHA TÉCNICA', sx, cy + 5.5);

  doc.setTextColor(17, 24, 39);
  doc.setFontSize(7);
  doc.text('OBRA / PROJETO:', sx, cy + 13);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text((project.name || 'Sem título').slice(0, 34), sx, cy + 17.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(`CLIENTE: ${(project.client || 'Não informado').slice(0, 32)}`, sx, cy + 23.5);
  doc.text(`RESPONSÁVEL: ${(project.responsible || 'Não informado').slice(0, 28)}`, sx, cy + 28.5);

  doc.line(pageW - margin - sidebarW, cy + 32, pageW - margin, cy + 32);
  const dateStr = new Date().toLocaleDateString('pt-BR');
  doc.text(`DATA: ${dateStr}`, sx, cy + 38);
  doc.setFont('helvetica', 'bold');
  doc.text(`ESCALA: ${scaleLabel}`, sx + sw * 0.55, cy + 38);
  doc.text(`FOLHA: ${paperSize.toUpperCase()}`, sx + sw, cy + 38, { align: 'right' });

  const blob = doc.output('blob');
  return { doc, scaleLabel, blob };
}
