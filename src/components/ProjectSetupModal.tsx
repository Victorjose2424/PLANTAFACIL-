import React, { useState } from 'react';
import { X, Check } from 'lucide-react';
import { parseUnitInput, toDisplayValue, validatePositiveMeasure } from '../domain/geometry';
import type { Compartment, SpaceType, UnitMode } from '../domain/types';

export interface ProjectSetupPayload {
  projectName: string;
  client: string;
  responsible: string;
  unit: UnitMode;
  compartmentName: string;
  spaceType: SpaceType;
  ceilingHeight: number;
  defaultThickness: number;
}

interface ProjectSetupModalProps {
  mode: 'new-project' | 'new-compartment' | 'edit-compartment';
  initialUnit: UnitMode;
  existingCompartment?: Compartment;
  onClose: () => void;
  onSubmit: (payload: ProjectSetupPayload) => void;
}

export const ProjectSetupModal: React.FC<ProjectSetupModalProps> = ({
  mode,
  initialUnit,
  existingCompartment,
  onClose,
  onSubmit,
}) => {
  const [unit, setUnit] = useState<UnitMode>(initialUnit);
  const [projectName, setProjectName] = useState('');
  const [client, setClient] = useState('');
  const [responsible, setResponsible] = useState('');
  const [compartmentName, setCompartmentName] = useState(
    existingCompartment?.name ?? (mode === 'new-project' ? 'Sala' : '')
  );
  const [spaceType, setSpaceType] = useState<SpaceType>(
    existingCompartment?.spaceType ?? 'compartimento'
  );
  const [ceilingInput, setCeilingInput] = useState(
    toDisplayValue(existingCompartment?.ceilingHeight ?? 2.8, initialUnit)
  );
  const [thicknessInput, setThicknessInput] = useState(
    toDisplayValue(existingCompartment?.defaultThickness ?? 0.15, initialUnit)
  );
  const [error, setError] = useState<string | null>(null);

  const handleUnitSwitch = (nextUnit: UnitMode) => {
    if (nextUnit === unit) return;
    const ch = parseUnitInput(ceilingInput, unit);
    const th = parseUnitInput(thicknessInput, unit);
    if (Number.isFinite(ch) && ch > 0) setCeilingInput(toDisplayValue(ch, nextUnit));
    if (Number.isFinite(th) && th > 0) setThicknessInput(toDisplayValue(th, nextUnit));
    setUnit(nextUnit);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'new-project' && !projectName.trim()) {
      setError('Informe o nome do projeto ou obra.');
      return;
    }
    if (!compartmentName.trim()) {
      setError('Informe o nome do compartimento ou área.');
      return;
    }

    const ceilingHeight = parseUnitInput(ceilingInput, unit);
    const defaultThickness = parseUnitInput(thicknessInput, unit);

    const errCh = validatePositiveMeasure(ceilingHeight, 'Pé-direito');
    if (errCh) {
      setError(errCh);
      return;
    }

    const errTh = validatePositiveMeasure(defaultThickness, 'Espessura padrão');
    if (errTh) {
      setError(errTh);
      return;
    }

    onSubmit({
      projectName: projectName.trim(),
      client: client.trim(),
      responsible: responsible.trim(),
      unit,
      compartmentName: compartmentName.trim(),
      spaceType,
      ceilingHeight,
      defaultThickness,
    });
  };

  const title =
    mode === 'new-project'
      ? 'Novo Levantamento Técnico'
      : mode === 'new-compartment'
      ? 'Novo Compartimento na Obra'
      : 'Configurar Compartimento';

  const quickCompartmentNames = ['Sala', 'Cozinha', 'Quarto', 'Banheiro', 'Fachada', 'Terreno'];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="setup-modal-title"
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white border border-[#D1D8E0] max-h-[92vh] overflow-y-auto shadow-2xl"
      >
        <div className="sticky top-0 bg-white border-b border-[#E5E7EB] px-5 py-4 flex items-center justify-between">
          <h2 id="setup-modal-title" className="text-lg font-bold text-[#111827]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configuração"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-[#4B5563] hover:bg-[#F4F6F9]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-4 py-3 text-sm font-medium text-[#991B1B]"
            >
              {error}
            </div>
          )}

          {mode === 'new-project' && (
            <div className="space-y-4">
              <div>
                <label htmlFor="project-name" className="block text-sm font-semibold text-[#111827] mb-1.5">
                  Nome do Projeto / Obra *
                </label>
                <input
                  id="project-name"
                  type="text"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="Ex.: Reforma Apartamento 304 — Bloco B"
                  className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] bg-white px-3.5 text-base text-[#111827] focus:border-[#0B4F8A] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="project-client" className="block text-sm font-semibold text-[#111827] mb-1.5">
                    Cliente
                  </label>
                  <input
                    id="project-client"
                    type="text"
                    value={client}
                    onChange={(e) => setClient(e.target.value)}
                    placeholder="Nome do cliente"
                    className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] bg-white px-3.5 text-sm text-[#111827] focus:border-[#0B4F8A] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="project-responsible" className="block text-sm font-semibold text-[#111827] mb-1.5">
                    Responsável Técnico
                  </label>
                  <input
                    id="project-responsible"
                    type="text"
                    value={responsible}
                    onChange={(e) => setResponsible(e.target.value)}
                    placeholder="Eng. / Arq. / Mestre"
                    className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] bg-white px-3.5 text-sm text-[#111827] focus:border-[#0B4F8A] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="compartment-name" className="block text-sm font-semibold text-[#111827] mb-1.5">
              {mode === 'new-project' ? 'Nome do Primeiro Compartimento *' : 'Nome do Compartimento *'}
            </label>
            <input
              id="compartment-name"
              type="text"
              value={compartmentName}
              onChange={(e) => setCompartmentName(e.target.value)}
              placeholder="Ex.: Sala, Cozinha, Quarto, Fachada"
              className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] bg-white px-3.5 text-base text-[#111827] focus:border-[#0B4F8A] focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {quickCompartmentNames.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setCompartmentName(name);
                    if (name === 'Fachada') setSpaceType('fachada');
                    else if (name === 'Terreno') setSpaceType('terreno');
                    else setSpaceType('compartimento');
                  }}
                  className={`min-h-[36px] rounded-md border px-2.5 text-xs font-semibold transition-colors ${
                    compartmentName === name
                      ? 'border-[#0B4F8A] bg-[#EAF2FA] text-[#0B4F8A]'
                      : 'border-[#D1D8E0] bg-[#F8FAFC] text-[#374151] hover:bg-[#E2E8F0]'
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-sm font-semibold text-[#111827] mb-1.5">Tipo de Espaço</span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'compartimento', label: 'Compartimento' },
                  { id: 'fachada', label: 'Fachada / Alçado' },
                  { id: 'terreno', label: 'Terreno' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSpaceType(opt.id)}
                  className={`min-h-[48px] rounded-lg border px-2 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                    spaceType === opt.id
                      ? 'border-[#0B4F8A] bg-[#0B4F8A] text-white'
                      : 'border-[#D1D8E0] bg-white text-[#374151] hover:bg-[#F8FAFC]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-sm font-semibold text-[#111827]">Parâmetros Globais</span>
              <div className="inline-flex rounded-lg border border-[#D1D8E0] bg-[#F4F6F9] p-0.5">
                <button
                  type="button"
                  onClick={() => handleUnitSwitch('m')}
                  className={`min-h-[36px] px-3 rounded-md text-xs font-bold transition-colors ${
                    unit === 'm' ? 'bg-white text-[#0B4F8A] shadow-sm' : 'text-[#4B5563]'
                  }`}
                >
                  Metros (m)
                </button>
                <button
                  type="button"
                  onClick={() => handleUnitSwitch('cm')}
                  className={`min-h-[36px] px-3 rounded-md text-xs font-bold transition-colors ${
                    unit === 'cm' ? 'bg-white text-[#0B4F8A] shadow-sm' : 'text-[#4B5563]'
                  }`}
                >
                  Centímetros (cm)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ceiling-height" className="block text-xs font-semibold text-[#374151] mb-1">
                  Pé-direito ({unit})
                </label>
                <input
                  id="ceiling-height"
                  type="text"
                  inputMode="decimal"
                  value={ceilingInput}
                  onChange={(e) => setCeilingInput(e.target.value)}
                  className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] bg-white px-3.5 text-base font-mono font-bold text-[#111827] tabular-nums focus:border-[#0B4F8A] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="default-thickness" className="block text-xs font-semibold text-[#374151] mb-1">
                  Espessura Parede ({unit})
                </label>
                <input
                  id="default-thickness"
                  type="text"
                  inputMode="decimal"
                  value={thicknessInput}
                  onChange={(e) => setThicknessInput(e.target.value)}
                  className="w-full min-h-[48px] rounded-lg border border-[#D1D8E0] bg-white px-3.5 text-base font-mono font-bold text-[#111827] tabular-nums focus:border-[#0B4F8A] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="pt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[52px] px-5 rounded-xl border border-[#D1D8E0] bg-white text-sm font-semibold text-[#374151] hover:bg-[#F8FAFC]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#C94A00] px-5 text-base font-bold text-white hover:bg-[#A83E00] active:scale-[0.98] transition-all"
            >
              <Check className="w-5 h-5" aria-hidden="true" />
              <span>{mode === 'new-project' ? 'Iniciar Levantamento' : 'Salvar Compartimento'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
