import React from 'react';

export function TopBar() {
  return (
    <header className="h-12 border-b border-zinc-800 flex items-center justify-between px-4 shrink-0 bg-zinc-950 z-20">
      <div className="flex items-center gap-3">
        <div className="w-6 h-6 bg-sky-500 rounded flex items-center justify-center">
          <div className="w-3 h-3 border-2 border-zinc-950 rotate-45"></div>
        </div>
        <span className="text-zinc-100 font-bold tracking-tight text-sm">
          ChocoBei 字体基因拼装工厂 V3.6
        </span>
      </div>
      
      <div className="flex items-center gap-6 text-[10px] font-mono">
        <div className="hidden sm:flex gap-2 text-zinc-500 uppercase">
          <span>project_id: <span className="text-zinc-300">chocobei_gene_v3</span></span>
          <span className="border-l border-zinc-800 pl-2">batch: <span className="text-zinc-300">10-CHAR_LOOP_VALIDATION</span></span>
        </div>
        
        <div className="flex items-center gap-2">
        </div>
      </div>
    </header>
  );
}
