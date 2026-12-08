import React, { useState } from 'react';
import { Plus, FolderOpen, Trash2, Compass, Ruler, ArrowRight } from 'lucide-react';
import { getProjectTotalArea } from '../domain/storage';
import type { SurveyProject } from '../domain/types';
import { PWAInstallButton } from './PWAInstallButton';

interface ProjectsHomeProps {
  projects: SurveyProject[];
  onNewProject: () => void;
  onOpenProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onLoadDemo: () => void;
}

export const ProjectsHome: React.FC<ProjectsHomeProps> = ({
  projects,
  onNewProject,
  onOpenProject,
  onDeleteProject,
  onLoadDemo,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F9]">
      {/* Top Bar: 3-zone contract */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#D1D8E0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <span className="text-lg sm:text-xl font-bold tracking-tight text-[#0B4F8A] whitespace-nowrap shrink-0">
            PlantaFácil Obra
          </span>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#374151]">
            <span className="text-[#111827] font-semibold whitespace-nowrap shrink-0">
              Meus Levantamentos
            </span>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onNewProject}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-[#C94A00] px-4 py-2 text-sm font-bold text-white hover:bg-[#A83E00] active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Novo Levantamento</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {projects.length === 0 ? (
          /* Estado Vazio Claro */
          <section className="rounded-2xl border border-[#D1D8E0] bg-white p-6 sm:p-12 text-center max-w-2xl mx-auto mt-4">
            <div className="mx-auto w-20 h-20 rounded-2xl bg-[#EAF2FA] border border-[#BFD8F2] flex items-center justify-center mb-6">
              <Compass className="w-10 h-10 text-[#0B4F8A]" aria-hidden="true" />
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-[#111827] tracking-tight" style={{ textWrap: 'balance' }}>
              Nenhum levantamento salvo neste aparelho
            </h1>
            <p className="mt-3 text-base text-[#374151] max-w-lg mx-auto leading-relaxed">
              Meça paredes no sentido horário, confira diagonais fora de esquadro, lance portas, janelas e pilares, e exporte plantas técnicas em DXF 1:1 e PDF diretamente na obra.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={onNewProject}
                className="w-full sm:w-auto min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#C94A00] px-6 py-3 text-base font-bold text-white hover:bg-[#A83E00] active:scale-[0.98] transition-all"
              >
                <Plus className="w-5 h-5" aria-hidden="true" />
                <span>Novo Levantamento</span>
              </button>

              <button
                type="button"
                onClick={onLoadDemo}
                className="w-full sm:w-auto min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#0B4F8A] bg-white px-5 py-3 text-sm font-semibold text-[#0B4F8A] hover:bg-[#EAF2FA] transition-colors"
              >
                <Ruler className="w-4 h-4" aria-hidden="true" />
                <span>Carregar Levantamento Exemplo</span>
              </button>
            </div>
          </section>
        ) : (
          /* Lista de Levantamentos Salvos Localmente */
          <section>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-[#111827] tracking-tight">
                  Projetos em Obra
                </h1>
                <p className="mt-1 text-sm text-[#4B5563]">
                  Levantamentos salvos localmente para acesso offline · {projects.length}{' '}
                  {projects.length === 1 ? 'obra cadastrada' : 'obras cadastradas'}
                </p>
              </div>

              <button
                type="button"
                onClick={onLoadDemo}
                className="self-start sm:self-auto min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-[#D1D8E0] bg-white px-4 py-2 text-sm font-semibold text-[#374151] hover:bg-[#F8FAFC] transition-colors"
              >
                <Ruler className="w-4 h-4 text-[#0B4F8A]" aria-hidden="true" />
                <span>Adicionar Obra Exemplo</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {projects.map((project) => {
                const totalArea = getProjectTotalArea(project);
                const dateFormatted = new Date(project.updatedAt || project.createdAt).toLocaleDateString('pt-BR');
                const isConfirming = confirmDeleteId === project.id;

                return (
                  <article
                    key={project.id}
                    className="rounded-xl border border-[#D1D8E0] bg-white p-5 flex flex-col justify-between gap-4 hover:border-[#0B4F8A] transition-colors"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <h2 className="text-lg font-bold text-[#111827] leading-snug">
                          {project.name}
                        </h2>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#4B5563]">
                        <span>{project.client || 'Cliente não informado'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{dateFormatted}</span>
                      </div>

                      <div className="mt-4 pt-4 border-t border-[#E5E7EB] grid grid-cols-2 gap-3">
                        <div>
                          <div className="text-xs text-[#4B5563]">Área Total</div>
                          <div className="text-lg font-mono font-bold text-[#0B4F8A] tabular-nums">
                            {totalArea.toFixed(2)} m²
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-[#4B5563]">Compartimentos</div>
                          <div className="text-lg font-mono font-bold text-[#111827] tabular-nums">
                            {project.compartments.length}
                          </div>
                        </div>
                      </div>
                    </div>

                    {isConfirming ? (
                      <div className="pt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteProject(project.id);
                            setConfirmDeleteId(null);
                          }}
                          className="flex-1 min-h-[44px] rounded-lg bg-[#DC2626] px-3 py-2 text-xs font-bold text-white hover:bg-[#B91C1C]"
                        >
                          Confirmar Exclusão
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[44px] rounded-lg border border-[#D1D8E0] bg-white px-3 py-2 text-xs font-semibold text-[#374151]"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <div className="pt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenProject(project.id)}
                          className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#0B4F8A] px-4 py-2 text-sm font-bold text-white hover:bg-[#093F6E] active:scale-[0.98] transition-all"
                        >
                          <FolderOpen className="w-4 h-4" aria-hidden="true" />
                          <span>Abrir Obra</span>
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(project.id)}
                          aria-label={`Excluir levantamento ${project.name}`}
                          className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-lg border border-[#D1D8E0] bg-white text-[#4B5563] hover:text-[#DC2626] hover:border-[#DC2626] transition-colors"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
