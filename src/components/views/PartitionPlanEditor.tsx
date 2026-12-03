import React, { useState, useEffect } from 'react';
import { 
  Sliders, 
  RefreshCw, 
  Sparkles, 
  Plus, 
  Trash2, 
  Check, 
  AlertCircle, 
  CheckCircle2, 
  FileText, 
  Layers, 
  Hash,
  HelpCircle
} from 'lucide-react';
import { 
  getActivePartitionPlan, 
  savePartitionPlan, 
  updatePlanParameters, 
  buildPartitionParts,
  formatNamingPattern, 
  DEFAULT_NAMING_RULE, 
  PartitionPlanConfig, 
  PartPlanItem, 
  PartitionNamingRule 
} from '../../charset/partitionPlanManager';

interface PartitionPlanEditorProps {
  onPlanChanged?: (plan: PartitionPlanConfig) => void;
}

export function PartitionPlanEditor({ onPlanChanged }: PartitionPlanEditorProps) {
  const [plan, setPlan] = useState<PartitionPlanConfig>(() => getActivePartitionPlan());
  const [totalChars, setTotalChars] = useState<number>(plan.total_character_count);
  const [partCount, setPartCount] = useState<number>(plan.part_count);
  const [namingRule, setNamingRule] = useState<PartitionNamingRule>({ ...plan.naming_rule });
  const [parts, setParts] = useState<PartPlanItem[]>([...plan.parts]);
  const [isSaved, setIsSaved] = useState<boolean>(true);
  const [showRuleHelp, setShowRuleHelp] = useState<boolean>(false);

  // Sync when active plan updates from outside
  useEffect(() => {
    const handleUpdate = () => {
      const current = getActivePartitionPlan();
      setPlan(current);
      setTotalChars(current.total_character_count);
      setPartCount(current.part_count);
      setNamingRule({ ...current.naming_rule });
      setParts([...current.parts]);
      setIsSaved(true);
    };

    window.addEventListener('chocobei_partition_plan_updated', handleUpdate);
    return () => window.removeEventListener('chocobei_partition_plan_updated', handleUpdate);
  }, []);

  // Calculate sum of character counts across all parts
  const currentTotalAllocated = parts.reduce((sum, p) => sum + (Number(p.expected_character_count) || 0), 0);
  const diffChars = totalChars - currentTotalAllocated;
  const isBalanced = diffChars === 0;

  // Handle total characters change
  const handleTotalCharsChange = (val: number) => {
    const safe = Math.max(1, isNaN(val) ? 1 : val);
    setTotalChars(safe);
    setIsSaved(false);
  };

  // Handle part count change
  const handlePartCountChange = (val: number) => {
    const newCount = Math.max(1, Math.min(100, isNaN(val) ? 1 : val));
    setPartCount(newCount);
    setIsSaved(false);

    // Rebuild parts with the new count, preserving existing counts where possible
    const existingCounts = parts.map(p => p.expected_character_count);
    const existingIdentities = parts.map(p => ({ part_id: p.part_id, part_name: p.part_name }));
    
    // Auto-distribute
    const updatedParts = buildPartitionParts(
      totalChars,
      newCount,
      namingRule,
      undefined, // auto-distribute cleanly for new count
      existingIdentities.slice(0, newCount)
    );
    setParts(updatedParts);
  };

  // Handle auto-distribute evenly
  const handleDistributeEvenly = () => {
    const updatedParts = buildPartitionParts(
      totalChars,
      partCount,
      namingRule,
      undefined,
      parts.map(p => ({ part_id: p.part_id, part_name: p.part_name }))
    );
    setParts(updatedParts);
    setIsSaved(false);
  };

  // Handle balance last part
  const handleBalanceLastPart = () => {
    if (parts.length === 0) return;
    const otherSum = parts.slice(0, -1).reduce((s, p) => s + (Number(p.expected_character_count) || 0), 0);
    const needed = Math.max(0, totalChars - otherSum);

    const updated = parts.map((p, idx) => {
      if (idx === parts.length - 1) {
        return {
          ...p,
          expected_character_count: needed
        };
      }
      return p;
    });

    const refreshed = buildPartitionParts(
      totalChars,
      partCount,
      namingRule,
      updated.map(p => p.expected_character_count),
      updated.map(p => ({ part_id: p.part_id, part_name: p.part_name }))
    );
    setParts(refreshed);
    setIsSaved(false);
  };

  // Apply naming rule to all parts
  const handleApplyNamingRule = () => {
    const updated = parts.map((p, i) => {
      const generatedId = formatNamingPattern(namingRule.part_id_pattern, {
        index: p.part_index,
        part_index: p.part_index,
        parts: partCount,
        part_count: partCount,
        count: p.expected_character_count,
        total: totalChars
      });
      return {
        ...p,
        part_id: generatedId
      };
    });
    setParts(updated);
    setIsSaved(false);
  };

  // Update specific part property
  const handleUpdatePart = (index: number, field: 'part_id' | 'part_name' | 'expected_character_count', value: any) => {
    const updated = parts.map((p, idx) => {
      if (idx === index) {
        if (field === 'expected_character_count') {
          const num = Math.max(0, parseInt(value, 10) || 0);
          return { ...p, expected_character_count: num };
        }
        return { ...p, [field]: value };
      }
      return p;
    });
    setParts(updated);
    setIsSaved(false);
  };

  // Add one part
  const handleAddPart = () => {
    const newPartCount = partCount + 1;
    setPartCount(newPartCount);
    const newIndex = newPartCount;
    const newPartId = formatNamingPattern(namingRule.part_id_pattern, {
      index: newIndex,
      part_index: newIndex,
      parts: newPartCount,
      part_count: newPartCount
    });

    const newPart: PartPlanItem = {
      part_index: newIndex,
      part_id: newPartId,
      part_name: `第 ${newIndex} 卷`,
      expected_character_count: 0,
      ordered_characters: [],
      unicode_list: [],
      part_charset_hash: ''
    };

    setParts([...parts, newPart]);
    setIsSaved(false);
  };

  // Remove last part
  const handleRemoveLastPart = () => {
    if (partCount <= 1) return;
    const newPartCount = partCount - 1;
    setPartCount(newPartCount);
    setParts(parts.slice(0, -1));
    setIsSaved(false);
  };

  // Reset to default 3500/7
  const handleResetToDefault = () => {
    if (window.confirm('确认重置为系统预设方案（3500字 / 7包 / 500字均分）吗？')) {
      const defaultRule = { ...DEFAULT_NAMING_RULE };
      setNamingRule(defaultRule);
      setTotalChars(3500);
      setPartCount(7);
      const defaultParts = buildPartitionParts(3500, 7, defaultRule);
      setParts(defaultParts);
      setIsSaved(false);
    }
  };

  // Save changes
  const handleSavePlan = () => {
    const finalParts = buildPartitionParts(
      totalChars,
      partCount,
      namingRule,
      parts.map(p => p.expected_character_count),
      parts.map(p => ({ part_id: p.part_id, part_name: p.part_name }))
    );

    const updatedPlan: PartitionPlanConfig = {
      plan_id: `CUSTOM_PARTITION_PLAN_${totalChars}_${partCount}`,
      total_character_count: totalChars,
      part_count: partCount,
      naming_rule: { ...namingRule },
      parts: finalParts,
      target_charset_id: `TARGET_CHARSET_${totalChars}`,
      target_charset_hash: '', // will be re-calculated by savePartitionPlan
      last_updated: new Date().toISOString()
    };

    savePartitionPlan(updatedPlan);
    setPlan(updatedPlan);
    setParts(finalParts);
    setIsSaved(true);
    if (onPlanChanged) {
      onPlanChanged(updatedPlan);
    }
  };

  return (
    <div className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden mb-6 shadow-xl">
      {/* Header */}
      <div className="px-6 py-4 border-b border-zinc-800 bg-zinc-950/50 flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-bold tracking-widest uppercase text-zinc-300">
            自定义分包身份、字数分配与统一命名规则
          </h3>
        </div>

        <div className="flex items-center gap-2">
          {!isSaved && (
            <span className="text-[11px] text-amber-400 flex items-center gap-1 font-mono">
              <AlertCircle className="w-3.5 h-3.5" />
              未保存更改
            </span>
          )}
          <button
            onClick={handleSavePlan}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm ${
              !isSaved
                ? 'bg-amber-500 hover:bg-amber-400 text-black font-bold shadow-[0_0_15px_rgba(245,158,11,0.3)] animate-pulse'
                : 'bg-emerald-600/80 hover:bg-emerald-600 text-white'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>保存并应用分包方案</span>
          </button>
        </div>
      </div>

      <div className="p-6 space-y-6">
        {/* Section 1: Global metrics & Character distribution */}
        <div>
          <div className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-3 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Hash className="w-3.5 h-3.5 text-sky-400" />
              1. 全局分包指标 (一共多少字 · 多少包)
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={handleDistributeEvenly}
                className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded text-[11px] transition-colors flex items-center gap-1 border border-zinc-700"
                title="根据总字数平均分配到每个分包"
              >
                <Sparkles className="w-3 h-3 text-amber-400" />
                <span>按总字数自动均分</span>
              </button>
              <button
                onClick={handleBalanceLastPart}
                className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded text-[11px] transition-colors flex items-center gap-1 border border-zinc-700"
                title="自动将剩余差额补齐到最后一包"
              >
                <RefreshCw className="w-3 h-3 text-sky-400" />
                <span>自动配平末包差额</span>
              </button>
              <button
                onClick={handleResetToDefault}
                className="px-2 py-1 text-zinc-500 hover:text-zinc-300 text-[11px] transition-colors"
                title="恢复默认 3500字 / 7包"
              >
                恢复默认
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Total characters input */}
            <div className="p-3.5 bg-zinc-950/60 border border-zinc-800 rounded-xl">
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                一共多少字 (大字库总字符数)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={totalChars}
                  onChange={e => handleTotalCharsChange(parseInt(e.target.value, 10))}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-sm font-bold font-mono text-emerald-400 outline-none focus:border-sky-500"
                />
                <span className="text-xs text-zinc-500 font-mono shrink-0">字</span>
              </div>
              <p className="text-[10px] text-zinc-500 mt-1">
                任意设定，例如 3500、2000、1000、500 等
              </p>
            </div>

            {/* Total parts count input */}
            <div className="p-3.5 bg-zinc-950/60 border border-zinc-800 rounded-xl">
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">
                多少包 (总分包卷数)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  value={partCount}
                  onChange={e => handlePartCountChange(parseInt(e.target.value, 10))}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-sm font-bold font-mono text-sky-400 outline-none focus:border-sky-500"
                />
                <span className="text-xs text-zinc-500 font-mono shrink-0">包 / 卷</span>
              </div>
              <p className="text-[10px] text-zinc-500 mt-1">
                不再限定为 7 包，支持自由增减
              </p>
            </div>

            {/* Live balance check banner */}
            <div className={`p-3.5 rounded-xl border flex flex-col justify-between ${
              isBalanced
                ? 'bg-emerald-950/20 border-emerald-800/50 text-emerald-300'
                : 'bg-amber-950/20 border-amber-800/50 text-amber-300'
            }`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium opacity-80">各包字数配平状态:</span>
                {isBalanced ? (
                  <span className="px-2 py-0.5 bg-emerald-500/20 border border-emerald-500/40 rounded-full text-[10px] font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    已完全配平
                  </span>
                ) : (
                  <span className="px-2 py-0.5 bg-amber-500/20 border border-amber-500/40 rounded-full text-[10px] font-bold flex items-center gap-1">
                    <AlertCircle className="w-3 h-3 text-amber-400" />
                    存在差额
                  </span>
                )}
              </div>

              <div className="mt-2 flex items-baseline justify-between font-mono text-xs">
                <div>已分配: <span className="font-bold text-zinc-200">{currentTotalAllocated}</span> 字</div>
                <div>目标: <span className="font-bold text-zinc-200">{totalChars}</span> 字</div>
              </div>

              {!isBalanced && (
                <div className="text-[10px] font-mono mt-1 text-amber-400">
                  {diffChars > 0 ? `尚缺 ${diffChars} 字未分配` : `超出目标 ${Math.abs(diffChars)} 字`}，请调整或点击快捷配平。
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Section 2: Unified Naming Rules */}
        <div>
          <div className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-3 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-sky-400" />
              2. 统一命名规则 (命名模板与一键批量应用)
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowRuleHelp(!showRuleHelp)}
                className="text-[11px] text-zinc-500 hover:text-sky-400 flex items-center gap-1"
              >
                <HelpCircle className="w-3 h-3" />
                <span>{showRuleHelp ? '隐藏变量说明' : '查看可用变量'}</span>
              </button>
              <button
                onClick={handleApplyNamingRule}
                className="px-2.5 py-1 bg-sky-600/80 hover:bg-sky-600 text-white rounded text-[11px] font-medium transition-colors flex items-center gap-1"
                title="依据当前命名前缀批量更新所有分包的 Part ID"
              >
                <Sparkles className="w-3 h-3" />
                <span>一键应用规则到所有分包</span>
              </button>
            </div>
          </div>

          {showRuleHelp && (
            <div className="p-3 bg-zinc-950/80 border border-zinc-800 rounded-xl mb-3 text-[11px] text-zinc-400 space-y-1 font-mono">
              <div className="text-zinc-300 font-bold mb-1">命名模板可用占位符：</div>
              <div><span className="text-sky-400">{'{index}'}</span>: 卷标序号 (1, 2, 3...)</div>
              <div><span className="text-sky-400">{'{index:2}'}</span> / <span className="text-sky-400">{'{index:3}'}</span>: 序号补零 (01, 001...)</div>
              <div><span className="text-sky-400">{'{part_id}'}</span>: 该分包身份 ID (如 part_001)</div>
              <div><span className="text-sky-400">{'{font_id}'}</span>: 字体工程标识符 (如 chocobei_shanhaijigu)</div>
              <div><span className="text-sky-400">{'{version}'}</span>: 字体版本号 (如 4.3)</div>
              <div><span className="text-sky-400">{'{count}'}</span>: 该分包实际字符数 (如 500)</div>
              <div><span className="text-sky-400">{'{total}'}</span>: 字体总字符数 (如 3500)</div>
              <div><span className="text-sky-400">{'{parts}'}</span>: 总分包数 (如 7)</div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">分包身份 ID 命名模板 (Part ID Rule)</label>
              <input
                type="text"
                value={namingRule.part_id_pattern}
                onChange={e => {
                  setNamingRule({ ...namingRule, part_id_pattern: e.target.value });
                  setIsSaved(false);
                }}
                placeholder="如 part_{index:3}"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-200 outline-none focus:border-sky-500"
              />
              <span className="text-[10px] text-zinc-500 block mt-1 truncate">
                预览示例: {formatNamingPattern(namingRule.part_id_pattern, { index: 1, parts: partCount })}
              </span>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">分包 ZIP 命名模板 (Part Filename Rule)</label>
              <input
                type="text"
                value={namingRule.part_zip_pattern}
                onChange={e => {
                  setNamingRule({ ...namingRule, part_zip_pattern: e.target.value });
                  setIsSaved(false);
                }}
                placeholder="如 {font_id}_v{version}_{part_id}_{count}chars.zip"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-200 outline-none focus:border-sky-500"
              />
              <span className="text-[10px] text-zinc-500 block mt-1 truncate">
                预览: {formatNamingPattern(namingRule.part_zip_pattern, { font_id: 'chocobei_font', version: '4.3', part_id: 'part_001', count: 500 })}
              </span>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">全集汇总包命名模板 (Collection Filename)</label>
              <input
                type="text"
                value={namingRule.collection_zip_pattern}
                onChange={e => {
                  setNamingRule({ ...namingRule, collection_zip_pattern: e.target.value });
                  setIsSaved(false);
                }}
                placeholder="如 {font_id}_v{version}_collection_{parts}parts_{total}chars.zip"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-200 outline-none focus:border-sky-500"
              />
              <span className="text-[10px] text-zinc-500 block mt-1 truncate">
                预览: {formatNamingPattern(namingRule.collection_zip_pattern, { font_id: 'chocobei_font', version: '4.3', parts: partCount, total: totalChars })}
              </span>
            </div>
          </div>
        </div>

        {/* Section 3: Subpackages Detail Table (User can edit each subpackage's identity & character count) */}
        <div>
          <div className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-3 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-sky-400" />
              3. 各分包身份与每包字数明细表 (支持逐包自由修改字数与身份)
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={handleAddPart}
                className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded text-[11px] transition-colors flex items-center gap-1 border border-zinc-700"
              >
                <Plus className="w-3 h-3 text-emerald-400" />
                <span>增加一包</span>
              </button>
              {partCount > 1 && (
                <button
                  onClick={handleRemoveLastPart}
                  className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-rose-400 rounded text-[11px] transition-colors flex items-center gap-1 border border-zinc-700"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>删除末包</span>
                </button>
              )}
            </div>
          </div>

          <div className="border border-zinc-800 rounded-xl overflow-hidden">
            <div className="max-h-72 overflow-y-auto custom-scrollbar">
              <table className="w-full text-left font-mono text-xs">
                <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800 sticky top-0 z-10 text-[11px]">
                  <tr>
                    <th className="p-2.5 w-14 text-center">卷标</th>
                    <th className="p-2.5 w-48">分包身份 ID (Part ID)</th>
                    <th className="p-2.5">分包说明 / 别名 (Part Name)</th>
                    <th className="p-2.5 w-36">本包字数 (不固定)</th>
                    <th className="p-2.5 w-32 text-right">字符区间 / 占比</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                  {parts.map((p, idx) => {
                    const ratio = totalChars > 0 ? Math.round(((p.expected_character_count || 0) / totalChars) * 100) : 0;
                    return (
                      <tr key={p.part_index} className="hover:bg-zinc-800/30 transition-colors">
                        <td className="p-2.5 text-center text-zinc-500 font-bold">
                          #{p.part_index}
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={p.part_id}
                            onChange={e => handleUpdatePart(idx, 'part_id', e.target.value)}
                            placeholder={`part_${String(p.part_index).padStart(3, '0')}`}
                            className="w-full bg-zinc-950/80 border border-zinc-700/80 rounded px-2 py-1 text-sky-400 font-bold text-xs outline-none focus:border-sky-500"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={p.part_name || ''}
                            onChange={e => handleUpdatePart(idx, 'part_name', e.target.value)}
                            placeholder={`第 ${p.part_index} 分包`}
                            className="w-full bg-zinc-950/80 border border-zinc-700/80 rounded px-2 py-1 text-zinc-300 text-xs outline-none focus:border-sky-500 font-sans"
                          />
                        </td>
                        <td className="p-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={p.expected_character_count}
                              onChange={e => handleUpdatePart(idx, 'expected_character_count', e.target.value)}
                              className="w-full bg-zinc-950/80 border border-zinc-700/80 rounded px-2 py-1 text-emerald-400 font-bold text-xs outline-none focus:border-sky-500 font-mono"
                            />
                            <span className="text-zinc-500 text-[10px] shrink-0">字</span>
                          </div>
                        </td>
                        <td className="p-2.5 text-right text-[11px] text-zinc-400 font-mono">
                          {ratio}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Table Summary Footer */}
            <div className="p-3 bg-zinc-950/80 border-t border-zinc-800 flex flex-wrap justify-between items-center text-xs font-mono text-zinc-400">
              <div className="flex items-center gap-4">
                <span>分包数量: <b className="text-zinc-200">{parts.length}</b> 包</span>
                <span>各包字数总计: <b className={isBalanced ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>{currentTotalAllocated}</b> / {totalChars} 字</span>
              </div>
              <div className="text-[11px]">
                {isBalanced ? (
                  <span className="text-emerald-400">✓ 所有分包字数已严格吻合大字库总字数</span>
                ) : (
                  <span className="text-amber-400">⚠ 分配字数总和与目标总字数不一致</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
