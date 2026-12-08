import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Settings,
  Download,
  DoorOpen,
  Square,
  Columns3,
  Trash2,
  Pencil,
  CheckCircle2,
  AlertTriangle,
  Camera,
  RotateCcw,
  RotateCw,
  ArrowUp,
  Undo2,
} from 'lucide-react';
import {
  computeClosingWallToOrigin,
  computeCompartmentGeometry,
  parseUnitInput,
  toDisplayValue,
  validatePositiveMeasure,
} from '../domain/geometry';
import type { Compartment, SurveyProject, UnitMode, Wall, WallElement } from '../domain/types';
import { CameraMeasureModal, type CameraWallResult } from './CameraMeasureModal';
import { FloorPlanCanvas } from './FloorPlanCanvas';
import { NumericKeypad } from './NumericKeypad';
import { WallElementFormModal } from './WallElementFormModal';

interface SurveyWorkspaceProps {
  project: SurveyProject;
  onBackHome: () => void;
  onUpdateProject: (updated: SurveyProject) => void;
  onOpenNewCompartment: () => void;
  onEditCompartment: (comp: Compartment) => void;
  onOpenExport: (activeCompId: string) => void;
}

type ActiveField = 'length' | 'thickness' | 'diagonal';

function cornerLetter(idx: number): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return idx < letters.length ? letters[idx] : `V${idx + 1}`;
}

export const SurveyWorkspace: React.FC<SurveyWorkspaceProps> = ({
  project,
  onBackHome,
  onUpdateProject,
  onOpenNewCompartment,
  onEditCompartment,
  onOpenExport,
}) => {
  const [activeCompId, setActiveCompId] = useState<string>(project.compartments[0]?.id ?? '');
  const activeComp =
    project.compartments.find((c) => c.id === activeCompId) ?? project.compartments[0];

  const [rightTab, setRightTab] = useState<'measure' | 'elements'>('measure');
  const [selectedWallIndex, setSelectedWallIndex] = useState<number | null>(
    activeComp && activeComp.walls.length > 0 ? 0 : null
  );
  const [editingWallIndex, setEditingWallIndex] = useState<number | null>(null);

  const unit: UnitMode = project.unit;
  const [activeField, setActiveField] = useState<ActiveField>('length');
  const [lengthInput, setLengthInput] = useState('');
  const [thicknessInput, setThicknessInput] = useState(
    toDisplayValue(activeComp?.defaultThickness ?? 0.15, unit)
  );
  const [diagonalInput, setDiagonalInput] = useState('');
  const [turnAngleDeg, setTurnAngleDeg] = useState<number>(
    activeComp?.spaceType === 'fachada' ? 0 : 90
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);

  const [elementModalState, setElementModalState] = useState<{
    wallIndex: number;
    initialType: 'porta' | 'janela' | 'pilar';
  } | null>(null);

  const geometry = useMemo(
    () =>
      activeComp
        ? computeCompartmentGeometry(activeComp)
        : computeCompartmentGeometry({
            id: 'empty',
            name: '',
            spaceType: 'compartimento',
            ceilingHeight: 2.8,
            defaultThickness: 0.15,
            closed: true,
            walls: [],
          }),
    [activeComp]
  );

  if (!activeComp) {
    return null;
  }

  const updateCompartment = (updater: (comp: Compartment) => Compartment) => {
    const nextComps = project.compartments.map((c) => (c.id === activeComp.id ? updater(c) : c));
    onUpdateProject({
      ...project,
      updatedAt: new Date().toISOString(),
      compartments: nextComps,
    });
  };

  const handleToggleUnit = (nextUnit: UnitMode) => {
    if (nextUnit === unit) return;
    const convertStr = (val: string) => {
      if (!val.trim()) return '';
      const m = parseUnitInput(val, unit);
      return Number.isFinite(m) && m > 0 ? toDisplayValue(m, nextUnit) : '';
    };
    setLengthInput(convertStr(lengthInput));
    setThicknessInput(convertStr(thicknessInput) || toDisplayValue(activeComp.defaultThickness, nextUnit));
    setDiagonalInput(convertStr(diagonalInput));
    onUpdateProject({
      ...project,
      unit: nextUnit,
      updatedAt: new Date().toISOString(),
    });
  };

  const targetWallIdx = editingWallIndex !== null ? editingWallIndex : activeComp.walls.length;
  const showDiagonalField = targetWallIdx >= 1;

  // Exact length and turn angle from last vertex back to A (0,0)
  const closingSuggestion = useMemo(() => {
    if (editingWallIndex !== null) return null;
    return computeClosingWallToOrigin(activeComp);
  }, [activeComp, editingWallIndex]);

  const activeKeypadValue =
    activeField === 'length'
      ? lengthInput
      : activeField === 'thickness'
      ? thicknessInput
      : diagonalInput;

  const handleKeypadChange = (next: string) => {
    setFormError(null);
    if (activeField === 'length') setLengthInput(next);
    else if (activeField === 'thickness') setThicknessInput(next);
    else setDiagonalInput(next);
  };

  const handleSaveWall = () => {
    const lengthM = parseUnitInput(lengthInput, unit);
    const lenErr = validatePositiveMeasure(lengthM, 'O comprimento da parede');
    if (lenErr) {
      setFormError(lenErr);
      return;
    }

    const thicknessM = thicknessInput.trim()
      ? parseUnitInput(thicknessInput, unit)
      : activeComp.defaultThickness;
    const thErr = validatePositiveMeasure(thicknessM, 'A espessura da parede');
    if (thErr) {
      setFormError(thErr);
      return;
    }

    let diagonalM: number | undefined = undefined;
    if (showDiagonalField && diagonalInput.trim() !== '') {
      diagonalM = parseUnitInput(diagonalInput, unit);
      const diagErr = validatePositiveMeasure(diagonalM, 'A diagonal de conferência');
      if (diagErr) {
        setFormError(diagErr);
        return;
      }

      // Check triangle inequality against previous wall
      const prevWall = activeComp.walls[targetWallIdx - 1];
      if (prevWall) {
        const a = prevWall.length;
        const b = lengthM;
        if (diagonalM <= Math.abs(a - b) + 1e-4 || diagonalM >= a + b - 1e-4) {
          setFormError(
            `Diagonal inválida: para paredes de ${toDisplayValue(a, unit)} ${unit} e ${toDisplayValue(b, unit)} ${unit}, a diagonal deve estar entre ${toDisplayValue(Math.abs(a - b) + 0.01, unit)} e ${toDisplayValue(a + b - 0.01, unit)} ${unit}.`
          );
          return;
        }
      }
    }

    if (editingWallIndex !== null) {
      updateCompartment((c) => ({
        ...c,
        walls: c.walls.map((w, idx) =>
          idx === editingWallIndex
            ? {
                ...w,
                length: lengthM,
                thickness: thicknessM,
                diagonalToPrev: diagonalM,
                turnAngleDeg: editingWallIndex > 0 ? turnAngleDeg : w.turnAngleDeg,
              }
            : w
        ),
      }));
      setSelectedWallIndex(editingWallIndex);
      setEditingWallIndex(null);
    } else {
      const newWall: Wall = {
        id: `w_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        length: lengthM,
        thickness: thicknessM,
        diagonalToPrev: diagonalM,
        turnAngleDeg: activeComp.walls.length > 0 ? turnAngleDeg : 0,
        elements: [],
      };
      const newIndex = activeComp.walls.length;
      updateCompartment((c) => ({
        ...c,
        walls: [...c.walls, newWall],
      }));
      setSelectedWallIndex(newIndex);
    }

    setLengthInput('');
    setDiagonalInput('');
    setThicknessInput(toDisplayValue(activeComp.defaultThickness, unit));
    setTurnAngleDeg(activeComp.spaceType === 'fachada' ? 0 : 90);
    setActiveField('length');
    setFormError(null);
  };

  const handleCameraWallConfirm = (result: CameraWallResult, keepMeasuringNext: boolean) => {
    const newWall: Wall = {
      id: `w_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      length: result.lengthM,
      thickness: activeComp.defaultThickness,
      turnAngleDeg: activeComp.walls.length > 0 ? result.turnAngleDeg : 0,
      compassHeadingDeg: result.compassHeadingDeg,
      compassHeadingSource: result.compassHeadingSource,
      elements: [],
    };
    const newIndex = activeComp.walls.length;
    updateCompartment((c) => ({
      ...c,
      walls: [...c.walls, newWall],
    }));
    setSelectedWallIndex(newIndex);
    if (!keepMeasuringNext) {
      setShowCameraModal(false);
    }
  };

  const handleUndoLastWall = () => {
    if (activeComp.walls.length === 0) return;
    const nextCount = activeComp.walls.length - 1;
    updateCompartment((c) => ({
      ...c,
      walls: c.walls.slice(0, -1),
    }));
    setSelectedWallIndex(nextCount > 0 ? nextCount - 1 : null);
    setFormError(null);
  };

  const handleStartEditWall = (index: number) => {
    const w = activeComp.walls[index];
    if (!w) return;
    setEditingWallIndex(index);
    setSelectedWallIndex(index);
    setLengthInput(toDisplayValue(w.length, unit));
    setThicknessInput(toDisplayValue(w.thickness, unit));
    setDiagonalInput(w.diagonalToPrev ? toDisplayValue(w.diagonalToPrev, unit) : '');
    setTurnAngleDeg(w.turnAngleDeg ?? (activeComp.spaceType === 'fachada' ? 0 : 90));
    setActiveField('length');
    setFormError(null);
    setRightTab('measure');
  };

  const handleCancelEditWall = () => {
    setEditingWallIndex(null);
    setLengthInput('');
    setDiagonalInput('');
    setThicknessInput(toDisplayValue(activeComp.defaultThickness, unit));
    setTurnAngleDeg(activeComp.spaceType === 'fachada' ? 0 : 90);
    setActiveField('length');
    setFormError(null);
  };

  const handleDeleteWall = (index: number) => {
    updateCompartment((c) => ({
      ...c,
      walls: c.walls.filter((_, idx) => idx !== index),
    }));
    if (editingWallIndex === index) handleCancelEditWall();
    setSelectedWallIndex(null);
  };

  const handleAddElement = (wallIndex: number, element: WallElement) => {
    updateCompartment((c) => ({
      ...c,
      walls: c.walls.map((w, idx) =>
        idx === wallIndex ? { ...w, elements: [...w.elements, element] } : w
      ),
    }));
    setElementModalState(null);
  };

  const handleDeleteElement = (wallIndex: number, elementId: string) => {
    updateCompartment((c) => ({
      ...c,
      walls: c.walls.map((w, idx) =>
        idx === wallIndex
          ? { ...w, elements: w.elements.filter((el) => el.id !== elementId) }
          : w
      ),
    }));
  };

  const activeFieldLabel =
    activeField === 'length'
      ? 'Comprimento'
      : activeField === 'thickness'
      ? 'Espessura'
      : 'Diagonal';

  const fromCorner = cornerLetter(targetWallIdx);
  const toCorner = cornerLetter(targetWallIdx + 1);
  const diagFromCorner = targetWallIdx >= 1 ? cornerLetter(targetWallIdx - 1) : '';

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F9]">
      {/* Compact Sticky Header (56px) */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#D1D8E0]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              aria-label="Voltar para Projetos"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-[#D1D8E0] bg-white text-[#111827] hover:bg-[#F4F6F9] shrink-0"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold text-[#111827] truncate">
                {project.name}
              </div>
              <div className="text-[11px] text-[#4B5563] truncate hidden sm:block">
                {activeComp.name} · Pé-direito {activeComp.ceilingHeight.toFixed(2)} m
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Unit Switcher */}
            <div className="inline-flex rounded-lg border border-[#D1D8E0] bg-[#F4F6F9] p-0.5">
              <button
                type="button"
                onClick={() => handleToggleUnit('m')}
                aria-label="Unidade em metros"
                className={`min-h-[38px] px-2.5 rounded-md text-xs font-bold transition-colors ${
                  unit === 'm' ? 'bg-white text-[#0B4F8A] shadow-sm' : 'text-[#4B5563]'
                }`}
              >
                m
              </button>
              <button
                type="button"
                onClick={() => handleToggleUnit('cm')}
                aria-label="Unidade em centímetros"
                className={`min-h-[38px] px-2.5 rounded-md text-xs font-bold transition-colors ${
                  unit === 'cm' ? 'bg-white text-[#0B4F8A] shadow-sm' : 'text-[#4B5563]'
                }`}
              >
                cm
              </button>
            </div>

            <button
              type="button"
              onClick={() => onOpenExport(activeComp.id)}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-[#C94A00] px-3 sm:px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#A83E00] active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Exportar Levantamento</span>
              <span className="sm:hidden">Exportar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Compartment Selector Bar */}
      <div className="bg-white border-b border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex items-center justify-between gap-2 overflow-x-auto">
          <div className="flex items-center gap-1.5">
            {project.compartments.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setActiveCompId(c.id);
                  setSelectedWallIndex(c.walls.length > 0 ? 0 : null);
                  setEditingWallIndex(null);
                  setThicknessInput(toDisplayValue(c.defaultThickness, unit));
                }}
                className={`min-h-[40px] px-3 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap transition-colors ${
                  c.id === activeComp.id
                    ? 'bg-[#0B4F8A] text-white'
                    : 'bg-[#F4F6F9] text-[#374151] hover:bg-[#E2E8F0]'
                }`}
              >
                {c.name}
              </button>
            ))}

            <button
              type="button"
              onClick={onOpenNewCompartment}
              className="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-dashed border-[#0B4F8A] px-3 text-xs font-bold text-[#0B4F8A] hover:bg-[#EAF2FA] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ambiente</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onEditCompartment(activeComp)}
            aria-label="Configurar parâmetros do compartimento"
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-[#D1D8E0] bg-white px-3 text-xs font-semibold text-[#374151] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            <Settings className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Parâmetros</span>
          </button>
        </div>
      </div>

      {/* Main Workspace Grid */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left/Top Column: 2D Floor Plan + Live Summary Bar */}
        <div className="lg:col-span-7 space-y-3">
          <FloorPlanCanvas
            compartment={activeComp}
            geometry={geometry}
            selectedWallIndex={selectedWallIndex}
            onSelectWall={(idx) => {
              setSelectedWallIndex(idx);
              setRightTab('elements');
            }}
          />

          {/* Geometry Warnings or Closure Status */}
          {geometry.warnings.length > 0 && (
            <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-xs sm:text-sm font-medium text-[#991B1B] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>{geometry.warnings[0]}</div>
            </div>
          )}

          {activeComp.walls.length >= 3 && activeComp.spaceType !== 'fachada' && (
            <div className="rounded-xl border border-[#D1D8E0] bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                {geometry.closureGapM < 0.05 ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#16A34A]" aria-hidden="true" />
                    <span className="font-semibold text-[#166534]">
                      Polígono fechado com precisão (desvio de {(geometry.closureGapM * 100).toFixed(1)} cm)
                    </span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
                    <span className="font-semibold text-[#92400E]">
                      Abertura no fechamento: {geometry.closureGapM.toFixed(2)} m até o ponto A
                    </span>
                  </>
                )}
              </div>

              <label className="inline-flex items-center gap-2 font-semibold text-[#374151] cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeComp.closed}
                  onChange={(e) =>
                    updateCompartment((c) => ({ ...c, closed: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#0B4F8A]"
                />
                <span>Fechar área</span>
              </label>
            </div>
          )}

          {/* Painel Inferior Resumido (Área útil, Perímetro, Área líquida de parede) */}
          <section
            aria-label="Resumo métrico do compartimento"
            className="rounded-xl border border-[#D1D8E0] bg-white p-4 grid grid-cols-3 gap-3 divide-x divide-[#E5E7EB]"
          >
            <div className="pr-2">
              <div className="text-[11px] sm:text-xs font-semibold text-[#4B5563]">
                Área útil do piso
              </div>
              <div
                data-testid="metric-floor-area"
                className="mt-0.5 text-lg sm:text-2xl font-mono font-bold text-[#0B4F8A] tabular-nums"
              >
                {geometry.floorAreaM2.toFixed(2)} m²
              </div>
            </div>

            <div className="pl-3 pr-2">
              <div className="text-[11px] sm:text-xs font-semibold text-[#4B5563]">
                Perímetro
              </div>
              <div
                data-testid="metric-perimeter"
                className="mt-0.5 text-lg sm:text-2xl font-mono font-bold text-[#111827] tabular-nums"
              >
                {geometry.perimeterM.toFixed(2)} m
              </div>
            </div>

            <div className="pl-3">
              <div className="text-[11px] sm:text-xs font-semibold text-[#4B5563]">
                Área líq. parede
              </div>
              <div
                data-testid="metric-net-wall-area"
                className="mt-0.5 text-lg sm:text-2xl font-mono font-bold text-[#111827] tabular-nums"
              >
                {geometry.netWallAreaM2.toFixed(2)} m²
              </div>
              <div className="text-[10px] text-[#6B7280] font-mono tabular-nums truncate">
                Descontos: {geometry.openingsAreaM2.toFixed(2)} m²
              </div>
            </div>
          </section>
        </div>

        {/* Right/Bottom Column: Guided Wall Entry + Wall Elements */}
        <div className="lg:col-span-5 space-y-3">
          {/* Segmented Tabs */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl border border-[#D1D8E0] bg-white">
            <button
              type="button"
              onClick={() => setRightTab('measure')}
              className={`min-h-[44px] rounded-lg text-sm font-bold transition-colors ${
                rightTab === 'measure'
                  ? 'bg-[#0B4F8A] text-white'
                  : 'text-[#374151] hover:bg-[#F4F6F9]'
              }`}
            >
              {editingWallIndex !== null ? `Editar Parede ${editingWallIndex + 1}` : 'Medir Parede'}
            </button>
            <button
              type="button"
              onClick={() => setRightTab('elements')}
              className={`min-h-[44px] rounded-lg text-sm font-bold transition-colors ${
                rightTab === 'elements'
                  ? 'bg-[#0B4F8A] text-white'
                  : 'text-[#374151] hover:bg-[#F4F6F9]'
              }`}
            >
              Paredes e Vãos ({activeComp.walls.length})
            </button>
          </div>

          {rightTab === 'measure' ? (
            <section className="rounded-xl border border-[#D1D8E0] bg-white p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#111827]">
                    {editingWallIndex !== null
                      ? `Editando Parede ${editingWallIndex + 1} (${fromCorner} → ${toCorner})`
                      : `Parede ${targetWallIdx + 1} (${fromCorner} → ${toCorner})`}
                  </h2>
                  <p className="text-xs text-[#4B5563]">
                    {activeComp.spaceType === 'fachada'
                      ? 'Trecho sequencial da fachada / alçado'
                      : 'Lançamento por trena, teclado ou câmera'}
                  </p>
                </div>
                {editingWallIndex !== null ? (
                  <button
                    type="button"
                    onClick={handleCancelEditWall}
                    className="min-h-[38px] px-3 rounded-lg border border-[#D1D8E0] text-xs font-semibold text-[#374151]"
                  >
                    Cancelar
                  </button>
                ) : activeComp.walls.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleUndoLastWall}
                    aria-label="Desfazer última parede"
                    className="min-h-[38px] px-2.5 rounded-lg border border-[#D1D8E0] bg-white text-xs font-semibold text-[#374151] inline-flex items-center gap-1 hover:bg-[#F4F6F9]"
                  >
                    <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Desfazer última</span>
                  </button>
                ) : null}
              </div>

              {editingWallIndex === null && (
                <button
                  type="button"
                  onClick={() => setShowCameraModal(true)}
                  className="w-full min-h-[48px] rounded-xl border-2 border-[#0B4F8A] bg-[#EAF2FA] px-4 text-sm font-bold text-[#0B4F8A] inline-flex items-center justify-center gap-2 hover:bg-[#DCEBFA] active:scale-[0.98] transition-all"
                >
                  <Camera className="w-5 h-5" aria-hidden="true" />
                  <span>Medir Parede com a Câmera (Auto Direita/Esquerda)</span>
                </button>
              )}

              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 py-2.5 text-xs sm:text-sm font-medium text-[#991B1B]"
                >
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="wall-length-input" className="block text-xs font-bold text-[#111827] mb-1">
                    Comprimento ({unit}) *
                  </label>
                  <input
                    id="wall-length-input"
                    type="text"
                    inputMode="decimal"
                    value={lengthInput}
                    onFocus={() => setActiveField('length')}
                    onChange={(e) => {
                      setFormError(null);
                      setLengthInput(e.target.value);
                    }}
                    placeholder={unit === 'm' ? 'Ex.: 4.50' : 'Ex.: 450'}
                    className={`w-full min-h-[50px] rounded-lg border-2 px-3 text-lg font-mono font-bold text-[#111827] tabular-nums focus:outline-none ${
                      activeField === 'length'
                        ? 'border-[#0B4F8A] bg-[#F8FBFF]'
                        : 'border-[#D1D8E0] bg-white'
                    }`}
                  />
                  {closingSuggestion !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        setLengthInput(toDisplayValue(closingSuggestion.lengthM, unit));
                        setTurnAngleDeg(closingSuggestion.turnAngleDeg);
                        setFormError(null);
                      }}
                      className="mt-1.5 text-xs font-bold text-[#0B4F8A] hover:underline text-left"
                    >
                      Fechar no ponto A: {toDisplayValue(closingSuggestion.lengthM, unit)} {unit} (
                      {closingSuggestion.turnAngleDeg < 0
                        ? `Esq. ${closingSuggestion.turnAngleDeg}°`
                        : closingSuggestion.turnAngleDeg === 0
                        ? 'Reto'
                        : `Dir. +${closingSuggestion.turnAngleDeg}°`}
                      )
                    </button>
                  )}
                </div>

                <div>
                  <label htmlFor="wall-thickness-input" className="block text-xs font-bold text-[#111827] mb-1">
                    Espessura ({unit})
                  </label>
                  <input
                    id="wall-thickness-input"
                    type="text"
                    inputMode="decimal"
                    value={thicknessInput}
                    onFocus={() => setActiveField('thickness')}
                    onChange={(e) => {
                      setFormError(null);
                      setThicknessInput(e.target.value);
                    }}
                    className={`w-full min-h-[50px] rounded-lg border-2 px-3 text-lg font-mono font-bold text-[#111827] tabular-nums focus:outline-none ${
                      activeField === 'thickness'
                        ? 'border-[#0B4F8A] bg-[#F8FBFF]'
                        : 'border-[#D1D8E0] bg-white'
                    }`}
                  />
                </div>
              </div>

              {showDiagonalField && (
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-[#111827]">
                        Sentido da Parede
                      </span>
                      {turnAngleDeg !== 0 && Math.abs(turnAngleDeg) !== 90 && (
                        <span className="text-[11px] font-mono font-bold text-[#0B4F8A]">
                          Ângulo ajustado: {turnAngleDeg > 0 ? `+${turnAngleDeg}` : turnAngleDeg}°
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTurnAngleDeg(-90)}
                        className={`min-h-[44px] rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                          turnAngleDeg < 0
                            ? 'border-[#0B4F8A] bg-[#0B4F8A] text-white'
                            : 'border-[#D1D8E0] bg-white text-[#374151] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Esquerda</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setTurnAngleDeg(0)}
                        className={`min-h-[44px] rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                          turnAngleDeg === 0
                            ? 'border-[#0B4F8A] bg-[#0B4F8A] text-white'
                            : 'border-[#D1D8E0] bg-white text-[#374151] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Reto</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setTurnAngleDeg(90)}
                        className={`min-h-[44px] rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                          turnAngleDeg > 0
                            ? 'border-[#0B4F8A] bg-[#0B4F8A] text-white'
                            : 'border-[#D1D8E0] bg-white text-[#374151] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Direita</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="wall-diagonal-input" className="block text-xs font-bold text-[#111827] mb-1">
                      Diagonal de Conferência ({diagFromCorner} ↔ {toCorner}) — opcional
                    </label>
                    <input
                      id="wall-diagonal-input"
                      type="text"
                      inputMode="decimal"
                      value={diagonalInput}
                      onFocus={() => setActiveField('diagonal')}
                      onChange={(e) => {
                        setFormError(null);
                        setDiagonalInput(e.target.value);
                      }}
                      placeholder="Deixe vazio para 90° padrão"
                      className={`w-full min-h-[48px] rounded-lg border-2 px-3 text-base font-mono font-bold text-[#111827] tabular-nums focus:outline-none ${
                        activeField === 'diagonal'
                          ? 'border-[#0B4F8A] bg-[#F8FBFF]'
                          : 'border-[#D1D8E0] bg-white'
                      }`}
                    />
                    <p className="mt-1 text-[11px] text-[#4B5563]">
                      Use a trena entre cantos opostos para desenhar ângulos reais fora de esquadro.
                    </p>
                  </div>
                </div>
              )}

              <NumericKeypad
                value={activeKeypadValue}
                onChange={handleKeypadChange}
                onConfirm={handleSaveWall}
                confirmLabel={editingWallIndex !== null ? 'Salvar Parede' : 'Adicionar Parede'}
                unit={unit}
                activeFieldLabel={activeFieldLabel}
              />
            </section>
          ) : (
            <section className="rounded-xl border border-[#D1D8E0] bg-white p-4 space-y-3">
              {activeComp.walls.length === 0 ? (
                <div className="py-8 text-center space-y-3">
                  <p className="text-sm text-[#4B5563]">
                    Nenhuma parede lançada ainda neste compartimento.
                  </p>
                  <button
                    type="button"
                    onClick={() => setRightTab('measure')}
                    className="min-h-[48px] px-5 rounded-xl bg-[#C94A00] text-sm font-bold text-white"
                  >
                    Medir 1ª Parede
                  </button>
                </div>
              ) : (
                <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                  {geometry.walls.map((cw) => {
                    const isSelected = selectedWallIndex === cw.index;
                    const cStart = cornerLetter(cw.index);
                    const cEnd = cornerLetter(cw.index + 1);

                    return (
                      <div
                        key={cw.wall.id}
                        className={`rounded-xl border p-3.5 transition-colors ${
                          isSelected
                            ? 'border-[#0B4F8A] bg-[#F8FBFF]'
                            : 'border-[#D1D8E0] bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedWallIndex(cw.index)}
                            className="text-left flex-1 min-h-[44px]"
                          >
                            <div className="text-sm font-bold text-[#111827]">
                              Parede {cw.index + 1} ({cStart} → {cEnd})
                            </div>
                            <div className="mt-0.5 text-xs font-mono text-[#374151] tabular-nums">
                              {toDisplayValue(cw.wall.length, unit)} {unit} · Esp.{' '}
                              {toDisplayValue(cw.wall.thickness, unit)} {unit}
                              {cw.index > 0 && cw.wall.turnAngleDeg !== undefined && cw.wall.turnAngleDeg !== 90
                                ? cw.wall.turnAngleDeg < 0
                                  ? ` · Esq. (${cw.wall.turnAngleDeg}°)`
                                  : cw.wall.turnAngleDeg === 0
                                  ? ' · Reto'
                                  : ` · Dir. (+${cw.wall.turnAngleDeg}°)`
                                : ''}
                              {cw.angleWithPrevDeg !== undefined && cw.wall.diagonalToPrev
                                ? ` · Âng. ${cw.angleWithPrevDeg.toFixed(1)}°`
                                : ''}
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEditWall(cw.index)}
                              aria-label={`Editar Parede ${cw.index + 1}`}
                              className="min-h-[44px] min-w-[44px] rounded-lg border border-[#D1D8E0] bg-white text-[#374151] inline-flex items-center justify-center hover:bg-[#F4F6F9]"
                            >
                              <Pencil className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteWall(cw.index)}
                              aria-label={`Excluir Parede ${cw.index + 1}`}
                              className="min-h-[44px] min-w-[44px] rounded-lg border border-[#D1D8E0] bg-white text-[#DC2626] inline-flex items-center justify-center hover:bg-[#FEF2F2]"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {/* Add Opening / Pillar Buttons */}
                        <div className="mt-3 grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setElementModalState({ wallIndex: cw.index, initialType: 'porta' })
                            }
                            className="min-h-[44px] rounded-lg border border-[#D1D8E0] bg-white px-2 text-xs font-bold text-[#C94A00] inline-flex items-center justify-center gap-1 hover:bg-[#FFF7ED]"
                          >
                            <DoorOpen className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>+ Porta</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setElementModalState({ wallIndex: cw.index, initialType: 'janela' })
                            }
                            className="min-h-[44px] rounded-lg border border-[#D1D8E0] bg-white px-2 text-xs font-bold text-[#0B4F8A] inline-flex items-center justify-center gap-1 hover:bg-[#EAF2FA]"
                          >
                            <Square className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>+ Janela</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setElementModalState({ wallIndex: cw.index, initialType: 'pilar' })
                            }
                            className="min-h-[44px] rounded-lg border border-[#D1D8E0] bg-white px-2 text-xs font-bold text-[#111827] inline-flex items-center justify-center gap-1 hover:bg-[#F4F6F9]"
                          >
                            <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>+ Pilar</span>
                          </button>
                        </div>

                        {/* Elements list on this wall */}
                        {cw.wall.elements.length > 0 && (
                          <ul className="mt-3 pt-2.5 border-t border-[#E5E7EB] space-y-1.5">
                            {cw.wall.elements.map((el) => (
                              <li
                                key={el.id}
                                className="flex items-center justify-between gap-2 text-xs bg-white border border-[#E5E7EB] rounded-lg px-2.5 py-1.5"
                              >
                                <div className="min-w-0">
                                  <span className="font-bold text-[#111827]">
                                    {el.label ? `${el.label} · ` : ''}
                                    {el.type === 'porta'
                                      ? 'Porta'
                                      : el.type === 'janela'
                                      ? 'Janela'
                                      : 'Pilar'}
                                  </span>
                                  <span aria-hidden="true" className="text-[#9CA3AF] mx-1">·</span>
                                  <span className="text-[#4B5563] font-mono tabular-nums">
                                    {el.type === 'porta' &&
                                      `${toDisplayValue(el.width, unit)}×${toDisplayValue(el.height, unit)} ${unit} · dist. ${toDisplayValue(el.distance, unit)} (${el.side}/${el.swing})`}
                                    {el.type === 'janela' &&
                                      `${toDisplayValue(el.width, unit)}×${toDisplayValue(el.height, unit)} ${unit} · peit. ${toDisplayValue(el.sillHeight, unit)} · dist. ${toDisplayValue(el.distance, unit)}`}
                                    {el.type === 'pilar' &&
                                      `${toDisplayValue(el.width, unit)}×${toDisplayValue(el.depth, unit)} ${unit} · pos. ${toDisplayValue(el.distance, unit)}`}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteElement(cw.index, el.id)}
                                  aria-label={`Remover ${el.type} da Parede ${cw.index + 1}`}
                                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded text-[#6B7280] hover:text-[#DC2626]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </main>

      {elementModalState && activeComp.walls[elementModalState.wallIndex] && (
        <WallElementFormModal
          wall={activeComp.walls[elementModalState.wallIndex]}
          wallIndex={elementModalState.wallIndex}
          ceilingHeight={activeComp.ceilingHeight}
          unit={unit}
          initialType={elementModalState.initialType}
          onClose={() => setElementModalState(null)}
          onAddElement={(el) => handleAddElement(elementModalState.wallIndex, el)}
        />
      )}

      {showCameraModal && (
        <CameraMeasureModal
          compartment={activeComp}
          unit={unit}
          targetWallIndex={activeComp.walls.length}
          previousWallHeadingDeg={
            activeComp.walls.length > 0
              ? activeComp.walls[activeComp.walls.length - 1].compassHeadingDeg
              : undefined
          }
          previousWallHeadingSource={
            activeComp.walls.length > 0
              ? activeComp.walls[activeComp.walls.length - 1].compassHeadingSource
              : undefined
          }
          onClose={() => setShowCameraModal(false)}
          onConfirmWall={handleCameraWallConfirm}
        />
      )}
    </div>
  );
};
