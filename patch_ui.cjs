const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const target = `                          const ratio = Math.max(
                            0.1,
                            Math.min(2.0, Math.round(rawRatio * 100) / 100),
                          );
                          const isNodeSelected = selectedNodeId === node.id;
                          return (
                            <div
                              key={node.id}
                              onClick={() => {
                                setSelectedNodeId(node.id);
                                if (activePath) {
                                  setSelectedNodes([
                                    { pathId: activePath.id, nodeId: node.id },
                                  ]);
                                }
                              }}
                              className={\`p-2 rounded border transition-all cursor-pointer \${
                                isNodeSelected
                                  ? "bg-zinc-900 border-sky-500/70 ring-1 ring-sky-500/30"
                                  : "bg-zinc-900/60 border-zinc-800/80 hover:border-zinc-700 hover:bg-zinc-900/80"
                              }\`}
                            >
                              <div className="flex items-center justify-between mb-1.5">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={\`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded \${
                                      isNodeSelected
                                        ? "bg-sky-500 text-zinc-950"
                                        : "bg-zinc-800 text-zinc-400"
                                    }\`}
                                  >
                                    P{idx + 1}
                                  </span>
                                  <span className="text-[10px] font-medium text-zinc-200">
                                    点 {idx + 1} ({nodeRole})
                                  </span>
                                  <span className="text-[9px] font-mono text-zinc-500">
                                    ({Math.round(node.p.x)},{" "}
                                    {Math.round(node.p.y)})
                                  </span>
                                </div>
                                <div className="flex items-center gap-1">
                                  <span className="text-[11px] font-mono font-bold text-sky-400">
                                    {ratio.toFixed(2)}
                                  </span>
                                  <span className="text-[9px] text-zinc-500">
                                    x
                                  </span>
                                </div>
                              </div>
                              <input
                                type="range"
                                min="0.1"
                                max="2.0"
                                step="0.01"
                                value={ratio}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) =>
                                  handleUpdateNodeWidthRatio(
                                    idx,
                                    parseFloat(e.target.value),
                                  )
                                }
                                className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-sky-500 mb-2"
                              />`;

const replacement = `                          const ratio = Math.max(
                            0.1,
                            Math.min(2.0, Math.round(rawRatio * 100) / 100),
                          );
                          const rawRatioIn = typeof node.widthRatioIn === "number" ? node.widthRatioIn : ratio;
                          const rawRatioOut = typeof node.widthRatioOut === "number" ? node.widthRatioOut : ratio;
                          const ratioIn = Math.max(0.1, Math.min(2.0, Math.round(rawRatioIn * 100) / 100));
                          const ratioOut = Math.max(0.1, Math.min(2.0, Math.round(rawRatioOut * 100) / 100));

                          const isNodeSelected = selectedNodeId === node.id;
                          return (
                            <div
                              key={node.id}
                              onClick={() => {
                                setSelectedNodeId(node.id);
                                if (activePath) {
                                  setSelectedNodes([
                                    { pathId: activePath.id, nodeId: node.id },
                                  ]);
                                }
                              }}
                              className={\`p-2 rounded border transition-all cursor-pointer \${
                                isNodeSelected
                                  ? "bg-zinc-900 border-sky-500/70 ring-1 ring-sky-500/30"
                                  : "bg-zinc-900/60 border-zinc-800/80 hover:border-zinc-700 hover:bg-zinc-900/80"
                              }\`}
                            >
                              <div className="flex items-center justify-between mb-1.5">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={\`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded \${
                                      isNodeSelected
                                        ? "bg-sky-500 text-zinc-950"
                                        : "bg-zinc-800 text-zinc-400"
                                    }\`}
                                  >
                                    P{idx + 1}
                                  </span>
                                  <span className="text-[10px] font-medium text-zinc-200">
                                    点 {idx + 1} ({nodeRole})
                                  </span>
                                  <span className="text-[9px] font-mono text-zinc-500">
                                    ({Math.round(node.p.x)},{" "}
                                    {Math.round(node.p.y)})
                                  </span>
                                </div>
                                {isStart || isEnd ? (
                                <div className="flex items-center gap-1">
                                  <span className="text-[11px] font-mono font-bold text-sky-400">
                                    {ratio.toFixed(2)}
                                  </span>
                                  <span className="text-[9px] text-zinc-500">
                                    x
                                  </span>
                                </div>
                                ) : null}
                              </div>
                              
                              {(!isStart && !isEnd) || activePath?.closed ? (
                                <div className="space-y-2 mb-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] text-zinc-400 w-8">向左</span>
                                    <input
                                      type="range"
                                      min="0.1"
                                      max="2.0"
                                      step="0.01"
                                      value={ratioIn}
                                      onClick={(e) => e.stopPropagation()}
                                      onChange={(e) =>
                                        handleUpdateNodeWidthRatio(idx, parseFloat(e.target.value), 'in')
                                      }
                                      className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-sky-500"
                                    />
                                    <span className="text-[10px] font-mono text-sky-400 w-6 text-right">{ratioIn.toFixed(2)}</span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] text-zinc-400 w-8">向右</span>
                                    <input
                                      type="range"
                                      min="0.1"
                                      max="2.0"
                                      step="0.01"
                                      value={ratioOut}
                                      onClick={(e) => e.stopPropagation()}
                                      onChange={(e) =>
                                        handleUpdateNodeWidthRatio(idx, parseFloat(e.target.value), 'out')
                                      }
                                      className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-sky-500"
                                    />
                                    <span className="text-[10px] font-mono text-sky-400 w-6 text-right">{ratioOut.toFixed(2)}</span>
                                  </div>
                                </div>
                              ) : (
                                <div className="space-y-2 mb-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] text-zinc-400 w-8">大小</span>
                                    <input
                                      type="range"
                                      min="0.1"
                                      max="2.0"
                                      step="0.01"
                                      value={ratio}
                                      onClick={(e) => e.stopPropagation()}
                                      onChange={(e) =>
                                        handleUpdateNodeWidthRatio(idx, parseFloat(e.target.value), 'both')
                                      }
                                      className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-sky-500"
                                    />
                                  </div>
                                </div>
                              )}`;

if (content.includes(target)) {
  fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content.replace(target, replacement));
  console.log('Patched UI');
} else {
  console.log('Target UI not found');
}
