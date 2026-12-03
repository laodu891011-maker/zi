const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf-8');
content = content.replace('      </div>\n    </div>\n  );\n}', '      </div>\n    </div>\n    </div>\n  );\n}');
fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content);
