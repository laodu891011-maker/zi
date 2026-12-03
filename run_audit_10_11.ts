import { validateFontPackage } from './src/packageValidator';
import { computeGlyphSourceHash, CanonicalGlyph } from './src/glyphIdentity';
import * as crypto from 'crypto';

async function createValidPackageMap(): Promise<Map<string, string>> {
    const validCanonicalGlyph: CanonicalGlyph = {
        glyph_id: 'g1',
        unicode: 'U+4E00',
        glyph_revision: 1,
        glyph_source_hash: '', // will be set
        render_model_id: 'CHOCOBEI_GLYPH_RENDER_MODEL_V1',
        render_model_version: 1,
        source_geometry: {
            paths: [
                {
                    path_id: 'p1',
                    order: 0,
                    direction: 'FORWARD',
                    brush_profile_id: 'brush1',
                    nodes: [
                        { id: 'n1', p: { x: 0, y: 0 }, cp1: { x: 0, y: 0 }, cp2: { x: 0, y: 0 }, widthRatio: undefined },
                        { id: 'n2', p: { x: 100, y: 100 }, cp1: { x: 100, y: 100 }, cp2: { x: 100, y: 100 }, widthRatio: undefined }
                    ],
                    start_node_id: 'n1', 
                    end_node_id: 'n2',   
                    closed: false
                }
            ]
        }
    };

    // Note: The traced map parsing in the packageValidator actually maps to `t.paths = t.source_geometry.paths` ?
    // Let's check how the validator parses `tracedGlyphs.json`. It expects an array. 
    // And uses `tg.paths || []`. Oh wait, if it's `CanonicalGlyph`, it's inside `source_geometry`.
    // The previous trace export put paths at root. Let's provide them at root level for the validator to see them.
    const traceExportGlyph = {
        ...validCanonicalGlyph,
        paths: validCanonicalGlyph.source_geometry.paths // Provide it here because validator looks for tg.paths
    };


    const brushProfiles = {
        brush1: {
            profile_id: 'brush1', 
            brush_profile_id: 'brush1', 
            base_width: 80,
            width_unit: 'font_unit',
            units_per_em: 1000, 
            start_width_ratio: 0.8,
            end_width_ratio: 0.2,
            transition: 'SMOOTH' as const,
            start_cap_style: 'round',
            end_cap_style: 'round',
            join_style: 'round'
        }
    };
    
    const compPaths = validCanonicalGlyph.source_geometry.paths.map(p => ({
        p: { id: p.path_id, closed: p.closed, nodes: p.nodes, brushParams: undefined }, 
        startRatio: brushProfiles.brush1.start_width_ratio,
        endRatio: brushProfiles.brush1.end_width_ratio,
        trans: brushProfiles.brush1.transition,
        startCap: brushProfiles.brush1.start_cap_style,
        endCap: brushProfiles.brush1.end_cap_style,
        join: brushProfiles.brush1.join_style,
        direction: p.direction
    }));

    traceExportGlyph.glyph_source_hash = computeGlyphSourceHash('U+4E00', 'g1', compPaths as any);
    traceExportGlyph.metrics = { em_size: 1000, bounds: { x: 0, y: 0, width: 100, height: 100 }, rendered_glyph_bounds: { min_x: -40, min_y: -40, max_x: 140, max_y: 140 } };
    
    const derivedPaths = traceExportGlyph.paths.map(p => ({
        id: p.path_id, 
        path_id: p.path_id, 
        order: p.order,
        direction: p.direction,
        brush_profile_id: p.brush_profile_id,
        nodes: JSON.parse(JSON.stringify(p.nodes)),
        closed: p.closed,
        start_node_id: p.nodes[0].id,
        end_node_id: p.nodes[p.nodes.length - 1].id
    }));

    const tracedContent = JSON.stringify([traceExportGlyph]); 
    const brushContent = JSON.stringify([brushProfiles.brush1]); 
    const displayContent = JSON.stringify({
        glyphs: [{
            glyph_id: 'g1',
            unicode: 'U+4E00',
            glyph_revision: 1,
            glyph_source_hash: traceExportGlyph.glyph_source_hash,
            render_model_id: 'CHOCOBEI_GLYPH_RENDER_MODEL_V1',
            render_model_version: 1,
            metrics: { em_size: 1000, bounds: { x: 0, y: 0, width: 100, height: 100 }, rendered_glyph_bounds: { min_x: -40, min_y: -40, max_x: 140, max_y: 140 } },
            paths: derivedPaths
        }]
    });
    
    const outputContent = JSON.stringify({
         glyphs: [{
            glyph_id: 'g1',
            unicode: 'U+4E00',
            glyph_revision: 1,
            glyph_source_hash: traceExportGlyph.glyph_source_hash,
            render_model_id: 'CHOCOBEI_GLYPH_RENDER_MODEL_V1',
            render_model_version: 1,
            metrics: { em_size: 1000, bounds: { x: 0, y: 0, width: 100, height: 100 }, center_path_bounds: { min_x: -40, min_y: -40, max_x: 140, max_y: 140 } }, 
            cam_parameters: { cross_gap: 0, t_avoid: 0, collinear_angle: 0 },
            paths: derivedPaths
        }]
    });
    
    const fontMappingContent = JSON.stringify([
         { glyph_id: 'g1', unicode: 'U+4E00', display_text: '一', glyph_revision: 1, glyph_source_hash: traceExportGlyph.glyph_source_hash }
    ]);
    
    const charIdentityContent = JSON.stringify([
        { unicode: 'U+4E00', character: '一', glyph_id: 'g1' }
    ]);
    
    const metricsIndexContent = JSON.stringify([
        { glyph_id: 'g1', em_size: 1000, advance_width: 1000, bounds: { min_x: 0, max_x: 100 } }
    ]);
    
    const manifestContent = JSON.stringify({
       project: 'test',
       font_id: 'test',
       font_version: '1.0',
       part_index: 1,
       character_count: 1,
       required_assets: [
            "package_manifest.json",
            "glyphs/traced_glyphs.json",
            "glyphs/brush_profiles.json",
            "glyphs/metrics_index.json",
            "identity/character_identity_index.json",
            "display/display_package_0001.json",
            "output/output_package_0001.json",
            "font_mapping.json",
            "hashes/asset_hashes.json"
        ]
    });

    const fileMap = new Map<string, string>();
    fileMap.set("glyphs/traced_glyphs.json", tracedContent);
    fileMap.set("glyphs/brush_profiles.json", brushContent);
    fileMap.set("display/display_package_0001.json", displayContent); 
    fileMap.set("output/output_package_0001.json", outputContent);
    fileMap.set("font_mapping.json", fontMappingContent);
    fileMap.set("identity/character_identity_index.json", charIdentityContent);
    fileMap.set("glyphs/metrics_index.json", metricsIndexContent);
    fileMap.set("package_manifest.json", manifestContent);
    
    // Compute Hashes
    const assetHashes: Record<string, string> = {};
    for (const [k, v] of fileMap.entries()) {
        assetHashes[k] = crypto.createHash('sha256').update(v).digest('hex');
    }
    fileMap.set("hashes/asset_hashes.json", JSON.stringify(assetHashes));

    return fileMap;
}

function rehash(fileMap: Map<string, string>) {
    const assetHashes: Record<string, string> = {};
    for (const [k, v] of fileMap.entries()) {
        if (k === 'hashes/asset_hashes.json') continue;
        assetHashes[k] = crypto.createHash('sha256').update(v).digest('hex');
    }
    fileMap.set("hashes/asset_hashes.json", JSON.stringify(assetHashes));
}

async function run() {
    let test10_executed = 'YES';
    let test10_result = 'FAIL';
    let test10_status = 'N/A';
    let test10_error = 'N/A';

    let test11_executed = 'YES';
    let test11_result = 'FAIL';
    let test11_status = 'N/A';
    let test11_error = 'N/A';

    try {
        // --- TEST 10: Derived Asset Divergence ---
        const fileMap10 = await createValidPackageMap();
        
        // Tamper with Display Package cp1.x, keeping Canonical traced_glyphs completely intact
        const displayJson10 = JSON.parse(fileMap10.get("display/display_package_0001.json")!);
        displayJson10.glyphs[0].paths[0].nodes[0].cp1.x = 999; // TAMPER!
        
        fileMap10.set("display/display_package_0001.json", JSON.stringify(displayJson10));
        rehash(fileMap10);

        const rep10 = validateFontPackage(fileMap10);
        test10_status = rep10.status;
        const err10 = rep10.errors.find(e => e.code === 'FAIL_DERIVED_ASSET_DIVERGENCE');
        test10_error = err10 ? err10.code : (rep10.errors[0]?.code || 'NO_ERRORS');

        if (test10_status === 'INVALID' && err10) {
            test10_result = 'PASS';
        }

        // --- TEST 11: Missing Brush Profile ---
        const fileMap11 = await createValidPackageMap();
        
        // Delete brush1 from brush_profiles.json
        const brushJson11 = JSON.parse(fileMap11.get("glyphs/brush_profiles.json")!);
        brushJson11.pop(); // DELETE! array is empty
        
        fileMap11.set("glyphs/brush_profiles.json", JSON.stringify(brushJson11));
        rehash(fileMap11);

        const rep11 = validateFontPackage(fileMap11);
        test11_status = rep11.status;
        const err11 = rep11.errors.find(e => e.code === 'FAIL_BRUSH_PROFILE_MISSING');
        test11_error = err11 ? err11.code : (rep11.errors[0]?.code || 'NO_ERRORS');
        
        if (test11_status === 'INVALID' && err11) {
            test11_result = 'PASS';
        }
    } catch (e: any) {
        console.error(e);
    }
    
    console.log(`TEST-10_EXECUTED = ${test10_executed}`);
    console.log(`TEST-10_RESULT = ${test10_result}`);
    console.log(`TEST-10_PACKAGE_STATUS = ${test10_status}`);
    console.log(`TEST-10_ERROR_CODE = ${test10_error}`);
    console.log();
    console.log(`TEST-11_EXECUTED = ${test11_executed}`);
    console.log(`TEST-11_RESULT = ${test11_result}`);
    console.log(`TEST-11_PACKAGE_STATUS = ${test11_status}`);
    console.log(`TEST-11_ERROR_CODE = ${test11_error}`);
}

run();
