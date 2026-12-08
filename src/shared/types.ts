/**
 * Core shared types for Fair Share.
 *
 * All geometry lives in a canonical board space of [0, 1000] x [0, 1000],
 * origin top-left. Polygons are simple (non-self-intersecting), wound
 * counter-clockwise in math orientation.
 */

export type Vec2 = { x: number; y: number };

/** A simple polygon, counter-clockwise, without a repeated closing vertex. */
export type Polygon = Vec2[];

/**
 * A straight cut line in canonical Hough form, relative to the board
 * centroid: `theta` is the angle of the unit normal in [0, PI), `rho` is the
 * signed perpendicular offset in board units.
 */
export type CutLine = {
  theta: number;
  rho: number;
};

export type BoardItemKind = 'topping' | 'pillar' | 'treasure' | 'garnish' | 'fragile';

export type BoardItem = {
  id: string;
  kind: BoardItemKind;
  /** Center in board space. */
  at: Vec2;
  /** Visual + collision radius in board units. */
  radius: number;
  /** Topping/treasure family, e.g. "fig", "crown". */
  group?: string;
  /** Target share index this item is bound to (treasures, garnishes). */
  targetPiece?: number;
};

export type RoundKind =
  | 'ham_sandwich'
  | 'pillar_split'
  | 'unequal_heirs'
  | 'master_portion'
  | 'reddit_split';

export type RoundSpec = {
  kind: RoundKind;
  /** Number of cuts the player may make. */
  cutBudget: number;
  /** Target area fractions, descending order not implied. Empty for reddit_split. */
  targets: number[];
  /** The board: one or more silhouette polygons (holes not yet supported). */
  shapes: Polygon[];
  items: BoardItem[];
  /** Verified high-scoring solution, hidden from players until reveal. */
  parCuts?: CutLine[];
  /** Round 5 cold-start prior. */
  priorCut?: CutLine;
};

export type ThemeId =
  | 'bakery'
  | 'blueprints'
  | 'stained-glass'
  | 'bento'
  | 'archipelago'
  | 'quilt'
  | 'botanical';

export type DailyPack = {
  dayNumber: number;
  themeId: ThemeId;
  rounds: [RoundSpec, RoundSpec, RoundSpec, RoundSpec, RoundSpec];
};

export type PieceScore = {
  areaFraction: number;
  targetFraction: number;
};

export type RoundResult = {
  roundIndex: number;
  areaScore: number;
  constraintScore: number;
  roundScore: number;
  pieces: Polygon[];
  cutLines: CutLine[];
  pieceScores: PieceScore[];
};
