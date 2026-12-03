const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const anchor = `      const corner = dragInfo.type;
      const oW = activePathBBox.w;`;

const replacement = `      const corner = dragInfo.type;

      if (corner === "transform_pivot") {
        setTransformPivot({ x: finalPt.x, y: finalPt.y });
        return;
      }

      const oW = activePathBBox.w;`;

content = content.replace(anchor, replacement);

const anchor2 = `      const dy = finalPt.y - dragInfo.startY;
      let newMinX = oMinX;`;

const replacement2 = `      const dy = finalPt.y - dragInfo.startY;

      const pathsToTransform =
        multiSelectedPathIds.length > 0
          ? multiSelectedPathIds
          : [dragInfo.pathId];
      const snapshot = dragStartSnapshotRef.current || paths;

      if (corner === "transform_rotate") {
        const pivotX = transformPivot ? transformPivot.x : oMinX + oW / 2;
        const pivotY = transformPivot ? transformPivot.y : oMinY + oH / 2;
        const startAngle = Math.atan2(dragInfo.startY - pivotY, dragInfo.startX - pivotX);
        const currentAngle = Math.atan2(finalPt.y - pivotY, finalPt.x - pivotX);
        const deltaAngle = currentAngle - startAngle;
        const cosA = Math.cos(deltaAngle);
        const sinA = Math.sin(deltaAngle);

        setPathsTransient((prev) =>
          prev.map((p) => {
            if (!pathsToTransform.includes(p.id)) return p;
            const originalPath = snapshot.find((op) => op.id === p.id);
            if (!originalPath) return p;
            return {
              ...p,
              nodes: originalPath.nodes.map((n) => {
                const transform = (pnt: { x: number; y: number }) => {
                  const pX = pnt.x - pivotX;
                  const pY = pnt.y - pivotY;
                  return {
                    x: pivotX + pX * cosA - pY * sinA,
                    y: pivotY + pX * sinA + pY * cosA,
                  };
                };
                return {
                  ...n,
                  p: transform(n.p),
                  cp1: n.cp1 ? transform(n.cp1) : undefined,
                  cp2: n.cp2 ? transform(n.cp2) : undefined,
                };
              }),
            };
          }),
        );
        return;
      }

      let newMinX = oMinX;`;

content = content.replace(anchor2, replacement2);

fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content);
console.log('Patched');
