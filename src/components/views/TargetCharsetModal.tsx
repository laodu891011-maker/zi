import React, { useState } from 'react';
import { X, CheckCircle2, AlertTriangle, Hash, BookOpen } from 'lucide-react';
import { computeCharsetHash } from '../../charset/hashUtils';

interface TargetCharsetModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetCharsetData: {
    charset_id: string;
    charset_version?: string;
    character_count?: number;
    total_count?: number;
    charset_hash: string;
    description?: string;
    ordered_characters?: string[];
    characters?: string[];
    unicode_codepoints?: string[];
  };
  partitionPlanData: {
    plan_id?: string;
    part_count: number;
    total_character_count?: number;
    target_charset_hash?: string;
    parts: Array<{
      part_index: number;
      part_id: string;
      expected_character_count: number;
      part_charset_hash: string;
    }>;
  };
}

export function TargetCharsetModal({
  isOpen,
  onClose,
  targetCharsetData,
  partitionPlanData
}: TargetCharsetModalProps) {
  const [activeTab, setActiveTab] = useState<'view' | 'verify'>('view');
  const [inputChars, setInputChars] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    status: 'idle' | 'success' | 'error';
    message: string;
    count: number;
    computedHash?: string;
  }>({ status: 'idle', message: '', count: 0 });

  if (!isOpen) return null;

  const totalCharsCount = partitionPlanData.total_character_count || targetCharsetData.character_count || targetCharsetData.total_count || 3500;
  const sampleChars = targetCharsetData.ordered_characters || targetCharsetData.characters || [];

  const handleVerifyInput = async () => {
    // Array.from prevents breaking Unicode code points / surrogate pairs
    const parsed = Array.from(inputChars.replace(/[\s\r\n\t]/g, ''));
    if (parsed.length === 0) {
      setVerifyResult({
        status: 'error',
        message: '请输入有效的中文字符文本',
        count: 0
      });
      return;
    }

    const uniqueSet = new Set(parsed);
    if (uniqueSet.size !== totalCharsCount) {
      setVerifyResult({
        status: 'error',
        message: `字符数量不符：已解析 ${parsed.length} 个字，其中无重复字 ${uniqueSet.size} 个，必须精确等于 ${totalCharsCount} 个独立汉字！`,
        count: uniqueSet.size
      });
      return;
    }

    const unicodes = Array.from(uniqueSet).map(c => `U+${(c as string).charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
    const hash = await computeCharsetHash(unicodes);
    const expectedHash = partitionPlanData.target_charset_hash || targetCharsetData.charset_hash;
    const matchesOfficial = hash === expectedHash;

    setVerifyResult({
      status: matchesOfficial ? 'success' : 'error',
      message: matchesOfficial 
        ? `${totalCharsCount} 字集合严格核验通过！与目标全集哈希完全吻合。`
        : `字符数量满足 ${totalCharsCount} 字，但哈希不同 (计算结果: ${hash.slice(0, 16)}...，期望: ${expectedHash ? expectedHash.slice(0, 16) + '...' : '未设定'})。`,
      count: totalCharsCount,
      computedHash: hash
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 bg-zinc-950/50 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-sky-400" />
            <div>
              <h3 className="font-bold text-zinc-100 text-sm">{totalCharsCount} 字目标全集字表 (Target Charset)</h3>
              <p className="text-[11px] text-zinc-500 font-mono">ID: {targetCharsetData.charset_id} · 共 {partitionPlanData.part_count} 卷</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-zinc-800 bg-zinc-950/30 px-6 pt-2">
          <button
            onClick={() => setActiveTab('view')}
            className={`px-4 py-2 text-xs font-bold transition-all border-b-2 ${
              activeTab === 'view' 
                ? 'border-sky-500 text-sky-400' 
                : 'border-transparent text-zinc-500 hover:text-zinc-300'
            }`}
          >
            字表资产信息与分包计划
          </button>
          <button
            onClick={() => setActiveTab('verify')}
            className={`px-4 py-2 text-xs font-bold transition-all border-b-2 ${
              activeTab === 'verify' 
                ? 'border-sky-500 text-sky-400' 
                : 'border-transparent text-zinc-500 hover:text-zinc-300'
            }`}
          >
            输入/比对 {totalCharsCount} 字文本
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto custom-scrollbar flex-1 space-y-4 text-xs">
          {activeTab === 'view' ? (
            <>
              {/* Summary Card */}
              <div className="p-4 bg-zinc-950/60 border border-zinc-800 rounded-xl space-y-2">
                <div className="flex justify-between">
                  <span className="text-zinc-500">权威字表 ID:</span>
                  <span className="font-mono font-bold text-zinc-200">{targetCharsetData.charset_id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">总字数:</span>
                  <span className="font-mono text-emerald-400 font-bold">{totalCharsCount} 字 ({partitionPlanData.part_count} 卷)</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-zinc-500">全集 SHA-256 Hash:</span>
                  <span className="font-mono text-[10px] text-sky-400 truncate max-w-[320px]" title={partitionPlanData.target_charset_hash || targetCharsetData.charset_hash}>
                    {partitionPlanData.target_charset_hash || targetCharsetData.charset_hash}
                  </span>
                </div>
                {targetCharsetData.description && (
                  <div className="pt-2 border-t border-zinc-800/80 text-[11px] text-zinc-400">
                    {targetCharsetData.description}
                  </div>
                )}
              </div>

              {/* Part Plan Table */}
              <div>
                <h4 className="font-bold text-zinc-300 uppercase tracking-wider mb-2">
                  {partitionPlanData.part_count} 卷分包分配计划 (总计 {totalCharsCount} 字)
                </h4>
                <div className="border border-zinc-800 rounded-xl overflow-hidden">
                  <table className="w-full text-left font-mono text-[11px]">
                    <thead className="bg-zinc-950 text-zinc-400 border-b border-zinc-800">
                      <tr>
                        <th className="p-2.5">卷号</th>
                        <th className="p-2.5">分包 ID</th>
                        <th className="p-2.5">分包名称</th>
                        <th className="p-2.5">预期字数</th>
                        <th className="p-2.5">Part Charset Hash</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                      {partitionPlanData.parts.map(p => (
                        <tr key={p.part_index} className="hover:bg-zinc-800/30">
                          <td className="p-2.5 text-zinc-500">#{p.part_index}</td>
                          <td className="p-2.5 font-bold text-sky-400">{p.part_id}</td>
                          <td className="p-2.5 text-zinc-400">{(p as any).part_name || '-'}</td>
                          <td className="p-2.5 text-emerald-400">{p.expected_character_count} 字</td>
                          <td className="p-2.5 text-[10px] text-zinc-400 truncate max-w-[160px]" title={p.part_charset_hash}>
                            {p.part_charset_hash ? p.part_charset_hash.slice(0, 16) + '...' : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Character Samples */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <h4 className="font-bold text-zinc-300">字表前 80 字预览</h4>
                  <span className="text-zinc-500 text-[10px]">规范固定排序</span>
                </div>
                <div className="p-3 bg-zinc-950/60 border border-zinc-800 rounded-xl text-zinc-300 font-sans tracking-widest leading-loose max-h-32 overflow-y-auto custom-scrollbar">
                  {sampleChars.slice(0, 80).join(' ')} ...
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-zinc-300 font-bold mb-1">
                  粘贴或输入 {totalCharsCount} 字文本检验
                </label>
                <p className="text-zinc-500 text-[11px] mb-2">
                  支持直接粘贴大段连续文本或空格换行分隔的中文字。将基于完整 Unicode Code Point 拆解并去重比对。
                </p>
                <textarea
                  rows={6}
                  value={inputChars}
                  onChange={e => setInputChars(e.target.value)}
                  placeholder={`在此粘贴 ${totalCharsCount} 字中文字符...`}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-zinc-200 outline-none focus:border-sky-500 font-mono resize-none custom-scrollbar"
                />
              </div>

              <div className="flex justify-end">
                <button
                  onClick={handleVerifyInput}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-lg transition-colors flex items-center gap-1.5"
                >
                  <Hash className="w-3.5 h-3.5" />
                  <span>执行 {totalCharsCount} 字严格校验与 Hash 计算</span>
                </button>
              </div>

              {verifyResult.status !== 'idle' && (
                <div className={`p-4 rounded-xl border flex items-start gap-3 ${
                  verifyResult.status === 'success'
                    ? 'bg-emerald-950/30 border-emerald-800 text-emerald-300'
                    : 'bg-rose-950/30 border-rose-800 text-rose-300'
                }`}>
                  {verifyResult.status === 'success' ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <div className="font-bold">{verifyResult.status === 'success' ? '核验通过' : '核验未通过'}</div>
                    <div className="text-[11px] opacity-90">{verifyResult.message}</div>
                    {verifyResult.computedHash && (
                      <div className="font-mono text-[10px] text-zinc-400 pt-1">
                        计算哈希: {verifyResult.computedHash}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-zinc-800 bg-zinc-950/80 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs font-medium transition-colors"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
