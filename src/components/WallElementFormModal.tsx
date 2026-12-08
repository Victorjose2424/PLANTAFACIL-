import React, { useState } from 'react';
import { X, Check } from 'lucide-react';
import { parseUnitInput, toDisplayValue, validateWallElement } from '../domain/geometry';
import type { DoorSide, DoorSwing, UnitMode, Wall, WallElement } from '../domain/types';

interface WallElementFormModalProps {
  wall: Wall;
  wallIndex: number;
  ceilingHeight: number;
  unit: UnitMode;
  initialType: 'porta' | 'janela' | 'pilar';
  onClose: () => void;
  onAddElement: (element: WallElement) => void;
}

export const WallElementFormModal: React.FC<WallElementFormModalProps> = ({
  wall,
  wallIndex,
  ceilingHeight,
  unit,
  initialType,
  onClose,
  onAddElement,
}) => {
  const [type, setType] = useState<'porta' | 'janela' | 'pilar'>(initialType);
  const [distanceInput, setDistanceInput] = useState(toDisplayValue(0.2, unit));
  const [widthInput, setWidthInput] = useState(
    toDisplayValue(initialType === 'porta' ? 0.8 : initialType === 'janela' ? 1.5 : 0.3, unit)
  );
  const [heightInput, setHeightInput] = useState(
    toDisplayValue(initialType === 'porta' ? 2.1 : 1.2, unit)
  );
  const [sillInput, setSillInput] = useState(toDisplayValue(1.0, unit));
  const [depthInput, setDepthInput] = useState(toDisplayValue(0.2, unit));
  const [side, setSide] = useState<DoorSide>('esquerda');
  const [swing, setSwing] = useState<DoorSwing>('dentro');
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleTypeChange = (next: 'porta' | 'janela' | 'pilar') => {
    setType(next);
    setError(null);
    if (next === 'porta') {
      setWidthInput(toDisplayValue(0.8, unit));
      setHeightInput(toDisplayValue(2.1, unit));
    } else if (next === 'janela') {
      setWidthInput(toDisplayValue(1.5, unit));
      setHeightInput(toDisplayValue(1.2, unit));
      setSillInput(toDisplayValue(1.0, unit));
    } else {
      setWidthInput(toDisplayValue(0.3, unit));
      setDepthInput(toDisplayValue(0.2, unit));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const distance = parseUnitInput(distanceInput, unit);
    const width = parseUnitInput(widthInput, unit);
    const height = parseUnitInput(heightInput, unit);
    const sillHeight = parseUnitInput(sillInput, unit);
    const depth = parseUnitInput(depthInput, unit);

    const validationError = validateWallElement(
      {
        type,
        distance,
        width,
        height,
        sillHeight,
        depth,
      },
      wall.length,
      ceilingHeight
    );

    if (validationError) {
      setError(validationError);
      return;
    }

    const id = `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (type === 'porta') {
      onAddElement({
        id,
        type: 'porta',
        distance,
        width,
        height,
        side,
        swing,
        label: label.trim() || undefined,
      });
    } else if (type === 'janela') {
      onAddElement({
        id,
        type: 'janela',
        distance,
        width,
        height,
        sillHeight,
        label: label.trim() || undefined,
      });
    } else {
      onAddElement({
        id,
        type: 'pilar',
        distance,
        width,
        depth,
        label: label.trim() || undefined,
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="element-modal-title"
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-white border border-[#D1D8E0] max-h-[92vh] overflow-y-auto shadow-2xl"
      >
        <div className="sticky top-0 bg-white border-b border-[#E5E7EB] px-5 py-4 flex items-center justify-between">
          <div>
            <h2 id="element-modal-title" className="text-lg font-bold text-[#111827]">
              Lançar na Parede {wallIndex + 1}
            </h2>
            <p className="text-xs text-[#4B5563] font-mono tabular-nums">
              Comprimento total: {toDisplayValue(wall.length, unit)} {unit}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar lançamento"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-[#4B5563] hover:bg-[#F4F6F9]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#991B1B]"
            >
              {error}
            </div>
          )}

          {/* Type Selector */}
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'porta', label: 'Porta' },
                { id: 'janela', label: 'Janela' },
                { id: 'pilar', label: 'Pilar / Ressalto' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTypeChange(item.id)}
                className={`min-h-[48px] rounded-lg border px-2 text-xs sm:text-sm font-bold transition-colors ${
                  type === item.id
                    ? 'border-[#0B4F8A] bg-[#0B4F8A] text-white'
                    : 'border-[#D1D8E0] bg-white text-[#374151] hover:bg-[#F8FAFC]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="el-distance" className="block text-xs font-semibold text-[#374151] mb-1">
                {type === 'pilar' ? 'Posição do canto' : 'Distância do canto (boneca)'} ({unit})
              </label>
              <input
                id="el-distance"
                type="text"
                inputMode="decimal"
                value={distanceInput}
                onChange={(e) => setDistanceInput(e.target.value)}
                className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] px-3 text-base font-mono font-bold text-[#111827] tabular-nums focus:border-[#0B4F8A] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="el-width" className="block text-xs font-semibold text-[#374151] mb-1">
                Largura ({unit})
              </label>
              <input
                id="el-width"
                type="text"
                inputMode="decimal"
                value={widthInput}
                onChange={(e) => setWidthInput(e.target.value)}
                className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] px-3 text-base font-mono font-bold text-[#111827] tabular-nums focus:border-[#0B4F8A] focus:outline-none"
              />
            </div>
          </div>

          {type === 'porta' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="el-height" className="block text-xs font-semibold text-[#374151] mb-1">
                    Altura da Porta ({unit})
                  </label>
                  <input
                    id="el-height"
                    type="text"
                    inputMode="decimal"
                    value={heightInput}
                    onChange={(e) => setHeightInput(e.target.value)}
                    className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] px-3 text-base font-mono font-bold text-[#111827] tabular-nums focus:border-[#0B4F8A] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="el-label" className="block text-xs font-semibold text-[#374151] mb-1">
                    Código (opcional)
                  </label>
                  <input
                    id="el-label"
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="Ex.: P1"
                    className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] px-3 text-sm font-mono font-bold text-[#111827] focus:border-[#0B4F8A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="block text-xs font-semibold text-[#374151] mb-1">Dobradiça (lado)</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['esquerda', 'direita'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSide(s)}
                        className={`min-h-[44px] rounded-lg border text-xs font-bold capitalize ${
                          side === s
                            ? 'border-[#0B4F8A] bg-[#EAF2FA] text-[#0B4F8A]'
                            : 'border-[#D1D8E0] bg-white text-[#374151]'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#374151] mb-1">Abertura</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['dentro', 'fora'] as const).map((sw) => (
                      <button
                        key={sw}
                        type="button"
                        onClick={() => setSwing(sw)}
                        className={`min-h-[44px] rounded-lg border text-xs font-bold ${
                          swing === sw
                            ? 'border-[#0B4F8A] bg-[#EAF2FA] text-[#0B4F8A]'
                            : 'border-[#D1D8E0] bg-white text-[#374151]'
                        }`}
                      >
                        Para {sw}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {type === 'janela' && (
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="el-j-height" className="block text-xs font-semibold text-[#374151] mb-1">
                  Altura ({unit})
                </label>
                <input
                  id="el-j-height"
                  type="text"
                  inputMode="decimal"
                  value={heightInput}
                  onChange={(e) => setHeightInput(e.target.value)}
                  className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] px-3 text-base font-mono font-bold text-[#111827] tabular-nums focus:border-[#0B4F8A] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="el-sill" className="block text-xs font-semibold text-[#374151] mb-1">
                  Peitoril ({unit})
                </label>
                <input
                  id="el-sill"
                  type="text"
                  inputMode="decimal"
                  value={sillInput}
                  onChange={(e) => setSillInput(e.target.value)}
                  className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] px-3 text-base font-mono font-bold text-[#111827] tabular-nums focus:border-[#0B4F8A] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="el-j-label" className="block text-xs font-semibold text-[#374151] mb-1">
                  Código
                </label>
                <input
                  id="el-j-label"
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="J1"
                  className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] px-3 text-sm font-mono font-bold text-[#111827] focus:border-[#0B4F8A] focus:outline-none"
                />
              </div>
            </div>
          )}

          {type === 'pilar' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="el-depth" className="block text-xs font-semibold text-[#374151] mb-1">
                  Profundidade / Ressalto ({unit})
                </label>
                <input
                  id="el-depth"
                  type="text"
                  inputMode="decimal"
                  value={depthInput}
                  onChange={(e) => setDepthInput(e.target.value)}
                  className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] px-3 text-base font-mono font-bold text-[#111827] tabular-nums focus:border-[#0B4F8A] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="el-pl-label" className="block text-xs font-semibold text-[#374151] mb-1">
                  Código (opcional)
                </label>
                <input
                  id="el-pl-label"
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="PL1"
                  className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] px-3 text-sm font-mono font-bold text-[#111827] focus:border-[#0B4F8A] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[50px] px-5 rounded-xl border border-[#D1D8E0] bg-white text-sm font-semibold text-[#374151]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#C94A00] px-5 text-base font-bold text-white hover:bg-[#A83E00]"
            >
              <Check className="w-5 h-5" aria-hidden="true" />
              <span>Adicionar à Parede</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
