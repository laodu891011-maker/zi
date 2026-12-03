const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const target = `  const handleClearPaths = React.useCallback(() => {
    setPaths([]);
    setSelectedPathId(null);
    setSelectedNodeId(null);
    setSelectedNodes([]);
  }, [setPaths]);`;

const replacement = `  const handleClearPaths = React.useCallback(() => {
    setPaths([]);
    setLayers([]);
    setActiveLayerId(null);
    setSelectedPathId(null);
    setSelectedNodeId(null);
    setSelectedNodes([]);
  }, [setPaths]);`;

content = content.replace(target, replacement);
fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content);
console.log('Patched handleClearPaths');
