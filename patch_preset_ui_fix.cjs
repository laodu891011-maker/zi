const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const target = `                        {
                          name: "异向中转",
                          sub: "独立控制 (Split) · 1.0→[0.4, 1.0]→0.1",
                          transition: "SMOOTH" as const,
                          ratios: [1.0, [0.4, 1.0], 0.1],
                        },
                        {
                          name: "顿笔连带",
                          sub: "独立控制 (Split) · 0.8→[1.2, 0.3]→0.2",
                          transition: "SMOOTH" as const,
                          ratios: [0.8, [1.2, 0.3], 0.2],
                        }`;

const replacement = `                        {
                          name: "异向中转",
                          sub: "独立控制 (Split) · 1.0→[0.4, 1.0]→0.1",
                          transition: "SMOOTH" as const,
                          ratios: [1.0, [0.4, 1.0] as [number, number], 0.1],
                        },
                        {
                          name: "顿笔连带",
                          sub: "独立控制 (Split) · 0.8→[1.2, 0.3]→0.2",
                          transition: "SMOOTH" as const,
                          ratios: [0.8, [1.2, 0.3] as [number, number], 0.2],
                        }`;

if (content.includes(target)) {
  fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content.replace(target, replacement));
  console.log('Patched UI presets fixed types');
} else {
  console.log('Target UI presets not found');
}
