const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const target = `                      const newLayerId = generateId();
                      let nextOrderIndex =
                        layers.length > 0
                          ? Math.max(...layers.map((l) => l.orderIndex)) + 1
                          : 1;
                      setLayers((prev) => [
                        ...prev,
                        {
                          id: newLayerId,
                          name: \`图层 \${nextOrderIndex}\`,
                          orderIndex: nextOrderIndex,
                          visible: true,
                          locked: false,
                        },
                      ]);`;

const replace = `                      const newLayerId = generateId();
                      let nextOrderIndex =
                        layers.length > 0
                          ? Math.max(...layers.map((l) => l.orderIndex)) + 1
                          : 1;
                      let nextNum = Math.max(0, ...layers.map(l => {
                          const m = l.name.match(/图层\\s*(\\d+)/);
                          return m ? parseInt(m[1]) : 0;
                      })) + 1;
                      setLayers((prev) => [
                        ...prev,
                        {
                          id: newLayerId,
                          name: \`图层 \${nextNum}\`,
                          orderIndex: nextOrderIndex,
                          visible: true,
                          locked: false,
                        },
                      ]);`;

content = content.replace(target, replace);
fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content);
console.log('Patched insert stroke from sidebar');
