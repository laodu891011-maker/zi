import React, { useState, useEffect, useMemo, useRef } from 'react';
import { UploadCloud, CheckCircle2, AlertCircle, Clock, FileWarning, FileCheck2, Trash2, Search, Layers, Component, Sparkles } from 'lucide-react';
import cnchar from 'cnchar';
import 'cnchar-radical';
import { TraceWorkbench } from './TraceWorkbench';
import { GeneCard, GeneStatus, GeneCategory, SavedStroke } from '../../../types';
import { Radical } from '../../../hooks/useRadicalLibrary';
import { ensureGlyphIdentity, commitGeneChanges } from '../../../glyphIdentity';
import { syncStrokeToCharacters, syncRadicalToCharacters, ensureLibraryCardsSynced } from '../../../utils/strokeRadicalSync';
import * as opentype from 'opentype.js';
import { get, set, del } from 'idb-keyval';

const STORAGE_KEY = 'chocobei_custom_strokes_v2';
const FONT_META_KEY = 'chocobei_font_meta';

const getInitialGeneCards = (): GeneCard[] => {
   return [];
};

const CardPreview = React.memo(({ card, fontFile, fontStatusReady }: { card: GeneCard, fontFile: opentype.Font | null, fontStatusReady: boolean }) => {
    const ghostLayer = useMemo(() => {
        if (!fontFile) return null;
        try {
            const glyph = fontFile.charToGlyph(card.displayText);
            if (!glyph) return null;
            const fontSize = 400;
            const path = glyph.getPath(0, 0, fontSize);
            const bbox = path.getBoundingBox();
            const width = bbox.x2 - bbox.x1;
            const height = bbox.y2 - bbox.y1;
            if (width === 0 || height === 0) return null;
            const TARGET_SIZE = 480; 
            const scale = TARGET_SIZE / Math.max(width, height);
            const cx = (bbox.x1 + bbox.x2) / 2;
            const cy = (bbox.y1 + bbox.y2) / 2;
            const dx = 300 - cx * scale;
            const dy = 300 - cy * scale;
            const d = path.toPathData(2);
            return { d, scale, dx, dy };
        } catch (e) { return null; }
    }, [card.displayText, fontFile]);

    return (
        <div className="relative flex justify-center h-24 items-center overflow-hidden">
            <svg viewBox="0 0 600 600" className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-[140%] pointer-events-none z-0" preserveAspectRatio="xMidYMid meet">
                {ghostLayer ? (
                    card.category !== '笔画' && card.category !== '偏旁/部件' && (
                        <g transform={`translate(${ghostLayer.dx}, ${ghostLayer.dy}) scale(${ghostLayer.scale})`}>
                            <path d={ghostLayer.d} fill="currentColor" className={card.status === 'pending' ? 'text-zinc-600' : 'text-zinc-300'} opacity="0.3" />
                        </g>
                    )
                ) : (
                    card.category !== '笔画' && card.category !== '偏旁/部件' && (
                        <text 
                            x="300" 
                            y="300" 
                            fontSize={card.displayText.length > 3 ? "110" : card.displayText.length > 1 ? "180" : "360"} 
                            fontFamily={fontStatusReady && fontFile ? '"CustomUploadedFont", serif' : 'serif'} 
                            fill="currentColor" 
                            className={card.status === 'pending' ? 'text-zinc-600' : 'text-zinc-300'} 
                            opacity="0.3" 
                            textAnchor="middle" 
                            dominantBaseline="central"
                        >
                            {card.displayText}
                        </text>
                    )
                )}
            </svg>
            
            {card.paths && card.paths.length > 0 && (
                <svg viewBox="0 0 600 600" className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-[140%] pointer-events-none z-10" preserveAspectRatio="xMidYMid meet">
                    {card.paths.map((path) => {
                        const segments = path.closed ? path.nodes.length : path.nodes.length - 1;
                        if (segments < 1) return null;
                        const layers = [];
                        for(let i=0; i<segments; i++){
                            const n1 = path.nodes[i];
                            const n2 = path.nodes[(i + 1) % path.nodes.length];
                            const d = `M ${n1.p.x},${n1.p.y} C ${n1.cp2?.x||n1.p.x},${n1.cp2?.y||n1.p.y} ${n2.cp1?.x||n2.p.x},${n2.cp1?.y||n2.p.y} ${n2.p.x},${n2.p.y}`;
                            const strokeColor = card.category === '笔画' ? '#38bdf8' : card.category === '偏旁/部件' ? '#c084fc' : '#38bdf8';
                            layers.push(<path key={`c_${path.id}_${i}`} d={d} fill="none" stroke={strokeColor} strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />);
                        }
                        return <g key={path.id}>{layers}</g>;
                    })}
                </svg>
            )}
        </div>
    );
});

export function GeneCardsPanel() {
  const [cards, setCards] = useState<GeneCard[]>([]);
  const [activeGeneId, setActiveGeneId] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'CHAR' | 'RADICAL' | 'STROKE'>('ALL');
  const [syncToast, setSyncToast] = useState<string | null>(null);
  
  const [fontFile, setFontFile] = useState<opentype.Font | null>(null);
  const [fontMeta, setFontMeta] = useState<{name: string, size: number, licenseApproved: boolean} | null>(null);
  const [fontError, setFontError] = useState<string | null>(null);
  const [licenseApproved, setLicenseApproved] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
     const loaded = localStorage.getItem(STORAGE_KEY);
     if (loaded) {
         try {
             let parsed = JSON.parse(loaded) as GeneCard[];
             parsed = parsed.map(c => {
                let bp = c.brushParams;
                // Migrate old default values to new default values
                if (!bp || (bp.startWidthRatio === 1 && bp.endWidthRatio === 0.8) || (bp.startWidthRatio === 1 && bp.endWidthRatio === 0.80) || (bp.startWidthRatio === 0.5 && bp.endWidthRatio === 0.3) || (bp.startWidthRatio === 0.5 && bp.endWidthRatio === 0.4)) {
                    bp = { startWidthRatio: 0.4, endWidthRatio: 0.6, transition: bp?.transition || 'SMOOTH' };
                }
                const cardWithBp = { ...c, brushParams: bp };
                return ensureGlyphIdentity(cardWithBp);
             });

             // Sync all strokes & radicals from library as cards
             const synced = ensureLibraryCardsSynced(parsed);
             setCards(synced);
             localStorage.setItem(STORAGE_KEY, JSON.stringify(synced));
         } catch(e) {
             console.error("Failed to parse genes", e);
         }
     } else {
         const initial = getInitialGeneCards();
         const synced = ensureLibraryCardsSynced(initial);
         setCards(synced);
         localStorage.setItem(STORAGE_KEY, JSON.stringify(synced));
     }
     
     const meta = localStorage.getItem(FONT_META_KEY);
     if (meta) {
         setFontMeta(JSON.parse(meta));
     }
     
     const loadFontFromDB = async () => {
        try {
            const buffer = await get<ArrayBuffer | Uint8Array>('uploaded_font_buffer');
            if (buffer) {
                const arrayBuffer = buffer instanceof Uint8Array ? buffer.buffer : buffer;
                const arrayBufferClone1 = arrayBuffer.slice(0);
                const arrayBufferClone2 = arrayBuffer.slice(0);
                
                const fontFace = new FontFace('CustomUploadedFont', arrayBufferClone1);
                await fontFace.load();
                document.fonts.add(fontFace);
                
                const font = opentype.parse(arrayBufferClone2);
                setFontFile(font);
            }
        } catch (e) {
            console.error("Failed to restore font from indexedDB", e);
            del('uploaded_font_buffer').catch(() => {});
            localStorage.removeItem(FONT_META_KEY);
            setFontMeta(null);
            setFontFile(null);
            setFontError("恢复缓存的字体失败，请重新上传。");
        }
     };
     loadFontFromDB();
  }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      
      try {
          setFontError(null);
          const buffer = await file.arrayBuffer();
          
          try {
             // Inject custom FontFace for preview using a clone
             const fontFace = new FontFace('CustomUploadedFont', buffer.slice(0));
             await fontFace.load();
             document.fonts.add(fontFace);
          } catch(e) {
             console.warn("Failed to inject CSS FontFace, previews might fallback", e);
          }
          
          // Parse using another clone to prevent consumption
          const font = opentype.parse(buffer.slice(0));
          setFontFile(font);
          
          // Save the original ArrayBuffer to indexedDB
          set('uploaded_font_buffer', buffer).catch(err => console.error("Failed to save font to DB", err));
          
          const meta = {
              name: font.names?.fullName?.en || file.name,
              size: file.size,
              licenseApproved
          };
          setFontMeta(meta);
          localStorage.setItem(FONT_META_KEY, JSON.stringify(meta));
      } catch (err) {
          console.error("Font parsing failed:", err);
          setFontError("字体文件解析失败：文件可能损坏、被加密，或不支持该格式。");
          setFontFile(null);
          setFontMeta(null);
          localStorage.removeItem(FONT_META_KEY);
          del('uploaded_font_buffer').catch(() => {});
      }
      
      // Reset input so the same file could be uploaded again if needed
      if (fileInputRef.current) {
          fileInputRef.current.value = '';
      }
  };

  const handleFontBoxClick = () => {
      fileInputRef.current?.click();
  };

  const saveGene = (updatedGene: GeneCard, action: 'close' | 'next' | 'prev' | 'save' | 'smart_next' = 'close') => {
     let currentCards = cards;
     let syncMessage: string | null = null;

     // If this is a stroke card:
     if (updatedGene.category === '笔画' || updatedGene.sourceStrokeId) {
        const strokeId = updatedGene.sourceStrokeId || updatedGene.id.replace('stk_card_', '');
        const masterPath = updatedGene.paths[0] || { id: `path_${Date.now()}`, nodes: [], closed: false, brushParams: updatedGene.brushParams };
        
        // Update stroke library in localStorage
        try {
          const raw = localStorage.getItem('trace_stroke_library');
          const strokes: SavedStroke[] = raw ? JSON.parse(raw) : [];
          const idx = strokes.findIndex(s => s.id === strokeId || s.character === updatedGene.displayText);
          const updatedStrokeObj: SavedStroke = {
             id: strokeId,
             character: updatedGene.displayText,
             path: masterPath,
             usedInChars: idx !== -1 ? strokes[idx].usedInChars : [],
             cardId: updatedGene.id
          };
          if (idx !== -1) {
             strokes[idx] = updatedStrokeObj;
          } else {
             strokes.push(updatedStrokeObj);
          }
          localStorage.setItem('trace_stroke_library', JSON.stringify(strokes));
        } catch (e) {
          console.error('Failed updating stroke library', e);
        }

        // Propagate updated parameters to all characters that use this stroke
        const { updatedGenes, updatedCount } = syncStrokeToCharacters(strokeId, updatedGene.displayText, masterPath, currentCards);
        currentCards = updatedGenes;
        if (updatedCount > 0) {
          syncMessage = `已自动更新 ${updatedCount} 个使用笔画「${updatedGene.displayText}」的汉字参数！`;
        }
     }

     // If this is a radical card:
     if (updatedGene.category === '偏旁/部件' || updatedGene.sourceRadicalId) {
        const radicalId = updatedGene.sourceRadicalId || updatedGene.id.replace('rad_card_', '');
        const masterPaths = updatedGene.paths;
        
        // Update radical library in localStorage
        try {
          const raw = localStorage.getItem('siyuan_radical_library');
          const radicals: Radical[] = raw ? JSON.parse(raw) : [];
          const idx = radicals.findIndex(r => r.id === radicalId || r.name === updatedGene.displayText);
          const updatedRadicalObj: Radical = {
             id: radicalId,
             name: updatedGene.displayText,
             paths: masterPaths,
             usedInChars: idx !== -1 ? radicals[idx].usedInChars : [],
             cardId: updatedGene.id
          };
          if (idx !== -1) {
             radicals[idx] = updatedRadicalObj;
          } else {
             radicals.push(updatedRadicalObj);
          }
          localStorage.setItem('siyuan_radical_library', JSON.stringify(radicals));
        } catch (e) {
          console.error('Failed updating radical library', e);
        }

        // Propagate updated parameters to all characters that use this radical
        const { updatedGenes, updatedCount } = syncRadicalToCharacters(radicalId, updatedGene.displayText, masterPaths, currentCards);
        currentCards = updatedGenes;
        if (updatedCount > 0) {
          syncMessage = `已自动更新 ${updatedCount} 个使用偏旁「${updatedGene.displayText}」的汉字参数！`;
        }
     }

     const prevGene = currentCards.find(c => c.id === updatedGene.id);
     const committedGene = commitGeneChanges(prevGene, updatedGene);
     const newCards = currentCards.map(c => c.id === committedGene.id ? committedGene : c);
     setCards(newCards);
     localStorage.setItem(STORAGE_KEY, JSON.stringify(newCards));

     if (syncMessage) {
       setSyncToast(syncMessage);
       setTimeout(() => setSyncToast(null), 3500);
     }
     
     if (action === 'smart_next') {
         const currentIndex = cards.findIndex(c => c.id === updatedGene.id);
         let nextGeneObj: GeneCard | null = null;
         let bestScore = -1;
         
         const currentRadicalArr = cnchar.radical(updatedGene.displayText) as any;
         const currentRadicalStr = currentRadicalArr[0]?.radical || '';
         const currentStroke = (cnchar.stroke(updatedGene.displayText) as number) || 0;
         const currentStruct = currentRadicalArr[0]?.struct || '';
         
         const radicalLibraryRaw = localStorage.getItem('siyuan_radical_library');
         const radicalsObj = radicalLibraryRaw ? JSON.parse(radicalLibraryRaw) : [];
         const linkedRadicals = radicalsObj.filter((r: any) => r.usedInChars?.includes(updatedGene.displayText));

         const strokeLibraryRaw = localStorage.getItem('trace_stroke_library');
         const strokesObj = strokeLibraryRaw ? JSON.parse(strokeLibraryRaw) : [];
         const linkedStrokes = strokesObj.filter((s: any) => s.usedInChars?.includes(updatedGene.displayText));

         for (let i = 0; i < cards.length; i++) {
             if (cards[i].id === updatedGene.id) continue;
             const c = cards[i];
             if (c.status === 'completed') continue;
             
             let score = 0;
             if (linkedRadicals.some((r: any) => r.usedInChars?.includes(c.displayText))) {
                 score += 10000;
             }
             
             const cRadicalArr = cnchar.radical(c.displayText) as any;
             if (cRadicalArr[0]?.radical === currentRadicalStr && currentRadicalStr) {
                 score += 5000;
             }
             
             if (linkedStrokes.some((s: any) => s.usedInChars?.includes(c.displayText))) {
                 score += 1000;
             }
             
             const cStroke = (cnchar.stroke(c.displayText) as number) || 0;
             const strokeDiff = Math.abs(currentStroke - cStroke);
             score += (100 - strokeDiff * 2);
             
             if (cRadicalArr[0]?.struct === currentStruct && currentStruct) {
                 score += 10;
             }
             
             if (score > bestScore) {
                 bestScore = score;
                 nextGeneObj = c;
             }
         }
         
         if (nextGeneObj) {
             setActiveGeneId(nextGeneObj.id);
         } else {
             if (currentIndex !== -1 && currentIndex < cards.length - 1) {
                 setActiveGeneId(cards[currentIndex + 1].id);
             } else {
                 setActiveGeneId(null);
             }
         }
     } else if (action === 'next') {
         const currentIndex = cards.findIndex(c => c.id === updatedGene.id);
         if (currentIndex !== -1 && currentIndex < cards.length - 1) {
             setActiveGeneId(cards[currentIndex + 1].id);
         } else {
             setActiveGeneId(null);
         }
     } else if (action === 'prev') {
         const currentIndex = cards.findIndex(c => c.id === updatedGene.id);
         if (currentIndex !== -1 && currentIndex > 0) {
             setActiveGeneId(cards[currentIndex - 1].id);
         } else {
             setActiveGeneId(null);
         }
     } else if (action === 'save') {
         // Keep current activeGeneId
     } else {
         setActiveGeneId(null);
     }
  };

  const handleDeleteGene = (e: React.MouseEvent, id: string) => {
      e.stopPropagation();
      const newCards = cards.filter(c => c.id !== id);
      setCards(newCards);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newCards));
      if (activeGeneId === id) {
          setActiveGeneId(null);
      }
  };

  const getStatusBorder = (status: GeneStatus) => {
     switch (status) {
        case 'completed': return 'border-emerald-900/50 hover:border-emerald-700/60';
        case 'draft': return 'border-amber-900/40 hover:border-amber-700/60';
        case 'problem': return 'border-rose-900/40 hover:border-rose-700/60';
        default: return 'border-zinc-800/80 hover:border-zinc-700 opacity-60 hover:opacity-100';
     }
  };

  const handleAddText = (e: React.FormEvent) => {
      e.preventDefault();
      if (!inputText.trim()) return;
      
      const newChars = Array.from(inputText.trim());
      const newCardsObj: GeneCard[] = newChars.map((char: string) => {
         const baseCard: GeneCard = {
            id: `custom_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            category: '自定义',
            displayText: char,
            unicode: `U+${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`,
            status: 'pending',
            semanticName: `Custom-${char}`,
            scaleXMax: 2.5,
            brushParams: { startWidthRatio: 0.4, endWidthRatio: 0.6, transition: 'SMOOTH' },
            paths: []
         };
         return ensureGlyphIdentity(baseCard);
      });
      
      const updatedCards = [...cards, ...newCardsObj];
      setCards(updatedCards);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedCards));
      setInputText('');
  };

  const activeGene = useMemo(() => cards.find(c => c.id === activeGeneId), [cards, activeGeneId]);

  const filteredCards = useMemo(() => {
    let list = cards;

    // Filter by category tab
    if (categoryFilter === 'CHAR') {
      list = list.filter(c => c.category !== '笔画' && c.category !== '偏旁/部件');
    } else if (categoryFilter === 'RADICAL') {
      list = list.filter(c => c.category === '偏旁/部件');
    } else if (categoryFilter === 'STROKE') {
      list = list.filter(c => c.category === '笔画');
    }

    if (!searchQuery) return list;
    const lowerQuery = searchQuery.toLowerCase();
    return list.filter(card => 
      card.displayText.toLowerCase().includes(lowerQuery) || 
      card.unicode.toLowerCase().includes(lowerQuery) ||
      card.category.toLowerCase().includes(lowerQuery)
    );
  }, [cards, searchQuery, categoryFilter]);

  const updateAllGenes = (updatedGenes: GeneCard[]) => {
     const processed = updatedGenes.map(g => {
        const prev = cards.find(c => c.id === g.id);
        return commitGeneChanges(prev, g);
     });
     setCards(processed);
     localStorage.setItem(STORAGE_KEY, JSON.stringify(processed));
  };

  if (activeGene) {
     return <TraceWorkbench key={activeGene.id} gene={activeGene} onClose={() => setActiveGeneId(null)} onSave={saveGene} onUpdateAllGenes={updateAllGenes} loadedFont={fontFile} allGenes={cards} />;
  }

  // Count stats
  const stats = {
     pending: cards.filter(c => c.status === 'pending').length,
     draft: cards.filter(c => c.status === 'draft').length,
     completed: cards.filter(c => c.status === 'completed').length,
     problem: cards.filter(c => c.status === 'problem').length,
     radicals: cards.filter(c => c.category === '偏旁/部件').length,
     strokes: cards.filter(c => c.category === '笔画').length,
     chars: cards.filter(c => c.category !== '笔画' && c.category !== '偏旁/部件').length,
  };

  // Font Authorization Status
  const fontStatusReady = fontFile !== null && fontMeta?.licenseApproved;

  return (
    <div className="flex flex-col h-full bg-zinc-950 p-6 sm:p-8">
      <div className="flex-none mb-6">
         <div className="flex items-center justify-between mb-4">
             <h2 className="text-xl font-medium text-zinc-100 tracking-tight flex items-center gap-3">
                 上传文字临摹
                 {fontStatusReady && (
                     <span className="text-[10px] uppercase font-bold tracking-widest text-emerald-400 bg-emerald-950/40 px-2 py-1 rounded border border-emerald-900/50 flex items-center gap-1">
                         <FileCheck2 className="w-3 h-3" /> FONT ACTIVE
                     </span>
                 )}
             </h2>
             <div className="relative">
                 <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                 <input
                     type="text"
                     placeholder="搜索文字或分类..."
                     value={searchQuery}
                     onChange={(e) => setSearchQuery(e.target.value)}
                     className="bg-zinc-900 border border-zinc-700 text-sm text-zinc-300 rounded-lg pl-9 pr-4 py-2 w-64 focus:outline-none focus:border-zinc-500 focus:bg-zinc-800 transition-colors"
                 />
             </div>
         </div>
         
         {fontError && (
            <div className="mb-4 bg-rose-500/10 border border-rose-500/20 rounded-lg p-3 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <span className="text-xs text-rose-400 font-medium">{fontError}</span>
            </div>
         )}
         
         {fontMeta && !fontFile && !fontError && (
             <div className="mb-4 bg-amber-500/10 border border-amber-500/20 rounded-lg p-3 flex items-start gap-2">
                 <FileWarning className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                 <span className="text-xs text-amber-400 font-medium">⚠️ 检测到历史配置，请重新拖入字体文件 ({fontMeta.name}) 以激活参考底图映射。</span>
             </div>
         )}
         
         <div onClick={handleFontBoxClick} className={`border border-dashed rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer transition-colors group relative overflow-hidden ${
             fontStatusReady ? 'border-sky-500/30 bg-sky-950/10 hover:border-sky-500/50' : 'border-zinc-700 hover:border-zinc-500 bg-zinc-950'
         }`}>
            <input 
                type="file" 
                accept=".ttf,.otf" 
                ref={fileInputRef} 
                onChange={handleFileUpload} 
                className="hidden" 
            />
            <div className={`w-12 h-12 rounded-full flex items-center justify-center mb-4 transition-colors ${
                fontStatusReady ? 'bg-sky-500/20 text-sky-400 group-hover:bg-sky-500/30' : 'bg-zinc-900 group-hover:bg-zinc-800 text-zinc-400 group-hover:text-zinc-300'
            }`}>
               {fontStatusReady ? <FileCheck2 className="w-6 h-6" /> : <UploadCloud className="w-6 h-6" />}
            </div>
            <div className={`text-sm font-medium mb-1 ${fontStatusReady ? 'text-sky-300' : 'text-zinc-300'}`}>
                {fontStatusReady ? `已加载参考底图: ${fontMeta?.name}` : '拖拽或点击上传参考字体 (TTF / OTF)'}
            </div>
            <div className="text-xs text-zinc-500 flex items-center gap-2 mt-3" onClick={e => e.stopPropagation()}>
               <input 
                   type="checkbox" 
                   id="license-auth" 
                   className="rounded bg-zinc-900 border-zinc-700 accent-sky-500 w-3 h-3 cursor-pointer" 
                   checked={licenseApproved}
                   onChange={e => setLicenseApproved(e.target.checked)} 
               />
               <label htmlFor="license-auth" className="cursor-pointer">我确认拥有授权允许解析此资产结构作商用/风格参考</label>
            </div>
         </div>
      </div>

      {/* Synchronization Toast */}
      {syncToast && (
        <div className="fixed top-6 right-8 z-50 bg-sky-950/90 border border-sky-500/50 text-sky-200 px-4 py-2.5 rounded-lg shadow-xl flex items-center gap-2.5 backdrop-blur-sm animate-in fade-in slide-in-from-top-2">
          <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="text-xs font-medium">{syncToast}</span>
        </div>
      )}

      <div className="flex-1 flex flex-col gap-4 overflow-y-auto pr-2 pb-8 custom-scrollbar">
         
         <form onSubmit={handleAddText} className="flex gap-2 items-center w-full bg-zinc-900 border border-zinc-800 p-2 rounded-lg shrink-0 mt-2">
            <input 
               type="text" 
               placeholder="输入想要临摹的文字..." 
               value={inputText}
               onChange={e => setInputText(e.target.value)}
               className="flex-1 bg-transparent border-none outline-none text-zinc-200 px-3 py-2 placeholder-zinc-600"
            />
            <div className="flex gap-2">
               <label className={`cursor-pointer px-6 py-2 rounded font-medium transition-colors flex items-center justify-center ${!fontStatusReady ? 'opacity-50 cursor-not-allowed bg-sky-600/50 text-white/50' : 'bg-sky-600 hover:bg-sky-500 text-white'}`}>
                  上传文本文件
                  <input 
                     type="file" 
                     accept=".txt" 
                     className="hidden" 
                     disabled={!fontStatusReady}
                     onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const text = await file.text();
                        const cleanText = text.replace(/\s+/g, '');
                        const uniqueChars = Array.from(new Set(cleanText.split('')));
                        const newCardsObj: GeneCard[] = uniqueChars.map((char: string) => ({
                           id: `custom_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                           category: '自定义',
                           displayText: char,
                           unicode: `U+${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`,
                           status: 'pending',
                           semanticName: `Custom-${char}`,
                           scaleXMax: 2.5,
                           brushParams: { startWidthRatio: 0.4, endWidthRatio: 0.6, transition: 'SMOOTH' },
                           paths: []
                        }));
                        setCards(newCardsObj);
                        localStorage.setItem(STORAGE_KEY, JSON.stringify(newCardsObj));
                        setInputText('');
                        e.target.value = '';
                     }}
                  />
               </label>
               <button 
                  type="submit" 
                  disabled={!inputText.trim()}
                  className="bg-sky-600 hover:bg-sky-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-6 py-2 rounded font-medium transition-colors flex items-center justify-center"
               >
                  追加
               </button>
               <button 
                  type="button" 
                  onClick={() => {
                     setCards([]);
                     localStorage.removeItem(STORAGE_KEY);
                  }}
                  className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 px-6 py-2 rounded font-medium transition-colors flex items-center justify-center"
               >
                  清空列表
               </button>
            </div>
         </form>

         {/* Category & Status Filter Header */}
         <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-1.5 bg-zinc-900 border border-zinc-800 p-1 rounded-lg">
               <button
                  type="button"
                  onClick={() => setCategoryFilter('ALL')}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors ${categoryFilter === 'ALL' ? 'bg-zinc-800 text-zinc-100 shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
               >
                  全部 ({cards.length})
               </button>
               <button
                  type="button"
                  onClick={() => setCategoryFilter('CHAR')}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors ${categoryFilter === 'CHAR' ? 'bg-zinc-800 text-zinc-100 shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
               >
                  汉字 ({stats.chars})
               </button>
               <button
                  type="button"
                  onClick={() => setCategoryFilter('RADICAL')}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${categoryFilter === 'RADICAL' ? 'bg-purple-950/60 text-purple-300 border border-purple-800/50 shadow-sm' : 'text-zinc-400 hover:text-purple-300'}`}
               >
                  <Component className="w-3 h-3 text-purple-400" />
                  偏旁母版 ({stats.radicals})
               </button>
               <button
                  type="button"
                  onClick={() => setCategoryFilter('STROKE')}
                  className={`px-3 py-1 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${categoryFilter === 'STROKE' ? 'bg-sky-950/60 text-sky-300 border border-sky-800/50 shadow-sm' : 'text-zinc-400 hover:text-sky-300'}`}
               >
                  <Layers className="w-3 h-3 text-sky-400" />
                  笔画母版 ({stats.strokes})
               </button>
            </div>

            <div className="flex gap-2 text-xs">
               <span className="flex items-center gap-1.5 text-zinc-500"><span className="w-2 h-2 rounded-full bg-zinc-600"></span> {stats.pending} 未开始</span>
               <span className="flex items-center gap-1.5 text-amber-500/80"><span className="w-2 h-2 rounded-full bg-amber-500"></span> {stats.draft} 草稿</span>
               <span className="flex items-center gap-1.5 text-emerald-500 border-x border-zinc-800 px-2"><span className="w-2 h-2 rounded-full bg-emerald-500"></span> {stats.completed} 已完成</span>
            </div>
         </div>

         {/* Character Cards Grid */}
         <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 gap-4">
             {filteredCards.map(card => {
                const isStrokeCard = card.category === '笔画' || Boolean(card.sourceStrokeId);
                const isRadicalCard = card.category === '偏旁/部件' || Boolean(card.sourceRadicalId);
                const canOpen = fontStatusReady || isStrokeCard || isRadicalCard || card.paths.length > 0;

                return (
                <div 
                   key={card.id} 
                   onClick={() => canOpen && setActiveGeneId(card.id)} 
                   className={`bg-zinc-900 border ${getStatusBorder(card.status)} ${isRadicalCard ? 'hover:border-purple-500/60' : isStrokeCard ? 'hover:border-sky-500/60' : ''} rounded-lg p-4 cursor-pointer transition-colors relative group`}
                   title={isStrokeCard ? "点击编辑笔画母版参数（保存后自动同步所有引用汉字）" : isRadicalCard ? "点击编辑偏旁母版参数（保存后自动同步所有引用汉字）" : "点击进入编辑"}
                >
                   <div className="absolute top-3 right-3">
                      {card.status === 'completed' && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                      {card.status === 'draft' && <Clock className="w-4 h-4 text-amber-500" />}
                      {card.status === 'problem' && <AlertCircle className="w-4 h-4 text-rose-500" />}
                      {card.status === 'pending' && <div className="w-3 h-3 rounded-full bg-zinc-700"></div>}
                   </div>
                   <div className="text-[10px] text-zinc-500 font-mono mb-2 z-10 relative flex items-center justify-between">
                      <span className="truncate pr-1">{card.unicode}</span>
                      <span className="text-[9px] px-1 py-0.5 rounded bg-zinc-800 text-zinc-400 font-mono" title={`Source Hash: ${card.glyph_source_hash || 'none'}`}>
                        r{card.glyph_revision || 1}
                      </span>
                   </div>
                   
                   <CardPreview card={card} fontFile={fontFile} fontStatusReady={fontStatusReady} />
                   
                   <div className="mt-2 flex items-center justify-between gap-1 relative z-10">
                     {isStrokeCard ? (
                        <span className="text-[9px] font-bold text-sky-400 bg-sky-950/60 border border-sky-800/60 px-1.5 py-0.5 rounded tracking-wide flex items-center gap-1">
                          <Layers className="w-2.5 h-2.5" /> 笔画母版
                        </span>
                     ) : isRadicalCard ? (
                        <span className="text-[9px] font-bold text-purple-400 bg-purple-950/60 border border-purple-800/60 px-1.5 py-0.5 rounded tracking-wide flex items-center gap-1">
                          <Component className="w-2.5 h-2.5" /> 偏旁母版
                        </span>
                     ) : (
                        <span className={`text-[10px] uppercase font-bold inline-block px-1.5 py-0.5 rounded tracking-widest ${
                           card.status === 'completed' ? 'text-zinc-400 bg-zinc-950' : 
                           card.status === 'draft' ? 'text-amber-500/70 bg-amber-900/20' : 
                           card.status === 'problem' ? 'text-rose-400/80 bg-rose-950/40 border border-rose-900/50' : 
                           'text-zinc-500 bg-zinc-950'
                        }`}>
                          {card.category}
                        </span>
                     )}

                     {(isStrokeCard || isRadicalCard) && (
                        <span className="text-[9px] text-zinc-500 font-mono">
                           {card.paths.length}条路径
                        </span>
                     )}
                   </div>

                   <button onClick={(e) => handleDeleteGene(e, card.id)} className="absolute bottom-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded hover:bg-rose-500/20 text-zinc-600 hover:text-rose-400">
                      <Trash2 className="w-4 h-4" />
                   </button>
                </div>
             )})}
         </div>
      </div>
    </div>
  );
}
