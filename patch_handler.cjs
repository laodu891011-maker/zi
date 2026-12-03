const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const target = `  const handleApplyBrushPreset = (preset: {
    transition: "SMOOTH" | "FRONT_F" | "BACK_F";
    ratios: (number | [number, number])[];
  }) => {`;

const replacement = `  const handleToggleNodeSplitRatio = (nodeIndex: number, split: boolean) => {
    if (!selectedPathId) return;
    setPaths((prev) =>
      prev.map((p) => {
        if (p.id !== selectedPathId) return p;
        const newNodes = p.nodes.map((n, idx) => {
          if (idx === nodeIndex) {
            if (split) {
              const ratio = typeof n.widthRatio === 'number' ? n.widthRatio : 1.0;
              return { ...n, splitRatio: true, widthRatioIn: ratio, widthRatioOut: ratio };
            } else {
              const ratioIn = typeof n.widthRatioIn === 'number' ? n.widthRatioIn : (n.widthRatio ?? 1.0);
              const ratioOut = typeof n.widthRatioOut === 'number' ? n.widthRatioOut : (n.widthRatio ?? 1.0);
              const avg = Math.round(((ratioIn + ratioOut) / 2) * 100) / 100;
              return { ...n, splitRatio: false, widthRatio: avg, widthRatioIn: avg, widthRatioOut: avg };
            }
          }
          return n;
        });
        return { ...p, nodes: newNodes };
      })
    );
  };

  const handleApplyBrushPreset = (preset: {
    transition: "SMOOTH" | "FRONT_F" | "BACK_F";
    ratios: (number | [number, number])[];
  }) => {`;

if (content.includes(target)) {
  fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content.replace(target, replacement));
  console.log('Patched handler');
} else {
  console.log('Target handler not found');
}
