/**
 * CHOCOBEI_FONT_PACKAGE_VALIDATOR_V1
 * 
 * Authoritative package-level verification engine for ChocoBei Manufacturing Font Packages.
 * 
 * Enforces:
 * - Level 1: Structure (Required assets & JSON parse integrity)
 * - Level 2: Identity (Glyph identity, revision, and source hash cross-file consistency)
 * - Level 3: Geometry & Path (Node integrity, direction, coordinates validity, FONT_SPACE_1000)
 * - Level 4: Brush Profile & Width (Width ratios, math calculations, transition function contracts)
 * - Level 5: Derived Asset Consistency (Display and Output strict projection from Traced source)
 * - Level 6: Bounds & Resolved Geometry (Rendered bounds accuracy, 100% geometry containment)
 * - Level 7: Glyph Source Hash (SHA-256 recomputation from canonical payload)
 * - Level 8: Render Model Golden Fixtures (CHOCOBEI_GLYPH_RENDER_MODEL_V1 14 golden test execution)
 * - Level 9: CAM Process Parameter Isolation (CAM parameters prohibited from canonical glyph source)
 * - Level 10: Asset SHA-256 Hash Integrity (Asset hashes consistency with stored SHA-256)
 * - Level 11: Schema Validation (Structural conformance to JSON schemas)
 */

import { GeneCard } from './types';
import { 
  sha256Hex, 
  computeGlyphSourceHash, 
  buildCanonicalGlyphPayload, 
  CHOCOBEI_GLYPH_IDENTITY_CONTRACT_ID,
  CHOCOBEI_GLYPH_HASH_CONTRACT_ID,
  HASH_ALGORITHM,
  getCanonicalGlyphId
} from './glyphIdentity';
import { 
  runGoldenTests, 
  CHOCOBEI_GLYPH_RENDER_MODEL_ID, 
  CHOCOBEI_GLYPH_RENDER_MODEL_VERSION 
} from './renderModel';
import { resolveVariableWidthStroke, computePathRenderedBounds } from './svgUtils';

export const CHOCOBEI_FONT_PACKAGE_VALIDATOR_ID = 'CHOCOBEI_FONT_PACKAGE_VALIDATOR_V1';
export const CHOCOBEI_FONT_PACKAGE_VALIDATOR_VERSION = 1;

export type ValidationErrorCode = 
  | 'FAIL_REQUIRED_ASSET_MISSING'
  | 'FAIL_INVALID_JSON_SYNTAX'
  | 'FAIL_GLYPH_IDENTITY_MISMATCH'
  | 'FAIL_INVALID_REVISION'
  | 'FAIL_PATH_INTEGRITY'
  | 'FAIL_COORDINATE_SPACE_CONTRACT'
  | 'FAIL_BRUSH_PROFILE_MISSING'
  | 'FAIL_WIDTH_CALCULATION'
  | 'FAIL_UNKNOWN_WIDTH_INTERPOLATION'
  | 'FAIL_DERIVED_ASSET_DIVERGENCE'
  | 'FAIL_RENDERED_BOUNDS'
  | 'FAIL_GLYPH_SOURCE_HASH'
  | 'FAIL_RENDER_MODEL_GOLDEN'
  | 'FAIL_GLYPH_CAM_DATA_CONTAMINATION'
  | 'FAIL_ASSET_HASH'
  | 'FAIL_SCHEMA_VALIDATION';

export type ValidationLevel = 
  | 'STRUCTURE'
  | 'IDENTITY'
  | 'GEOMETRY'
  | 'BRUSH_WIDTH'
  | 'DERIVED_ASSETS'
  | 'BOUNDS_GEOMETRY'
  | 'SOURCE_HASH'
  | 'RENDER_MODEL'
  | 'CAM_ISOLATION'
  | 'ASSET_HASHES'
  | 'SCHEMA';

export interface ValidationErrorItem {
  code: ValidationErrorCode;
  level: ValidationLevel;
  file?: string;
  glyph_id?: string;
  path_id?: string;
  detail: string;
}

export interface LevelEvaluation {
  level: ValidationLevel;
  passed: boolean;
  error_count: number;
}

export interface ValidationReport {
  validator: typeof CHOCOBEI_FONT_PACKAGE_VALIDATOR_ID;
  version: typeof CHOCOBEI_FONT_PACKAGE_VALIDATOR_VERSION;
  status: 'VALID' | 'INVALID';
  total_glyphs_checked: number;
  total_paths_checked: number;
  levels_evaluated: LevelEvaluation[];
  errors: ValidationErrorItem[];
  warnings: string[];
  summary: string;
}

/**
 * All required file paths in a valid ChocoBei Font Package
 */


/**
 * Validates a complete font package represented as an in-memory map of file paths to contents.
 * 
 * @param files Map or Record of relative file paths in the package to their string contents.
 * @param originalGenes Optional array of original GeneCards for end-to-end source parity verification.
 */
export function validateFontPackage(
  files: Map<string, string> | Record<string, string>,
  originalGenes?: GeneCard[]
): ValidationReport {
  const fileMap = files instanceof Map ? files : new Map(Object.entries(files));
  const errors: ValidationErrorItem[] = [];
  const warnings: string[] = [];

  const addError = (err: ValidationErrorItem) => {
    errors.push(err);
  };

  const parsedJsonCache = new Map<string, any>();

  // =========================================================================
  // LEVEL 1: STRUCTURE - Required files and JSON syntax
  // =========================================================================
  const manifestContent = fileMap.get('package_manifest.json');
  let requiredFiles = ['package_manifest.json'];
  if (manifestContent) {
    try {
      const parsedManifest = JSON.parse(manifestContent);
      if (parsedManifest && Array.isArray(parsedManifest.required_assets)) {
        requiredFiles = [...new Set(['package_manifest.json', ...parsedManifest.required_assets])];
      }
    } catch(e) {}
  }
  for (const reqFile of requiredFiles) {
    if (!fileMap.has(reqFile)) {
      addError({
        code: 'FAIL_REQUIRED_ASSET_MISSING',
        level: 'STRUCTURE',
        file: reqFile,
        detail: `Required package file missing: "${reqFile}"`
      });
    } else {
      const content = fileMap.get(reqFile)!;
      try {
        const parsed = JSON.parse(content);
        parsedJsonCache.set(reqFile, parsed);
      } catch (e: any) {
        addError({
          code: 'FAIL_INVALID_JSON_SYNTAX',
          level: 'STRUCTURE',
          file: reqFile,
          detail: `File "${reqFile}" contains invalid JSON syntax: ${e.message}`
        });
      }
    }
  }

  // If critical files failed to parse or are missing, early return invalid report
  const manifest = parsedJsonCache.get('package_manifest.json');
  const tracedGlyphs = parsedJsonCache.get('glyphs/traced_glyphs.json');
  const brushProfiles = parsedJsonCache.get('glyphs/brush_profiles.json');
  const charIdentityIndex = parsedJsonCache.get('identity/character_identity_index.json');
  const fontMapping = parsedJsonCache.get('font_mapping.json');
  const displayPackage = parsedJsonCache.get('display/display_package_0001.json');
  const outputPackage = parsedJsonCache.get('output/output_package_0001.json');
  const metricsIndex = parsedJsonCache.get('glyphs/metrics_index.json');
  const assetHashes = parsedJsonCache.get('hashes/asset_hashes.json');

  let totalGlyphsChecked = 0;
  let totalPathsChecked = 0;

  if (Array.isArray(tracedGlyphs)) {
    totalGlyphsChecked = tracedGlyphs.length;
  }

  // =========================================================================
  // LEVEL 2: IDENTITY - Identity cross-file consistency & revision
  // =========================================================================
  if (Array.isArray(tracedGlyphs)) {
    const identityMap = new Map<string, any>();
    if (charIdentityIndex && typeof charIdentityIndex === 'object') {
      const entries = charIdentityIndex.characters || charIdentityIndex.entries || [];
      if (Array.isArray(entries)) {
        entries.forEach((e: any) => {
          if (e.unicode) identityMap.set(e.unicode, e);
        });
      }
    }

    const mappingMap = new Map<string, any>();
    if (Array.isArray(fontMapping)) {
      fontMapping.forEach((m: any) => {
        if (m.unicode) mappingMap.set(m.unicode, m);
      });
    }

    const displayGlyphsMap = new Map<string, any>();
    if (displayPackage && Array.isArray(displayPackage.glyphs)) {
      displayPackage.glyphs.forEach((g: any) => {
        if (g.glyph_id) displayGlyphsMap.set(g.glyph_id, g);
      });
    }

    const outputGlyphsMap = new Map<string, any>();
    if (outputPackage && Array.isArray(outputPackage.glyphs)) {
      outputPackage.glyphs.forEach((g: any) => {
        if (g.glyph_id) outputGlyphsMap.set(g.glyph_id, g);
      });
    }

    for (const tg of tracedGlyphs) {
      const gId = tg.glyph_id;
      const unicode = tg.unicode;
      const rev = tg.glyph_revision;
      const hash = tg.glyph_source_hash;
      const rModelId = tg.render_model_id;
      const rModelVer = tg.render_model_version;

      // Check revision >= 1
      if (typeof rev !== 'number' || rev < 1 || !Number.isInteger(rev)) {
        addError({
          code: 'FAIL_INVALID_REVISION',
          level: 'IDENTITY',
          glyph_id: gId,
          detail: `Glyph "${gId}" has invalid glyph_revision: ${rev} (must be integer >= 1)`
        });
      }

      // Check against character_identity_index
      const idEntry = identityMap.get(unicode);
      if (idEntry) {
        if (
          idEntry.glyph_id !== gId ||
          idEntry.glyph_revision !== rev ||
          idEntry.glyph_source_hash !== hash ||
          idEntry.render_model_id !== rModelId ||
          idEntry.render_model_version !== rModelVer
        ) {
          addError({
            code: 'FAIL_GLYPH_IDENTITY_MISMATCH',
            level: 'IDENTITY',
            file: 'identity/character_identity_index.json',
            glyph_id: gId,
            detail: `Identity index entry for "${gId}" differs from traced_glyphs.json`
          });
        }
      }

      // Check against display_package_0001
      const dispEntry = displayGlyphsMap.get(gId);
      if (dispEntry) {
        if (
          dispEntry.glyph_revision !== rev ||
          dispEntry.glyph_source_hash !== hash ||
          dispEntry.render_model_id !== rModelId ||
          dispEntry.render_model_version !== rModelVer
        ) {
          addError({
            code: 'FAIL_GLYPH_IDENTITY_MISMATCH',
            level: 'IDENTITY',
            file: 'display/display_package_0001.json',
            glyph_id: gId,
            detail: `Display package entry for "${gId}" has mismatched revision, hash, or render_model`
          });
        }
      } else {
        addError({
          code: 'FAIL_GLYPH_IDENTITY_MISMATCH',
          level: 'IDENTITY',
          file: 'display/display_package_0001.json',
          glyph_id: gId,
          detail: `Display package is missing glyph "${gId}"`
        });
      }

      // Check against output_package_0001
      const outEntry = outputGlyphsMap.get(gId);
      if (outEntry) {
        if (
          outEntry.glyph_revision !== rev ||
          outEntry.glyph_source_hash !== hash ||
          outEntry.render_model_id !== rModelId ||
          outEntry.render_model_version !== rModelVer
        ) {
          addError({
            code: 'FAIL_GLYPH_IDENTITY_MISMATCH',
            level: 'IDENTITY',
            file: 'output/output_package_0001.json',
            glyph_id: gId,
            detail: `Output package entry for "${gId}" has mismatched revision, hash, or render_model`
          });
        }
      } else {
        addError({
          code: 'FAIL_GLYPH_IDENTITY_MISMATCH',
          level: 'IDENTITY',
          file: 'output/output_package_0001.json',
          glyph_id: gId,
          detail: `Output package is missing glyph "${gId}"`
        });
      }
    }
  }

  // =========================================================================
  // LEVEL 3: GEOMETRY - Path integrity, node sequence, and FONT_SPACE_1000
  // =========================================================================
  if (Array.isArray(tracedGlyphs)) {
    for (const tg of tracedGlyphs) {
      const gId = tg.glyph_id;
      const paths = tg.paths || [];

      if (!Array.isArray(paths) || paths.length === 0) {
        addError({
          code: 'FAIL_PATH_INTEGRITY',
          level: 'GEOMETRY',
          glyph_id: gId,
          detail: `Glyph "${gId}" has no valid paths array`
        });
        continue;
      }

      const pathIdSet = new Set<string>();

      for (const p of paths) {
        totalPathsChecked++;
        const pId = p.path_id;

        if (!pId || pathIdSet.has(pId)) {
          addError({
            code: 'FAIL_PATH_INTEGRITY',
            level: 'GEOMETRY',
            glyph_id: gId,
            path_id: pId,
            detail: `Path ID "${pId}" is missing or duplicate in glyph "${gId}"`
          });
        }
        pathIdSet.add(pId);

        if (p.direction !== 'FORWARD') {
          addError({
            code: 'FAIL_PATH_INTEGRITY',
            level: 'GEOMETRY',
            glyph_id: gId,
            path_id: pId,
            detail: `Path "${pId}" direction is "${p.direction}", must be "FORWARD"`
          });
        }

        const nodes = p.nodes || [];
        if (!Array.isArray(nodes) || nodes.length < 1) {
          addError({
            code: 'FAIL_PATH_INTEGRITY',
            level: 'GEOMETRY',
            glyph_id: gId,
            path_id: pId,
            detail: `Path "${pId}" contains insufficient nodes (${nodes.length})`
          });
          continue;
        }

        // Check start_node_id and end_node_id
        if (p.start_node_id !== nodes[0].id) {
          addError({
            code: 'FAIL_PATH_INTEGRITY',
            level: 'GEOMETRY',
            glyph_id: gId,
            path_id: pId,
            detail: `Path "${pId}" start_node_id "${p.start_node_id}" does not match nodes[0].id "${nodes[0].id}"`
          });
        }

        if (p.end_node_id !== nodes[nodes.length - 1].id) {
          addError({
            code: 'FAIL_PATH_INTEGRITY',
            level: 'GEOMETRY',
            glyph_id: gId,
            path_id: pId,
            detail: `Path "${pId}" end_node_id "${p.end_node_id}" does not match last node id "${nodes[nodes.length - 1].id}"`
          });
        }
        
        if (nodes.length >= 2 && p.start_node_id === p.end_node_id) {
          addError({
            code: 'FAIL_PATH_INTEGRITY',
            level: 'GEOMETRY',
            glyph_id: gId,
            path_id: pId,
            detail: `Open path "${pId}" with ${nodes.length} nodes must have different start_node_id and end_node_id`
          });
        }

        const nodeIdSet = new Set<string>();
        for (const node of nodes) {
          if (!node.id || nodeIdSet.has(node.id)) {
            addError({
              code: 'FAIL_PATH_INTEGRITY',
              level: 'GEOMETRY',
              glyph_id: gId,
              path_id: pId,
              detail: `Node ID "${node.id}" is missing or duplicate in path "${pId}"`
            });
          }
          nodeIdSet.add(node.id);

          // Validate coordinates
          const coords = [node.p?.x, node.p?.y];
          if (node.cp1) {
            coords.push(node.cp1.x, node.cp1.y);
          }
          if (node.cp2) {
            coords.push(node.cp2.x, node.cp2.y);
          }

          for (const c of coords) {
            if (typeof c !== 'number' || !Number.isFinite(c) || Number.isNaN(c)) {
              addError({
                code: 'FAIL_PATH_INTEGRITY',
                level: 'GEOMETRY',
                glyph_id: gId,
                path_id: pId,
                detail: `Node "${node.id}" has invalid coordinate (NaN, Infinite or non-number): ${c}`
              });
}
          }
        }
      }
    }
  }

  // =========================================================================
  // LEVEL 4: BRUSH / WIDTH - Brush profile matching, width calculation, and transition
  // =========================================================================
  const brushProfileMap = new Map<string, any>();
  const referencedBrushIds = new Set<string>();
  if (Array.isArray(brushProfiles)) {
    brushProfiles.forEach((bp: any) => {
      if (bp.brush_profile_id) brushProfileMap.set(bp.brush_profile_id, bp);
    });
  }

  if (Array.isArray(tracedGlyphs)) {
    for (const tg of tracedGlyphs) {
      const gId = tg.glyph_id;
      for (const p of tg.paths || []) {
        const bpId = p.brush_profile_id;
        if (bpId) referencedBrushIds.add(bpId);
        const bp = brushProfileMap.get(bpId);

        if (!bp) {
          addError({
            code: 'FAIL_BRUSH_PROFILE_MISSING',
            level: 'BRUSH_WIDTH',
            glyph_id: gId,
            path_id: p.path_id,
            detail: `Missing brush profile "${bpId}" for path "${p.path_id}"`
          });
          continue;
        }

        // Verify base width and coordinate unit
        if (bp.base_width !== 80 || bp.width_unit !== 'font_unit' || bp.units_per_em !== 1000) {
          addError({
            code: 'FAIL_COORDINATE_SPACE_CONTRACT',
            level: 'BRUSH_WIDTH',
            glyph_id: gId,
            path_id: p.path_id,
            detail: `Brush profile "${bpId}" has invalid base_width (${bp.base_width}), width_unit (${bp.width_unit}), or units_per_em (${bp.units_per_em})`
          });
        }

        // Verify start_width and end_width calculation
        const expectedStartWidth = Math.round(bp.base_width * bp.start_width_ratio * 100) / 100;
        const expectedEndWidth = Math.round(bp.base_width * bp.end_width_ratio * 100) / 100;

        if (Math.abs(bp.start_width - expectedStartWidth) > 0.05) {
          addError({
            code: 'FAIL_WIDTH_CALCULATION',
            level: 'BRUSH_WIDTH',
            glyph_id: gId,
            path_id: p.path_id,
            detail: `Brush profile "${bpId}" start_width mismatch: expected ${expectedStartWidth}, got ${bp.start_width}`
          });
        }

        if (Math.abs(bp.end_width - expectedEndWidth) > 0.05) {
          addError({
            code: 'FAIL_WIDTH_CALCULATION',
            level: 'BRUSH_WIDTH',
            glyph_id: gId,
            path_id: p.path_id,
            detail: `Brush profile "${bpId}" end_width mismatch: expected ${expectedEndWidth}, got ${bp.end_width}`
          });
        }

        // Verify transition and transition_function
        const trans = String(bp.transition).toLowerCase();
        const expectedFuncMap: Record<string, string> = {
          smooth: 'SMOOTHSTEP_CUBIC_V1',
          front_f: 'EASE_OUT_CUBIC_V1',
          back_f: 'EASE_IN_CUBIC_V1'
        };

        if (!expectedFuncMap[trans]) {
          addError({
            code: 'FAIL_UNKNOWN_WIDTH_INTERPOLATION',
            level: 'BRUSH_WIDTH',
            glyph_id: gId,
            path_id: p.path_id,
            detail: `Brush profile "${bpId}" has unknown transition: "${bp.transition}"`
          });
        } else if (bp.interpolation_model?.function_id !== expectedFuncMap[trans]) {
          addError({
            code: 'FAIL_UNKNOWN_WIDTH_INTERPOLATION',
            level: 'BRUSH_WIDTH',
            glyph_id: gId,
            path_id: p.path_id,
            detail: `Brush profile "${bpId}" transition "${trans}" expects function_id "${expectedFuncMap[trans]}", got "${bp.interpolation_model?.function_id}"`
          });
        }

        // Verify parameterization id
        if (bp.interpolation_model?.parameterization_id !== 'CHOCOBEI_PATH_PARAMETERIZATION_V1') {
          addError({
            code: 'FAIL_UNKNOWN_WIDTH_INTERPOLATION',
            level: 'BRUSH_WIDTH',
            glyph_id: gId,
            path_id: p.path_id,
            detail: `Brush profile "${bpId}" parameterization_id must be "CHOCOBEI_PATH_PARAMETERIZATION_V1", got "${bp.interpolation_model?.parameterization_id}"`
          });
        }
      }
    }
  }

  
  // Check for orphaned brush profiles
  if (Array.isArray(brushProfiles)) {
    brushProfiles.forEach((bp: any) => {
      if (bp.brush_profile_id && !referencedBrushIds.has(bp.brush_profile_id)) {
        addError({
          code: 'FAIL_BRUSH_PROFILE_MISSING',
          level: 'BRUSH_WIDTH',
          detail: `Brush profile "${bp.brush_profile_id}" is defined but never referenced by any path`
        });
      }
    });
  }

  // =========================================================================
  // LEVEL 5: DERIVED ASSET CONSISTENCY - Display and Output projection check
  // =========================================================================
  if (Array.isArray(tracedGlyphs) && displayPackage && outputPackage) {
    const tracedMap = new Map<string, any>();
    tracedGlyphs.forEach((t: any) => tracedMap.set(t.glyph_id, t));

    // Check display package
    for (const dg of displayPackage.glyphs || []) {
      const tg = tracedMap.get(dg.glyph_id);
      if (!tg) continue;

      if (dg.paths?.length !== tg.paths?.length) {
        addError({
          code: 'FAIL_DERIVED_ASSET_DIVERGENCE',
          level: 'DERIVED_ASSETS',
          file: 'display/display_package_0001.json',
          glyph_id: dg.glyph_id,
          detail: `Display glyph "${dg.glyph_id}" paths count (${dg.paths?.length}) differs from traced (${tg.paths?.length})`
        });
        continue;
      }

      for (let i = 0; i < dg.paths.length; i++) {
        const dp = dg.paths[i];
        const tp = tg.paths[i];
        if (dp.id !== tp.path_id || dp.nodes?.length !== tp.nodes?.length) {
          addError({
            code: 'FAIL_DERIVED_ASSET_DIVERGENCE',
            level: 'DERIVED_ASSETS',
            file: 'display/display_package_0001.json',
            glyph_id: dg.glyph_id,
            path_id: dp.id,
            detail: `Display path "${dp.id}" structure diverged from traced path "${tp.path_id}"`
          });
          break;
        }

        // Deep Verify all node coordinates and control points match
        let diverged = false;
        for (let j = 0; j < dp.nodes.length; j++) {
          const dn = dp.nodes[j];
          const tn = tp.nodes[j];
          if (dn.id !== tn.id || dn.p?.x !== tn.p?.x || dn.p?.y !== tn.p?.y) diverged = true;
          if (dn.cp1?.x !== tn.cp1?.x || dn.cp1?.y !== tn.cp1?.y) diverged = true;
          if (dn.cp2?.x !== tn.cp2?.x || dn.cp2?.y !== tn.cp2?.y) diverged = true;
        }
        
        if (dp.brush_profile_id !== tp.brush_profile_id || dp.direction !== tp.direction || dp.start_node_id !== tp.start_node_id || dp.end_node_id !== tp.end_node_id) diverged = true;
        
        if (diverged) {
          addError({
            code: 'FAIL_DERIVED_ASSET_DIVERGENCE',
            level: 'DERIVED_ASSETS',
            file: 'display/display_package_0001.json',
            glyph_id: dg.glyph_id,
            path_id: dp.id,
            detail: `Display path "${dp.id}" geometry or semantic data diverged from canonical traced source`
          });
          break;
        }
      }
    }

    // Check output package
    for (const og of outputPackage.glyphs || []) {
      const tg = tracedMap.get(og.glyph_id);
      if (!tg) continue;

      if (og.paths?.length !== tg.paths?.length) {
        addError({
          code: 'FAIL_DERIVED_ASSET_DIVERGENCE',
          level: 'DERIVED_ASSETS',
          file: 'output/output_package_0001.json',
          glyph_id: og.glyph_id,
          detail: `Output glyph "${og.glyph_id}" paths count (${og.paths?.length}) differs from traced (${tg.paths?.length})`
        });
      } else {
        for (let i = 0; i < og.paths.length; i++) {
          const op = og.paths[i];
          const tp = tg.paths[i];
          if (op.id !== tp.path_id || op.nodes?.length !== tp.nodes?.length) {
            addError({
              code: 'FAIL_DERIVED_ASSET_DIVERGENCE',
              level: 'DERIVED_ASSETS',
              file: 'output/output_package_0001.json',
              glyph_id: og.glyph_id,
              path_id: op.id,
              detail: `Output path "${op.id}" structure diverged from traced path "${tp.path_id}"`
            });
            break;
          }
          let diverged = false;
          for (let j = 0; j < op.nodes.length; j++) {
            const on = op.nodes[j];
            const tn = tp.nodes[j];
            if (on.id !== tn.id || on.p?.x !== tn.p?.x || on.p?.y !== tn.p?.y) diverged = true;
            if (on.cp1?.x !== tn.cp1?.x || on.cp1?.y !== tn.cp1?.y) diverged = true;
            if (on.cp2?.x !== tn.cp2?.x || on.cp2?.y !== tn.cp2?.y) diverged = true;
          }
          if (op.brush_profile_id !== tp.brush_profile_id || op.direction !== tp.direction || op.start_node_id !== tp.start_node_id || op.end_node_id !== tp.end_node_id) diverged = true;
          if (diverged) {
            addError({
              code: 'FAIL_DERIVED_ASSET_DIVERGENCE',
              level: 'DERIVED_ASSETS',
              file: 'output/output_package_0001.json',
              glyph_id: og.glyph_id,
              path_id: op.id,
              detail: `Output path "${op.id}" geometry diverged from canonical traced source`
            });
            break;
          }
        }
      }
    }
  }

  // =========================================================================
  // LEVEL 6: BOUNDS & RESOLVED GEOMETRY - Containment & Accuracy
  // =========================================================================
  if (Array.isArray(tracedGlyphs)) {
    for (const tg of tracedGlyphs) {
      const gId = tg.glyph_id;
      const metrics = tg.metrics;
      if (!metrics || !metrics.rendered_glyph_bounds) {
        addError({
          code: 'FAIL_RENDERED_BOUNDS',
          level: 'BOUNDS_GEOMETRY',
          glyph_id: gId,
          detail: `Glyph "${gId}" is missing metrics or rendered_glyph_bounds`
        });
        continue;
      }

      const rb = metrics.rendered_glyph_bounds;
      const minX = rb.min_x ?? rb.x;
      const minY = rb.min_y ?? rb.y;
      const maxX = rb.max_x ?? (rb.x + rb.w);
      const maxY = rb.max_y ?? (rb.y + rb.h);

      // Recompute bounds and verify all micro-segments are strictly inside rendered_glyph_bounds
      for (const p of tg.paths || []) {
        const bp = brushProfileMap.get(p.brush_profile_id);
        if (!bp) continue;

        const brushParams = {
          startWidthRatio: bp.start_width_ratio,
          endWidthRatio: bp.end_width_ratio,
          transition: (bp.transition || 'smooth').toUpperCase() as any
        };

        const resolved = resolveVariableWidthStroke(p, brushParams, bp.base_width || 80, 0);

        if (resolved.type === 'circle' && resolved.circle) {
          const c = resolved.circle;
          const r = c.r + c.strokeWidth / 2;
          if (c.cx - r < minX - 0.5 || c.cx + r > maxX + 0.5 || c.cy - r < minY - 0.5 || c.cy + r > maxY + 0.5) {
            addError({
              code: 'FAIL_RENDERED_BOUNDS',
              level: 'BOUNDS_GEOMETRY',
              glyph_id: gId,
              path_id: p.path_id,
              detail: `Resolved circle primitive clips outside rendered_glyph_bounds for glyph "${gId}"`
            });
          }
        } else if (resolved.type === 'lines') {
          for (const seg of resolved.segments) {
            const r = seg.strokeWidth / 2;
            if (
              seg.x1 - r < minX - 0.5 || seg.x1 + r > maxX + 0.5 ||
              seg.y1 - r < minY - 0.5 || seg.y1 + r > maxY + 0.5 ||
              seg.x2 - r < minX - 0.5 || seg.x2 + r > maxX + 0.5 ||
              seg.y2 - r < minY - 0.5 || seg.y2 + r > maxY + 0.5
            ) {
              addError({
                code: 'FAIL_RENDERED_BOUNDS',
                level: 'BOUNDS_GEOMETRY',
                glyph_id: gId,
                path_id: p.path_id,
                detail: `Resolved stroke geometry micro-segment clips outside rendered_glyph_bounds for glyph "${gId}"`
              });
              break;
            }
          }
        }
      }
    }
  }

  // =========================================================================
  // LEVEL 7: GLYPH SOURCE HASH - Recompute SHA-256 and compare
  // =========================================================================
  if (originalGenes && Array.isArray(originalGenes)) {
    const geneMap = new Map<string, GeneCard>();
    originalGenes.forEach(g => {
      if (g.unicode) geneMap.set(g.unicode, g);
    });

    if (Array.isArray(tracedGlyphs)) {
      for (const tg of tracedGlyphs) {
        const g = geneMap.get(tg.unicode);
        if (g) {
          const computed = computeGlyphSourceHash(g);
          if (computed !== tg.glyph_source_hash) {
            addError({
              code: 'FAIL_GLYPH_SOURCE_HASH',
              level: 'SOURCE_HASH',
              glyph_id: tg.glyph_id,
              detail: `Glyph source hash mismatch for "${tg.glyph_id}": stored "${tg.glyph_source_hash}" != computed "${computed}"`
            });
          }
        }
      }
    }
  }

  // =========================================================================
  // LEVEL 8: RENDER MODEL GOLDEN FIXTURES - Execute 14 golden tests
  // =========================================================================
  const goldenFixtures = parsedJsonCache.get('app/render_model_v1_golden.json');
  if (goldenFixtures) {
    if (
      goldenFixtures.contract_id !== CHOCOBEI_GLYPH_RENDER_MODEL_ID ||
      goldenFixtures.version !== CHOCOBEI_GLYPH_RENDER_MODEL_VERSION
    ) {
      addError({
        code: 'FAIL_RENDER_MODEL_GOLDEN',
        level: 'RENDER_MODEL',
        file: 'app/render_model_v1_golden.json',
        detail: `Golden fixtures contract_id or version mismatch (${goldenFixtures.contract_id}, v${goldenFixtures.version})`
      });
    }

    const { all_passed, results } = runGoldenTests();
    if (!all_passed) {
      const failedCases = results.filter(r => !r.passed).map(r => r.name).join(', ');
      addError({
        code: 'FAIL_RENDER_MODEL_GOLDEN',
        level: 'RENDER_MODEL',
        file: 'app/render_model_v1_golden.json',
        detail: `Golden test verification failed for cases: ${failedCases}`
      });
    }
  }

  // =========================================================================
  // LEVEL 9: CAM PROCESS PARAMETER ISOLATION - Verify no CAM contamination
  // =========================================================================
  const forbiddenCamKeys = [
    'cross_gap', 'crossGap', 
    't_avoid', 'tAvoid', 
    'collinear_angle', 'collinearAngle', 
    'machine_pressure', 'speed', 
    'temperature', 'feed_rate', 'b_axis',
    'manufacturing_order', 'print_order', 'execution_order', 
    'manufacturingOrder', 'printOrder', 'executionOrder'
  ];

  if (Array.isArray(tracedGlyphs)) {
    for (const tg of tracedGlyphs) {
      const jsonStr = JSON.stringify(tg);
      for (const camKey of forbiddenCamKeys) {
        if (jsonStr.includes(`"${camKey}"`)) {
          addError({
            code: 'FAIL_GLYPH_CAM_DATA_CONTAMINATION',
            level: 'CAM_ISOLATION',
            glyph_id: tg.glyph_id,
            detail: `Glyph "${tg.glyph_id}" contains prohibited CAM process parameter "${camKey}" in canonical traced data`
          });
          break;
        }
      }
    }
  }

  // =========================================================================
  // LEVEL 10: ASSET SHA-256 HASH INTEGRITY
  // =========================================================================
  if (assetHashes && typeof assetHashes === 'object') {
    for (const [filePath, expectedHash] of Object.entries(assetHashes)) {
      const rawContent = fileMap.get(filePath);
      if (rawContent === undefined) {
        addError({
          code: 'FAIL_ASSET_HASH',
          level: 'ASSET_HASHES',
          file: filePath,
          detail: `File listed in asset_hashes.json does not exist in package: "${filePath}"`
        });
      } else {
        const computedHash = sha256Hex(rawContent);
        if (computedHash !== expectedHash) {
          addError({
            code: 'FAIL_ASSET_HASH',
            level: 'ASSET_HASHES',
            file: filePath,
            detail: `Asset SHA-256 mismatch for "${filePath}": stored ${expectedHash} != computed ${computedHash}`
          });
        }
      }
    }
  }

  // =========================================================================
  // LEVEL 11: SCHEMA VALIDATION - Validate basic JSON contract types
  // =========================================================================
  if (manifest) {
    if (typeof manifest.project !== 'string' || typeof manifest.font_id !== 'string' || typeof manifest.font_version !== 'string') {
      addError({
        code: 'FAIL_SCHEMA_VALIDATION',
        level: 'SCHEMA',
        file: 'package_manifest.json',
        detail: 'package_manifest.json missing required string properties (project, font_id, font_version)'
      });
    }
  }

  // Compute evaluation summary per level
  const allLevels: ValidationLevel[] = [
    'STRUCTURE',
    'IDENTITY',
    'GEOMETRY',
    'BRUSH_WIDTH',
    'DERIVED_ASSETS',
    'BOUNDS_GEOMETRY',
    'SOURCE_HASH',
    'RENDER_MODEL',
    'CAM_ISOLATION',
    'ASSET_HASHES',
    'SCHEMA'
  ];

  const levelsEvaluated: LevelEvaluation[] = allLevels.map(lvl => {
    const levelErrors = errors.filter(e => e.level === lvl);
    return {
      level: lvl,
      passed: levelErrors.length === 0,
      error_count: levelErrors.length
    };
  });

  const isAllValid = errors.length === 0;

  return {
    validator: CHOCOBEI_FONT_PACKAGE_VALIDATOR_ID,
    version: CHOCOBEI_FONT_PACKAGE_VALIDATOR_VERSION,
    status: isAllValid ? 'VALID' : 'INVALID',
    total_glyphs_checked: totalGlyphsChecked,
    total_paths_checked: totalPathsChecked,
    levels_evaluated: levelsEvaluated,
    errors,
    warnings,
    summary: isAllValid
      ? `All ${allLevels.length} validation levels PASSED across ${totalGlyphsChecked} glyphs and ${totalPathsChecked} paths. Ready for APP release.`
      : `Package validation FAILED with ${errors.length} error(s) across ${levelsEvaluated.filter(l => !l.passed).length} failed level(s).`
  };
}
