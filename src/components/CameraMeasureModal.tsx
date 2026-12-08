import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  X,
  RotateCcw,
  RotateCw,
  ArrowUp,
  Check,
  Crosshair,
  Ruler,
  Compass,
  RefreshCw,
  Undo2,
} from 'lucide-react';
import {
  canAutoDetectTurn,
  computePixelScaleWallLength,
  computeTrigonometricWallMeasurement,
  detectTurnFromWallHeadings,
  distanceToFloorPoint,
  nudgeLengthMeters,
  type HeadingSource,
  type SensorSightPoint,
  type TurnDirection,
} from '../domain/cameraMeasure';
import { computeCompartmentGeometry, toDisplayValue } from '../domain/geometry';
import type { Compartment, Point2D, UnitMode } from '../domain/types';

export interface CameraWallResult {
  lengthM: number;
  turnAngleDeg: number;
  compassHeadingDeg?: number;
  compassHeadingSource?: HeadingSource;
}

interface CameraMeasureModalProps {
  compartment: Compartment;
  unit: UnitMode;
  targetWallIndex: number;
  previousWallHeadingDeg?: number;
  previousWallHeadingSource?: HeadingSource;
  onClose: () => void;
  onConfirmWall: (result: CameraWallResult, keepMeasuringNext: boolean) => void;
}

type MeasureMode = 'sensor' | 'optical';

export const CameraMeasureModal: React.FC<CameraMeasureModalProps> = ({
  compartment,
  unit,
  targetWallIndex,
  previousWallHeadingDeg,
  previousWallHeadingSource,
  onClose,
  onConfirmWall,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraStatus, setCameraStatus] = useState<'loading' | 'active' | 'unavailable'>('loading');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [mode, setMode] = useState<MeasureMode>('sensor');

  // Sensor state (DeviceOrientation)
  const [sensorAvailable, setSensorAvailable] = useState(false);
  const [livePitchDeg, setLivePitchDeg] = useState(55);
  const [liveAzimuthDeg, setLiveAzimuthDeg] = useState(
    previousWallHeadingDeg !== undefined ? (previousWallHeadingDeg + 90) % 360 : 0
  );
  const [needsIOSPermission, setNeedsIOSPermission] = useState(false);

  // Mode 1: Sensor Sighting state
  const [cameraHeightM, setCameraHeightM] = useState(1.5);
  const [sight1, setSight1] = useState<SensorSightPoint | null>(null);
  const [sight2, setSight2] = useState<SensorSightPoint | null>(null);

  // Mode 2: 2-Point Optical Reference state
  const [refPreset, setRefPreset] = useState<string>('1.0');
  const [customRefInput, setCustomRefInput] = useState<string>('1.20');
  const refLengthM = useMemo(() => {
    if (refPreset === 'custom') {
      const parsed = parseFloat(customRefInput.replace(',', '.'));
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 1.0;
    }
    return parseFloat(refPreset) || 1.0;
  }, [customRefInput, refPreset]);

  const [opticalStage, setOpticalStage] = useState<'ref1' | 'ref2' | 'wall1' | 'wall2' | 'done'>('ref1');
  const [refPt1, setRefPt1] = useState<Point2D | null>(null);
  const [refPt2, setRefPt2] = useState<Point2D | null>(null);
  const [wallPt1, setWallPt1] = useState<Point2D | null>(null);
  const [wallPt2, setWallPt2] = useState<Point2D | null>(null);

  // Measured length & turn direction
  const [measuredLengthM, setMeasuredLengthM] = useState<number | null>(null);
  const [measuredHeadingDeg, setMeasuredHeadingDeg] = useState<number | undefined>(undefined);
  const [turnDirection, setTurnDirection] = useState<TurnDirection>(
    compartment.spaceType === 'fachada' ? 'reto' : 'direita'
  );
  const [detectedTurnLabel, setDetectedTurnLabel] = useState<string | null>(null);
  const [useExactAngle, setUseExactAngle] = useState(false);
  const [exactAngleDeg, setExactAngleDeg] = useState<number>(90);

  // Start rear camera
  const startCamera = async () => {
    setCameraStatus('loading');
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraStatus('unavailable');
      setCameraError('Câmera indisponível neste navegador. Use a escala na tela ou informe o azimute.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setCameraStatus('active');
    } catch {
      setCameraStatus('unavailable');
      setCameraError(
        'Não foi possível abrir a câmera traseira aqui. Verifique permissões ou use a escala na tela.'
      );
    }
  };

  useEffect(() => {
    startCamera();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  // Orientation sensor listener
  useEffect(() => {
    const devOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (devOrient && typeof devOrient.requestPermission === 'function') {
      setNeedsIOSPermission(true);
    }

    const handleOrientation = (ev: DeviceOrientationEvent) => {
      if (ev.beta === null && ev.alpha === null) return;
      setSensorAvailable(true);
      if (typeof ev.beta === 'number' && Number.isFinite(ev.beta)) {
        setLivePitchDeg(Math.max(5, Math.min(85, Math.round(ev.beta * 10) / 10)));
      }
      const webkitHeading = (ev as unknown as { webkitCompassHeading?: number }).webkitCompassHeading;
      if (typeof webkitHeading === 'number' && Number.isFinite(webkitHeading)) {
        setLiveAzimuthDeg(Math.round(webkitHeading * 10) / 10);
      } else if (typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
        const cw = (360 - ev.alpha) % 360;
        setLiveAzimuthDeg(Math.round(cw * 10) / 10);
      }
    };

    window.addEventListener('deviceorientationabsolute', handleOrientation as EventListener);
    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('deviceorientationabsolute', handleOrientation as EventListener);
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, []);

  // Recalculate optical measurement whenever reference length changes after points are placed
  useEffect(() => {
    if (mode === 'optical' && opticalStage === 'done' && refPt1 && refPt2 && wallPt1 && wallPt2) {
      const len = computePixelScaleWallLength(refPt1, refPt2, refLengthM, wallPt1, wallPt2);
      if (len && len > 0) {
        setMeasuredLengthM(len);
      }
    }
  }, [mode, opticalStage, refLengthM, refPt1, refPt2, wallPt1, wallPt2]);

  const requestIOSSensorPermission = async () => {
    const devOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (devOrient && typeof devOrient.requestPermission === 'function') {
      try {
        const res = await devOrient.requestPermission();
        if (res === 'granted') {
          setNeedsIOSPermission(false);
        }
      } catch {
        // Ignore
      }
    }
  };

  // Live panning preview after Corner 1 is sighted and before Corner 2 is locked
  const livePanPreview = useMemo(() => {
    if (mode !== 'sensor' || !sight1 || sight2) return null;
    const calc = computeTrigonometricWallMeasurement(cameraHeightM, sight1, {
      pitchDeg: livePitchDeg,
      azimuthDeg: liveAzimuthDeg,
    });
    let detected: ReturnType<typeof detectTurnFromWallHeadings> | null = null;
    if (
      targetWallIndex >= 1 &&
      canAutoDetectTurn(previousWallHeadingDeg, previousWallHeadingSource, 'wall')
    ) {
      detected = detectTurnFromWallHeadings(previousWallHeadingDeg!, calc.wallAzimuthDeg, true);
    }
    return { calc, detected };
  }, [
    cameraHeightM,
    liveAzimuthDeg,
    livePitchDeg,
    mode,
    previousWallHeadingDeg,
    previousWallHeadingSource,
    sight1,
    sight2,
    targetWallIndex,
  ]);

  // Sensor capture handlers
  const handleCaptureSight1 = () => {
    const p1: SensorSightPoint = { pitchDeg: livePitchDeg, azimuthDeg: liveAzimuthDeg };
    setSight1(p1);
    setSight2(null);
    setMeasuredLengthM(null);
    setDetectedTurnLabel(null);
  };

  const handleCaptureSight2 = () => {
    if (!sight1) return;
    const p2: SensorSightPoint = { pitchDeg: livePitchDeg, azimuthDeg: liveAzimuthDeg };
    setSight2(p2);

    const calc = computeTrigonometricWallMeasurement(cameraHeightM, sight1, p2);
    setMeasuredLengthM(calc.lengthM);
    setMeasuredHeadingDeg(calc.wallAzimuthDeg);

    if (
      targetWallIndex >= 1 &&
      canAutoDetectTurn(previousWallHeadingDeg, previousWallHeadingSource, 'wall')
    ) {
      const turn = detectTurnFromWallHeadings(previousWallHeadingDeg!, calc.wallAzimuthDeg, true);
      setTurnDirection(turn.direction);
      setExactAngleDeg(Math.round(turn.rawDeltaDeg));
      setDetectedTurnLabel(turn.label);
    }
  };

  // Optical 2-point tap handler
  const handleViewfinderTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (mode !== 'optical' || !overlayRef.current) return;
    const rect = overlayRef.current.getBoundingClientRect();
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };

    if (opticalStage === 'ref1') {
      setRefPt1(pt);
      setOpticalStage('ref2');
    } else if (opticalStage === 'ref2') {
      setRefPt2(pt);
      setOpticalStage('wall1');
    } else if (opticalStage === 'wall1') {
      setWallPt1(pt);
      setOpticalStage('wall2');
    } else if (opticalStage === 'wall2' && refPt1 && refPt2 && wallPt1) {
      setWallPt2(pt);
      setOpticalStage('done');
      const len = computePixelScaleWallLength(refPt1, refPt2, refLengthM, wallPt1, pt);
      if (len && len > 0) {
        setMeasuredLengthM(len);
        setMeasuredHeadingDeg(sensorAvailable ? liveAzimuthDeg : undefined);
        if (
          sensorAvailable &&
          targetWallIndex >= 1 &&
          canAutoDetectTurn(previousWallHeadingDeg, previousWallHeadingSource, 'facing')
        ) {
          const turn = detectTurnFromWallHeadings(previousWallHeadingDeg!, liveAzimuthDeg, true);
          setTurnDirection(turn.direction);
          setExactAngleDeg(Math.round(turn.rawDeltaDeg));
          setDetectedTurnLabel(turn.label);
        }
      }
    }
  };

  const handleUndoOpticalPoint = () => {
    if (opticalStage === 'done') {
      setWallPt2(null);
      setMeasuredLengthM(null);
      setOpticalStage('wall2');
    } else if (opticalStage === 'wall2') {
      setWallPt1(null);
      setOpticalStage('wall1');
    } else if (opticalStage === 'wall1') {
      setRefPt2(null);
      setOpticalStage('ref2');
    } else if (opticalStage === 'ref2') {
      setRefPt1(null);
      setOpticalStage('ref1');
    }
  };

  const resetMeasurement = () => {
    setSight1(null);
    setSight2(null);
    setRefPt1(null);
    setRefPt2(null);
    setWallPt1(null);
    setWallPt2(null);
    setOpticalStage('ref1');
    setMeasuredLengthM(null);
    setDetectedTurnLabel(null);
    setUseExactAngle(false);
  };

  const activeTurnDirection =
    measuredLengthM !== null || !livePanPreview?.detected
      ? turnDirection
      : livePanPreview.detected.direction;

  const resolvedTurnAngleDeg =
    targetWallIndex === 0
      ? 0
      : useExactAngle
      ? exactAngleDeg
      : activeTurnDirection === 'direita'
      ? 90
      : activeTurnDirection === 'esquerda'
      ? -90
      : 0;

  const previewLengthM =
    measuredLengthM && measuredLengthM > 0
      ? measuredLengthM
      : livePanPreview && livePanPreview.calc.lengthM > 0.05
      ? livePanPreview.calc.lengthM
      : null;

  const isLivePreviewUnconfirmed = measuredLengthM === null && previewLengthM !== null;

  // Mini floor-plan preview SVG showing walls so far + candidate next wall direction
  const miniPreview = useMemo(() => {
    const previewWalls = [...compartment.walls];
    if (previewLengthM && previewLengthM > 0) {
      previewWalls.push({
        id: 'preview',
        length: previewLengthM,
        thickness: compartment.defaultThickness,
        turnAngleDeg: resolvedTurnAngleDeg,
        elements: [],
      });
    }
    const g = computeCompartmentGeometry({ ...compartment, walls: previewWalls });
    if (g.vertices.length < 2) return null;
    const bb = g.boundingBox;
    const span = Math.max(bb.width, bb.height, 2);
    const pad = span * 0.24;
    const lastIdx = g.vertices.length - 1;
    const origin = g.vertices[0];
    const currentEnd = g.vertices[lastIdx];
    const currentStart = g.vertices[lastIdx - 1];
    const segLen = Math.hypot(currentEnd.x - currentStart.x, currentEnd.y - currentStart.y) || 1;
    const ux = (currentEnd.x - currentStart.x) / segLen;
    const uy = (currentEnd.y - currentStart.y) / segLen;
    const arrowSize = span * 0.08;
    // Arrowhead coordinates in SVG Y-down (-y)
    const tipX = currentEnd.x;
    const tipY = -currentEnd.y;
    const backX = currentEnd.x - ux * arrowSize;
    const backY = -(currentEnd.y - uy * arrowSize);
    const perpX = -uy * arrowSize * 0.55;
    const perpY = -ux * arrowSize * 0.55;

    return {
      vertices: g.vertices,
      origin,
      currentEnd,
      arrowPoints: `${tipX},${tipY} ${backX + perpX},${backY - perpY} ${backX - perpX},${backY + perpY}`,
      dotRadius: span * 0.04,
      viewBox: `${bb.minX - pad} ${-(bb.maxY + pad)} ${span + pad * 2} ${span + pad * 2}`,
      hasCandidate: Boolean(previewLengthM && previewLengthM > 0),
    };
  }, [compartment, previewLengthM, resolvedTurnAngleDeg]);

  const handleConfirm = (keepMeasuringNext: boolean) => {
    if (!measuredLengthM || measuredLengthM <= 0) return;
    const source: HeadingSource = mode === 'sensor' ? 'wall' : 'facing';
    onConfirmWall(
      {
        lengthM: measuredLengthM,
        turnAngleDeg: resolvedTurnAngleDeg,
        compassHeadingDeg: measuredHeadingDeg ?? (sensorAvailable ? liveAzimuthDeg : undefined),
        compassHeadingSource: source,
      },
      keepMeasuringNext
    );
    resetMeasurement();
  };

  const liveFloorDistM = distanceToFloorPoint(cameraHeightM, livePitchDeg);
  const opticalRefMid =
    refPt1 && refPt2 ? { x: (refPt1.x + refPt2.x) / 2, y: (refPt1.y + refPt2.y) / 2 } : null;
  const opticalWallMid =
    wallPt1 && wallPt2 ? { x: (wallPt1.x + wallPt2.x) / 2, y: (wallPt1.y + wallPt2.y) / 2 } : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0F172A] text-white">
      {/* Compact Camera Top Bar */}
      <header className="h-14 px-3 sm:px-5 bg-[#111827] border-b border-[#1E293B] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Camera className="w-5 h-5 text-[#E85D04] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold truncate">
              Medir Parede {targetWallIndex + 1} com Câmera
            </h2>
            <p className="text-[11px] text-[#94A3B8] truncate">
              {compartment.name} · Auto-detecção Direita / Esquerda
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar câmera"
          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg bg-[#1E293B] text-white hover:bg-[#334155]"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </header>

      {/* Mode Switcher */}
      <div className="px-3 py-2 bg-[#111827] border-b border-[#1E293B] flex items-center justify-center shrink-0">
        <div className="grid grid-cols-2 gap-1.5 w-full max-w-md">
          <button
            type="button"
            onClick={() => {
              setMode('sensor');
              resetMeasurement();
            }}
            className={`min-h-[40px] rounded-lg px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
              mode === 'sensor' ? 'bg-[#0B4F8A] text-white' : 'bg-[#1E293B] text-[#CBD5E1]'
            }`}
          >
            <Compass className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Mira por Sensor</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('optical');
              resetMeasurement();
            }}
            className={`min-h-[40px] rounded-lg px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
              mode === 'optical' ? 'bg-[#0B4F8A] text-white' : 'bg-[#1E293B] text-[#CBD5E1]'
            }`}
          >
            <Ruler className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Escala na Tela (2 Pts)</span>
          </button>
        </div>
      </div>

      {/* Live Viewfinder Area */}
      <div className="relative flex-1 min-h-[240px] bg-[#0B1120] overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${cameraStatus === 'active' ? 'opacity-100' : 'opacity-0'}`}
        />

        {/* Compact bottom status banner when camera stream is unavailable */}
        {cameraStatus !== 'active' && (
          <div className="pointer-events-auto absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#334155] bg-[#111827]/90 px-3.5 py-2.5 backdrop-blur-sm">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <Camera className="w-4 h-4 text-[#94A3B8] shrink-0" aria-hidden="true" />
              <p className="text-xs text-[#E2E8F0] leading-snug">
                {cameraStatus === 'loading' ? 'Iniciando câmera traseira...' : cameraError}
              </p>
            </div>
            {cameraStatus === 'unavailable' && (
              <button
                type="button"
                onClick={startCamera}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[#334155] bg-[#1E293B] px-3 text-xs font-bold text-white hover:bg-[#334155] whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tentar Ligar Câmera</span>
              </button>
            )}
          </div>
        )}

        {/* Interactive Overlay Layer */}
        <div
          ref={overlayRef}
          onClick={handleViewfinderTap}
          className={`absolute inset-0 z-10 ${mode === 'optical' ? 'cursor-crosshair' : 'pointer-events-none'}`}
        >
          {/* Sensor Mode Crosshair + Targeting Hint */}
          {mode === 'sensor' && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="relative flex flex-col items-center justify-center">
                <span className="mb-2 whitespace-nowrap rounded-md bg-black/75 border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-[#F8FAFC]">
                  {!sight1
                    ? 'Aponte a mira para o RODAPÉ do Canto Inicial'
                    : !sight2
                    ? 'Gire até o RODAPÉ do Canto Final e confirme'
                    : 'Parede capturada · Confira o formato da planta'}
                </span>
                <Crosshair className="w-12 h-12 text-[#E85D04] drop-shadow" aria-hidden="true" />
                <span className="mt-2 whitespace-nowrap rounded bg-black/75 px-2.5 py-1 text-[11px] font-mono text-white">
                  Piso: {liveFloorDistM.toFixed(2)} m · Incl.: {livePitchDeg.toFixed(0)}° · Azimute: {liveAzimuthDeg.toFixed(0)}°
                </span>
              </div>
            </div>
          )}

          {/* Optical 2-point SVG lines + labels */}
          {mode === 'optical' && (
            <svg className="w-full h-full pointer-events-none">
              {refPt1 && (
                <circle cx={refPt1.x} cy={refPt1.y} r="7" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="2" />
              )}
              {refPt2 && (
                <circle cx={refPt2.x} cy={refPt2.y} r="7" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="2" />
              )}
              {refPt1 && refPt2 && (
                <line
                  x1={refPt1.x}
                  y1={refPt1.y}
                  x2={refPt2.x}
                  y2={refPt2.y}
                  stroke="#38BDF8"
                  strokeWidth="3"
                  strokeDasharray="6 4"
                />
              )}
              {opticalRefMid && (
                <g transform={`translate(${opticalRefMid.x}, ${opticalRefMid.y - 16})`}>
                  <rect x="-42" y="-11" width="84" height="20" rx="5" fill="#0F172A" fillOpacity="0.88" stroke="#38BDF8" />
                  <text
                    x="0"
                    y="2"
                    textAnchor="middle"
                    fill="#38BDF8"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="700"
                  >
                    Ref: {refLengthM.toFixed(2)} m
                  </text>
                </g>
              )}

              {wallPt1 && (
                <circle cx={wallPt1.x} cy={wallPt1.y} r="8" fill="#E85D04" stroke="#FFFFFF" strokeWidth="2" />
              )}
              {wallPt2 && (
                <circle cx={wallPt2.x} cy={wallPt2.y} r="8" fill="#E85D04" stroke="#FFFFFF" strokeWidth="2" />
              )}
              {wallPt1 && wallPt2 && (
                <line
                  x1={wallPt1.x}
                  y1={wallPt1.y}
                  x2={wallPt2.x}
                  y2={wallPt2.y}
                  stroke="#E85D04"
                  strokeWidth="3.5"
                />
              )}
              {opticalWallMid && measuredLengthM !== null && (
                <g transform={`translate(${opticalWallMid.x}, ${opticalWallMid.y - 16})`}>
                  <rect x="-44" y="-12" width="88" height="22" rx="5" fill="#C94A00" stroke="#FFFFFF" strokeWidth="1" />
                  <text
                    x="0"
                    y="3"
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="12"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="700"
                  >
                    {toDisplayValue(measuredLengthM, unit)} {unit}
                  </text>
                </g>
              )}
            </svg>
          )}
        </div>

        {/* Mini Live Floor Plan Shape Preview (Top-Left of Viewfinder) */}
        {miniPreview && (
          <div className="pointer-events-none absolute top-3 left-3 z-20 w-32 h-32 rounded-xl bg-white/95 border border-[#D1D8E0] p-1.5 shadow-lg">
            <div className="text-[10px] font-bold text-[#0B4F8A] text-center mb-0.5">
              Formato da Planta
            </div>
            <svg viewBox={miniPreview.viewBox} className="w-full h-24">
              {miniPreview.vertices.slice(0, -1).map((pt, idx) => {
                const next = miniPreview.vertices[idx + 1];
                const isLast = miniPreview.hasCandidate && idx === miniPreview.vertices.length - 2;
                return (
                  <line
                    key={idx}
                    x1={pt.x}
                    y1={-pt.y}
                    x2={next.x}
                    y2={-next.y}
                    stroke={isLast ? '#C94A00' : '#0B4F8A'}
                    strokeWidth={isLast ? '0.28' : '0.22'}
                    strokeDasharray={isLast && isLivePreviewUnconfirmed ? '0.35 0.25' : undefined}
                    strokeLinecap="round"
                  />
                );
              })}
              {/* Origin A dot */}
              <circle
                cx={miniPreview.origin.x}
                cy={-miniPreview.origin.y}
                r={miniPreview.dotRadius}
                fill="#0B4F8A"
              />
              {/* Directional arrow at tip when candidate wall is visible */}
              {miniPreview.hasCandidate && (
                <polygon points={miniPreview.arrowPoints} fill="#C94A00" />
              )}
            </svg>
          </div>
        )}

        {/* Top-Right Status Readout + Quick Fine-Tune Controls */}
        {(measuredLengthM !== null || livePanPreview) && (
          <div className="absolute top-3 right-3 z-20 rounded-xl bg-[#0B4F8A] border border-white/25 px-3 py-2 shadow-lg text-right space-y-1.5">
            <div>
              <div className="text-[10px] font-semibold text-[#BFDBFE]">
                {measuredLengthM !== null ? 'Medida Obtida' : 'Prévia ao Vivo'}
              </div>
              <div
                data-testid="camera-measured-length"
                className="text-xl font-mono font-bold text-white tabular-nums"
              >
                {measuredLengthM !== null
                  ? `${toDisplayValue(measuredLengthM, unit)} ${unit}`
                  : `~ ${toDisplayValue(livePanPreview!.calc.lengthM, unit)} ${unit}`}
              </div>
            </div>

            {measuredLengthM !== null && (
              <div className="flex items-center justify-end gap-1">
                {[-0.05, -0.01, 0.01, 0.05].map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    onClick={() => setMeasuredLengthM((prev) => (prev ? nudgeLengthMeters(prev, delta) : prev))}
                    aria-label={`Ajustar medida em ${delta > 0 ? '+' : ''}${Math.round(delta * 100)} centímetros`}
                    className="min-h-[28px] rounded bg-[#093F6E] border border-white/20 px-1.5 text-[10px] font-mono font-bold text-white hover:bg-[#062E52]"
                  >
                    {delta > 0 ? `+${Math.round(delta * 100)}` : Math.round(delta * 100)}cm
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Ergonomic Thumb Control Deck */}
      <div className="bg-[#111827] border-t border-[#1E293B] p-3.5 sm:p-4 space-y-3 shrink-0 pb-safe">
        {mode === 'sensor' ? (
          <div className="space-y-3">
            {/* Height & Manual/iOS Sensor Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <label htmlFor="cam-height-select" className="text-[#CBD5E1] font-semibold">
                  Altura do celular:
                </label>
                <select
                  id="cam-height-select"
                  value={cameraHeightM}
                  onChange={(e) => setCameraHeightM(parseFloat(e.target.value))}
                  className="min-h-[38px] rounded-lg bg-[#1E293B] border border-[#334155] px-2.5 text-xs font-mono font-bold text-white"
                >
                  <option value={1.3}>1.30 m</option>
                  <option value={1.4}>1.40 m</option>
                  <option value={1.5}>1.50 m</option>
                  <option value={1.6}>1.60 m</option>
                  <option value={1.7}>1.70 m</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                {needsIOSPermission && (
                  <button
                    type="button"
                    onClick={requestIOSSensorPermission}
                    className="min-h-[36px] rounded-lg bg-[#C94A00] px-2.5 text-[11px] font-bold text-white whitespace-nowrap"
                  >
                    Ativar Giroscópio
                  </button>
                )}

                {!sensorAvailable && (
                  <div className="flex items-center gap-2">
                    <label htmlFor="sim-azimuth" className="text-[#94A3B8]">
                      Bússola (°):
                    </label>
                    <input
                      id="sim-azimuth"
                      type="number"
                      min={0}
                      max={359}
                      value={Math.round(liveAzimuthDeg)}
                      onChange={(e) => setLiveAzimuthDeg(((Number(e.target.value) % 360) + 360) % 360)}
                      className="w-16 min-h-[36px] rounded bg-[#1E293B] border border-[#334155] px-2 text-xs font-mono text-white"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Sight Capture Buttons */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleCaptureSight1}
                className={`min-h-[48px] rounded-xl border px-3 text-xs sm:text-sm font-bold transition-colors ${
                  sight1
                    ? 'border-[#16A34A] bg-[#14532D] text-white'
                    : 'border-[#334155] bg-[#1E293B] text-white hover:bg-[#334155]'
                }`}
              >
                {sight1
                  ? `1. Canto Inicial (${distanceToFloorPoint(cameraHeightM, sight1.pitchDeg).toFixed(2)}m)`
                  : '1. Mirar Canto Inicial'}
              </button>

              <button
                type="button"
                disabled={!sight1}
                onClick={handleCaptureSight2}
                className={`min-h-[48px] rounded-xl border px-3 text-xs sm:text-sm font-bold transition-colors ${
                  !sight1
                    ? 'border-[#1E293B] bg-[#0F172A] text-[#64748B] cursor-not-allowed'
                    : sight2
                    ? 'border-[#16A34A] bg-[#14532D] text-white'
                    : 'border-[#0B4F8A] bg-[#0B4F8A] text-white hover:bg-[#093F6E]'
                }`}
              >
                {sight2
                  ? `2. Canto Final (${distanceToFloorPoint(cameraHeightM, sight2.pitchDeg).toFixed(2)}m)`
                  : '2. Mirar Canto Final'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#E2E8F0]">
                {opticalStage === 'ref1' && 'Toque na tela: Ponto 1 da referência conhecida'}
                {opticalStage === 'ref2' && 'Toque na tela: Ponto 2 da referência conhecida'}
                {opticalStage === 'wall1' && 'Agora toque no Canto Inicial da parede'}
                {opticalStage === 'wall2' && 'Agora toque no Canto Final da parede'}
                {opticalStage === 'done' && 'Medida óptica calculada! Confira o sentido abaixo.'}
              </span>

              <div className="flex flex-wrap items-center gap-1.5">
                <label htmlFor="ref-len-select" className="text-[#94A3B8]">
                  Ref.:
                </label>
                <select
                  id="ref-len-select"
                  value={refPreset}
                  onChange={(e) => setRefPreset(e.target.value)}
                  className="min-h-[36px] rounded bg-[#1E293B] border border-[#334155] px-2 text-xs font-mono text-white"
                >
                  <option value="0.8">Porta 0.80 m</option>
                  <option value="1.0">Trena 1.00 m</option>
                  <option value="2.1">Altura Porta 2.10 m</option>
                  <option value="2.8">Pé-direito 2.80 m</option>
                  <option value="custom">Outra (m)</option>
                </select>
                {refPreset === 'custom' && (
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Medida personalizada da referência em metros"
                    value={customRefInput}
                    onChange={(e) => setCustomRefInput(e.target.value)}
                    className="w-16 min-h-[36px] rounded bg-[#1E293B] border border-[#334155] px-2 text-xs font-mono text-white"
                  />
                )}
                <button
                  type="button"
                  disabled={opticalStage === 'ref1'}
                  onClick={handleUndoOpticalPoint}
                  aria-label="Desfazer último ponto"
                  className="min-h-[36px] rounded bg-[#1E293B] border border-[#334155] px-2.5 text-xs font-semibold text-[#CBD5E1] disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Desfazer</span>
                </button>
                <button
                  type="button"
                  onClick={resetMeasurement}
                  className="min-h-[36px] rounded bg-[#1E293B] border border-[#334155] px-2.5 text-xs font-semibold text-[#CBD5E1]"
                >
                  Refazer
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Direction Selector (Esquerda / Reto / Direita) */}
        {targetWallIndex >= 1 && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#CBD5E1]">
                Direção da parede na planta:
              </span>
              {(detectedTurnLabel || livePanPreview?.detected?.label) && (
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-[#38BDF8]">
                    Sensor detectou: {detectedTurnLabel || livePanPreview?.detected?.label}
                  </span>
                  {detectedTurnLabel && Math.abs(Math.abs(exactAngleDeg) - 90) > 5 && Math.abs(exactAngleDeg) > 5 && (
                    <button
                      type="button"
                      onClick={() => setUseExactAngle((prev) => !prev)}
                      className={`min-h-[28px] rounded px-2 text-[11px] font-mono font-bold border transition-colors ${
                        useExactAngle
                          ? 'border-[#38BDF8] bg-[#0B4F8A] text-white'
                          : 'border-[#334155] bg-[#1E293B] text-[#BAE6FD]'
                      }`}
                    >
                      Usar exato ({exactAngleDeg > 0 ? `+${exactAngleDeg}` : exactAngleDeg}°)
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setTurnDirection('esquerda');
                  setUseExactAngle(false);
                }}
                className={`min-h-[46px] rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  !useExactAngle && activeTurnDirection === 'esquerda'
                    ? 'border-[#E85D04] bg-[#C94A00] text-white'
                    : 'border-[#334155] bg-[#1E293B] text-[#E2E8F0]'
                }`}
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Esquerda</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTurnDirection('reto');
                  setUseExactAngle(false);
                }}
                className={`min-h-[46px] rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  !useExactAngle && activeTurnDirection === 'reto'
                    ? 'border-[#E85D04] bg-[#C94A00] text-white'
                    : 'border-[#334155] bg-[#1E293B] text-[#E2E8F0]'
                }`}
              >
                <ArrowUp className="w-4 h-4" aria-hidden="true" />
                <span>Reto (0°)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTurnDirection('direita');
                  setUseExactAngle(false);
                }}
                className={`min-h-[46px] rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  !useExactAngle && activeTurnDirection === 'direita'
                    ? 'border-[#E85D04] bg-[#C94A00] text-white'
                    : 'border-[#334155] bg-[#1E293B] text-[#E2E8F0]'
                }`}
              >
                <RotateCw className="w-4 h-4" aria-hidden="true" />
                <span>Direita</span>
              </button>
            </div>
          </div>
        )}

        {/* Confirm Actions */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            disabled={!measuredLengthM || measuredLengthM <= 0}
            onClick={() => handleConfirm(false)}
            className="min-h-[48px] rounded-xl border border-[#334155] bg-[#1E293B] px-3 text-xs sm:text-sm font-bold text-white disabled:opacity-40 hover:bg-[#334155]"
          >
            Salvar e Fechar
          </button>

          <button
            type="button"
            disabled={!measuredLengthM || measuredLengthM <= 0}
            onClick={() => handleConfirm(true)}
            className="min-h-[48px] rounded-xl bg-[#C94A00] px-3 text-xs sm:text-sm font-bold text-white disabled:opacity-40 inline-flex items-center justify-center gap-1.5 hover:bg-[#A83E00]"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            <span>Salvar e Próxima Parede</span>
          </button>
        </div>
      </div>
    </div>
  );
};
