const fs = require('fs');
let content = fs.readFileSync('src/components/views/DownloadPackage.tsx', 'utf8');

// Modifying the manifest JSON generation
content = content.replace(
  /const manifestStr = JSON\.stringify\(\{[\s\S]*?\}, null, 2\);/,
  `const manifestObj = {
            package_id: fontConfig.font_id + "_part_" + String(partConfig.part_index).padStart(3, '0'),
            package_type: "FONT_ASSET_PACKAGE",
            package_version: "1.0",
            timestamp: new Date().toISOString(),
            font_id: fontConfig.font_id,
            font_family: fontConfig.font_family,
            font_version: fontConfig.font_version,
            part_id: partConfig.part_id,
            part_index: partConfig.part_index,
            part_count: fontConfig.part_count,
            character_count: completedGenes.length,
            target_charset_id: targetCharsetData.charset_id,
            target_charset_hash: targetCharsetData.charset_hash,
            part_charset_hash: partitionPlanData.parts.find(p => p.part_index === partConfig.part_index)?.part_charset_hash || "",
            unicode_list: completedGenes.map(g => g.unicode),
            package_validation_status: "VALID",
            partition_validation_status: "VALID",
            glyph_count: completedGenes.length,
            render_model_id: CHOCOBEI_GLYPH_RENDER_MODEL_ID,
            render_model_version: CHOCOBEI_GLYPH_RENDER_MODEL_VERSION,
            required_assets: [
                "package_manifest.json",
                "font_mapping.json",
                "glyphs/traced_glyphs.json",
                "glyphs/layer_order_index.json",
                "glyphs/brush_profiles.json",
                "glyphs/metrics_index.json",
                "identity/character_identity_index.json",
                "display/display_package_0001.json",
                "output/output_package_0001.json",
                "app/app_integration_contract.json",
                "app/resolved_text_geometry_spec.json",
                "app/render_model_v1_golden.json",
                "app/font_registry_entry.json",
                "reference/reference_font_info.json",
                "reference/reference_license.json",
                "reports/export_summary.json",
                "hashes/asset_hashes.json",
                "schemas/package_manifest.schema.json",
                "schemas/coordinate_space_contract.schema.json",
                "schemas/app_integration_contract.schema.json",
                "schemas/resolved_text_geometry.schema.json",
                "schemas/glyph_render_model.schema.json",
                "schemas/traced_glyph.schema.json",
                "schemas/stroke_layer.schema.json",
                "schemas/brush_profile.schema.json",
                "schemas/output_glyph.schema.json",
                "schemas/font_mapping.schema.json",
                "schemas/glyph_identity.schema.json"
            ]
        };
        const manifestStr = JSON.stringify(manifestObj, null, 2);`
);

// We also need to block if partition validation fails.
content = content.replace(
  /const isBlocked = fatalErrors\.length > 0;/,
  `const isBlocked = fatalErrors.length > 0 || (fontConfig.package_mode === 'multi_part' && partitionReport && partitionReport.status !== 'VALID');`
);

// We need to add saving collection parts at the end of package generation (if both VALID)
content = content.replace(
  /const isValid = valReport\.status === 'VALID';/,
  `const isValid = valReport.status === 'VALID' && (!partitionReport || partitionReport.status === 'VALID');
        if (isValid && fontConfig.package_mode === 'multi_part') {
            const manifestObjParsed = JSON.parse(manifestStr);
            saveCollectionPart({
                part_id: manifestObjParsed.part_id,
                part_index: manifestObjParsed.part_index,
                font_id: manifestObjParsed.font_id,
                font_version: manifestObjParsed.font_version,
                target_charset_hash: manifestObjParsed.target_charset_hash,
                part_charset_hash: manifestObjParsed.part_charset_hash,
                character_count: manifestObjParsed.character_count,
                package_hash: await generateHash(manifestStr), // We will just hash the manifest string as package hash for now
                package_filename: downloadFileName,
                validation_status: "VALID",
                unicode_list: manifestObjParsed.unicode_list
            });
        }`
);

fs.writeFileSync('src/components/views/DownloadPackage.tsx', content);
console.log('Done script 2');
