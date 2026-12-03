import React from 'react';
import { GeneCardsPanel } from './genes/GeneCardsPanel';

export function FontsAndGenes() {
  return (
    <div className="w-full h-full flex flex-col bg-zinc-950 relative overflow-hidden">
      <GeneCardsPanel />
    </div>
  );
}
