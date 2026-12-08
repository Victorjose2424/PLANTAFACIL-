import { computeCompartmentGeometry } from './geometry';
import type { SurveyProject } from './types';

const STORAGE_KEY = 'plantafacil_obra_projects_v1';

export function loadProjects(): SurveyProject[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProjects(projects: SurveyProject[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function getProjectTotalArea(project: SurveyProject): number {
  return project.compartments.reduce((acc, comp) => {
    const geom = computeCompartmentGeometry(comp);
    return acc + geom.floorAreaM2;
  }, 0);
}

export function createDemoProject(): SurveyProject {
  const now = new Date().toISOString();
  return {
    id: `proj_${Date.now()}`,
    name: 'Residência Horizonte — Reforma Térreo',
    client: 'Construtora Silva & Mendes',
    responsible: 'Eng. Marcos Ribeiro (CREA-SP)',
    unit: 'm',
    createdAt: now,
    updatedAt: now,
    compartments: [
      {
        id: 'comp_sala',
        name: 'Sala de Estar',
        spaceType: 'compartimento',
        ceilingHeight: 2.85,
        defaultThickness: 0.15,
        closed: true,
        walls: [
          {
            id: 'w_1',
            length: 4.80,
            thickness: 0.15,
            elements: [
              {
                id: 'el_j1',
                type: 'janela',
                distance: 1.20,
                width: 2.00,
                height: 1.40,
                sillHeight: 0.90,
                label: 'J1',
              },
            ],
          },
          {
            id: 'w_2',
            length: 3.60,
            thickness: 0.15,
            diagonalToPrev: 6.08, // Levemente fora de esquadro (6.00 seria 90° exato)
            elements: [
              {
                id: 'el_p1',
                type: 'porta',
                distance: 0.35,
                width: 0.90,
                height: 2.10,
                side: 'esquerda',
                swing: 'dentro',
                label: 'P1',
              },
            ],
          },
          {
            id: 'w_3',
            length: 4.80,
            thickness: 0.15,
            diagonalToPrev: 5.92,
            elements: [
              {
                id: 'el_pl1',
                type: 'pilar',
                distance: 2.10,
                width: 0.30,
                depth: 0.20,
                label: 'PL1',
              },
            ],
          },
          {
            id: 'w_4',
            length: 3.60,
            thickness: 0.15,
            elements: [
              {
                id: 'el_p2',
                type: 'porta',
                distance: 2.20,
                width: 0.80,
                height: 2.10,
                side: 'direita',
                swing: 'fora',
                label: 'P2',
              },
            ],
          },
        ],
      },
    ],
  };
}
