import { computeCharsetHash } from './charset/hashUtils';
import { getActivePartitionPlan, PartitionPlanConfig } from './charset/partitionPlanManager';

export const CHOCOBEI_FONT_PARTITION_VALIDATOR_ID = 'CHOCOBEI_FONT_PARTITION_VALIDATOR_V1';

export interface PartitionValidationReport {
    validator_id: string;
    status: 'VALID' | 'INVALID';
    part_index: number;
    part_id: string;
    expected_count: number;
    actual_count: number;
    target_charset_hash: string;
    expected_part_charset_hash: string;
    actual_part_charset_hash: string;
    missing_characters: string[];
    extra_characters: string[];
    in_part_duplicates: string[];
    wrong_part_assignments: string[];
}

export function validatePartition(
    partIndex: number, 
    currentUnicodes: string[], 
    customPlan?: PartitionPlanConfig
): PartitionValidationReport {
    const activePlan = customPlan || getActivePartitionPlan();
    const plan = activePlan.parts.find(p => p.part_index === partIndex);
    const actualPartHash = computeCharsetHash(currentUnicodes);

    if (!plan) {
        return {
            validator_id: CHOCOBEI_FONT_PARTITION_VALIDATOR_ID,
            status: 'INVALID',
            part_index: partIndex,
            part_id: 'UNKNOWN',
            expected_count: 0,
            actual_count: new Set(currentUnicodes).size,
            target_charset_hash: activePlan.target_charset_hash,
            expected_part_charset_hash: '',
            actual_part_charset_hash: actualPartHash,
            missing_characters: [],
            extra_characters: currentUnicodes,
            in_part_duplicates: [],
            wrong_part_assignments: []
        };
    }

    const expectedSet = new Set(plan.unicode_list);
    const actualSet = new Set<string>();
    const inPartDuplicates = new Set<string>();
    const extraCharacters = new Set<string>();
    const wrongPartAssignments = new Set<string>();
    
    // Create mapping of all expected unicodes to their part_index for wrong part detection
    const allExpectedUnicodesToPart = new Map<string, number>();
    activePlan.parts.forEach(p => {
        p.unicode_list.forEach(u => allExpectedUnicodesToPart.set(u, p.part_index));
    });

    for (const u of currentUnicodes) {
        if (actualSet.has(u)) {
            inPartDuplicates.add(u);
        } else {
            actualSet.add(u);
            if (!expectedSet.has(u)) {
                extraCharacters.add(u);
                if (allExpectedUnicodesToPart.has(u)) {
                    wrongPartAssignments.add(u);
                }
            }
        }
    }

    const missingCharacters = plan.unicode_list.filter(u => !actualSet.has(u));

    const isValid = missingCharacters.length === 0 && 
                    extraCharacters.size === 0 && 
                    inPartDuplicates.size === 0 && 
                    wrongPartAssignments.size === 0 &&
                    actualSet.size === plan.expected_character_count;

    return {
        validator_id: CHOCOBEI_FONT_PARTITION_VALIDATOR_ID,
        status: isValid ? 'VALID' : 'INVALID',
        part_index: partIndex,
        part_id: plan.part_id,
        expected_count: plan.expected_character_count,
        actual_count: actualSet.size,
        target_charset_hash: activePlan.target_charset_hash,
        expected_part_charset_hash: plan.part_charset_hash,
        actual_part_charset_hash: actualPartHash,
        missing_characters: missingCharacters,
        extra_characters: Array.from(extraCharacters),
        in_part_duplicates: Array.from(inPartDuplicates),
        wrong_part_assignments: Array.from(wrongPartAssignments)
    };
}
