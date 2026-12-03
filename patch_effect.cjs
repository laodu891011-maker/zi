const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const target = `    setActiveLayerId((prev) => {
      if (!prev) return initialLayers[0].id;
      const exists = initialLayers.some((l) => l.id === prev);
      return exists ? prev : initialLayers[0].id;
    });`;

const replacement = `    setActiveLayerId((prev) => {
      if (initialLayers.length === 0) return null;
      if (!prev) return initialLayers[0].id;
      const exists = initialLayers.some((l) => l.id === prev);
      return exists ? prev : initialLayers[0].id;
    });`;

content = content.replace(target, replacement);
fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content);
console.log('Patched setActiveLayerId in useEffect');
