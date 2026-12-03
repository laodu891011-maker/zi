const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const target = `        const rStart =
          typeof n1.widthRatio === "number"
            ? n1.widthRatio
            : i === 0
              ? currentBrushParams.startWidthRatio
              : currentBrushParams.startWidthRatio +
                (currentBrushParams.endWidthRatio -
                  currentBrushParams.startWidthRatio) *
                  (i / segments);
        const nextIdx = (i + 1) % path.nodes.length;
        const rEnd =
          typeof n2.widthRatio === "number"
            ? n2.widthRatio
            : !path.closed && nextIdx === segments
              ? currentBrushParams.endWidthRatio
              : currentBrushParams.startWidthRatio +
                (currentBrushParams.endWidthRatio -
                  currentBrushParams.startWidthRatio) *
                  ((i + 1) / segments);`;

const replacement = `        const rStart =
          typeof n1.widthRatioOut === "number"
            ? n1.widthRatioOut
            : typeof n1.widthRatio === "number"
            ? n1.widthRatio
            : i === 0
              ? currentBrushParams.startWidthRatio
              : currentBrushParams.startWidthRatio +
                (currentBrushParams.endWidthRatio -
                  currentBrushParams.startWidthRatio) *
                  (i / segments);
        const nextIdx = (i + 1) % path.nodes.length;
        const rEnd =
          typeof n2.widthRatioIn === "number"
            ? n2.widthRatioIn
            : typeof n2.widthRatio === "number"
            ? n2.widthRatio
            : !path.closed && nextIdx === segments
              ? currentBrushParams.endWidthRatio
              : currentBrushParams.startWidthRatio +
                (currentBrushParams.endWidthRatio -
                  currentBrushParams.startWidthRatio) *
                  ((i + 1) / segments);`;

if (content.includes(target)) {
  fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content.replace(target, replacement));
  console.log('Patched');
} else {
  console.log('Target not found');
}
