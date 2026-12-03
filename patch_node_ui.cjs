const fs = require('fs');
let content = fs.readFileSync('src/components/views/genes/TraceWorkbench.tsx', 'utf8');

const target = `                              {(!isStart && !isEnd) || activePath?.closed ? (
                                <div className="space-y-2 mb-2 mt-2">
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
                                <div className="space-y-2 mb-2 mt-2">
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
                              )}

                              <div
                                className="flex gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {[0.2, 0.4, 0.6, 0.8, 1.0, 1.2].map((v) => (
                                  <button
                                    key={v}
                                    onClick={() =>
                                      handleUpdateNodeWidthRatio(idx, v)
                                    }
                                    className={\`flex-1 py-0.5 text-[9px] font-mono rounded border transition-colors \${
                                      Math.abs(ratio - v) < 0.01
                                        ? "bg-sky-500/20 border-sky-500/40 text-sky-300 font-bold"
                                        : "bg-zinc-800/50 hover:bg-zinc-800 border-zinc-800 text-zinc-400 hover:text-zinc-300"
                                    }\`}
                                  >
                                    {v.toFixed(1)}
                                  </button>
                                ))}
                              </div>`;

const replacement = `                              {(!isStart && !isEnd) || activePath?.closed ? (
                                <div className="space-y-2 mb-1 mt-2">
                                  <div className="flex flex-col gap-1.5 border-b border-zinc-800/50 pb-2">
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
                                    <div className="flex gap-1 ml-10" onClick={(e) => e.stopPropagation()}>
                                      {[0.2, 0.4, 0.6, 0.8, 1.0, 1.2].map((v) => (
                                        <button
                                          key={v}
                                          onClick={() => handleUpdateNodeWidthRatio(idx, v, 'in')}
                                          className={\`flex-1 py-0.5 text-[9px] font-mono rounded border transition-colors \${
                                            Math.abs(ratioIn - v) < 0.01
                                              ? "bg-sky-500/20 border-sky-500/40 text-sky-300 font-bold"
                                              : "bg-zinc-800/50 hover:bg-zinc-800 border-zinc-800 text-zinc-400 hover:text-zinc-300"
                                          }\`}
                                        >
                                          {v.toFixed(1)}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                  
                                  <div className="flex flex-col gap-1.5 pt-1">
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
                                    <div className="flex gap-1 ml-10" onClick={(e) => e.stopPropagation()}>
                                      {[0.2, 0.4, 0.6, 0.8, 1.0, 1.2].map((v) => (
                                        <button
                                          key={v}
                                          onClick={() => handleUpdateNodeWidthRatio(idx, v, 'out')}
                                          className={\`flex-1 py-0.5 text-[9px] font-mono rounded border transition-colors \${
                                            Math.abs(ratioOut - v) < 0.01
                                              ? "bg-sky-500/20 border-sky-500/40 text-sky-300 font-bold"
                                              : "bg-zinc-800/50 hover:bg-zinc-800 border-zinc-800 text-zinc-400 hover:text-zinc-300"
                                          }\`}
                                        >
                                          {v.toFixed(1)}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <div className="space-y-2 mb-1 mt-2">
                                  <div className="flex items-center gap-2 mb-1">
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
                                  <div className="flex gap-1 ml-10" onClick={(e) => e.stopPropagation()}>
                                    {[0.2, 0.4, 0.6, 0.8, 1.0, 1.2].map((v) => (
                                      <button
                                        key={v}
                                        onClick={() => handleUpdateNodeWidthRatio(idx, v, 'both')}
                                        className={\`flex-1 py-0.5 text-[9px] font-mono rounded border transition-colors \${
                                          Math.abs(ratio - v) < 0.01
                                            ? "bg-sky-500/20 border-sky-500/40 text-sky-300 font-bold"
                                            : "bg-zinc-800/50 hover:bg-zinc-800 border-zinc-800 text-zinc-400 hover:text-zinc-300"
                                        }\`}
                                      >
                                        {v.toFixed(1)}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}`;

if (content.includes(target)) {
  fs.writeFileSync('src/components/views/genes/TraceWorkbench.tsx', content.replace(target, replacement));
  console.log('Patched UI nodes');
} else {
  console.log('Target UI nodes not found');
}
