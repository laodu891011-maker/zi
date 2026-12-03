import { PartitionValidationReport } from './partitionValidator';
import { ValidationReport } from './packageValidator';
import { formatNamingPattern, PartitionPlanConfig } from './charset/partitionPlanManager';

export interface ValidatedCountParams {
  packageMode: 'single' | 'multi_part' | string;
  partitionReport?: PartitionValidationReport | null;
  validationReport?: ValidationReport | null;
  fatalErrors?: string[];
}

/**
 * Single Source of Truth selector for character count in font packages.
 * Returns the exact verified unique Unicode count ONLY when dual gates (or required gates) PASS (status === 'VALID').
 * Returns null if any gate fails or has fatal errors, strictly preventing unverified counts from entering export chain.
 */
export function getValidatedCharacterCount(params: ValidatedCountParams): number | null {
  const { packageMode, partitionReport, validationReport, fatalErrors } = params;

  // 1. Block if any workspace fatal errors exist (e.g. duplicate Unicode, missing paths)
  if (fatalErrors && fatalErrors.length > 0) {
    return null;
  }

  // 2. Block if package validation report is present and failed
  if (validationReport && validationReport.status !== 'VALID') {
    return null;
  }

  // 3. Multi-part mode: must pass Partition Validator
  if (packageMode === 'multi_part') {
    if (!partitionReport || partitionReport.status !== 'VALID') {
      return null;
    }
    // Single Source of Truth directly from partitionReport.actual_count (derived from actualSet.size)
    return partitionReport.actual_count;
  } else {
    // Single package mode
    if (validationReport && validationReport.status === 'VALID') {
      return validationReport.total_glyphs_checked ?? null;
    }
    return null;
  }
}

export interface PartZipNameParams {
  fontId: string;
  version: string;
  partId: string;
  partIndex: number;
  activePlan: PartitionPlanConfig;
  packageMode: 'single' | 'multi_part' | string;
  validatedCount: number | null;
}

export interface PartZipNameResult {
  isFormal: boolean;
  filename: string;
  validatedCount: number | null;
}

/**
 * Unified helper for generating the Part ZIP filename.
 * Guarantees that the UI preview name and the actual download filename are 100% identical and derive from the single source of truth: validated_character_count.
 * When gates fail, returns a non-formal blocked indicator instead of a deceptive valid-looking name.
 */
export function formatPartZipName(params: PartZipNameParams): PartZipNameResult {
  const { fontId, version, partId, partIndex, activePlan, packageMode, validatedCount } = params;
  const baseFontId = fontId.startsWith('chocobei_') ? fontId : `chocobei_${fontId}`;

  // If gate check has not passed (validatedCount is null), forbid formal ZIP filename generation!
  if (validatedCount === null) {
    const blockedLabel = `[INVALID_NOT_READY]`;
    const fallbackName = packageMode === 'multi_part'
      ? `${baseFontId}_v${version}_part_${String(partIndex).padStart(3, '0')}_${blockedLabel}`
      : `${baseFontId}_release_v${version}_${blockedLabel}.zip`;
    return {
      isFormal: false,
      filename: fallbackName,
      validatedCount: null
    };
  }

  // Formal name generation with single source of truth validated_character_count
  if (packageMode === 'multi_part') {
    // 冻结的正式唯一名称格式
    const paddedPartIndex = String(partIndex).padStart(3, '0');
    const paddedPartCount = String(activePlan.part_count).padStart(3, '0');
    
    const filename = `${baseFontId}_v${version}_part_${paddedPartIndex}_of_${paddedPartCount}_${validatedCount}chars.zip`;
    
    return {
      isFormal: true,
      filename,
      validatedCount
    };
  } else {
    return {
      isFormal: true,
      filename: `${baseFontId}_release_v${version}.zip`,
      validatedCount
    };
  }
}
