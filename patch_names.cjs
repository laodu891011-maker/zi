const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const targetRadical = `    // Create dummy layers for those that are missing in the current document
    let tempLayerNum = 1;
    for (const lid of usedLayerIds) {
      if (!existingLayerIds.has(lid)) {
        radicalLayers.push({
          id: lid !== "default" ? lid : generateId(),
          name: \`原偏旁图层 \${tempLayerNum++}\`,
          orderIndex: radicalLayers.length + 1,
          visible: true,
          locked: false,
        });
      }
    }`;

const replaceRadical = `    // Create dummy layers for those that are missing in the current document
    let tempLayerNum = Math.max(
      0,
      ...layers.map((l) => {
        const m = l.name.match(/图层\\s*(\\d+)/);
        return m ? parseInt(m[1]) : 0;
      })
    ) + 1;
    for (const lid of usedLayerIds) {
      if (!existingLayerIds.has(lid)) {
        radicalLayers.push({
          id: lid !== "default" ? lid : generateId(),
          name: \`图层 \${tempLayerNum++}\`,
          orderIndex: radicalLayers.length + 1,
          visible: true,
          locked: false,
        });
      }
    }`;

const targetStroke = `    let targetLayer = strokeLayer;
    if (!targetLayer) {
      targetLayer = {
        id: sPath.layerId || generateId(),
        name: \`原笔画图层\`,
        orderIndex: 1,
        visible: true,
        locked: false,
      };
      sPath.layerId = targetLayer.id;
    }`;

const replaceStroke = `    let targetLayer = strokeLayer;
    if (!targetLayer) {
      const nextNum = Math.max(
        0,
        ...layers.map((l) => {
          const m = l.name.match(/图层\\s*(\\d+)/);
          return m ? parseInt(m[1]) : 0;
        })
      ) + 1;
      targetLayer = {
        id: sPath.layerId || generateId(),
        name: \`图层 \${nextNum}\`,
        orderIndex: 1,
        visible: true,
        locked: false,
      };
      sPath.layerId = targetLayer.id;
    }`;

content = content.replace(targetRadical, replaceRadical);
content = content.replace(targetStroke, replaceStroke);
fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content);
console.log('Patched names');
