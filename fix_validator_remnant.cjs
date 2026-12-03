const fs = require('fs');
let content = fs.readFileSync('src/packageValidator.ts', 'utf8');

// The remnant text: "is outside plausible FONT_SPACE_1000 boundary (-500..2000)`\n              });\n"
content = content.replace(/             is outside plausible FONT_SPACE_1000 boundary \(-500\.\.2000\)`\s*}\);\s*/g, '');

fs.writeFileSync('src/packageValidator.ts', content);
