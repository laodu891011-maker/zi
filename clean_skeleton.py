import re

with open('src/components/views/genes/TraceWorkbench.tsx', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Remove state hooks
content = re.sub(r'\s*const \[showSkeleton.*?useState.*?;\n', '\n', content)
content = re.sub(r'\s*const \[skeletonSrc.*?useState.*?;\n', '\n', content)
content = re.sub(r'\s*const \[isGeneratingSkeleton.*?useState.*?;\n', '\n', content)
content = re.sub(r'\s*const \[snapToVertices.*?useState.*?;\n', '\n', content)
content = re.sub(r'\s*const \[snapToLines.*?useState.*?;\n', '\n', content)
content = re.sub(r'\s*const skeletonGridRef.*?useRef.*?;\n', '\n', content)
content = re.sub(r'\s*const skeletonEndpointsRef.*?useRef.*?;\n', '\n', content)
content = re.sub(r'\s*const \[skeletonEndpoints.*?useState.*?;\n', '\n', content)
content = re.sub(r'\s*const \[skeletonSnapPt.*?useState.*?;\n', '\n', content)

# 2. Remove the useEffect that generates the skeleton (lines 913-1273)
# It starts with: `useEffect(() => {\n    if (showSkeleton && !skeletonSrc && !isGeneratingSkeleton) {`
# We can find this by regex, or by searching string indices.
start_idx = content.find('  useEffect(() => {\n    if (showSkeleton && !skeletonSrc && !isGeneratingSkeleton) {')
if start_idx != -1:
    # find the matching closing `  }, [showSkeleton, skeletonSrc, ghostLayer, gene.displayText, isGeneratingSkeleton]);`
    end_str = '  }, [showSkeleton, skeletonSrc, ghostLayer, gene.displayText, isGeneratingSkeleton]);'
    end_idx = content.find(end_str, start_idx)
    if end_idx != -1:
        content = content[:start_idx] + content[end_idx + len(end_str):]

# 3. Remove snapToSkeleton useCallback
start_idx2 = content.find('  const snapToSkeleton = React.useCallback((pt: { x: number; y: number }) => {')
if start_idx2 != -1:
    end_str2 = '  }, [showSkeleton, snapToVertices, snapToLines]);'
    end_idx2 = content.find(end_str2, start_idx2)
    if end_idx2 != -1:
        content = content[:start_idx2] + content[end_idx2 + len(end_str2):]

# 4. Remove usages of snapToSkeleton
content = re.sub(r'\s*if \(showSkeleton\) pt = snapToSkeleton\(pt\);', '', content)
content = re.sub(r'\s*if \(showSkeleton\) currentPt = snapToSkeleton\(pt\);', '', content)

# 5. Remove usages of skeletonSnapPt updates
content = re.sub(r'\s*const hoverPt = snapToSkeleton\(pt\);\s*if \(hoverPt\.x !== pt\.x \|\| hoverPt\.y !== pt\.y\) \{\s*setSkeletonSnapPt\(prev => prev\?\.x === hoverPt\.x && prev\?\.y === hoverPt\.y \? prev : hoverPt\);\s*\} else \{\s*setSkeletonSnapPt\(null\);\s*\}', 'setSkeletonSnapPt(null);', content)

# Actually let's just use string replacement for block statements that contain showSkeleton/snapToSkeleton
content = re.sub(r'\s*if \(showSkeleton && \(toolMode === "PEN" \|\| toolMode === "FREEDRAW"\)\) \{[^\}]+\}', '', content)
content = re.sub(r'\s*if \(!foundSnap && showSkeleton.*?setSkeletonSnapPt\(null\);\s*\} else \{\s*setSkeletonSnapPt\(null\);\s*\}', '', content, flags=re.DOTALL)
# A safer way is to just find and replace manually.
