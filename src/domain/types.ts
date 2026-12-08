export type UnitMode = 'm' | 'cm';

export type SpaceType = 'compartimento' | 'fachada' | 'terreno';

export type DoorSide = 'esquerda' | 'direita';
export type DoorSwing = 'dentro' | 'fora';

export interface DoorElement {
  id: string;
  type: 'porta';
  distance: number; // metros a partir do início da parede (boneca)
  width: number;    // largura do vão em metros
  height: number;   // altura em metros (padrão 2.10)
  side: DoorSide;   // lado da dobradiça olhando de dentro para a parede
  swing: DoorSwing; // abertura para dentro ou para fora
  label?: string;
}

export interface WindowElement {
  id: string;
  type: 'janela';
  distance: number;   // metros a partir do início da parede
  width: number;      // largura em metros
  height: number;     // altura em metros
  sillHeight: number; // peitoril em metros
  label?: string;
}

export interface PillarElement {
  id: string;
  type: 'pilar';
  distance: number; // posição ao longo da parede em metros
  width: number;    // largura ao longo da parede em metros
  depth: number;    // profundidade / ressalto para dentro em metros
  label?: string;
}

export type WallElement = DoorElement | WindowElement | PillarElement;

export interface Wall {
  id: string;
  length: number;            // comprimento em metros
  thickness: number;         // espessura em metros
  diagonalToPrev?: number;   // diagonal de conferência do canto anterior (V_{i-1}) até o fim desta parede (V_{i+1})
  turnAngleDeg?: number;     // ângulo de giro (+90 direita, -90 esquerda, 0 reto, ou ângulo medido)
  compassHeadingDeg?: number; // azimute medido pelo sensor ao lançar esta parede
  compassHeadingSource?: 'wall' | 'facing'; // se o azimute é ao longo da parede (sensor) ou mirando para a parede (óptico)
  elements: WallElement[];
}

export interface Compartment {
  id: string;
  name: string;
  spaceType: SpaceType;
  ceilingHeight: number;    // pé-direito em metros (padrão 2.80)
  defaultThickness: number; // espessura padrão em metros (padrão 0.15)
  closed: boolean;
  walls: Wall[];
}

export interface SurveyProject {
  id: string;
  name: string;
  client: string;
  responsible: string;
  unit: UnitMode;
  createdAt: string;
  updatedAt: string;
  compartments: Compartment[];
}

export interface Point2D {
  x: number;
  y: number;
}

export interface ComputedWallGeometry {
  wall: Wall;
  index: number;
  innerStart: Point2D;
  innerEnd: Point2D;
  outerStart: Point2D;
  outerEnd: Point2D;
  dir: Point2D;           // unit vector along wall (innerStart -> innerEnd)
  outNormal: Point2D;     // unit normal pointing outward (left of CW direction)
  inNormal: Point2D;      // unit normal pointing inward (right of CW direction)
  angleWithPrevDeg?: number;
  diagonalStatus?: 'ok' | 'invalid';
  diagonalError?: string;
}

export interface CompartmentGeometry {
  vertices: Point2D[];
  walls: ComputedWallGeometry[];
  boundingBox: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
  floorAreaM2: number;
  perimeterM: number;
  grossWallAreaM2: number;
  openingsAreaM2: number;
  netWallAreaM2: number;
  closureGapM: number;
  isClosedPolygon: boolean;
  warnings: string[];
}
