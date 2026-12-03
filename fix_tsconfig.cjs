const fs = require('fs');
let content = JSON.parse(fs.readFileSync('tsconfig.json', 'utf8'));

// Resolve JSON module import TS error by setting resolveJsonModule to true
content.compilerOptions.resolveJsonModule = true;
fs.writeFileSync('tsconfig.json', JSON.stringify(content, null, 2));

console.log('Fixed tsconfig');
