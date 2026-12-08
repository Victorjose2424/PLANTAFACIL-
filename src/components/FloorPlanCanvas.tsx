import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, Maximize2, Eye, EyeOff } from 'lucide-react';
import { computeDoorGeometry } from '../domain/geometry';
import type { Compartment, CompartmentGeometry, Point2D } from '../domain/types';

interface FloorPlanCanvasProps {
  compartment: Compartment;
  geometry: CompartmentGeometry;
  selectedWallIndex: number | null;
  onSelectWall?: (index: number) => void;
}

function getCornerLetter(idx: number): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (idx < letters.length) return letters[idx];
  return `V${idx + 1}`;
}

export const FloorPlanCanvas: React.FC<FloorPlanCanvasProps> = ({
  compartment,
  geometry,
  selectedWallIndex,
  onSelectWall,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [showDimensions, setShowDimensions] = useState(true);
  const [view, setView] = useState({ scale: 60, offsetX: 0, offsetY: 0 });
  const [size, setSize] = useState({ width: 640, height: 420 });

  // Pan & pinch refs
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
    moved: boolean;
  }>({ active: false, startX: 0, startY: 0, origOffsetX: 0, origOffsetY: 0, moved: false });

  const pinchRef = useRef<{
    active: boolean;
    startDist: number;
    startScale: number;
    midX: number;
    midY: number;
  }>({ active: false, startDist: 0, startScale: 60, midX: 0, midY: 0 });

  const fitToView = useCallback(() => {
    const w = size.width;
    const h = size.height;
    if (geometry.walls.length === 0) {
      setView({ scale: 65, offsetX: w / 2, offsetY: h / 2 });
      return;
    }

    const bb = geometry.boundingBox;
    const padMeters = 1.6;
    const spanX = Math.max(1.5, bb.width + padMeters * 2);
    const spanY = Math.max(1.5, bb.height + padMeters * 2);

    const scaleX = w / spanX;
    const scaleY = h / spanY;
    const scale = Math.max(18, Math.min(180, Math.min(scaleX, scaleY)));

    const centerCadX = (bb.minX + bb.maxX) / 2;
    const centerCadY = (bb.minY + bb.maxY) / 2;

    // CAD Y-up to Canvas Y-down: screenX = offsetX + cadX * scale; screenY = offsetY - cadY * scale
    setView({
      scale,
      offsetX: w / 2 - centerCadX * scale,
      offsetY: h / 2 + centerCadY * scale,
    });
  }, [geometry, size.width, size.height]);

  // Measure container cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Auto-fit when compartment or wall count changes
  const wallCount = geometry.walls.length;
  useEffect(() => {
    fitToView();
  }, [compartment.id, wallCount, size.width, size.height, fitToView]);

  // Draw on Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size.width * dpr;
    canvas.height = size.height * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Clear crisp white drafting background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, size.width, size.height);

    const toScreen = (p: Point2D) => ({
      x: view.offsetX + p.x * view.scale,
      y: view.offsetY - p.y * view.scale,
    });

    // Subtle metric blueprint grid (0.5m minor, 1.0m major)
    const stepMinor = 0.5;
    const leftCad = -view.offsetX / view.scale;
    const rightCad = (size.width - view.offsetX) / view.scale;
    const topCad = view.offsetY / view.scale;
    const bottomCad = (view.offsetY - size.height) / view.scale;

    const startX = Math.floor(leftCad / stepMinor) * stepMinor;
    const startY = Math.floor(bottomCad / stepMinor) * stepMinor;

    for (let x = startX; x <= rightCad; x += stepMinor) {
      const sx = view.offsetX + x * view.scale;
      const isMajor = Math.abs(Math.round(x) - x) < 0.01;
      ctx.strokeStyle = isMajor ? 'rgba(11, 79, 138, 0.12)' : 'rgba(11, 79, 138, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, size.height);
      ctx.stroke();
    }

    for (let y = startY; y <= topCad; y += stepMinor) {
      const sy = view.offsetY - y * view.scale;
      const isMajor = Math.abs(Math.round(y) - y) < 0.01;
      ctx.strokeStyle = isMajor ? 'rgba(11, 79, 138, 0.12)' : 'rgba(11, 79, 138, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(size.width, sy);
      ctx.stroke();
    }

    if (geometry.walls.length === 0) {
      ctx.fillStyle = '#4B5563';
      ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Insira a 1ª parede para iniciar o desenho em tempo real', size.width / 2, size.height / 2 - 8);
      ctx.fillStyle = '#6B7280';
      ctx.font = '500 13px "Public Sans", sans-serif';
      ctx.fillText('O traçado segue automaticamente no sentido horário', size.width / 2, size.height / 2 + 16);
      ctx.restore();
      return;
    }

    // 1. Subtle floor fill for closed polygons
    if (geometry.isClosedPolygon && geometry.vertices.length >= 3) {
      ctx.save();
      ctx.beginPath();
      const v0 = toScreen(geometry.vertices[0]);
      ctx.moveTo(v0.x, v0.y);
      for (let i = 1; i < geometry.walls.length; i++) {
        const vi = toScreen(geometry.vertices[i]);
        ctx.lineTo(vi.x, vi.y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(11, 79, 138, 0.04)';
      ctx.fill();
      ctx.restore();
    }

    // 2. Diagonal reference lines
    for (let i = 1; i < geometry.walls.length; i++) {
      const cw = geometry.walls[i];
      if (cw.wall.diagonalToPrev && cw.wall.diagonalToPrev > 0) {
        const pFrom = toScreen(geometry.vertices[i - 1]);
        const pTo = toScreen(cw.innerEnd);
        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = cw.diagonalStatus === 'invalid' ? '#DC2626' : '#0B4F8A';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(pFrom.x, pFrom.y);
        ctx.lineTo(pTo.x, pTo.y);
        ctx.stroke();

        // Diagonal label positioned at 32% to avoid colliding with center room label
        const mx = pFrom.x + (pTo.x - pFrom.x) * 0.32;
        const my = pFrom.y + (pTo.y - pFrom.y) * 0.32;
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255,255,255,0.94)';
        ctx.fillRect(mx - 30, my - 9, 60, 18);
        ctx.fillStyle = cw.diagonalStatus === 'invalid' ? '#DC2626' : '#0B4F8A';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`D ${cw.wall.diagonalToPrev.toFixed(2)}m`, mx, my);
        ctx.restore();
      }
    }

    // 3. Draw double-line hatched walls using Path2D so hatch lines never clobber wall contour
    for (const cw of geometry.walls) {
      const isSelected = selectedWallIndex === cw.index;
      const p1 = toScreen(cw.innerStart);
      const p2 = toScreen(cw.innerEnd);
      const p3 = toScreen(cw.outerEnd);
      const p4 = toScreen(cw.outerStart);

      const wallPath = new Path2D();
      wallPath.moveTo(p1.x, p1.y);
      wallPath.lineTo(p2.x, p2.y);
      wallPath.lineTo(p3.x, p3.y);
      wallPath.lineTo(p4.x, p4.y);
      wallPath.closePath();

      ctx.save();
      // Wall body fill
      ctx.fillStyle = isSelected ? '#DCEBFA' : '#E2E8F0';
      ctx.fill(wallPath);

      // 45-degree technical hatching clipped inside wall polygon
      ctx.save();
      ctx.clip(wallPath);
      const minX = Math.min(p1.x, p2.x, p3.x, p4.x);
      const maxX = Math.max(p1.x, p2.x, p3.x, p4.x);
      const minY = Math.min(p1.y, p2.y, p3.y, p4.y);
      const maxY = Math.max(p1.y, p2.y, p3.y, p4.y);
      ctx.strokeStyle = isSelected ? 'rgba(11, 79, 138, 0.35)' : 'rgba(30, 41, 59, 0.25)';
      ctx.lineWidth = 1;
      const span = maxY - minY;
      for (let hx = minX - span; hx <= maxX + span; hx += 7) {
        ctx.beginPath();
        ctx.moveTo(hx, maxY);
        ctx.lineTo(hx + span, minY);
        ctx.stroke();
      }
      ctx.restore();

      // Wall contour stroke using preserved wallPath
      ctx.strokeStyle = isSelected ? '#0B4F8A' : '#111827';
      ctx.lineWidth = isSelected ? 2.4 : 1.8;
      ctx.stroke(wallPath);
      ctx.restore();
    }

    // Draw directional flow arrow on latest wall while room is still open
    if (geometry.walls.length > 0 && (!geometry.isClosedPolygon || geometry.closureGapM >= 0.05)) {
      const lastWall = geometry.walls[geometry.walls.length - 1];
      const endPt = toScreen(lastWall.innerEnd);
      const dirScreen = { x: lastWall.dir.x, y: -lastWall.dir.y };
      const arrowLen = 11;
      const arrowWidth = 5;
      const basePt = {
        x: endPt.x - dirScreen.x * (arrowLen + 11),
        y: endPt.y - dirScreen.y * (arrowLen + 11),
      };
      const tipPt = {
        x: endPt.x - dirScreen.x * 11,
        y: endPt.y - dirScreen.y * 11,
      };
      const perp = { x: -dirScreen.y, y: dirScreen.x };
      ctx.save();
      ctx.fillStyle = '#C94A00';
      ctx.beginPath();
      ctx.moveTo(tipPt.x, tipPt.y);
      ctx.lineTo(basePt.x + perp.x * arrowWidth, basePt.y + perp.y * arrowWidth);
      ctx.lineTo(basePt.x - perp.x * arrowWidth, basePt.y - perp.y * arrowWidth);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 4. Draw wall elements (Portas, Janelas, Pilares)
    let pCount = 1;
    let jCount = 1;
    let plCount = 1;

    for (const cw of geometry.walls) {
      const t = cw.wall.thickness;
      for (const el of cw.wall.elements) {
        if (el.type === 'porta') {
          const o1 = toScreen({
            x: cw.innerStart.x + cw.dir.x * el.distance,
            y: cw.innerStart.y + cw.dir.y * el.distance,
          });
          const o2 = toScreen({
            x: cw.innerStart.x + cw.dir.x * (el.distance + el.width),
            y: cw.innerStart.y + cw.dir.y * (el.distance + el.width),
          });
          const o3 = toScreen({
            x: cw.innerStart.x + cw.dir.x * (el.distance + el.width) + cw.outNormal.x * t,
            y: cw.innerStart.y + cw.dir.y * (el.distance + el.width) + cw.outNormal.y * t,
          });
          const o4 = toScreen({
            x: cw.innerStart.x + cw.dir.x * el.distance + cw.outNormal.x * t,
            y: cw.innerStart.y + cw.dir.y * el.distance + cw.outNormal.y * t,
          });

          // Clear wall hatch at door opening
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(o1.x, o1.y);
          ctx.lineTo(o2.x, o2.y);
          ctx.lineTo(o3.x, o3.y);
          ctx.lineTo(o4.x, o4.y);
          ctx.closePath();
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();

          // Jambs
          ctx.strokeStyle = '#111827';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(o1.x, o1.y);
          ctx.lineTo(o4.x, o4.y);
          ctx.moveTo(o2.x, o2.y);
          ctx.lineTo(o3.x, o3.y);
          ctx.stroke();

          // Door leaf & swing arc
          const dg = computeDoorGeometry(cw, el);
          const h = toScreen(dg.hinge);
          const tip = toScreen(dg.openTip);
          const radiusPx = el.width * view.scale;

          ctx.strokeStyle = '#C94A00';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(h.x, h.y);
          ctx.lineTo(tip.x, tip.y);
          ctx.stroke();

          // In Canvas Y-down, angles are negated relative to CAD Y-up!
          // So CAD CCW becomes Canvas CW (anticlockwise = false), and vice versa.
          const canvasStart = -dg.startAngleRad;
          const canvasEnd = -dg.endAngleRad;
          const canvasAnticlockwise = dg.sweepCounterClockwise;

          ctx.setLineDash([4, 3]);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(h.x, h.y, radiusPx, canvasStart, canvasEnd, canvasAnticlockwise);
          ctx.stroke();
          ctx.setLineDash([]);

          const tag = el.label || `P${pCount++}`;
          ctx.fillStyle = '#C94A00';
          ctx.font = '700 11px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const lblPt = toScreen(dg.arcMid);
          ctx.fillText(tag, lblPt.x, lblPt.y);
          ctx.restore();
        } else if (el.type === 'janela') {
          const o1 = toScreen({
            x: cw.innerStart.x + cw.dir.x * el.distance,
            y: cw.innerStart.y + cw.dir.y * el.distance,
          });
          const o2 = toScreen({
            x: cw.innerStart.x + cw.dir.x * (el.distance + el.width),
            y: cw.innerStart.y + cw.dir.y * (el.distance + el.width),
          });
          const o3 = toScreen({
            x: cw.innerStart.x + cw.dir.x * (el.distance + el.width) + cw.outNormal.x * t,
            y: cw.innerStart.y + cw.dir.y * (el.distance + el.width) + cw.outNormal.y * t,
          });
          const o4 = toScreen({
            x: cw.innerStart.x + cw.dir.x * el.distance + cw.outNormal.x * t,
            y: cw.innerStart.y + cw.dir.y * el.distance + cw.outNormal.y * t,
          });

          ctx.save();
          ctx.beginPath();
          ctx.moveTo(o1.x, o1.y);
          ctx.lineTo(o2.x, o2.y);
          ctx.lineTo(o3.x, o3.y);
          ctx.lineTo(o4.x, o4.y);
          ctx.closePath();
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#0B4F8A';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Double glazing lines inside wall
          const g1a = toScreen({
            x: cw.innerStart.x + cw.dir.x * el.distance + cw.outNormal.x * (t * 0.35),
            y: cw.innerStart.y + cw.dir.y * el.distance + cw.outNormal.y * (t * 0.35),
          });
          const g1b = toScreen({
            x: cw.innerStart.x + cw.dir.x * (el.distance + el.width) + cw.outNormal.x * (t * 0.35),
            y: cw.innerStart.y + cw.dir.y * (el.distance + el.width) + cw.outNormal.y * (t * 0.35),
          });
          const g2a = toScreen({
            x: cw.innerStart.x + cw.dir.x * el.distance + cw.outNormal.x * (t * 0.65),
            y: cw.innerStart.y + cw.dir.y * el.distance + cw.outNormal.y * (t * 0.65),
          });
          const g2b = toScreen({
            x: cw.innerStart.x + cw.dir.x * (el.distance + el.width) + cw.outNormal.x * (t * 0.65),
            y: cw.innerStart.y + cw.dir.y * (el.distance + el.width) + cw.outNormal.y * (t * 0.65),
          });

          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(g1a.x, g1a.y);
          ctx.lineTo(g1b.x, g1b.y);
          ctx.moveTo(g2a.x, g2a.y);
          ctx.lineTo(g2b.x, g2b.y);
          ctx.stroke();

          const tag = el.label || `J${jCount++}`;
          const jLabelPt = toScreen({
            x: cw.innerStart.x + cw.dir.x * (el.distance + el.width / 2) + cw.outNormal.x * (t + 0.22),
            y: cw.innerStart.y + cw.dir.y * (el.distance + el.width / 2) + cw.outNormal.y * (t + 0.22),
          });
          ctx.fillStyle = '#0B4F8A';
          ctx.font = '700 11px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tag, jLabelPt.x, jLabelPt.y);
          ctx.restore();
        } else if (el.type === 'pilar') {
          const p0 = toScreen({
            x: cw.innerStart.x + cw.dir.x * el.distance,
            y: cw.innerStart.y + cw.dir.y * el.distance,
          });
          const p1 = toScreen({
            x: cw.innerStart.x + cw.dir.x * (el.distance + el.width),
            y: cw.innerStart.y + cw.dir.y * (el.distance + el.width),
          });
          const p2 = toScreen({
            x: cw.innerStart.x + cw.dir.x * (el.distance + el.width) + cw.inNormal.x * el.depth,
            y: cw.innerStart.y + cw.dir.y * (el.distance + el.width) + cw.inNormal.y * el.depth,
          });
          const p3 = toScreen({
            x: cw.innerStart.x + cw.dir.x * el.distance + cw.inNormal.x * el.depth,
            y: cw.innerStart.y + cw.dir.y * el.distance + cw.inNormal.y * el.depth,
          });

          ctx.save();
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.lineTo(p3.x, p3.y);
          ctx.closePath();
          ctx.fillStyle = '#374151';
          ctx.fill();
          ctx.strokeStyle = '#111827';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          const tag = el.label || `PL${plCount++}`;
          ctx.fillStyle = '#111827';
          ctx.font = '700 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tag, (p0.x + p2.x) / 2, (p0.y + p2.y) / 2 + 12);
          ctx.restore();
        }
      }
    }

    // 5. Automatic internal & external dimensions in meters
    if (showDimensions) {
      ctx.save();
      for (const cw of geometry.walls) {
        const dimDist = 0.34;
        const d1 = toScreen({
          x: cw.innerStart.x + cw.inNormal.x * dimDist,
          y: cw.innerStart.y + cw.inNormal.y * dimDist,
        });
        const d2 = toScreen({
          x: cw.innerEnd.x + cw.inNormal.x * dimDist,
          y: cw.innerEnd.y + cw.inNormal.y * dimDist,
        });

        const e1a = toScreen({
          x: cw.innerStart.x + cw.inNormal.x * 0.08,
          y: cw.innerStart.y + cw.inNormal.y * 0.08,
        });
        const e1b = toScreen({
          x: cw.innerStart.x + cw.inNormal.x * (dimDist + 0.08),
          y: cw.innerStart.y + cw.inNormal.y * (dimDist + 0.08),
        });
        const e2a = toScreen({
          x: cw.innerEnd.x + cw.inNormal.x * 0.08,
          y: cw.innerEnd.y + cw.inNormal.y * 0.08,
        });
        const e2b = toScreen({
          x: cw.innerEnd.x + cw.inNormal.x * (dimDist + 0.08),
          y: cw.innerEnd.y + cw.inNormal.y * (dimDist + 0.08),
        });

        ctx.strokeStyle = '#4B5563';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(d1.x, d1.y);
        ctx.lineTo(d2.x, d2.y);
        ctx.moveTo(e1a.x, e1a.y);
        ctx.lineTo(e1b.x, e1b.y);
        ctx.moveTo(e2a.x, e2a.y);
        ctx.lineTo(e2b.x, e2b.y);
        ctx.stroke();

        // Architectural 45° tick marks
        const tick = 4;
        ctx.beginPath();
        ctx.moveTo(d1.x - tick, d1.y + tick);
        ctx.lineTo(d1.x + tick, d1.y - tick);
        ctx.moveTo(d2.x - tick, d2.y + tick);
        ctx.lineTo(d2.x + tick, d2.y - tick);
        ctx.stroke();

        // Dimension label
        const mx = (d1.x + d2.x) / 2;
        const my = (d1.y + d2.y) / 2;
        const isSelected = selectedWallIndex === cw.index;
        const label = `P${cw.index + 1}: ${cw.wall.length.toFixed(2)}m`;

        ctx.font = '700 11px "JetBrains Mono", monospace';
        const textW = ctx.measureText(label).width + 8;
        ctx.fillStyle = isSelected ? '#0B4F8A' : 'rgba(255,255,255,0.92)';
        ctx.fillRect(mx - textW / 2, my - 9, textW, 18);
        if (!isSelected) {
          ctx.strokeStyle = '#CBD5E1';
          ctx.strokeRect(mx - textW / 2, my - 9, textW, 18);
        }
        ctx.fillStyle = isSelected ? '#FFFFFF' : '#111827';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, mx, my);
      }

      // External overall bounding dimensions
      const bb = geometry.boundingBox;
      const extTopY = bb.maxY + 0.55;
      const extRightX = bb.maxX + 0.55;

      const t1 = toScreen({ x: bb.minX, y: extTopY });
      const t2 = toScreen({ x: bb.maxX, y: extTopY });
      ctx.strokeStyle = '#0B4F8A';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(t1.x, t1.y);
      ctx.lineTo(t2.x, t2.y);
      ctx.moveTo(t1.x, t1.y - 5);
      ctx.lineTo(t1.x, t1.y + 5);
      ctx.moveTo(t2.x, t2.y - 5);
      ctx.lineTo(t2.x, t2.y + 5);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect((t1.x + t2.x) / 2 - 34, t1.y - 9, 68, 18);
      ctx.fillStyle = '#0B4F8A';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${bb.width.toFixed(2)} m`, (t1.x + t2.x) / 2, t1.y);

      const r1 = toScreen({ x: extRightX, y: bb.minY });
      const r2 = toScreen({ x: extRightX, y: bb.maxY });
      ctx.beginPath();
      ctx.moveTo(r1.x, r1.y);
      ctx.lineTo(r2.x, r2.y);
      ctx.moveTo(r1.x - 5, r1.y);
      ctx.lineTo(r1.x + 5, r1.y);
      ctx.moveTo(r2.x - 5, r2.y);
      ctx.lineTo(r2.x + 5, r2.y);
      ctx.stroke();

      ctx.save();
      ctx.translate(r1.x, (r1.y + r2.y) / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(-34, -9, 68, 18);
      ctx.fillStyle = '#0B4F8A';
      ctx.fillText(`${bb.height.toFixed(2)} m`, 0, 0);
      ctx.restore();
      ctx.restore();
    }

    // 6. Corner vertex badges (A, B, C, D...)
    for (let i = 0; i < geometry.vertices.length; i++) {
      // Avoid overlapping final vertex with A when closed closely
      if (
        i === geometry.vertices.length - 1 &&
        geometry.isClosedPolygon &&
        geometry.closureGapM < 0.05
      ) {
        continue;
      }
      const pt = toScreen(geometry.vertices[i]);
      ctx.save();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 10, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? '#C94A00' : '#111827';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(getCornerLetter(i), pt.x, pt.y + 0.5);
      ctx.restore();
    }

    // 7. Room title & area in center
    if (geometry.walls.length >= 2) {
      const bb = geometry.boundingBox;
      const center = toScreen({
        x: (bb.minX + bb.maxX) / 2,
        y: (bb.minY + bb.maxY) / 2,
      });
      ctx.save();
      ctx.fillStyle = '#111827';
      ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(compartment.name.toUpperCase(), center.x, center.y - 8);
      if (geometry.floorAreaM2 > 0) {
        ctx.fillStyle = '#0B4F8A';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.fillText(`${geometry.floorAreaM2.toFixed(2)} m²`, center.x, center.y + 10);
      }
      ctx.restore();
    }

    ctx.restore();
  }, [compartment.name, geometry, selectedWallIndex, showDimensions, size, view]);

  // Pointer Pan + Click wall selection
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return; // Touch handled by touch events for pinch+pan
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: view.offsetX,
      origOffsetY: view.offsetY,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) {
      dragRef.current.moved = true;
    }
    setView((prev) => ({
      ...prev,
      offsetX: dragRef.current.origOffsetX + dx,
      offsetY: dragRef.current.origOffsetY + dy,
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (!wasMoved && onSelectWall && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const cadX = (sx - view.offsetX) / view.scale;
      const cadY = (view.offsetY - sy) / view.scale;

      // Hit-test nearest wall
      let bestIdx: number | null = null;
      let bestDist = 0.45; // meters tolerance
      for (const cw of geometry.walls) {
        const ax = cw.innerStart.x;
        const ay = cw.innerStart.y;
        const bx = cw.innerEnd.x;
        const by = cw.innerEnd.y;
        const abx = bx - ax;
        const aby = by - ay;
        const abLenSq = abx * abx + aby * aby || 1;
        const t = Math.max(0, Math.min(1, ((cadX - ax) * abx + (cadY - ay) * aby) / abLenSq));
        const px = ax + t * abx;
        const py = ay + t * aby;
        const dist = Math.hypot(cadX - px, cadY - py);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = cw.index;
        }
      }
      if (bestIdx !== null) {
        onSelectWall(bestIdx);
      }
    }
  };

  // Touch events for 1-finger pan and 2-finger pinch zoom
  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 1) {
      pinchRef.current.active = false;
      dragRef.current = {
        active: true,
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        origOffsetX: view.offsetX,
        origOffsetY: view.offsetY,
        moved: false,
      };
    } else if (e.touches.length === 2) {
      dragRef.current.active = false;
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const rect = e.currentTarget.getBoundingClientRect();
      pinchRef.current = {
        active: true,
        startDist: Math.max(10, dist),
        startScale: view.scale,
        midX: (t1.clientX + t2.clientX) / 2 - rect.left,
        midY: (t1.clientY + t2.clientY) / 2 - rect.top,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 1 && dragRef.current.active) {
      const dx = e.touches[0].clientX - dragRef.current.startX;
      const dy = e.touches[0].clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
      setView((prev) => ({
        ...prev,
        offsetX: dragRef.current.origOffsetX + dx,
        offsetY: dragRef.current.origOffsetY + dy,
      }));
    } else if (e.touches.length === 2 && pinchRef.current.active) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const ratio = dist / pinchRef.current.startDist;
      const nextScale = Math.max(15, Math.min(260, pinchRef.current.startScale * ratio));
      setView((prev) => {
        const cadX = (pinchRef.current.midX - prev.offsetX) / prev.scale;
        const cadY = (prev.offsetY - pinchRef.current.midY) / prev.scale;
        return {
          scale: nextScale,
          offsetX: pinchRef.current.midX - cadX * nextScale,
          offsetY: pinchRef.current.midY + cadY * nextScale,
        };
      });
    }
  };

  const handleTouchEnd = () => {
    dragRef.current.active = false;
    pinchRef.current.active = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    setView((prev) => {
      const nextScale = Math.max(15, Math.min(260, prev.scale * factor));
      const cadX = (mx - prev.offsetX) / prev.scale;
      const cadY = (prev.offsetY - my) / prev.scale;
      return {
        scale: nextScale,
        offsetX: mx - cadX * nextScale,
        offsetY: my + cadY * nextScale,
      };
    });
  };

  const zoomBy = (factor: number) => {
    const cx = size.width / 2;
    const cy = size.height / 2;
    setView((prev) => {
      const nextScale = Math.max(15, Math.min(260, prev.scale * factor));
      const cadX = (cx - prev.offsetX) / prev.scale;
      const cadY = (prev.offsetY - cy) / prev.scale;
      return {
        scale: nextScale,
        offsetX: cx - cadX * nextScale,
        offsetY: cy + cadY * nextScale,
      };
    });
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[300px] sm:h-[380px] lg:h-[520px] rounded-xl border border-[#D1D8E0] bg-white overflow-hidden select-none touch-none"
    >
      <canvas
        ref={canvasRef}
        data-testid="floorplan-canvas"
        data-walls-count={geometry.walls.length}
        data-area-m2={geometry.floorAreaM2.toFixed(2)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onWheel={handleWheel}
        className="w-full h-full block cursor-grab active:cursor-grabbing"
      />

      {/* Canvas Floating Toolbar (Top Right) */}
      <div className="absolute top-3 right-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setShowDimensions((d) => !d)}
          aria-label={showDimensions ? 'Ocultar cotas' : 'Mostrar cotas'}
          title={showDimensions ? 'Ocultar cotas' : 'Mostrar cotas'}
          className={`min-h-[44px] min-w-[44px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors ${
            showDimensions
              ? 'border-[#0B4F8A] bg-[#EAF2FA] text-[#0B4F8A]'
              : 'border-[#D1D8E0] bg-white text-[#374151]'
          }`}
        >
          {showDimensions ? <Eye className="w-4 h-4" aria-hidden="true" /> : <EyeOff className="w-4 h-4" aria-hidden="true" />}
          <span className="hidden sm:inline">Cotas</span>
        </button>

        <button
          type="button"
          onClick={() => zoomBy(1.2)}
          aria-label="Aumentar zoom"
          className="min-h-[44px] min-w-[44px] rounded-lg border border-[#D1D8E0] bg-white text-[#111827] inline-flex items-center justify-center shadow-sm hover:bg-[#F8FAFC]"
        >
          <ZoomIn className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => zoomBy(0.83)}
          aria-label="Diminuir zoom"
          className="min-h-[44px] min-w-[44px] rounded-lg border border-[#D1D8E0] bg-white text-[#111827] inline-flex items-center justify-center shadow-sm hover:bg-[#F8FAFC]"
        >
          <ZoomOut className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={fitToView}
          aria-label="Enquadrar planta"
          title="Enquadrar planta"
          className="min-h-[44px] min-w-[44px] rounded-lg border border-[#D1D8E0] bg-white text-[#111827] inline-flex items-center justify-center shadow-sm hover:bg-[#F8FAFC]"
        >
          <Maximize2 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Interactive hint */}
      <div className="pointer-events-none absolute bottom-2.5 left-3 text-[11px] font-medium text-[#4B5563] bg-white/90 px-2 py-0.5 rounded border border-[#E5E7EB]">
        Arraste para mover · Pinça ou roda para zoom · Toque na parede para selecionar
      </div>
    </div>
  );
};
