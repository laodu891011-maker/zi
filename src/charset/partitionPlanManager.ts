import { computeCharsetHash, sha256Sync } from './hashUtils';
import defaultPartitionPlanData from './partition_plan.json';
import defaultTargetCharsetData from './target_charset_3500.json';

export interface PartitionNamingRule {
  part_id_pattern: string;         // e.g. "part_{index:3}" -> "part_001"
  part_zip_pattern: string;        // e.g. "{font_id}_v{version}_{part_id}_{count}chars.zip"
  collection_zip_pattern: string;  // e.g. "{font_id}_v{version}_collection_{parts}parts_{total}chars.zip"
}

export interface PartPlanItem {
  part_index: number;
  part_id: string;
  part_name?: string;
  expected_character_count: number;
  ordered_characters: string[];
  unicode_list: string[];
  part_charset_hash: string;
}

export interface PartitionPlanConfig {
  plan_id: string;
  total_character_count: number;
  part_count: number;
  naming_rule: PartitionNamingRule;
  parts: PartPlanItem[];
  target_charset_id: string;
  target_charset_hash: string;
  last_updated?: string;
}

export const DEFAULT_NAMING_RULE: PartitionNamingRule = {
  part_id_pattern: 'part_{index:3}',
  part_zip_pattern: '{font_id}_v{version}_{part_id}_{count}chars.zip',
  collection_zip_pattern: '{font_id}_v{version}_collection_{parts}parts_{total}chars.zip'
};

const STORAGE_KEY = 'chocobei_custom_partition_plan_v2';

/**
 * Format string with placeholders such as {font_id}, {version}, {part_id}, {index:3}, etc.
 */
export function formatNamingPattern(pattern: string, vars: Record<string, string | number>): string {
  let result = pattern;
  
  // Replace index:N pattern (e.g. {index:3} -> 001)
  result = result.replace(/\{index:(\d+)\}/g, (_, width) => {
    const idx = vars['index'] ?? vars['part_index'] ?? 1;
    return String(idx).padStart(parseInt(width, 10), '0');
  });

  // Replace parts:N pattern (e.g. {parts:3} -> 007)
  result = result.replace(/\{parts:(\d+)\}/g, (_, width) => {
    const cnt = vars['parts'] ?? vars['part_count'] ?? 1;
    return String(cnt).padStart(parseInt(width, 10), '0');
  });

  // Replace standard placeholders
  for (const [key, val] of Object.entries(vars)) {
    const regex = new RegExp(`\\{${key}\\}`, 'g');
    result = result.replace(regex, String(val));
  }

  return result;
}

/**
 * Generate full pool of characters & unicodes for the target character count
 */
export function generateCharacterPool(totalCount: number): { chars: string[]; unicodes: string[] } {
  const chars: string[] = [];
  const unicodes: string[] = [];

  // Use pre-existing target charset characters if available
  const existingChars = defaultTargetCharsetData.ordered_characters || [];
  const startCode = 0x4e00; // '一'

  for (let i = 0; i < totalCount; i++) {
    let char = '';
    let unicode = '';

    if (i < existingChars.length) {
      char = existingChars[i];
      unicode = `U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;
    } else {
      const code = startCode + i;
      char = String.fromCodePoint(code);
      unicode = `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
    }

    chars.push(char);
    unicodes.push(unicode);
  }

  return { chars, unicodes };
}

/**
 * Build parts array given total count, part count, naming rule, and optional custom counts
 */
export function buildPartitionParts(
  totalCount: number,
  partCount: number,
  namingRule: PartitionNamingRule = DEFAULT_NAMING_RULE,
  customCounts?: number[],
  customIdentities?: Array<{ part_id?: string; part_name?: string }>
): PartPlanItem[] {
  const safePartCount = Math.max(1, Math.floor(partCount));
  const safeTotalCount = Math.max(1, Math.floor(totalCount));

  // Determine character count for each part
  const counts: number[] = [];
  if (customCounts && customCounts.length === safePartCount) {
    counts.push(...customCounts.map(c => Math.max(0, Math.floor(c))));
  } else {
    // Distribute evenly
    const base = Math.floor(safeTotalCount / safePartCount);
    const remainder = safeTotalCount % safePartCount;
    for (let i = 0; i < safePartCount; i++) {
      counts.push(base + (i < remainder ? 1 : 0));
    }
  }

  const { chars, unicodes } = generateCharacterPool(safeTotalCount);
  const parts: PartPlanItem[] = [];
  let cursor = 0;

  for (let i = 0; i < safePartCount; i++) {
    const partIndex = i + 1;
    const count = counts[i] || 0;
    const partChars = chars.slice(cursor, cursor + count);
    const partUnicodes = unicodes.slice(cursor, cursor + count);
    cursor += count;

    // Generated or custom part_id
    let partId = formatNamingPattern(namingRule.part_id_pattern, {
      index: partIndex,
      part_index: partIndex,
      parts: safePartCount,
      part_count: safePartCount
    });

    if (customIdentities && customIdentities[i]?.part_id) {
      partId = customIdentities[i].part_id!.trim();
    }

    const partName = customIdentities && customIdentities[i]?.part_name
      ? customIdentities[i].part_name!.trim()
      : `第 ${partIndex} 分包 (${count}字)`;

    const partHash = computeCharsetHash(partUnicodes);

    parts.push({
      part_index: partIndex,
      part_id: partId,
      part_name: partName,
      expected_character_count: count,
      ordered_characters: partChars,
      unicode_list: partUnicodes,
      part_charset_hash: partHash
    });
  }

  return parts;
}

/**
 * Get active partition plan configuration from localStorage or default
 */
export function getActivePartitionPlan(): PartitionPlanConfig {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as PartitionPlanConfig;
      if (parsed && Array.isArray(parsed.parts) && parsed.parts.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Failed to parse stored partition plan, falling back to default:', e);
  }

  // Fallback to default
  const defaultPlan: PartitionPlanConfig = {
    plan_id: 'CHOCOBEI_CUSTOM_PARTITION_PLAN_V1',
    total_character_count: defaultPartitionPlanData.total_character_count || 3500,
    part_count: defaultPartitionPlanData.part_count || 7,
    naming_rule: { ...DEFAULT_NAMING_RULE },
    parts: (defaultPartitionPlanData.parts as any[]).map(p => ({
      part_index: p.part_index,
      part_id: p.part_id,
      part_name: `第 ${p.part_index} 卷 (${p.expected_character_count}字)`,
      expected_character_count: p.expected_character_count,
      ordered_characters: p.ordered_characters || [],
      unicode_list: p.unicode_list || [],
      part_charset_hash: p.part_charset_hash
    })),
    target_charset_id: `TARGET_CHARSET_${defaultPartitionPlanData.total_character_count || 3500}`,
    target_charset_hash: defaultPartitionPlanData.target_charset_hash || ''
  };

  return defaultPlan;
}

/**
 * Save partition plan configuration to localStorage and notify listeners
 */
export function savePartitionPlan(config: PartitionPlanConfig): void {
  // Re-compute target_charset_hash across all parts
  const allUnicodes: string[] = [];
  config.parts.forEach(p => {
    allUnicodes.push(...p.unicode_list);
  });
  
  config.target_charset_hash = computeCharsetHash(allUnicodes);
  config.target_charset_id = `TARGET_CHARSET_${config.total_character_count}`;
  config.last_updated = new Date().toISOString();

  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  window.dispatchEvent(new Event('chocobei_partition_plan_updated'));
}

/**
 * Re-distribute and update plan from high-level user parameters
 */
export function updatePlanParameters(
  totalCount: number,
  partCount: number,
  namingRule: PartitionNamingRule,
  perPartCounts?: number[],
  perPartIdentities?: Array<{ part_id?: string; part_name?: string }>
): PartitionPlanConfig {
  const parts = buildPartitionParts(
    totalCount,
    partCount,
    namingRule,
    perPartCounts,
    perPartIdentities
  );

  const allUnicodes: string[] = [];
  parts.forEach(p => allUnicodes.push(...p.unicode_list));

  const plan: PartitionPlanConfig = {
    plan_id: 'CHOCOBEI_CUSTOM_PARTITION_PLAN_V1',
    total_character_count: totalCount,
    part_count: partCount,
    naming_rule: { ...namingRule },
    parts,
    target_charset_id: `TARGET_CHARSET_${totalCount}`,
    target_charset_hash: computeCharsetHash(allUnicodes),
    last_updated: new Date().toISOString()
  };

  savePartitionPlan(plan);
  return plan;
}
