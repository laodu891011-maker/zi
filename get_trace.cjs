const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const regex = /\.find\(\([^)]+\)\s*=>\s*[^)]+\.id ===/g;
let match;
while ((match = regex.exec(content)) !== null) {
  // console.log(match[0]);
}
