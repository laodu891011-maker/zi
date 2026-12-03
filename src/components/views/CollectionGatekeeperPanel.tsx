import React, { useState } from 'react';
import { 
  ShieldCheck, 
  CheckCircle2, 
  AlertTriangle, 
  FileJson, 
  DownloadCloud, 
  ChevronDown, 
  ChevronUp,
  Layers
} from 'lucide-react';
import { 
  PartManifestSummary, 
  CollectionValidationReport, 
  CHOCOBEI_FONT_COLLECTION_VALIDATOR_ID, 
  CHOCOBEI_FONT_COLLECTION_CONTRACT_ID 
} from '../../collectionValidator';
import { getActivePartitionPlan, PartitionPlanConfig } from '../../charset/partitionPlanManager';

interface CollectionGatekeeperPanelProps {
  collectionParts: PartManifestSummary[];
  collectionReport: CollectionValidationReport | null;
  targetCharsetHash: string;
  activePlan?: PartitionPlanConfig;
  onImportManifest: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClearCollection: () => void;
  onExportCollectionZip: () => void;
  onOpenTargetCharsetModal: () => void;
  isPackaging: boolean;
}

export function CollectionGatekeeperPanel({
  collectionParts,
  collectionReport,
  targetCharsetHash,
  activePlan,
  onImportManifest,
  onClearCollection,
  onExportCollectionZip,
  onOpenTargetCharsetModal,
  isPackaging
}: CollectionGatekeeperPanelProps) {
  const [showErrors, setShowErrors] = useState(false);
  const plan = activePlan || getActivePartitionPlan();

  const isAllValid = collectionReport?.status === 'VALID';
  const hasConflict = collectionParts.some(p => p.validation_status === 'CONFLICT');

  return (
    <div className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden mb-6 shadow-xl">
      {/* Header */}
      <div className="px-6 py-4 border-b border-zinc-800 bg-zinc-950/50 flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-bold tracking-widest uppercase text-zinc-300">
            {CHOCOBEI_FONT_COLLECTION_VALIDATOR_ID} 总目录审计 ({plan.total_character_count}字全集 · {plan.part_count}卷)
          </h3>
        </div>

        <div className={`flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold uppercase border transition-all ${
          isAllValid
            ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.2)]'
            : hasConflict
              ? 'bg-amber-500/10 border-amber-500/40 text-amber-400'
              : 'bg-zinc-800/80 border-zinc-700 text-zinc-400'
        }`}>
          {isAllValid ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span className="tracking-wider">CHOCOBEI {plan.total_character_count} FONT COLLECTION READY</span>
            </>
          ) : hasConflict ? (
            <>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
              <span>COLLECTION CONFLICT DETECTED</span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-3.5 h-3.5 text-zinc-400" />
              <span>COLLECTION INCOMPLETE ({collectionParts.length}/{plan.part_count} PARTS)</span>
            </>
          )}
        </div>
      </div>

      <div className="p-6 space-y-5">
        {/* Collection Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 bg-zinc-950/60 border border-zinc-800 rounded-xl">
            <div className="text-zinc-500 text-[11px] mb-1">已登记分包 (Parts)</div>
            <div className="text-base font-bold font-mono text-zinc-200">
              {collectionParts.length} <span className="text-xs text-zinc-500 font-normal">/ {plan.part_count} 卷</span>
            </div>
          </div>

          <div className="p-3 bg-zinc-950/60 border border-zinc-800 rounded-xl">
            <div className="text-zinc-500 text-[11px] mb-1">唯一字符覆盖率</div>
            <div className="text-base font-bold font-mono text-emerald-400">
              {collectionReport?.actual_unique_characters || 0} <span className="text-xs text-zinc-500 font-normal">/ {plan.total_character_count} 字</span>
            </div>
          </div>

          <div className="p-3 bg-zinc-950/60 border border-zinc-800 rounded-xl">
            <div className="text-zinc-500 text-[11px] mb-1">Target Charset Hash</div>
            <div className="text-[10px] font-mono text-zinc-300 truncate" title={targetCharsetHash || plan.target_charset_hash}>
              {(targetCharsetHash || plan.target_charset_hash) ? (targetCharsetHash || plan.target_charset_hash).slice(0, 16) + '...' : 'PENDING'}
            </div>
          </div>

          <div className="p-3 bg-zinc-950/60 border border-zinc-800 rounded-xl">
            <div className="text-zinc-500 text-[11px] mb-1">全集总合约 (Contract)</div>
            <div className="text-[11px] font-mono text-sky-400 truncate" title={CHOCOBEI_FONT_COLLECTION_CONTRACT_ID}>
              {CHOCOBEI_FONT_COLLECTION_CONTRACT_ID}
            </div>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-zinc-950/40 border border-zinc-800/80 rounded-xl text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg cursor-pointer transition-colors flex items-center gap-1.5 font-medium border border-zinc-700">
              <FileJson className="w-3.5 h-3.5 text-sky-400" />
              <span>导入 package_manifest.json 恢复登记</span>
              <input type="file" accept=".json" onChange={onImportManifest} className="hidden" />
            </label>
            <button 
              onClick={onOpenTargetCharsetModal}
              className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg transition-colors border border-zinc-700"
            >
              查看 / 确认 {plan.total_character_count} 目标字表
            </button>
            {collectionParts.length > 0 && (
              <button 
                onClick={onClearCollection}
                className="px-2.5 py-1.5 text-zinc-500 hover:text-rose-400 transition-colors"
              >
                清空登记记录
              </button>
            )}
          </div>

          {isAllValid && (
            <button 
              onClick={onExportCollectionZip}
              disabled={isPackaging}
              className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg transition-all shadow-[0_0_20px_rgba(16,185,129,0.3)] flex items-center gap-2"
            >
              <DownloadCloud className="w-4 h-4" />
              <span>导出 Collection 总索引包 (.zip)</span>
            </button>
          )}
        </div>

        {/* Part Status Cards */}
        <div>
          <div className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2.5 flex items-center justify-between">
            <span>分包身份与登记进度 (共 {plan.part_count} 卷):</span>
            <span className="text-[11px] text-zinc-500 font-normal font-mono">按用户规则分配 · 目标总字数 {plan.total_character_count}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-2">
            {plan.parts.map(planPart => {
              const registered = collectionParts.find(p => p.part_index === planPart.part_index);
              const isConflict = registered?.validation_status === 'CONFLICT';
              const isValid = registered?.validation_status === 'VALID';
              
              return (
                <div 
                  key={planPart.part_index}
                  className={`p-2.5 rounded-xl border flex flex-col justify-between text-xs transition-all ${
                    isConflict
                      ? 'bg-amber-950/20 border-amber-600/60 text-amber-300 animate-pulse'
                      : isValid
                        ? 'bg-emerald-950/15 border-emerald-800/50 text-emerald-300'
                        : registered
                          ? 'bg-rose-950/20 border-rose-800/40 text-rose-300'
                          : 'bg-zinc-950/40 border-zinc-800/60 text-zinc-500'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-zinc-200 font-mono text-[11px] truncate max-w-[120px]" title={planPart.part_id}>
                        {planPart.part_id}
                      </span>
                      {isConflict ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      ) : isValid ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <div className="w-2 h-2 rounded-full bg-zinc-700 shrink-0" />
                      )}
                    </div>
                    {planPart.part_name && (
                      <div className="text-[10px] text-zinc-400 truncate mb-1" title={planPart.part_name}>
                        {planPart.part_name}
                      </div>
                    )}
                    <div className="text-[10px] opacity-70">
                      预期: {planPart.expected_character_count} 字
                    </div>
                    <div className="text-[10px] font-mono mt-0.5 truncate">
                      {registered ? `实际: ${registered.character_count}字` : '待导出登记'}
                    </div>
                  </div>

                  <div className="mt-2 pt-1.5 border-t border-zinc-800/50 flex items-center justify-between text-[9px] font-mono">
                    <span className={isConflict ? 'text-amber-400 font-bold' : isValid ? 'text-emerald-400' : 'text-zinc-500'}>
                      {isConflict ? 'CONFLICT' : isValid ? 'VALID' : registered ? 'INVALID' : '未登记'}
                    </span>
                    <span className="opacity-40">#{planPart.part_index}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Conflict Alert Banner */}
        {hasConflict && (
          <div className="p-3 bg-amber-950/40 border border-amber-600/70 rounded-xl text-xs text-amber-300 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">【PART_CONFLICT 报警】检测到同卷标不同 Hash 冲突！</div>
              <div className="text-[11px] opacity-80 mt-0.5">
                部分分包编号已被重新导入或重复登记，但其内容哈希与先前版本不一致。系统已拒绝静默覆盖并锁定该分包，请核对版本号与导出源。
              </div>
            </div>
          </div>
        )}

        {/* Collection Validation Issue Details */}
        {collectionReport && collectionReport.status !== 'VALID' && (
          <div className="p-4 bg-zinc-950/60 border border-zinc-800 rounded-xl text-xs space-y-2">
            <div className="flex items-center justify-between font-bold text-zinc-300">
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                全集审计未达标清单 (缺失: {collectionReport.missing_characters.length}, 多余: {collectionReport.extra_characters.length}, 重复: {collectionReport.cross_part_duplicates.length + collectionReport.in_part_duplicates.length}, 错包: {collectionReport.wrong_part_assignments.length})
              </span>
              <button 
                onClick={() => setShowErrors(!showErrors)}
                className="text-sky-400 hover:text-sky-300 underline text-[11px] flex items-center gap-0.5"
              >
                <span>{showErrors ? '收起详情' : '展开违规细节'}</span>
                {showErrors ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>

            {showErrors && (
              <div className="space-y-2 pt-2 border-t border-zinc-800/80 font-mono text-[11px] max-h-56 overflow-y-auto custom-scrollbar">
                {collectionReport.missing_parts.length > 0 && (
                  <div className="text-rose-400">缺失分包 (Missing Parts): {collectionReport.missing_parts.map(p => `part_${String(p).padStart(3, '0')}`).join(', ')}</div>
                )}
                {collectionReport.conflicting_parts.length > 0 && (
                  <div className="text-amber-400">冲突分包 (Conflicting Parts): {collectionReport.conflicting_parts.map(p => `part_${String(p).padStart(3, '0')}`).join(', ')}</div>
                )}
                {collectionReport.font_id_conflicts.map((c, i) => (
                  <div key={i} className="text-rose-400">Font ID 冲突: {c}</div>
                ))}
                {collectionReport.font_version_conflicts.map((c, i) => (
                  <div key={i} className="text-rose-400">版本冲突: {c}</div>
                ))}
                {collectionReport.target_charset_hash_conflicts.map((c, i) => (
                  <div key={i} className="text-rose-400">Target Hash 冲突: {c}</div>
                ))}
                {collectionReport.cross_part_duplicates.slice(0, 10).map((d, i) => (
                  <div key={i} className="text-amber-300">
                    跨包重复: 字符「{d.character}」({d.unicode}) 在多包中出现 ({d.actual_part})
                  </div>
                ))}
                {collectionReport.wrong_part_assignments.slice(0, 10).map((w, i) => (
                  <div key={i} className="text-amber-300">
                    分配错包: 字符「{w.character}」({w.unicode}) 应在 Part {w.expected_part}，但被分配至 Part {w.actual_part}
                  </div>
                ))}
                {collectionReport.missing_characters.slice(0, 10).map((m, i) => (
                  <div key={i} className="text-rose-400">
                    缺失字符: 字符「{m.character}」({m.unicode}) 应在 Part {m.expected_part}，尚未登记
                  </div>
                ))}
                {(collectionReport.missing_characters.length > 10 || collectionReport.wrong_part_assignments.length > 10) && (
                  <div className="text-zinc-500 italic">...更多未列出细节请在导出报告中查看完整 JSON</div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
