/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { MenuId } from './types';
import { TopBar } from './components/layout/TopBar';
import { Sidebar } from './components/layout/Sidebar';
import { FontsAndGenes } from './components/views/FontsAndGenes';
import { DownloadPackage } from './components/views/DownloadPackage';

export default function App() {
  const [activeMenu, setActiveMenu] = useState<MenuId>('FONTS_GENES');

  // Dynamic Content Router
  const renderContent = () => {
    switch (activeMenu) {
      case 'FONTS_GENES':
        return <FontsAndGenes />;
      case 'DOWNLOAD':
        return <DownloadPackage />;
      default:
        return null;
    }
  };

  return (
    <div className="h-screen w-screen bg-zinc-950 text-zinc-200 overflow-hidden flex flex-col font-sans antialiased selection:bg-blue-500/30 selection:text-blue-200">
      <TopBar />
      <div className="flex flex-1 min-h-0">
        <Sidebar activeMenu={activeMenu} setActiveMenu={setActiveMenu} />
        <main className="flex-1 flex flex-col min-w-0 bg-[#09090b]">
          {renderContent()}
        </main>
      </div>
    </div>
  );
}
