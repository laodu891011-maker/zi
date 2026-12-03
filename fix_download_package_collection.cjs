const fs = require('fs');
let content = fs.readFileSync('src/components/views/DownloadPackage.tsx', 'utf8');

const collectionPanel = `
        {/* Collection Gatekeeper Panel */}
        {fontConfig.package_mode === 'multi_part' && (
        <div className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-xl mt-6">
           <div className="px-6 py-4 border-b border-zinc-800 bg-zinc-950/50 flex justify-between items-center">
             <div className="flex items-center gap-2">
               <ShieldCheck className="w-4 h-4 text-sky-400" />
               <h3 className="text-sm font-bold tracking-widest uppercase text-zinc-300">
                 CHOCOBEI_FONT_COLLECTION_VALIDATOR_V1 门禁审计 (3500字总集)
               </h3>
             </div>
             <div className={\`flex items-center gap-1.5 text-[10px] font-bold uppercase px-2.5 py-1 rounded-full border \${
               !collectionReport 
                 ? 'text-zinc-400 bg-zinc-800/50 border-zinc-700' 
                 : collectionReport.status === 'VALID'
                   ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30 shadow-[0_0_15px_rgba(16,185,129,0.15)]'
                   : 'text-rose-400 bg-rose-500/10 border-rose-500/30'
             }\`}>
               {collectionReport?.status === 'VALID' ? (
                 <>
                   <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                   <span>VALID · 全7分包已收齐</span>
                 </>
               ) : (
                 <>
                   <XCircle className="w-3.5 h-3.5 text-rose-400" />
                   <span>PENDING · 等待收齐7包</span>
                 </>
               )}
             </div>
           </div>
           
           <div className="p-6">
              <div className="flex gap-4 mb-6">
                {[1,2,3,4,5,6,7].map(idx => {
                  const hasPart = collectionParts.some(p => p.part_index === idx);
                  return (
                    <div key={idx} className={\`flex-1 py-3 rounded text-center border \${hasPart ? 'bg-emerald-900/20 border-emerald-500/30 text-emerald-400' : 'bg-zinc-950 border-zinc-800 text-zinc-500'}\`}>
                      <div className="text-xs font-bold mb-1">PART {idx}</div>
                      <div className="text-[10px]">{hasPart ? '已签收' : '未出厂'}</div>
                    </div>
                  );
                })}
              </div>

              {collectionReport && collectionReport.status !== 'VALID' && (
                <div className="p-4 bg-zinc-950 border border-zinc-800 rounded-xl space-y-2 text-xs">
                  <div className="text-zinc-400 font-bold mb-2">全集状态：</div>
                  <div><span className="text-zinc-500">已集齐卷数:</span> {collectionReport.actual_parts} / {collectionReport.expected_parts}</div>
                  <div><span className="text-zinc-500">已收录去重字符数:</span> {collectionReport.actual_unique_characters} / {collectionReport.expected_characters}</div>
                  {collectionReport.missing_parts.length > 0 && <div><span className="text-rose-400">缺失卷:</span> {collectionReport.missing_parts.join(', ')}</div>}
                  {collectionReport.conflicting_parts.length > 0 && <div><span className="text-rose-400">冲突卷:</span> {collectionReport.conflicting_parts.join(', ')}</div>}
                  {collectionReport.cross_part_duplicates.length > 0 && <div><span className="text-rose-400">跨卷重复:</span> {collectionReport.cross_part_duplicates.length}个</div>}
                </div>
              )}
              {collectionReport && collectionReport.status === 'VALID' && (
                <div className="p-4 bg-emerald-950/20 border border-emerald-900/30 rounded-xl text-center">
                   <div className="text-emerald-400 text-sm font-bold mb-4">3500字总集全部凑齐且一致性验证通过！可以导出总纲。</div>
                   <button 
                     onClick={async () => {
                        const zip = new JSZip();
                        zip.file('font_collection_manifest.json', JSON.stringify({
                            collection_id: fontConfig.font_id + '_collection',
                            font_id: fontConfig.font_id,
                            font_version: fontConfig.font_version,
                            target_charset_id: targetCharsetData.charset_id,
                            target_charset_hash: targetCharsetData.charset_hash,
                            parts: collectionParts,
                            total_unique_characters: 3500
                        }, null, 2));
                        zip.file('font_collection_validation_report.json', JSON.stringify(collectionReport, null, 2));
                        zip.file('partition_plan.json', JSON.stringify(partitionPlanData, null, 2));
                        zip.file('target_charset_3500.json', JSON.stringify(targetCharsetData, null, 2));
                        
                        const blob = await zip.generateAsync({ type: 'blob' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = \`chocobei_\${fontConfig.font_id}_v\${fontConfig.font_version}_collection_manifest.zip\`;
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                        URL.revokeObjectURL(url);
                     }}
                     className="px-6 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded shadow-[0_0_15px_rgba(16,185,129,0.3)] transition-all"
                   >
                     导出全卷总纲 (Collection Manifest ZIP)
                   </button>
                   <button 
                     onClick={() => {
                        localStorage.removeItem('chocobei_collection_parts_v1');
                        setCollectionParts([]);
                        setCollectionReport(null);
                     }}
                     className="ml-4 px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold rounded transition-all text-xs"
                   >
                     重置总集
                   </button>
                </div>
              )}
           </div>
        </div>
        )}
`;

content = content.replace(/<\/div>\s*<\/div>\s*$/g, collectionPanel + '\n      </div>\n    </div>');

fs.writeFileSync('src/components/views/DownloadPackage.tsx', content);
console.log('Done script 4');
