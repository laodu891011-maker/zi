import { getActivePartitionPlan, PartitionPlanConfig } from './charset/partitionPlanManager';

export const CHOCOBEI_FONT_COLLECTION_VALIDATOR_ID = 'CHOCOBEI_FONT_COLLECTION_VALIDATOR_V1';
export const CHOCOBEI_FONT_COLLECTION_CONTRACT_ID = 'CHOCOBEI_FONT_COLLECTION_V1';

export interface PartManifestSummary {
    part_id: string;
    part_index: number;
    font_id: string;
    font_version: string;
    target_charset_id?: string;
    target_charset_hash: string;
    part_charset_hash: string;
    character_count: number;
    package_hash: string;
    package_filename: string;
    validation_status: string;
    unicode_list: string[];
    part_count?: number;
}

export interface CharacterErrorReportItem {
    character: string;
    unicode: string;
    expected_part?: number | string;
    actual_part?: number | string;
    detail?: string;
}

export interface CollectionValidationReport {
    validator_id: string;
    validator_version: string;
    status: 'VALID' | 'INVALID';
    expected_parts: number;
    actual_parts: number;
    expected_characters: number;
    actual_unique_characters: number;
    missing_characters: CharacterErrorReportItem[];
    extra_characters: CharacterErrorReportItem[];
    in_part_duplicates: CharacterErrorReportItem[];
    cross_part_duplicates: CharacterErrorReportItem[];
    wrong_part_assignments: CharacterErrorReportItem[];
    missing_parts: number[];
    conflicting_parts: number[];
    font_id_conflicts: string[];
    font_version_conflicts: string[];
    target_charset_hash_conflicts: string[];
    part_charset_hash_conflicts: string[];
    part_count_conflicts: string[];
}

// Convert unicode string like "U+4E00" to Character
function unicodeToChar(u: string): string {
    try {
        const hex = u.replace(/^U\+/i, '');
        const codePoint = parseInt(hex, 16);
        if (!isNaN(codePoint)) {
            return String.fromCodePoint(codePoint);
        }
    } catch (e) {}
    return '?';
}

export function validateCollection(
    parts: PartManifestSummary[], 
    customPlan?: PartitionPlanConfig
): CollectionValidationReport {
    const activePlan = customPlan || getActivePartitionPlan();

    const report: CollectionValidationReport = {
        validator_id: CHOCOBEI_FONT_COLLECTION_VALIDATOR_ID,
        validator_version: '1.0',
        status: 'INVALID',
        expected_parts: activePlan.part_count,
        actual_parts: parts.length,
        expected_characters: activePlan.total_character_count,
        actual_unique_characters: 0,
        missing_characters: [],
        extra_characters: [],
        in_part_duplicates: [],
        cross_part_duplicates: [],
        wrong_part_assignments: [],
        missing_parts: [],
        conflicting_parts: [],
        font_id_conflicts: [],
        font_version_conflicts: [],
        target_charset_hash_conflicts: [],
        part_charset_hash_conflicts: [],
        part_count_conflicts: []
    };

    // 1. Missing / Duplicate / Conflicting Parts
    const partMap = new Map<number, PartManifestSummary[]>();
    for (const p of parts) {
        const list = partMap.get(p.part_index) || [];
        list.push(p);
        partMap.set(p.part_index, list);
    }

    for (let i = 1; i <= activePlan.part_count; i++) {
        const list = partMap.get(i);
        if (!list || list.length === 0) {
            report.missing_parts.push(i);
        } else if (list.length > 1) {
            report.conflicting_parts.push(i);
        }
    }

    // 2. Consistency across parts
    const basePart = parts[0];
    if (basePart) {
        const expectedTargetHash = activePlan.target_charset_hash;
        parts.forEach(p => {
            if (p.font_id !== basePart.font_id) {
                report.font_id_conflicts.push(`Part ${p.part_id} font_id '${p.font_id}' mismatch with base '${basePart.font_id}'`);
            }
            if (p.font_version !== basePart.font_version) {
                report.font_version_conflicts.push(`Part ${p.part_id} font_version '${p.font_version}' mismatch with base '${basePart.font_version}'`);
            }
            if (p.target_charset_hash && expectedTargetHash && p.target_charset_hash !== expectedTargetHash) {
                report.target_charset_hash_conflicts.push(`Part ${p.part_id} target_charset_hash '${p.target_charset_hash}' mismatch with expected '${expectedTargetHash}'`);
            }
            if (p.part_count && p.part_count !== activePlan.part_count) {
                report.part_count_conflicts.push(`Part ${p.part_id} declared part_count ${p.part_count} != ${activePlan.part_count}`);
            }
            
            // Check expected part_charset_hash from active Partition Plan
            const expectedPlan = activePlan.parts.find(plan => plan.part_index === p.part_index);
            if (expectedPlan && p.part_charset_hash && expectedPlan.part_charset_hash && p.part_charset_hash !== expectedPlan.part_charset_hash) {
                report.part_charset_hash_conflicts.push(`Part ${p.part_id} part_charset_hash mismatch expected plan hash`);
            }
        });
    }

    // 3. Detailed Character Analysis
    const expectedUnicodes = new Set<string>();
    const expectedPartMap = new Map<string, number>();
    activePlan.parts.forEach(p => {
        p.unicode_list.forEach(u => {
            expectedUnicodes.add(u);
            expectedPartMap.set(u, p.part_index);
        });
    });

    const seenUnicodes = new Map<string, number[]>(); // unicode -> array of actual part_indices

    parts.forEach(part => {
        const partSeen = new Set<string>();
        part.unicode_list.forEach(u => {
            const char = unicodeToChar(u);
            if (partSeen.has(u)) {
                report.in_part_duplicates.push({
                    character: char,
                    unicode: u,
                    expected_part: expectedPartMap.get(u) || 'UNKNOWN',
                    actual_part: part.part_index,
                    detail: `Duplicate in part_${String(part.part_index).padStart(3, '0')}`
                });
            } else {
                partSeen.add(u);
            }

            const existing = seenUnicodes.get(u) || [];
            existing.push(part.part_index);
            seenUnicodes.set(u, existing);

            if (!expectedUnicodes.has(u)) {
                report.extra_characters.push({
                    character: char,
                    unicode: u,
                    expected_part: 'NONE',
                    actual_part: part.part_index,
                    detail: `Character not in ${activePlan.target_charset_id}`
                });
            } else {
                const expectedPart = expectedPartMap.get(u);
                if (expectedPart !== part.part_index) {
                    report.wrong_part_assignments.push({
                        character: char,
                        unicode: u,
                        expected_part: expectedPart,
                        actual_part: part.part_index,
                        detail: `Assigned to part_${String(part.part_index).padStart(3, '0')} but expected part_${String(expectedPart).padStart(3, '0')}`
                    });
                }
            }
        });
    });

    report.actual_unique_characters = seenUnicodes.size;

    // Cross-part duplicates
    seenUnicodes.forEach((actualParts, u) => {
        if (actualParts.length > 1) {
            report.cross_part_duplicates.push({
                character: unicodeToChar(u),
                unicode: u,
                expected_part: expectedPartMap.get(u) || 'UNKNOWN',
                actual_part: actualParts.join(','),
                detail: `Character appears in multiple parts: ${actualParts.map(idx => `part_${String(idx).padStart(3, '0')}`).join(', ')}`
            });
        }
    });

    // Missing characters from expected plan
    expectedUnicodes.forEach(u => {
        if (!seenUnicodes.has(u)) {
            report.missing_characters.push({
                character: unicodeToChar(u),
                unicode: u,
                expected_part: expectedPartMap.get(u) || 'UNKNOWN',
                actual_part: 'MISSING',
                detail: `Expected in part_${String(expectedPartMap.get(u)).padStart(3, '0')} but not found in any registered part`
            });
        }
    });

    const isAllValid = 
        report.missing_parts.length === 0 &&
        report.conflicting_parts.length === 0 &&
        report.font_id_conflicts.length === 0 &&
        report.font_version_conflicts.length === 0 &&
        report.target_charset_hash_conflicts.length === 0 &&
        report.part_charset_hash_conflicts.length === 0 &&
        report.part_count_conflicts.length === 0 &&
        report.missing_characters.length === 0 &&
        report.extra_characters.length === 0 &&
        report.in_part_duplicates.length === 0 &&
        report.cross_part_duplicates.length === 0 &&
        report.wrong_part_assignments.length === 0 &&
        report.actual_unique_characters === activePlan.total_character_count &&
        report.actual_parts === activePlan.part_count;

    report.status = isAllValid ? 'VALID' : 'INVALID';

    return report;
}
