/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GeneCard, BezierPath, PathNode } from './types';

export const CHOCOBEI_GLYPH_IDENTITY_CONTRACT_ID = 'CHOCOBEI_GLYPH_IDENTITY_V1';
export const CHOCOBEI_GLYPH_HASH_CONTRACT_ID = 'CHOCOBEI_GLYPH_HASH_V1';
export const HASH_ALGORITHM = 'SHA-256';

// Coordinate space normalization scale: DESIGN_SPACE_600 (0..600) -> FONT_SPACE_1000 (0..1000)
export const FONT_SCALE = 1000 / 600;

/**
 * Quantize coordinate or metric value to 4 decimal places in FONT_SPACE_1000.
 * Eliminates floating-point epsilon noise while maintaining 0.0001 font unit sensitivity.
 */
export function quantizeVal(v: number): number {
  if (!Number.isFinite(v)) return 0;
  const rounded = Math.round(v * 10000) / 10000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Convert coordinate from DESIGN_SPACE_600 to FONT_SPACE_1000 with 4 decimal place quantization.
 */
export function scaleAndQuantizeCoord(v: number): number {
  return quantizeVal(v * FONT_SCALE);
}

export interface CanonicalPathNode {
  node_id: string;
  p: { x: number; y: number };
  cp1: { x: number; y: number } | null;
  cp2: { x: number; y: number } | null;
  corner_radius: number;
}

export interface CanonicalBrushProfile {
  brush_profile_id: string;
  start_width_ratio: number;
  end_width_ratio: number;
  start_width: number;
  end_width: number;
  transition: 'SMOOTH' | 'FRONT_F' | 'BACK_F';
  transition_function_id: string;
  start_cap_style: string;
  end_cap_style: string;
  cap_style: string;
  join_style: string;
}

export interface CanonicalPath {
  path_id: string;
  layer_id: string;
  order_in_layer: number;
  closed: boolean;
  direction: string;
  start_node_id: string;
  end_node_id: string;
  brush_profile: CanonicalBrushProfile;
  nodes: CanonicalPathNode[];
}

export interface CanonicalLayer {
  layer_id: string;
  order_index: number;
  visible: boolean;
}

export interface CanonicalGlyphPayload {
  contract_version: typeof CHOCOBEI_GLYPH_HASH_CONTRACT_ID;
  identity_contract_id: typeof CHOCOBEI_GLYPH_IDENTITY_CONTRACT_ID;
  glyph_id: string;
  unicode: string;
  char: string;
  coordinate_space: 'FONT_SPACE_1000';
  base_width: number;
  scale_x_max: number;
  brush_default: CanonicalBrushProfile;
  layers: CanonicalLayer[];
  paths: CanonicalPath[];
}

/**
 * Extract canonical glyph id from unicode.
 * e.g., "U+6C38" -> "glyph_u6C38"
 */
export function getCanonicalGlyphId(unicode: string): string {
  const safeUni = (unicode || '').replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  return `glyph_u${safeUni}`;
}

/**
 * Map transition name to transition function id
 */
export function getTransitionFunctionId(transition: string): string {
  const t = (transition || 'SMOOTH').toUpperCase();
  if (t === 'FRONT_F') return 'front_heavy_v1';
  if (t === 'BACK_F') return 'back_heavy_v1';
  return 'smooth_hermite_v1';
}

/**
 * Construct the deterministic Canonical Glyph Payload (CHOCOBEI_GLYPH_HASH_V1).
 * Excludes transient state: export time, zip name, part_index, part_count, file paths, UI zoom, selection.
 */
export function buildCanonicalGlyphPayload(gene: GeneCard): CanonicalGlyphPayload {
  const safeUni = (gene.unicode || '').replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  const glyphId = getCanonicalGlyphId(gene.unicode);
  const baseWidth = 80;

  // Default brush parameters
  const defStartRatio = quantizeVal(gene.brushParams?.startWidthRatio ?? 0.4);
  const defEndRatio = quantizeVal(gene.brushParams?.endWidthRatio ?? 0.6);
  const defTrans = ((gene.brushParams?.transition ?? 'SMOOTH') as 'SMOOTH' | 'FRONT_F' | 'BACK_F');
  const defStartCap = String((gene.brushParams as any)?.startCapStyle || (gene.brushParams as any)?.start_cap_style || (gene.brushParams as any)?.capStyle || 'round');
  const defEndCap = String((gene.brushParams as any)?.endCapStyle || (gene.brushParams as any)?.end_cap_style || (gene.brushParams as any)?.capStyle || 'round');
  const defJoin = String((gene.brushParams as any)?.joinStyle || (gene.brushParams as any)?.join_style || 'round');

  const brushDefault: CanonicalBrushProfile = {
    brush_profile_id: `brush_u${safeUni}_default`,
    start_width_ratio: defStartRatio,
    end_width_ratio: defEndRatio,
    start_width: quantizeVal(baseWidth * defStartRatio),
    end_width: quantizeVal(baseWidth * defEndRatio),
    transition: defTrans,
    transition_function_id: getTransitionFunctionId(defTrans),
    start_cap_style: defStartCap,
    end_cap_style: defEndCap,
    cap_style: defStartCap === defEndCap ? defStartCap : `${defStartCap}_${defEndCap}`,
    join_style: defJoin
  };

  // Canonical Layers sorted ascending by orderIndex
  const layers: CanonicalLayer[] = (gene.layers || [])
    .slice()
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map(l => ({
      layer_id: l.id,
      order_index: l.orderIndex,
      visible: Boolean(l.visible)
    }));

  const layerOrderMap = new Map<string, number>();
  layers.forEach((l, idx) => {
    layerOrderMap.set(l.layer_id, idx);
  });

  // Canonical Paths: migrated to valid layer, then ordered by layer orderIndex, then sequence
  const rawPaths = gene.paths || [];
  const migratedPaths = rawPaths.map(p => {
    const layerExists = gene.layers?.some(l => l.id === p.layerId);
    return layerExists ? p : { ...p, layerId: gene.layers?.[0]?.id };
  });

  // Sort paths deterministically by layer orderIndex, keeping relative position within same layer
  const pathLayerRank = (p: BezierPath) => {
    if (!p.layerId) return 9999;
    return layerOrderMap.has(p.layerId) ? layerOrderMap.get(p.layerId)! : 9999;
  };

  const sortedPathsWithIndex = migratedPaths.map((p, originalIdx) => ({ p, originalIdx }));
  sortedPathsWithIndex.sort((a, b) => {
    const rankDiff = pathLayerRank(a.p) - pathLayerRank(b.p);
    if (rankDiff !== 0) return rankDiff;
    return a.originalIdx - b.originalIdx;
  });

  const paths: CanonicalPath[] = sortedPathsWithIndex.map(({ p }, pathIdx) => {
    const pStartRatio = quantizeVal(p.brushParams?.startWidthRatio ?? defStartRatio);
    const pEndRatio = quantizeVal(p.brushParams?.endWidthRatio ?? defEndRatio);
    const pTrans = ((p.brushParams?.transition ?? defTrans) as 'SMOOTH' | 'FRONT_F' | 'BACK_F');
    const pStartCap = String((p.brushParams as any)?.startCapStyle || (p.brushParams as any)?.start_cap_style || (p.brushParams as any)?.capStyle || defStartCap);
    const pEndCap = String((p.brushParams as any)?.endCapStyle || (p.brushParams as any)?.end_cap_style || (p.brushParams as any)?.capStyle || defEndCap);
    const pJoin = String((p.brushParams as any)?.joinStyle || (p.brushParams as any)?.join_style || defJoin);
    const pDirection = String((p as any).direction || 'FORWARD');

    const brushProfile: CanonicalBrushProfile = {
      brush_profile_id: `brush_u${safeUni}_${p.id}`,
      start_width_ratio: pStartRatio,
      end_width_ratio: pEndRatio,
      start_width: quantizeVal(baseWidth * pStartRatio),
      end_width: quantizeVal(baseWidth * pEndRatio),
      transition: pTrans,
      transition_function_id: getTransitionFunctionId(pTrans),
      start_cap_style: pStartCap,
      end_cap_style: pEndCap,
      cap_style: pStartCap === pEndCap ? pStartCap : `${pStartCap}_${pEndCap}`,
      join_style: pJoin
    };

    const nodes: CanonicalPathNode[] = (p.nodes || []).map(n => ({
      node_id: n.id,
      p: {
        x: scaleAndQuantizeCoord(n.p.x),
        y: scaleAndQuantizeCoord(n.p.y)
      },
      cp1: n.cp1
        ? {
            x: scaleAndQuantizeCoord(n.cp1.x),
            y: scaleAndQuantizeCoord(n.cp1.y)
          }
        : null,
      cp2: n.cp2
        ? {
            x: scaleAndQuantizeCoord(n.cp2.x),
            y: scaleAndQuantizeCoord(n.cp2.y)
          }
        : null,
      corner_radius: scaleAndQuantizeCoord(n.cornerRadius || 0)
    }));

    return {
      path_id: p.id,
      layer_id: p.layerId || '',
      order_in_layer: pathIdx,
      closed: Boolean(p.closed),
      direction: pDirection,
      start_node_id: p.nodes[0]?.id || '',
      end_node_id: p.nodes[p.nodes.length - 1]?.id || '',
      brush_profile: brushProfile,
      nodes
    };
  });

  // Note on Architectural Boundary:
  // CAM process parameters (cross_gap, t_avoid, collinear_angle, machine pressure, speed, temperature)
  // are CAM/manufacturing execution parameters, NOT glyph geometry or visual design data.
  // They are strictly excluded from CanonicalGlyphPayload and CHOCOBEI_GLYPH_HASH_V1.

  return {
    contract_version: CHOCOBEI_GLYPH_HASH_CONTRACT_ID,
    identity_contract_id: CHOCOBEI_GLYPH_IDENTITY_CONTRACT_ID,
    glyph_id: glyphId,
    unicode: (gene.unicode || '').trim().toUpperCase(),
    char: gene.displayText || '',
    coordinate_space: 'FONT_SPACE_1000',
    base_width: baseWidth,
    scale_x_max: quantizeVal(gene.scaleXMax || 2.5),
    brush_default: brushDefault,
    layers,
    paths
  };
}

/**
 * Deterministic JSON serialization with recursively sorted object keys (RFC 8785 JCS principles).
 */
export function canonicalStringify(obj: any): string {
  if (obj === null || typeof obj !== 'object') {
    if (typeof obj === 'number') {
      if (Object.is(obj, -0)) return '0';
      return String(obj);
    }
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return '[' + obj.map(item => canonicalStringify(item)).join(',') + ']';
  }
  const keys = Object.keys(obj).sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalStringify(obj[k])).join(',') + '}';
}

/**
 * Pure TypeScript deterministic SHA-256 implementation.
 * Produces standard SHA-256 hex digest synchronously on any runtime.
 */
export function sha256Hex(utf8Str: string): string {
  // Convert UTF-8 string to byte array
  let byteStr = '';
  if (typeof TextEncoder !== 'undefined') {
    const bytes = new TextEncoder().encode(utf8Str);
    for (let i = 0; i < bytes.length; i++) {
      byteStr += String.fromCharCode(bytes[i]);
    }
  } else {
    // Fallback UTF-8 encoder
    for (let i = 0; i < utf8Str.length; i++) {
      let code = utf8Str.charCodeAt(i);
      if (code < 0x80) {
        byteStr += String.fromCharCode(code);
      } else if (code < 0x800) {
        byteStr += String.fromCharCode(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else if (code < 0xd800 || code >= 0xe000) {
        byteStr += String.fromCharCode(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      } else {
        i++;
        code = 0x10000 + (((code & 0x3ff) << 10) | (utf8Str.charCodeAt(i) & 0x3ff));
        byteStr += String.fromCharCode(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f)
        );
      }
    }
  }

  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount));
  }

  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  const lengthProperty = 'length';
  let i = 0;
  let j = 0;
  let result = '';
  const words: number[] = [];
  const asciiBitLength = byteStr[lengthProperty] * 8;
  let hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;
  const isComposite: Record<number, boolean> = {};

  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) isComposite[i] = true;
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  hash = hash.slice(0, 8);
  byteStr += '\x80';
  while ((byteStr[lengthProperty] % 64) - 56) byteStr += '\x00';
  for (i = 0; i < byteStr[lengthProperty]; i++) {
    j = byteStr.charCodeAt(i);
    words[i >> 2] |= j << ((3 - (i % 4)) * 8);
  }
  words[words[lengthProperty]] = (asciiBitLength / maxWord) | 0;
  words[words[lengthProperty]] = asciiBitLength | 0;

  for (j = 0; j < words[lengthProperty]; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash;
    hash = hash.slice(0, 8);
    for (i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const s0 = rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3);
      const s1 = rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10);
      const ch = (hash[4] & hash[5]) ^ (~hash[4] & hash[6]);
      const temp1 =
        hash[7] +
        (rightRotate(hash[4], 6) ^ rightRotate(hash[4], 11) ^ rightRotate(hash[4], 25)) +
        ch +
        k[i] +
        (w[i] = (i < 16) ? w[i] : (w[i - 16] + s0 + w[i - 7] + s1) | 0);
      const maj = (hash[0] & hash[1]) ^ (hash[0] & hash[2]) ^ (hash[1] & hash[2]);
      const temp2 = (rightRotate(hash[0], 2) ^ rightRotate(hash[0], 13) ^ rightRotate(hash[0], 22)) + maj;
      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
    }
    for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }

  for (i = 0; i < 8; i++) {
    for (let i2 = 3; i2 >= 0; i2--) {
      const b = (hash[i] >> (i2 * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

/**
 * Compute the Canonical Glyph Source Hash (SHA-256) of a GeneCard.
 */
export function computeGlyphSourceHash(gene: GeneCard): string {
  const payload = buildCanonicalGlyphPayload(gene);
  const serialized = canonicalStringify(payload);
  return sha256Hex(serialized);
}

/**
 * Ensure a GeneCard has a valid initialized glyph_revision and glyph_source_hash.
 */
export function ensureGlyphIdentity(gene: GeneCard): GeneCard {
  const currentHash = computeGlyphSourceHash(gene);
  return {
    ...gene,
    glyph_revision: gene.glyph_revision || 1,
    glyph_source_hash: currentHash
  };
}

/**
 * Commit changes to a glyph on formal save / commit boundary.
 *
 * Rules:
 * - If prevGene doesn't exist: revision = 1, hash = newHash
 * - If newHash === prevHash: canonical source is identical (e.g. no-op save, or undid back to exact state).
 *   Revision DOES NOT increment.
 * - If newHash !== prevHash: canonical source has changed.
 *   Revision increments by 1 (monotonic growth), hash updates to newHash.
 */
export function commitGeneChanges(prevGene: GeneCard | undefined, currentGene: GeneCard): GeneCard {
  const newHash = computeGlyphSourceHash(currentGene);
  if (!prevGene) {
    return {
      ...currentGene,
      glyph_revision: currentGene.glyph_revision || 1,
      glyph_source_hash: newHash
    };
  }

  const prevHash = prevGene.glyph_source_hash || computeGlyphSourceHash(prevGene);
  const prevRevision = prevGene.glyph_revision || 1;

  if (newHash === prevHash) {
    // Unchanged content: keep existing revision and hash
    return {
      ...currentGene,
      glyph_revision: prevRevision,
      glyph_source_hash: prevHash
    };
  }

  // Canonical content truly changed: increment revision monotonically
  return {
    ...currentGene,
    glyph_revision: prevRevision + 1,
    glyph_source_hash: newHash
  };
}

export const CHOCOBEI_GLYPH_RENDER_MODEL_ID = 'CHOCOBEI_GLYPH_RENDER_MODEL_V1';
export const CHOCOBEI_GLYPH_RENDER_MODEL_VERSION = 1;

/**
 * Composite Rendered Identity:
 * Combines canonical glyph source identity with the deterministic render model identity.
 * Guarantees that any external APP/CAM engine renders the exact same black glyph pixels.
 */
export interface GlyphRenderIdentity {
  glyph_id: string;
  unicode: string;
  glyph_revision: number;
  glyph_source_hash: string;
  render_model_id: string;
  render_model_version: number;
}

export function getGlyphRenderIdentity(gene: GeneCard): GlyphRenderIdentity {
  const glyphId = getCanonicalGlyphId(gene.unicode);
  const glyphRevision = gene.glyph_revision || 1;
  const glyphSourceHash = gene.glyph_source_hash || computeGlyphSourceHash(gene);
  return {
    glyph_id: glyphId,
    unicode: gene.unicode,
    glyph_revision: glyphRevision,
    glyph_source_hash: glyphSourceHash,
    render_model_id: CHOCOBEI_GLYPH_RENDER_MODEL_ID,
    render_model_version: CHOCOBEI_GLYPH_RENDER_MODEL_VERSION
  };
}
