import React from 'react';
import { Delete, Check } from 'lucide-react';
import type { UnitMode } from '../domain/types';

interface NumericKeypadProps {
  value: string;
  onChange: (next: string) => void;
  onConfirm?: () => void;
  confirmLabel?: string;
  unit: UnitMode;
  activeFieldLabel: string;
}

export const NumericKeypad: React.FC<NumericKeypadProps> = ({
  value,
  onChange,
  onConfirm,
  confirmLabel = 'Confirmar Medida',
  unit,
  activeFieldLabel,
}) => {
  const appendKey = (key: string) => {
    if (key === '.') {
      if (value.includes('.') || value.includes(',')) return;
      onChange(value === '' ? '0.' : value + '.');
      return;
    }
    if (value === '0' && key !== '.') {
      onChange(key);
      return;
    }
    onChange(value + key);
  };

  const handleBackspace = () => {
    onChange(value.slice(0, -1));
  };

  const handleClear = () => {
    onChange('');
  };

  const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0'];

  return (
    <div className="rounded-xl border border-[#D1D8E0] bg-[#F8FAFC] p-3">
      <div className="flex items-center justify-between mb-2 px-1">
        <span className="text-xs font-semibold text-[#374151] truncate">
          Teclado Rápido · <span className="text-[#0B4F8A]">{activeFieldLabel}</span>
        </span>
        <span className="text-xs font-mono font-bold text-[#111827] tabular-nums">
          {value || '0'} {unit}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {keys.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => appendKey(k)}
            aria-label={`Dígito ${k === '.' ? 'vírgula' : k}`}
            className="min-h-[48px] rounded-lg border border-[#D1D8E0] bg-white text-xl font-mono font-bold text-[#111827] hover:bg-[#EAF2FA] active:bg-[#D6E6F5] active:scale-[0.98] transition-transform select-none"
          >
            {k === '.' ? ',' : k}
          </button>
        ))}

        <button
          type="button"
          onClick={handleBackspace}
          aria-label="Apagar último dígito"
          className="min-h-[48px] rounded-lg border border-[#D1D8E0] bg-[#E2E8F0] text-[#111827] flex items-center justify-center hover:bg-[#CBD5E1] active:scale-[0.98] transition-transform"
        >
          <Delete className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2 mt-2">
        <button
          type="button"
          onClick={handleClear}
          className="min-h-[48px] rounded-lg border border-[#D1D8E0] bg-white text-sm font-semibold text-[#374151] hover:bg-[#F1F5F9] active:scale-[0.98] transition-transform"
        >
          Limpar
        </button>
        {onConfirm && (
          <button
            type="button"
            onClick={onConfirm}
            className="col-span-2 min-h-[48px] rounded-lg bg-[#C94A00] text-white text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#A83E00] active:scale-[0.98] transition-transform whitespace-nowrap"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            <span>{confirmLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
};
