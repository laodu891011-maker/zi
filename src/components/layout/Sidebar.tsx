import React, { useRef } from 'react';
import { MenuId } from '../../types';
import { Type, Download, UploadCloud, DownloadCloud } from 'lucide-react';

interface SidebarProps {
  activeMenu: MenuId;
  setActiveMenu: (id: MenuId) => void;
}

const MENU_ITEMS: { id: MenuId; label: string; icon: React.FC<any>; count?: number; countColor?: string; countBg?: string }[] = [
  { id: 'FONTS_GENES', label: '上传文字临摹', icon: Type },
  { id: 'DOWNLOAD', label: '下载字包', icon: Download },
];

export function Sidebar({ activeMenu, setActiveMenu }: SidebarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDownloadBackup = () => {
    const backupData = {
      genes: localStorage.getItem('chocobei_custom_strokes_v2'),
      strokeLibrary: localStorage.getItem('trace_stroke_library'),
      radicalLibrary: localStorage.getItem('siyuan_radical_library')
    };
    
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chocobei_backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleUploadBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target?.result as string);
        if (data.genes) localStorage.setItem('chocobei_custom_strokes_v2', data.genes);
        if (data.strokeLibrary) localStorage.setItem('trace_stroke_library', data.strokeLibrary);
        if (data.radicalLibrary) localStorage.setItem('siyuan_radical_library', data.radicalLibrary);
        
        // Reload to apply changes immediately
        window.location.reload();
      } catch (err) {
        alert('读取备份失败: 文件格式不正确');
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) {
        fileInputRef.current.value = "";
    }
  };

  return (
    <aside className="w-20 bg-zinc-900 border-r border-zinc-800 flex flex-col p-3 gap-2 shrink-0 items-center">
      {MENU_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activeMenu === item.id;
        return (
          <button
            key={item.id}
            onClick={() => setActiveMenu(item.id)}
            title={item.label}
            className={`flex justify-center items-center w-12 h-12 rounded-xl transition-colors group ${
              isActive
                ? 'bg-zinc-800 text-sky-400 border border-zinc-700/50 shadow-sm'
                : 'hover:bg-zinc-800/80 text-zinc-400'
            }`}
          >
            <Icon className={`w-6 h-6 ${isActive ? 'text-sky-400' : 'text-zinc-500 group-hover:text-zinc-400 transition-colors'}`} />
          </button>
        );
      })}
      
      <div className="mt-auto flex flex-col gap-2 items-center w-full">
        <button
          onClick={() => fileInputRef.current?.click()}
          title="上传恢复数据"
          className="flex justify-center items-center w-12 h-12 rounded-xl transition-colors hover:bg-zinc-800/80 text-zinc-500 hover:text-emerald-400"
        >
          <UploadCloud className="w-5 h-5" />
          <input
            type="file"
            accept=".json"
            ref={fileInputRef}
            className="hidden"
            onChange={handleUploadBackup}
          />
        </button>
        <button
          onClick={handleDownloadBackup}
          title="下载备份数据"
          className="flex justify-center items-center w-12 h-12 rounded-xl transition-colors hover:bg-zinc-800/80 text-zinc-500 hover:text-sky-400"
        >
          <DownloadCloud className="w-5 h-5" />
        </button>

        <div 
          className="w-10 h-10 mt-2 bg-zinc-950/40 rounded-full border border-zinc-800/50 flex justify-center items-center"
          title="Engine Status: 核心就绪"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]"></span>
        </div>
      </div>
    </aside>
  );
}
