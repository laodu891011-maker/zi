const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const targetPen = `        targetPathId = generateId();
        let targetLayerId = activeLayerId;
        if (!targetLayerId && layers.length > 0) {
          targetLayerId = layers[0].id;
        }
        const newPath: BezierPath = {
          id: targetPathId,
          closed: false,
          nodes: [newNode],
          layerId: targetLayerId ?? undefined,
        };`;

const replacePen = `        targetPathId = generateId();
        let targetLayerId = activeLayerId;
        if (!targetLayerId && layers.length > 0) {
          targetLayerId = layers[0].id;
        }
        if (!targetLayerId) {
          const newId = generateId();
          targetLayerId = newId;
          setLayers([{ id: newId, name: "图层 1", orderIndex: 1, visible: true, locked: false }]);
          setActiveLayerId(newId);
        }
        const newPath: BezierPath = {
          id: targetPathId,
          closed: false,
          nodes: [newNode],
          layerId: targetLayerId,
        };`;

const targetFree = `      const newPathId = generateId();
      let targetLayerId = activeLayerId;
      if (!targetLayerId && layers.length > 0) {
        targetLayerId = layers[0].id;
      }
      const newPath: BezierPath = {
        id: newPathId,
        closed: false,
        nodes: nodes,
        layerId: targetLayerId ?? undefined,
      };`;

const replaceFree = `      const newPathId = generateId();
      let targetLayerId = activeLayerId;
      if (!targetLayerId && layers.length > 0) {
        targetLayerId = layers[0].id;
      }
      if (!targetLayerId) {
        const newId = generateId();
        targetLayerId = newId;
        setLayers([{ id: newId, name: "图层 1", orderIndex: 1, visible: true, locked: false }]);
        setActiveLayerId(newId);
      }
      const newPath: BezierPath = {
        id: newPathId,
        closed: false,
        nodes: nodes,
        layerId: targetLayerId,
      };`;

const targetDot = `    if (toolMode === "DOT_MATCH") {
      const newPath: BezierPath = {
        ...suggestion.stroke.path,
        id: generateId(),
        layerId: activeLayerId,
        nodes: transformedNodes,
        strokeId: suggestion.stroke.id,
      };`;

const replaceDot = `    if (toolMode === "DOT_MATCH") {
      let targetLayerId = activeLayerId;
      if (!targetLayerId && layers.length > 0) {
        targetLayerId = layers[0].id;
      }
      if (!targetLayerId) {
        const newId = generateId();
        targetLayerId = newId;
        setLayers([{ id: newId, name: "图层 1", orderIndex: 1, visible: true, locked: false }]);
        setActiveLayerId(newId);
      }
      const newPath: BezierPath = {
        ...suggestion.stroke.path,
        id: generateId(),
        layerId: targetLayerId,
        nodes: transformedNodes,
        strokeId: suggestion.stroke.id,
      };`;

content = content.replace(targetPen, replacePen);
content = content.replace(targetFree, replaceFree);
content = content.replace(targetDot, replaceDot);
fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content);
console.log('Patched tools layer creation');
