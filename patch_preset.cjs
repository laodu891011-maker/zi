const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const target = `  const handleApplyBrushPreset = (preset: {
    transition: "SMOOTH" | "FRONT_F" | "BACK_F";
    ratios: number[];
  }) => {
    if (!selectedPathId) return;
    setPaths((prev) =>
      prev.map((p) => {
        if (p.id !== selectedPathId) return p;
        const total = p.nodes.length;
        const newNodes = p.nodes.map((n, idx) => {
          let target = preset.ratios[0];
          if (total <= 2) {
            target =
              idx === 0
                ? preset.ratios[0]
                : preset.ratios[preset.ratios.length - 1];
          } else if (total === 3 && preset.ratios.length >= 3) {
            target = preset.ratios[idx];
          } else {
            const frac = total > 1 ? idx / (total - 1) : 0;
            const startR = preset.ratios[0];
            const endR = preset.ratios[preset.ratios.length - 1];
            const midR =
              preset.ratios.length >= 3
                ? preset.ratios[1]
                : (startR + endR) / 2;
            if (frac <= 0.5) {
              target = startR + (midR - startR) * (frac * 2);
            } else {
              target = midR + (endR - midR) * ((frac - 0.5) * 2);
            }
          }
          const clamped = Math.max(
            0.1,
            Math.min(2.0, Math.round(target * 100) / 100),
          );
          return { ...n, widthRatio: clamped, widthRatioIn: clamped, widthRatioOut: clamped };
        });

        const startVal = newNodes[0]?.widthRatio ?? preset.ratios[0];
        const endVal =
          newNodes[newNodes.length - 1]?.widthRatio ??
          preset.ratios[preset.ratios.length - 1];
        return {
          ...p,
          nodes: newNodes,
          brushParams: {
            ...(p.brushParams || brushParams),
            startWidthRatio: startVal,
            endWidthRatio: endVal,
            transition: preset.transition,
          },
        };
      }),
    );
  };`;

const replacement = `  const handleApplyBrushPreset = (preset: {
    transition: "SMOOTH" | "FRONT_F" | "BACK_F";
    ratios: (number | [number, number])[];
  }) => {
    if (!selectedPathId) return;
    
    const getNum = (v: number | [number, number], side: 0 | 1 = 0) => Array.isArray(v) ? v[side] : v;
    
    setPaths((prev) =>
      prev.map((p) => {
        if (p.id !== selectedPathId) return p;
        const total = p.nodes.length;
        const newNodes = p.nodes.map((n, idx) => {
          let targetIn = getNum(preset.ratios[0], 0);
          let targetOut = getNum(preset.ratios[0], 1);
          
          if (total <= 2) {
            const v = idx === 0 ? preset.ratios[0] : preset.ratios[preset.ratios.length - 1];
            targetIn = getNum(v, 0);
            targetOut = getNum(v, 1);
          } else if (total === 3 && preset.ratios.length >= 3) {
            const v = preset.ratios[idx];
            targetIn = getNum(v, 0);
            targetOut = getNum(v, 1);
          } else {
            if (preset.ratios.length === total) {
                const v = preset.ratios[idx];
                targetIn = getNum(v, 0);
                targetOut = getNum(v, 1);
            } else {
                const frac = total > 1 ? idx / (total - 1) : 0;
                const startR_in = getNum(preset.ratios[0], 0);
                const startR_out = getNum(preset.ratios[0], 1);
                
                const endR_in = getNum(preset.ratios[preset.ratios.length - 1], 0);
                const endR_out = getNum(preset.ratios[preset.ratios.length - 1], 1);
                
                const midR_in = preset.ratios.length >= 3 ? getNum(preset.ratios[1], 0) : (startR_in + endR_in) / 2;
                const midR_out = preset.ratios.length >= 3 ? getNum(preset.ratios[1], 1) : (startR_out + endR_out) / 2;
                
                if (frac <= 0.5) {
                  targetIn = startR_in + (midR_in - startR_in) * (frac * 2);
                  targetOut = startR_out + (midR_out - startR_out) * (frac * 2);
                } else {
                  targetIn = midR_in + (endR_in - midR_in) * ((frac - 0.5) * 2);
                  targetOut = midR_out + (endR_out - midR_out) * ((frac - 0.5) * 2);
                }
            }
          }
          
          const clampedIn = Math.max(0.1, Math.min(2.0, Math.round(targetIn * 100) / 100));
          const clampedOut = Math.max(0.1, Math.min(2.0, Math.round(targetOut * 100) / 100));
          const clampedAvg = Math.round(((clampedIn + clampedOut) / 2) * 100) / 100;

          return { ...n, widthRatio: clampedAvg, widthRatioIn: clampedIn, widthRatioOut: clampedOut };
        });

        const startVal = newNodes[0]?.widthRatioOut ?? getNum(preset.ratios[0], 1);
        const endVal =
          newNodes[newNodes.length - 1]?.widthRatioIn ??
          getNum(preset.ratios[preset.ratios.length - 1], 0);

        return {
          ...p,
          nodes: newNodes,
          brushParams: {
            ...(p.brushParams || brushParams),
            startWidthRatio: startVal,
            endWidthRatio: endVal,
            transition: preset.transition,
          },
        };
      }),
    );
  };`;

if (content.includes(target)) {
  fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content.replace(target, replacement));
  console.log('Patched handleApplyBrushPreset');
} else {
  console.log('Target not found for handleApplyBrushPreset');
}
