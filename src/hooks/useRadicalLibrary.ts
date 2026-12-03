import { useState, useEffect } from 'react';
import { BezierPath } from '../types';

export interface Radical {
  id: string;
  name: string;
  paths: BezierPath[];
  usedInChars?: string[];
  cardId?: string;
}

export function useRadicalLibrary() {
  const [radicals, setRadicals] = useState<Radical[]>([]);

  useEffect(() => {
    const saved = localStorage.getItem('siyuan_radical_library');
    if (saved) {
      try {
        setRadicals(JSON.parse(saved));
      } catch (e) {
        console.error('Failed to parse radical library', e);
      }
    }
  }, []);

  const addRadical = (name: string, paths: BezierPath[], usedInChar?: string) => {
    const newRadical: Radical = {
      id: Math.random().toString(36).substring(2, 9),
      name,
      paths,
      usedInChars: usedInChar ? [usedInChar] : []
    };
    setRadicals(prev => {
      const next = [newRadical, ...prev];
      localStorage.setItem('siyuan_radical_library', JSON.stringify(next));
      return next;
    });
    return newRadical;
  };

  const upsertRadical = (radical: Radical) => {
    setRadicals(prev => {
      const idx = prev.findIndex(r => r.id === radical.id);
      let next: Radical[];
      if (idx !== -1) {
        next = prev.map((r, i) => i === idx ? { ...r, ...radical } : r);
      } else {
        next = [radical, ...prev];
      }
      localStorage.setItem('siyuan_radical_library', JSON.stringify(next));
      return next;
    });
  };

  const updateRadical = (id: string, paths: BezierPath[]) => {
    setRadicals(prev => {
      const next = prev.map(r => r.id === id ? { ...r, paths } : r);
      localStorage.setItem('siyuan_radical_library', JSON.stringify(next));
      return next;
    });
  };

  const deleteRadical = (id: string) => {
    setRadicals(prev => {
      const next = prev.filter(r => r.id !== id);
      localStorage.setItem('siyuan_radical_library', JSON.stringify(next));
      return next;
    });
  };

  const markRadicalUsed = (id: string) => {
    setRadicals(prev => {
      const index = prev.findIndex(r => r.id === id);
      if (index <= 0) return prev; // Already at the front or not found
      
      const newRadicals = [...prev];
      const [usedRadical] = newRadicals.splice(index, 1);
      newRadicals.unshift(usedRadical);
      
      localStorage.setItem('siyuan_radical_library', JSON.stringify(newRadicals));
      return newRadicals;
    });
  };

  const linkRadicalToChar = (id: string, char: string) => {
    if (!char) return;
    setRadicals(prev => {
      const next = prev.map(r => {
        if (r.id === id) {
          const usedInChars = r.usedInChars ? [...r.usedInChars] : [];
          if (!usedInChars.includes(char)) {
            usedInChars.push(char);
          }
          return { ...r, usedInChars };
        }
        return r;
      });
      localStorage.setItem('siyuan_radical_library', JSON.stringify(next));
      return next;
    });
  };

  const importRadicals = (imported: Radical[]) => {
    setRadicals(imported);
    localStorage.setItem('siyuan_radical_library', JSON.stringify(imported));
  };

  return {
    radicals,
    addRadical,
    updateRadical,
    upsertRadical,
    deleteRadical,
    markRadicalUsed,
    linkRadicalToChar,
    importRadicals
  };
}
