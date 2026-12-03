import { useState, useEffect } from 'react';
import { SavedStroke } from '../types';

export function useStrokeLibrary() {
  const [savedStrokes, setSavedStrokes] = useState<SavedStroke[]>([]);

  useEffect(() => {
    const saved = localStorage.getItem('trace_stroke_library');
    if (saved) {
      try {
        setSavedStrokes(JSON.parse(saved));
      } catch (e) {
        console.error('Failed to parse stroke library', e);
      }
    }
  }, []);

  const saveStroke = (stroke: SavedStroke) => {
    setSavedStrokes((prev) => {
      const next = [...prev, stroke];
      localStorage.setItem('trace_stroke_library', JSON.stringify(next));
      return next;
    });
  };

  const removeStroke = (id: string) => {
    setSavedStrokes((prev) => {
      const next = prev.filter(s => s.id !== id);
      localStorage.setItem('trace_stroke_library', JSON.stringify(next));
      return next;
    });
  };

  const updateStroke = (id: string, newPath: any) => {
    setSavedStrokes((prev) => {
      const next = prev.map(s => {
        if (s.id === id) {
          return { ...s, path: { ...s.path, ...newPath } };
        }
        return s;
      });
      localStorage.setItem('trace_stroke_library', JSON.stringify(next));
      return next;
    });
  };

  const clearAllStrokes = () => {
    setSavedStrokes([]);
    localStorage.setItem('trace_stroke_library', JSON.stringify([]));
  };

  const upsertStroke = (stroke: SavedStroke) => {
    setSavedStrokes((prev) => {
      const idx = prev.findIndex(s => s.id === stroke.id);
      let next: SavedStroke[];
      if (idx !== -1) {
        next = prev.map((s, i) => i === idx ? { ...s, ...stroke } : s);
      } else {
        next = [...prev, stroke];
      }
      localStorage.setItem('trace_stroke_library', JSON.stringify(next));
      return next;
    });
  };

  const linkStrokeToChar = (id: string, char: string) => {
    if (!char) return;
    setSavedStrokes(prev => {
      const next = prev.map(s => {
        if (s.id === id) {
          const usedInChars = s.usedInChars ? [...s.usedInChars] : [];
          if (!usedInChars.includes(char)) {
            usedInChars.push(char);
          }
          return { ...s, usedInChars };
        }
        return s;
      });
      localStorage.setItem('trace_stroke_library', JSON.stringify(next));
      return next;
    });
  };

  const importStrokes = (imported: SavedStroke[]) => {
    setSavedStrokes(imported);
    localStorage.setItem('trace_stroke_library', JSON.stringify(imported));
  };

  return { savedStrokes, saveStroke, removeStroke, updateStroke, upsertStroke, clearAllStrokes, linkStrokeToChar, importStrokes };
}
