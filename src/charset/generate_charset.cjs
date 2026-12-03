const fs = require('fs');
const crypto = require('crypto');

// Generate 3500 common Chinese characters (from \u4e00 onwards)
const chars = [];
const startCode = 0x4e00; // '一'
for (let i = 0; i < 3500; i++) {
    const char = String.fromCodePoint(startCode + i);
    const unicode = 'U+' + (startCode + i).toString(16).toUpperCase().padStart(4, '0');
    chars.push({ char, unicode });
}

// Generate hash
const orderedUnicodes = chars.map(c => c.unicode);
const hashInput = orderedUnicodes.join(',');
const target_charset_hash = crypto.createHash('sha256').update(hashInput).digest('hex');

const targetCharset = {
    charset_id: "TARGET_CHARSET_3500",
    charset_version: "1.0",
    character_count: 3500,
    ordered_characters: chars.map(c => c.char),
    unicode_codepoints: chars.map(c => c.unicode),
    charset_hash: target_charset_hash
};

fs.writeFileSync('src/charset/target_charset_3500.json', JSON.stringify(targetCharset, null, 2));

const partition_plan = {
    part_count: 7,
    total_character_count: 3500,
    target_charset_hash,
    parts: []
};

for (let i = 0; i < 7; i++) {
    const partChars = chars.slice(i * 500, (i + 1) * 500);
    const partUnicodes = partChars.map(c => c.unicode);
    const partHashInput = partUnicodes.join(',');
    const part_charset_hash = crypto.createHash('sha256').update(partHashInput).digest('hex');
    
    partition_plan.parts.push({
        part_index: i + 1,
        part_id: `part_${String(i + 1).padStart(3, '0')}`,
        expected_character_count: 500,
        ordered_characters: partChars.map(c => c.char),
        unicode_list: partUnicodes,
        part_charset_hash
    });
}

fs.writeFileSync('src/charset/partition_plan.json', JSON.stringify(partition_plan, null, 2));

console.log('Charset generated.');
