const fs = require('fs');
let content = fs.readFileSync('src/components/views/DownloadPackage.tsx', 'utf8');

// Replace part ID and index inputs
const inputsReplacement = `<div className="grid grid-cols-3 gap-3">
                     <div>
                        <label className="block text-xs font-medium text-sky-400/80 mb-1">分包标号 (Part ID)</label>
                        <input 
                          type="text" 
                          value={partConfig.part_id} 
                          readOnly
                          className="w-full bg-zinc-900 border border-sky-900/50 rounded px-3 py-2 text-sm text-zinc-500 outline-none cursor-not-allowed" 
                        />
                     </div>
                     <div>
                        <label className="block text-xs font-medium text-sky-400/80 mb-1">卷标顺序 (Part Index)</label>
                        <select 
                          value={partConfig.part_index} 
                          onChange={e => setPartConfig({...partConfig, part_index: parseInt(e.target.value) || 1})}
                          className="w-full bg-zinc-950 border border-sky-900/50 rounded px-3 py-2 text-sm text-zinc-300 outline-none focus:border-sky-500/50" 
                        >
                            <option value="1">1</option>
                            <option value="2">2</option>
                            <option value="3">3</option>
                            <option value="4">4</option>
                            <option value="5">5</option>
                            <option value="6">6</option>
                            <option value="7">7</option>
                        </select>
                     </div>
                     <div>
                        <label className="block text-xs font-medium text-sky-400/80 mb-1">总分包数 (Part Count)</label>
                        <input 
                          type="number" 
                          value={fontConfig.part_count} 
                          readOnly
                          className="w-full bg-zinc-900 border border-sky-900/50 rounded px-3 py-2 text-sm text-zinc-500 outline-none cursor-not-allowed" 
                        />
                     </div>
                   </div>

                   {/* Current Part Identity Card */}
                   {fontConfig.package_mode === 'multi_part' && (
                     <div className="mt-4 p-4 bg-zinc-900/80 border border-zinc-700/50 rounded-lg text-xs space-y-2">
                        <h4 className="text-zinc-300 font-bold mb-3 border-b border-zinc-800 pb-2">当前分包身份</h4>
                        <div className="flex justify-between"><span className="text-zinc-500">Font ID:</span><span className="text-zinc-300">{fontConfig.font_id}</span></div>
                        <div className="flex justify-between"><span className="text-zinc-500">Font Version:</span><span className="text-zinc-300">{fontConfig.font_version}</span></div>
                        <div className="flex justify-between"><span className="text-zinc-500">Part ID:</span><span className="text-zinc-300">{partConfig.part_id}</span></div>
                        <div className="flex justify-between"><span className="text-zinc-500">Part Index / Count:</span><span className="text-zinc-300">{partConfig.part_index} / {fontConfig.part_count}</span></div>
                        <div className="flex justify-between"><span className="text-zinc-500">Expected Characters:</span><span className="text-zinc-300">{partitionReport?.expected_count}</span></div>
                        <div className="flex justify-between"><span className="text-zinc-500">Actual Characters:</span><span className="text-zinc-300">{partitionReport?.actual_count}</span></div>
                        <div className="flex justify-between"><span className="text-zinc-500">Target Charset Hash:</span><span className="text-zinc-300 font-mono text-[10px] truncate max-w-[200px]">{targetCharsetData.charset_hash}</span></div>
                        <div className="flex justify-between"><span className="text-zinc-500">Part Charset Hash:</span><span className="text-zinc-300 font-mono text-[10px] truncate max-w-[200px]">{partitionPlanData.parts.find(p => p.part_index === partConfig.part_index)?.part_charset_hash}</span></div>
                     </div>
                   )}
`;

content = content.replace(/<div className="grid grid-cols-3 gap-3">[\s\S]*?<\/div>\s*<\/div>\s*<div className="text-xs text-sky-400\/60 mt-1">/g, inputsReplacement + '\n                   <div className="text-xs text-sky-400/60 mt-4">');


// Add Partition Validator Gatekeeper Panel right above Validator Gatekeeper
const partitionValidatorPanel = `
        {/* Partition Validator Gatekeeper Panel */}
        {fontConfig.package_mode === 'multi_part' && (
        <div className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden mb-6 shadow-xl">
           <div className="px-6 py-4 border-b border-zinc-800 bg-zinc-950/50 flex justify-between items-center">
             <div className="flex items-center gap-2">
               <ShieldCheck className="w-4 h-4 text-emerald-400" />
               <h3 className="text-sm font-bold tracking-widest uppercase text-zinc-300">
                 CHOCOBEI_FONT_PARTITION_VALIDATOR_V1 门禁审计
               </h3>
             </div>
             <div className={\`flex items-center gap-1.5 text-[10px] font-bold uppercase px-2.5 py-1 rounded-full border \${
               !partitionReport 
                 ? 'text-zinc-400 bg-zinc-800/50 border-zinc-700' 
                 : partitionReport.status === 'VALID'
                   ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30 shadow-[0_0_15px_rgba(16,185,129,0.15)]'
                   : 'text-rose-400 bg-rose-500/10 border-rose-500/30'
             }\`}>
               {partitionReport?.status === 'VALID' ? (
                 <>
                   <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                   <span>VALID · 匹配分包要求</span>
                 </>
               ) : (
                 <>
                   <XCircle className="w-3.5 h-3.5 text-rose-400" />
                   <span>INVALID · 不符合分包要求</span>
                 </>
               )}
             </div>
           </div>
           
           <div className="p-6">
              {partitionReport && partitionReport.status !== 'VALID' && (
                <div className="p-4 bg-rose-950/30 border border-rose-800/60 rounded-xl space-y-2 text-xs">
                  <div className="text-rose-400 font-bold mb-2">分包字符集异常：</div>
                  {partitionReport.missing_characters.length > 0 && <div><span className="text-rose-300">缺失字符 (Missing):</span> {partitionReport.missing_characters.length}个</div>}
                  {partitionReport.extra_characters.length > 0 && <div><span className="text-rose-300">多余字符 (Extra):</span> {partitionReport.extra_characters.length}个</div>}
                  {partitionReport.in_part_duplicates.length > 0 && <div><span className="text-rose-300">包内重复 (Duplicate):</span> {partitionReport.in_part_duplicates.length}个</div>}
                  {partitionReport.wrong_part_assignments.length > 0 && <div><span className="text-rose-300">分配错包 (Wrong Part):</span> {partitionReport.wrong_part_assignments.length}个</div>}
                </div>
              )}
              {partitionReport && partitionReport.status === 'VALID' && (
                <div className="text-emerald-400 text-xs">当前字符集与 Partition Plan 完全匹配。</div>
              )}
           </div>
        </div>
        )}
`;

content = content.replace(/\{\/\* Validator Gatekeeper Panel \*\/\}/, partitionValidatorPanel + '\n        {/* Validator Gatekeeper Panel */}');


fs.writeFileSync('src/components/views/DownloadPackage.tsx', content);
console.log('Done script 3');
