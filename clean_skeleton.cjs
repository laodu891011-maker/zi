const fs = require('fs');

let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf-8');

function removeBlock(startStr, endStr) {
    const idxStart = content.indexOf(startStr);
    if (idxStart !== -1) {
        const idxEnd = content.indexOf(endStr, idxStart);
        if (idxEnd !== -1) {
            content = content.substring(0, idxStart) + content.substring(idxEnd + endStr.length);
        }
    }
}

// 1. snapToSkeleton
removeBlock(
    '  const snapToSkeleton = React.useCallback((pt: {x: number, y: number}) => {',
    '  }, [showSkeleton, snapToVertices, snapToLines]);\n'
);

// 2. foundSnap && showSkeleton block
removeBlock(
    '    if (!foundSnap && showSkeleton && (dragInfo.type === "new_p" || dragInfo.type === "p")) {',
    '      setSkeletonSnapPt(prev => prev === null ? null : null);\n    }\n'
);
// Also there is another one:
content = content.replace(/setSkeletonSnapPt\(prev => prev === null \? null : null\);\n/g, '');

// 3. Quick Actions button
removeBlock(
    '              <button\n                onClick={() => setShowSkeleton(!showSkeleton)}',
    '                )}\n              </button>\n'
);

// 4. Skeleton Image
removeBlock(
    '              {!editingRadicalId && !editingStrokeId && showSkeleton && skeletonSrc && (',
    '                />\n              )}\n'
);

// 5. skeletonEndpoints mapping
removeBlock(
    '              {showSkeleton && skeletonEndpoints.map((ep, i) => (',
    '                />\n              ))}\n'
);

// 6. skeletonSnapPt circle
removeBlock(
    '              {skeletonSnapPt && (',
    '                />\n              )}\n'
);

// 7. Snap buttons
removeBlock(
    '                  <button\n                    onClick={() => setSnapToVertices(!snapToVertices)}',
    '                    线条吸附\n                  </button>\n'
);

fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content);
