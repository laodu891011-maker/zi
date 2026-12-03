const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const target1 = `  const [layers, setLayers] = useState<StrokeLayer[]>(
    gene.layers?.length
      ? gene.layers
      : [
          {
            id: generateId(),
            name: "图层 1",
            orderIndex: 1,
            visible: true,
            locked: false,
          },
        ],
  );`;
const replace1 = `  const [layers, setLayers] = useState<StrokeLayer[]>(
    gene.layers?.length ? gene.layers : []
  );`;

const target2 = `  useEffect(() => {
    let initialLayers = gene.layers?.length
      ? gene.layers
      : [
          {
            id: generateId(),
            name: "图层 1",
            orderIndex: 1,
            visible: true,
            locked: false,
          },
        ];`;
const replace2 = `  useEffect(() => {
    let initialLayers = gene.layers?.length ? gene.layers : [];`;

const target3 = `    initialPaths = initialPaths.map((p) => {
      const layerExists = initialLayers.some((l) => l.id === p.layerId);
      return layerExists ? p : { ...p, layerId: initialLayers[0].id };
    });`;
const replace3 = `    initialPaths = initialPaths.map((p) => {
      const layerExists = initialLayers.some((l) => l.id === p.layerId);
      if (layerExists) return p;
      if (initialLayers.length === 0) {
        const newLayerId = generateId();
        initialLayers.push({ id: newLayerId, name: "图层 1", orderIndex: 1, visible: true, locked: false });
      }
      return { ...p, layerId: initialLayers[0].id };
    });`;

if (content.includes(target1) && content.includes(target2)) {
  content = content.replace(target1, replace1).replace(target2, replace2).replace(target3, replace3);
  fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content);
  console.log('Patched initial state');
} else {
  console.log('Target initial not found');
}
