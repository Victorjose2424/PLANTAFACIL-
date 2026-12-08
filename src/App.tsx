/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { ProjectSetupModal, type ProjectSetupPayload } from './components/ProjectSetupModal';
import { ProjectsHome } from './components/ProjectsHome';
import { SurveyWorkspace } from './components/SurveyWorkspace';
import { createDemoProject, loadProjects, saveProjects } from './domain/storage';
import type { Compartment, SurveyProject } from './domain/types';

export default function App() {
  const [projects, setProjects] = useState<SurveyProject[]>(() => loadProjects());
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        const existing = loadProjects();
        if (existing.length > 0) return existing[0].id;
      }
    }
    return null;
  });

  const [setupModal, setSetupModal] = useState<{
    mode: 'new-project' | 'new-compartment' | 'edit-compartment';
    compartment?: Compartment;
  } | null>(null);

  const [exportState, setExportState] = useState<{
    project: SurveyProject;
    activeCompId: string;
  } | null>(null);

  // Handle ?autostart=1 when no saved projects exist yet
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && projects.length === 0) {
      const demo = createDemoProject();
      setProjects([demo]);
      saveProjects([demo]);
      setActiveProjectId(demo.id);
    }
  }, [projects.length]);

  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const handleLoadDemo = () => {
    const demo = createDemoProject();
    setProjects((prev) => [demo, ...prev]);
    setActiveProjectId(demo.id);
  };

  const handleDeleteProject = (projectId: string) => {
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
    }
  };

  const handleUpdateProject = (updated: SurveyProject) => {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleSetupSubmit = (payload: ProjectSetupPayload) => {
    const now = new Date().toISOString();

    if (setupModal?.mode === 'new-project') {
      const newComp: Compartment = {
        id: `comp_${Date.now()}`,
        name: payload.compartmentName,
        spaceType: payload.spaceType,
        ceilingHeight: payload.ceilingHeight,
        defaultThickness: payload.defaultThickness,
        closed: payload.spaceType !== 'fachada',
        walls: [],
      };
      const newProject: SurveyProject = {
        id: `proj_${Date.now()}`,
        name: payload.projectName,
        client: payload.client,
        responsible: payload.responsible,
        unit: payload.unit,
        createdAt: now,
        updatedAt: now,
        compartments: [newComp],
      };
      setProjects((prev) => [newProject, ...prev]);
      setActiveProjectId(newProject.id);
    } else if (setupModal?.mode === 'new-compartment' && activeProject) {
      const newComp: Compartment = {
        id: `comp_${Date.now()}`,
        name: payload.compartmentName,
        spaceType: payload.spaceType,
        ceilingHeight: payload.ceilingHeight,
        defaultThickness: payload.defaultThickness,
        closed: payload.spaceType !== 'fachada',
        walls: [],
      };
      handleUpdateProject({
        ...activeProject,
        unit: payload.unit,
        updatedAt: now,
        compartments: [...activeProject.compartments, newComp],
      });
    } else if (
      setupModal?.mode === 'edit-compartment' &&
      activeProject &&
      setupModal.compartment
    ) {
      const targetId = setupModal.compartment.id;
      handleUpdateProject({
        ...activeProject,
        unit: payload.unit,
        updatedAt: now,
        compartments: activeProject.compartments.map((c) =>
          c.id === targetId
            ? {
                ...c,
                name: payload.compartmentName,
                spaceType: payload.spaceType,
                ceilingHeight: payload.ceilingHeight,
                defaultThickness: payload.defaultThickness,
              }
            : c
        ),
      });
    }

    setSetupModal(null);
  };

  return (
    <>
      {activeProject ? (
        <SurveyWorkspace
          key={activeProject.id}
          project={activeProject}
          onBackHome={() => setActiveProjectId(null)}
          onUpdateProject={handleUpdateProject}
          onOpenNewCompartment={() => setSetupModal({ mode: 'new-compartment' })}
          onEditCompartment={(comp) =>
            setSetupModal({ mode: 'edit-compartment', compartment: comp })
          }
          onOpenExport={(activeCompId) =>
            setExportState({ project: activeProject, activeCompId })
          }
        />
      ) : (
        <ProjectsHome
          projects={projects}
          onNewProject={() => setSetupModal({ mode: 'new-project' })}
          onOpenProject={(id) => setActiveProjectId(id)}
          onDeleteProject={handleDeleteProject}
          onLoadDemo={handleLoadDemo}
        />
      )}

      {setupModal && (
        <ProjectSetupModal
          mode={setupModal.mode}
          initialUnit={activeProject?.unit ?? 'm'}
          existingCompartment={setupModal.compartment}
          onClose={() => setSetupModal(null)}
          onSubmit={handleSetupSubmit}
        />
      )}

      {exportState && (
        <ExportModal
          project={exportState.project}
          activeCompartmentId={exportState.activeCompId}
          onClose={() => setExportState(null)}
        />
      )}
    </>
  );
}
