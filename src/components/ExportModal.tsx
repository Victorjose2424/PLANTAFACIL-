import React, { useState } from 'react';
import { X, Download, Share2, FileCode2, FileText, CheckCircle2 } from 'lucide-react';
import { DXF_LAYERS, generateProjectDxf } from '../domain/dxf';
import { buildProjectSchedules, generateTechnicalPdf, type PaperSize } from '../domain/pdf';
import type { SurveyProject } from '../domain/types';

interface ExportModalProps {
  project: SurveyProject;
  activeCompartmentId: string;
  onClose: () => void;
}

function slugifyFilename(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'levantamento'
  );
}

export const ExportModal: React.FC<ExportModalProps> = ({
  project,
  activeCompartmentId,
  onClose,
}) => {
  const [format, setFormat] = useState<'dxf' | 'pdf'>('dxf');
  const [paperSize, setPaperSize] = useState<PaperSize>('a4');
  const [pdfScope, setPdfScope] = useState<'all' | 'current'>('all');
  const [feedback, setFeedback] = useState<string | null>(null);

  const schedules = buildProjectSchedules(project);
  const baseName = slugifyFilename(project.name);

  const buildFilePayload = (): { blob: Blob; filename: string; mimeType: string } => {
    if (format === 'dxf') {
      const content = generateProjectDxf(project);
      return {
        blob: new Blob([content], { type: 'application/dxf' }),
        filename: `${baseName}_planta_1_1.dxf`,
        mimeType: 'application/dxf',
      };
    }
    const { blob } = generateTechnicalPdf(
      project,
      paperSize,
      pdfScope === 'current' ? activeCompartmentId : undefined
    );
    return {
      blob,
      filename: `${baseName}_prancha_${paperSize}.pdf`,
      mimeType: 'application/pdf',
    };
  };

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownload = () => {
    const { blob, filename } = buildFilePayload();
    triggerDownload(blob, filename);
    setFeedback(`Arquivo ${filename} gerado e baixado com sucesso.`);
  };

  const handleNativeShare = async () => {
    const { blob, filename, mimeType } = buildFilePayload();
    const file = new File([blob], filename, { type: mimeType });

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        const canShareFiles =
          typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : true;
        if (canShareFiles) {
          await navigator.share({
            title: `Levantamento As-Built — ${project.name}`,
            text: `Planta técnica exportada pelo PlantaFácil Obra (${format.toUpperCase()}).`,
            files: [file],
          });
          setFeedback(`Compartilhamento de ${filename} iniciado.`);
          return;
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    // Fallback garantido quando o navegador não expõe Web Share de arquivos
    triggerDownload(blob, filename);
    setFeedback(
      `Compartilhamento nativo indisponível neste navegador; o arquivo ${filename} foi baixado diretamente.`
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white border border-[#D1D8E0] max-h-[92vh] overflow-y-auto shadow-2xl"
      >
        <div className="sticky top-0 bg-white border-b border-[#E5E7EB] px-5 py-4 flex items-center justify-between">
          <div>
            <h2 id="export-modal-title" className="text-lg font-bold text-[#111827]">
              Exportar Levantamento
            </h2>
            <p className="text-xs text-[#4B5563]">{project.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar exportação"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-[#4B5563] hover:bg-[#F4F6F9]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Format Selector */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setFormat('dxf');
                setFeedback(null);
              }}
              className={`min-h-[76px] rounded-xl border p-3.5 text-left transition-colors ${
                format === 'dxf'
                  ? 'border-[#0B4F8A] bg-[#EAF2FA]'
                  : 'border-[#D1D8E0] bg-white hover:bg-[#F8FAFC]'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[#111827]">
                <FileCode2 className="w-5 h-5 text-[#0B4F8A]" aria-hidden="true" />
                <span>DXF (CAD 1:1)</span>
              </div>
              <p className="mt-1 text-xs text-[#4B5563]">AutoCAD · ZWCAD · Archicad</p>
            </button>

            <button
              type="button"
              onClick={() => {
                setFormat('pdf');
                setFeedback(null);
              }}
              className={`min-h-[76px] rounded-xl border p-3.5 text-left transition-colors ${
                format === 'pdf'
                  ? 'border-[#0B4F8A] bg-[#EAF2FA]'
                  : 'border-[#D1D8E0] bg-white hover:bg-[#F8FAFC]'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[#111827]">
                <FileText className="w-5 h-5 text-[#C94A00]" aria-hidden="true" />
                <span>PDF Técnico</span>
              </div>
              <p className="mt-1 text-xs text-[#4B5563]">Prancha A4/A3 com carimbo</p>
            </button>
          </div>

          {format === 'dxf' ? (
            <div className="rounded-xl border border-[#D1D8E0] bg-[#F8FAFC] p-4 space-y-2.5">
              <div className="text-sm font-bold text-[#111827]">
                Especificação DXF ASCII (Escala real 1:1 em metros)
              </div>
              <p className="text-xs text-[#374151]">
                Entidades LINE, LWPOLYLINE, ARC e TEXT separadas nas 6 camadas técnicas:
              </p>
              <div className="grid grid-cols-2 gap-1.5 text-xs font-mono text-[#111827]">
                {DXF_LAYERS.map((layer) => (
                  <div key={layer.name} className="bg-white border border-[#E5E7EB] rounded px-2.5 py-1.5">
                    {layer.name}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[#D1D8E0] bg-[#F8FAFC] p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="block text-xs font-semibold text-[#374151] mb-1">Formato da Prancha</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['a4', 'a3'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setPaperSize(sz)}
                        className={`min-h-[44px] rounded-lg border text-xs font-bold uppercase ${
                          paperSize === sz
                            ? 'border-[#0B4F8A] bg-[#0B4F8A] text-white'
                            : 'border-[#D1D8E0] bg-white text-[#374151]'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#374151] mb-1">Conteúdo</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPdfScope('all')}
                      className={`min-h-[44px] rounded-lg border text-xs font-bold ${
                        pdfScope === 'all'
                          ? 'border-[#0B4F8A] bg-[#0B4F8A] text-white'
                          : 'border-[#D1D8E0] bg-white text-[#374151]'
                      }`}
                    >
                      Toda Obra
                    </button>
                    <button
                      type="button"
                      onClick={() => setPdfScope('current')}
                      className={`min-h-[44px] rounded-lg border text-xs font-bold ${
                        pdfScope === 'current'
                          ? 'border-[#0B4F8A] bg-[#0B4F8A] text-white'
                          : 'border-[#D1D8E0] bg-white text-[#374151]'
                      }`}
                    >
                      Atual
                    </button>
                  </div>
                </div>
              </div>

              <div className="text-xs text-[#374151] space-y-1 pt-1 border-t border-[#E5E7EB]">
                <div>
                  <strong>Carimbo:</strong> {project.name} · {project.client || 'Cliente não informado'}
                </div>
                <div className="font-mono tabular-nums">
                  <strong>Resumo:</strong> {schedules.compartmentSummaries.length} ambiente(s) ·{' '}
                  {schedules.totalArea.toFixed(2)} m² · {schedules.openingRows.length} esquadria(s)/pilar(es)
                </div>
              </div>
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className="rounded-lg border border-[#86EFAC] bg-[#F0FDF4] px-4 py-3 text-sm font-medium text-[#166534] flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{feedback}</span>
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={handleNativeShare}
              className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#C94A00] px-5 text-base font-bold text-white hover:bg-[#A83E00] active:scale-[0.98] transition-all"
            >
              <Share2 className="w-5 h-5" aria-hidden="true" />
              <span>Compartilhar (WhatsApp / Drive / Email)</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#0B4F8A] bg-white px-5 text-sm font-bold text-[#0B4F8A] hover:bg-[#EAF2FA] transition-colors"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Baixar Arquivo (.{format})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
