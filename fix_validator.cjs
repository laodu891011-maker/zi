const fs = require('fs');
const content = fs.readFileSync('src/packageValidator.ts', 'utf8');

let newContent = content.replace(/export const REQUIRED_PACKAGE_FILES: readonly string\[\] = \[\s*[\s\S]*?\];/g, '');

newContent = newContent.replace(
  /for \(const reqFile of REQUIRED_PACKAGE_FILES\) \{/,
  `const manifestContent = fileMap.get('package_manifest.json');
  let requiredFiles = ['package_manifest.json'];
  if (manifestContent) {
    try {
      const parsedManifest = JSON.parse(manifestContent);
      if (parsedManifest && Array.isArray(parsedManifest.required_assets)) {
        requiredFiles = [...new Set(['package_manifest.json', ...parsedManifest.required_assets])];
      }
    } catch(e) {}
  }
  for (const reqFile of requiredFiles) {`
);

// Remove strict coordinate limits
newContent = newContent.replace(
  /} else if \(c < -500 \|\| c > 2000\) {[\s\S]*?}/,
  ``
);

// Add referencedBrushIds set and update map population
newContent = newContent.replace(
  /const brushProfileMap = new Map<string, any>\(\);\s*if \(Array\.isArray\(brushProfiles\)\) \{\s*brushProfiles\.forEach\(\(bp: any\) => \{\s*if \(bp\.brush_profile_id\) brushProfileMap\.set\(bp\.brush_profile_id, bp\);\s*\}\);\s*\}/,
  `const brushProfileMap = new Map<string, any>();
  const referencedBrushIds = new Set<string>();
  if (Array.isArray(brushProfiles)) {
    brushProfiles.forEach((bp: any) => {
      if (bp.brush_profile_id) brushProfileMap.set(bp.brush_profile_id, bp);
    });
  }`
);

// Add referenced brush id to set
newContent = newContent.replace(
  /const bpId = p\.brush_profile_id;\s*const bp = brushProfileMap\.get\(bpId\);/,
  `const bpId = p.brush_profile_id;
        if (bpId) referencedBrushIds.add(bpId);
        const bp = brushProfileMap.get(bpId);`
);

// Verify transition and transition_function -> check interpolation_model.function_id
newContent = newContent.replace(
  /} else if \(bp\.transition_function !== expectedFuncMap\[trans\]\) \{\s*addError\(\{\s*code: 'FAIL_UNKNOWN_WIDTH_INTERPOLATION',[\s\S]*?\}\);\s*\}/,
  `} else if (bp.interpolation_model?.function_id !== expectedFuncMap[trans]) {
          addError({
            code: 'FAIL_UNKNOWN_WIDTH_INTERPOLATION',
            level: 'BRUSH_WIDTH',
            glyph_id: gId,
            path_id: p.path_id,
            detail: \`Brush profile "\${bpId}" transition "\${trans}" expects function_id "\${expectedFuncMap[trans]}", got "\${bp.interpolation_model?.function_id}"\`
          });
        }`
);

// Start node id == end node id check for >= 2
newContent = newContent.replace(
  /if \(p\.end_node_id !== nodes\[nodes\.length - 1\]\.id\) \{\s*addError\(\{\s*code: 'FAIL_PATH_INTEGRITY',[\s\S]*?detail: \`Path "\$\{pId\}" end_node_id "\$\{p\.end_node_id\}" does not match last node id "\$\{nodes\[nodes\.length - 1\]\.id\}"\`\s*\}\);\s*\}/,
  `if (p.end_node_id !== nodes[nodes.length - 1].id) {
          addError({
            code: 'FAIL_PATH_INTEGRITY',
            level: 'GEOMETRY',
            glyph_id: gId,
            path_id: pId,
            detail: \`Path "\${pId}" end_node_id "\${p.end_node_id}" does not match last node id "\${nodes[nodes.length - 1].id}"\`
          });
        }
        
        if (nodes.length >= 2 && p.start_node_id === p.end_node_id) {
          addError({
            code: 'FAIL_PATH_INTEGRITY',
            level: 'GEOMETRY',
            glyph_id: gId,
            path_id: pId,
            detail: \`Open path "\${pId}" with \${nodes.length} nodes must have different start_node_id and end_node_id\`
          });
        }`
);

// Derived assets check
const derivedAssetCheckReplacement = `// Deep Verify all node coordinates and control points match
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
            detail: \`Display path "\${dp.id}" geometry or semantic data diverged from canonical traced source\`
          });
          break;
        }`;

newContent = newContent.replace(
  /\/\/ Verify first and last node coordinates match[\s\S]*?break;\s*\}/,
  derivedAssetCheckReplacement
);

// Check unreferenced brush profiles at the end of LEVEL 4
const unreferencedBrushProfileCheck = `
  // Check for orphaned brush profiles
  if (Array.isArray(brushProfiles)) {
    brushProfiles.forEach((bp: any) => {
      if (bp.brush_profile_id && !referencedBrushIds.has(bp.brush_profile_id)) {
        addError({
          code: 'FAIL_BRUSH_PROFILE_MISSING',
          level: 'BRUSH_WIDTH',
          detail: \`Brush profile "\${bp.brush_profile_id}" is defined but never referenced by any path\`
        });
      }
    });
  }

  // =========================================================================
  // LEVEL 5: DERIVED ASSET CONSISTENCY`;

newContent = newContent.replace(
  /\/\/ =========================================================================\s*\/\/ LEVEL 5: DERIVED ASSET CONSISTENCY/,
  unreferencedBrushProfileCheck
);

// Output package deep verify
const outputPackageDeepVerify = `for (let i = 0; i < og.paths.length; i++) {
          const op = og.paths[i];
          const tp = tg.paths[i];
          if (op.id !== tp.path_id || op.nodes?.length !== tp.nodes?.length) {
            addError({
              code: 'FAIL_DERIVED_ASSET_DIVERGENCE',
              level: 'DERIVED_ASSETS',
              file: 'output/output_package_0001.json',
              glyph_id: og.glyph_id,
              path_id: op.id,
              detail: \`Output path "\${op.id}" structure diverged from traced path "\${tp.path_id}"\`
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
              detail: \`Output path "\${op.id}" geometry diverged from canonical traced source\`
            });
            break;
          }
        }`;

newContent = newContent.replace(
  /if \(og\.paths\?\.length !== tg\.paths\?\.length\) \{[\s\S]*?\}\s*\}/,
  `if (og.paths?.length !== tg.paths?.length) {
        addError({
          code: 'FAIL_DERIVED_ASSET_DIVERGENCE',
          level: 'DERIVED_ASSETS',
          file: 'output/output_package_0001.json',
          glyph_id: og.glyph_id,
          detail: \`Output glyph "\${og.glyph_id}" paths count (\${og.paths?.length}) differs from traced (\${tg.paths?.length})\`
        });
      } else {
        ${outputPackageDeepVerify}
      }
    }`
);

fs.writeFileSync('src/packageValidator.ts', newContent);
console.log('Script executed');
