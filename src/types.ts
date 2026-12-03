export type MenuId = 'FONTS_GENES' | 'DOWNLOAD';

export type GeneView = 'CARDS' | 'WORKBENCH';

export type GeneStatus = 'pending' | 'draft' | 'completed' | 'problem' | 'locked';
export type GeneCategory = '笔画' | '偏旁/部件' | '标点符号' | '字母' | '数字' | '代表文字' | '自定义';

export interface Point {
  x: number;
  y: number;
}

export interface PathNode {
  id: string;
  p: Point;
  cp1?: Point;
  cp2?: Point;
  cornerRadius?: number;
  widthRatio?: number;
  widthRatioIn?: number;
  widthRatioOut?: number;
  splitRatio?: boolean;
}

export interface SavedStroke {
  id: string;
  character: string;
  path: BezierPath;
  usedInChars?: string[];
  cardId?: string;
}

export interface StrokeLayer {
  id: string;
  name: string;
  orderIndex: number;
  visible: boolean;
  locked: boolean;
}

export interface BezierPath {
  id: string;
  nodes: PathNode[];
  closed: boolean;
  brushParams?: BrushParams;
  layerId?: string;
  radicalId?: string;
  strokeId?: string;
}

export interface BrushParams {
  startWidthRatio: number;
  endWidthRatio: number;
  transition: 'SMOOTH' | 'FRONT_F' | 'BACK_F';
}

export interface GeneCard {
  id: string;
  category: GeneCategory;
  displayText: string;
  unicode: string;
  status: GeneStatus;
  semanticName: string;
  scaleXMax: number;
  brushParams: BrushParams;
  paths: BezierPath[];
  layers?: StrokeLayer[];
  glyph_revision?: number;
  glyph_source_hash?: string;
  sourceStrokeId?: string;
  sourceRadicalId?: string;
}
