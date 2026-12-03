const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const target = `          const clampedIn = Math.max(0.1, Math.min(2.0, Math.round(targetIn * 100) / 100));
          const clampedOut = Math.max(0.1, Math.min(2.0, Math.round(targetOut * 100) / 100));
          const clampedAvg = Math.round(((clampedIn + clampedOut) / 2) * 100) / 100;

          return { ...n, widthRatio: clampedAvg, widthRatioIn: clampedIn, widthRatioOut: clampedOut };`;

const replacement = `          const clampedIn = Math.max(0.1, Math.min(2.0, Math.round(targetIn * 100) / 100));
          const clampedOut = Math.max(0.1, Math.min(2.0, Math.round(targetOut * 100) / 100));
          const clampedAvg = Math.round(((clampedIn + clampedOut) / 2) * 100) / 100;
          const isSplit = Math.abs(clampedIn - clampedOut) > 0.001;

          return { ...n, widthRatio: clampedAvg, widthRatioIn: clampedIn, widthRatioOut: clampedOut, splitRatio: isSplit };`;

if (content.includes(target)) {
  fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content.replace(target, replacement));
  console.log('Patched handleApplyBrushPreset for splitRatio');
} else {
  console.log('Target not found for splitRatio in preset');
}
