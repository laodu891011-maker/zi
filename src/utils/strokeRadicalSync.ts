import { GeneCard, BezierPath, SavedStroke, BrushParams, PathNode } from '../types';
import { Radical } from '../hooks/useRadicalLibrary';
import { ensureGlyphIdentity, commitGeneChanges } from '../glyphIdentity';

function getPathsBounds(paths: BezierPath[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  paths.forEach(path => {
    path.nodes.forEach(n => {
      minX = Math.min(minX, n.p.x);
      minY = Math.min(minY, n.p.y);
      maxX = Math.max(maxX, n.p.x);
      maxY = Math.max(maxY, n.p.y);
      if (n.cp1) {
        minX = Math.min(minX, n.cp1.x);
        minY = Math.min(minY, n.cp1.y);
        maxX = Math.max(maxX, n.cp1.x);
        maxY = Math.max(maxY, n.cp1.y);
      }
      if (n.cp2) {
        minX = Math.min(minX, n.cp2.x);
        minY = Math.min(minY, n.cp2.y);
        maxX = Math.max(maxX, n.cp2.x);
        maxY = Math.max(maxY, n.cp2.y);
      }
    });
  });
  if (minX === Infinity) return { minX: 0, minY: 0, maxX: 0, maxY: 0, w: 0, h: 0 };
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

/**
 * Syncs updated brush parameters and node width ratios from a master stroke

 * to all characters in the library that use this stroke.
 */
export function syncStrokeToCharacters(
  strokeId: string,
  strokeName: string,
  masterPath: BezierPath,
  allGenes: GeneCard[]
): { updatedGenes: GeneCard[]; updatedCount: number } {
  let updatedCount = 0;

  // Retrieve stroke library to also check usedInChars
  let usedInChars: string[] = [];
  try {
    const raw = localStorage.getItem('trace_stroke_library');
    if (raw) {
      const strokes: SavedStroke[] = JSON.parse(raw);
      const found = strokes.find((s) => s.id === strokeId || s.character === strokeName);
      if (found?.usedInChars) {
        usedInChars = found.usedInChars;
      }
    }
  } catch (e) {
    console.error('Failed reading stroke library in sync', e);
  }

  const updatedGenes = allGenes.map((gene) => {
    // Skip the stroke's own card representation
    if (gene.sourceStrokeId === strokeId || (gene.category === '笔画' && gene.displayText === strokeName)) {
      return {
        ...gene,
        paths: [{ ...masterPath, strokeId }],
        brushParams: masterPath.brushParams || gene.brushParams,
        glyph_revision: (gene.glyph_revision || 1) + 1,
      };
    }

    if (!gene.paths || gene.paths.length === 0) return gene;

    let hasMatch = false;
    const isCharInUsedList = usedInChars.includes(gene.displayText);

    const newPaths: BezierPath[] = [];

    for (const path of gene.paths) {
      const isDirectMatch = path.strokeId === strokeId;
      const isFallbackMatch = !path.strokeId && isCharInUsedList && gene.paths.length === 1;

      if (!isDirectMatch && !isFallbackMatch) {
        newPaths.push(path);
        continue;
      }

      hasMatch = true;

      const newBrushParams: BrushParams = masterPath.brushParams
        ? { ...masterPath.brushParams }
        : { startWidthRatio: 0.4, endWidthRatio: 0.6, transition: 'SMOOTH' };

      // Map the master path nodes into the old path's bounding box
      const sb = getPathsBounds([masterPath]);
      const tb = getPathsBounds([path]);
      
      const scaleX = sb.w === 0 ? 1 : tb.w / sb.w;
      const scaleY = sb.h === 0 ? 1 : tb.h / sb.h;

      const mapPoint = (p: {x: number, y: number}) => ({
        x: tb.minX + (p.x - sb.minX) * scaleX,
        y: tb.minY + (p.y - sb.minY) * scaleY
      });

      const updatedNodes: PathNode[] = masterPath.nodes.map(n => ({
        ...n,
        p: mapPoint(n.p),
        cp1: n.cp1 ? mapPoint(n.cp1) : undefined,
        cp2: n.cp2 ? mapPoint(n.cp2) : undefined
      }));

      newPaths.push({
        ...masterPath,
        id: path.id, // Preserve the target's path ID
        layerId: path.layerId, // Preserve the target's layer ID
        strokeId,
        brushParams: newBrushParams,
        nodes: updatedNodes,
      });
    }

    if (hasMatch) {
      updatedCount++;
      return commitGeneChanges(gene, {
        ...gene,
        paths: newPaths,
        glyph_revision: (gene.glyph_revision || 1) + 1,
      });
    }

    return gene;
  });

  return { updatedGenes, updatedCount };
}

/**
 * Syncs updated brush parameters and node width ratios from a master radical
 * to all characters in the library that use this radical.
 */
export function syncRadicalToCharacters(
  radicalId: string,
  radicalName: string,
  masterPaths: BezierPath[],
  allGenes: GeneCard[]
): { updatedGenes: GeneCard[]; updatedCount: number } {
  let updatedCount = 0;

  let usedInChars: string[] = [];
  try {
    const raw = localStorage.getItem('siyuan_radical_library');
    if (raw) {
      const radicals: Radical[] = JSON.parse(raw);
      const found = radicals.find((r) => r.id === radicalId || r.name === radicalName);
      if (found?.usedInChars) {
        usedInChars = found.usedInChars;
      }
    }
  } catch (e) {
    console.error('Failed reading radical library in sync', e);
  }

  const updatedGenes = allGenes.map((gene) => {
    // Skip the radical's own card representation
    if (gene.sourceRadicalId === radicalId || (gene.category === '偏旁/部件' && gene.displayText === radicalName)) {
      return {
        ...gene,
        paths: masterPaths.map((p) => ({ ...p, radicalId })),
        brushParams: masterPaths[0]?.brushParams || gene.brushParams,
        glyph_revision: (gene.glyph_revision || 1) + 1,
      };
    }

    if (!gene.paths || gene.paths.length === 0) return gene;

    const targetRadicalPaths = gene.paths.filter(p => p.radicalId === radicalId);
    if (targetRadicalPaths.length === 0) return gene;

    const sb = getPathsBounds(masterPaths);
    const tb = getPathsBounds(targetRadicalPaths);

    const scaleX = sb.w === 0 ? 1 : tb.w / sb.w;
    const scaleY = sb.h === 0 ? 1 : tb.h / sb.h;

    const mapPoint = (p: {x: number, y: number}) => ({
      x: tb.minX + (p.x - sb.minX) * scaleX,
      y: tb.minY + (p.y - sb.minY) * scaleY
    });

    const transformedMasterPaths = masterPaths.map((mp, idx) => {
       const newBrushParams: BrushParams = mp.brushParams
         ? { ...mp.brushParams }
         : { startWidthRatio: 0.4, endWidthRatio: 0.6, transition: 'SMOOTH' };
         
       return {
         ...mp,
         radicalId,
         id: targetRadicalPaths[idx]?.id || `sync_${Math.random().toString(36).substring(2, 9)}`,
         brushParams: newBrushParams,
         nodes: mp.nodes.map(n => ({
           ...n,
           p: mapPoint(n.p),
           cp1: n.cp1 ? mapPoint(n.cp1) : undefined,
           cp2: n.cp2 ? mapPoint(n.cp2) : undefined
         }))
       };
    });

    const newPaths: BezierPath[] = [];
    let inserted = false;
    for (const p of gene.paths) {
      if (p.radicalId === radicalId) {
        if (!inserted) {
          const layerId = p.layerId;
          transformedMasterPaths.forEach(tmp => tmp.layerId = layerId);
          newPaths.push(...transformedMasterPaths);
          inserted = true;
        }
      } else {
        newPaths.push(p);
      }
    }

    updatedCount++;
    return commitGeneChanges(gene, {
      ...gene,
      paths: newPaths,
      glyph_revision: (gene.glyph_revision || 1) + 1,
    });
  });

  return { updatedGenes, updatedCount };
}

/**
 * Creates or updates a GeneCard for a stroke
 */
export function createOrUpdateStrokeCard(stroke: SavedStroke, existingCards: GeneCard[]): GeneCard[] {
  const cardId = stroke.cardId || `stk_card_${stroke.id}`;
  const existingIdx = existingCards.findIndex(
    (c) => c.id === cardId || c.sourceStrokeId === stroke.id || (c.category === '笔画' && c.displayText === stroke.character)
  );

  const strokeCard: GeneCard = {
    id: cardId,
    category: '笔画',
    displayText: stroke.character,
    semanticName: `笔画-${stroke.character}`,
    unicode: `STK-${stroke.id.slice(0, 4).toUpperCase()}`,
    status: 'completed',
    scaleXMax: 2.5,
    brushParams: stroke.path.brushParams || { startWidthRatio: 0.4, endWidthRatio: 0.6, transition: 'SMOOTH' },
    paths: [{ ...stroke.path, strokeId: stroke.id }],
    sourceStrokeId: stroke.id,
    glyph_revision: 1,
  };

  const validated = ensureGlyphIdentity(strokeCard);

  if (existingIdx !== -1) {
    const updated = [...existingCards];
    updated[existingIdx] = commitGeneChanges(existingCards[existingIdx], {
      ...existingCards[existingIdx],
      ...validated,
      id: existingCards[existingIdx].id,
      glyph_revision: (existingCards[existingIdx].glyph_revision || 1) + 1,
    });
    return updated;
  } else {
    return [validated, ...existingCards];
  }
}

/**
 * Creates or updates a GeneCard for a radical
 */
export function createOrUpdateRadicalCard(radical: Radical, existingCards: GeneCard[]): GeneCard[] {
  const cardId = radical.cardId || `rad_card_${radical.id}`;
  const existingIdx = existingCards.findIndex(
    (c) => c.id === cardId || c.sourceRadicalId === radical.id || (c.category === '偏旁/部件' && c.displayText === radical.name)
  );

  const radicalCard: GeneCard = {
    id: cardId,
    category: '偏旁/部件',
    displayText: radical.name,
    semanticName: `偏旁-${radical.name}`,
    unicode: `RAD-${radical.id.slice(0, 4).toUpperCase()}`,
    status: 'completed',
    scaleXMax: 2.5,
    brushParams: radical.paths[0]?.brushParams || { startWidthRatio: 0.4, endWidthRatio: 0.6, transition: 'SMOOTH' },
    paths: radical.paths.map((p) => ({ ...p, radicalId: radical.id })),
    sourceRadicalId: radical.id,
    glyph_revision: 1,
  };

  const validated = ensureGlyphIdentity(radicalCard);

  if (existingIdx !== -1) {
    const updated = [...existingCards];
    updated[existingIdx] = commitGeneChanges(existingCards[existingIdx], {
      ...existingCards[existingIdx],
      ...validated,
      id: existingCards[existingIdx].id,
      glyph_revision: (existingCards[existingIdx].glyph_revision || 1) + 1,
    });
    return updated;
  } else {
    return [validated, ...existingCards];
  }
}

/**
 * Ensures all saved strokes and radicals in localStorage are represented as "字" cards.
 */
export function ensureLibraryCardsSynced(cards: GeneCard[]): GeneCard[] {
  let result = [...cards];

  // Sync strokes
  try {
    const rawStrokes = localStorage.getItem('trace_stroke_library');
    if (rawStrokes) {
      const strokes: SavedStroke[] = JSON.parse(rawStrokes);
      for (const stroke of strokes) {
        const hasCard = result.some(
          (c) => c.sourceStrokeId === stroke.id || (c.category === '笔画' && c.displayText === stroke.character)
        );
        if (!hasCard) {
          result = createOrUpdateStrokeCard(stroke, result);
        }
      }
    }
  } catch (e) {
    console.error('Failed syncing initial strokes to cards', e);
  }

  // Sync radicals
  try {
    const rawRadicals = localStorage.getItem('siyuan_radical_library');
    if (rawRadicals) {
      const radicals: Radical[] = JSON.parse(rawRadicals);
      for (const radical of radicals) {
        const hasCard = result.some(
          (c) => c.sourceRadicalId === radical.id || (c.category === '偏旁/部件' && c.displayText === radical.name)
        );
        if (!hasCard) {
          result = createOrUpdateRadicalCard(radical, result);
        }
      }
    }
  } catch (e) {
    console.error('Failed syncing initial radicals to cards', e);
  }

  return result;
}
